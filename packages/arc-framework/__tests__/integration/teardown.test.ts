/**
 * Integration coverage for `arc teardown` — the post-merge cleanup verb — over
 * real git repositories.
 *
 * The priority surface is merge-strategy independence: a squash- or rebase-merge
 * rewrites history, so the original branch tip is no longer reachable from the
 * integration base and `git branch -d` false-negatives ("not fully merged"),
 * leaving the branch to linger. Teardown's merged-safe delete instead checks
 * whether base holds the branch's patches, so it reaps across squash, rebase, and
 * merge-commit ship paths alike. The realistic
 * post-merge state — the platform deleted the remote branch, leaving a *stale*
 * local tracking ref until prune — is reproduced by deleting the ref in the bare
 * origin while the working clone keeps its tracking ref. The merge also lands on
 * `origin/main` (a real PR merge advances the remote base), so a separate case rolls
 * the *local* base back behind `origin/main` to prove the reap refreshes the base
 * before its safety check rather than trusting a stale local ref.
 *
 * The linked-worktree teardown and the dirty-worktree refusal are exercised here
 * with real `git worktree` rather than spies; the orchestration decisions live in
 * the verb's unit tests.
 */

import { describe, it, expect } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { makeGitExec } from "../helpers/integration.js";
import { setupMultiClone, type MultiClone } from "../helpers/multi-clone.js";
import { makeTempRoot, removeGitBackedDir } from "../helpers/temp-repo.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { passingProjectionRemovalSlots } from "../../src/lib/git/worktree-removal.js";
import { toForwardSlash } from "../../src/lib/fs.js";
import { readGitBlobBytes } from "../../src/lib/io-context.js";
import type { LifecycleIndexFs } from "../../src/lib/work-unit/lifecycle-index.js";
import { runTeardownHuskSweep } from "../../src/lib/work-unit/teardown-husk-sweep.js";
import { createGitRetirementAuthorizationContext } from
  "../../src/lib/work-unit/git-retirement-authorization-context.js";
import {
  runBranchTeardown,
  runTeardown,
  type TeardownContext,
} from "../../src/lib/work-unit/verbs/teardown.js";
import {
  ensureWorktreeMarkerIgnored,
  nodeWorktreeMarkerIgnoreFs,
  readWorktreeMarker,
  writeWorktreeOwnershipMarker,
  type WorktreeSubject,
} from "../../src/lib/git/worktree-marker.js";

const execFileAsync = promisify(execFile);

type MergeStrategy = "squash" | "rebase" | "merge-commit";

/** Run a git command in `cwd`, returning trimmed stdout. */
async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd });
  return stdout.trim();
}

/** Whether a local branch ref exists in `cwd`. */
async function branchPresent(cwd: string, branch: string): Promise<boolean> {
  try {
    await git(cwd, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

/** a branch's commit on the bare origin, or null when origin has no such branch */
async function hostTip(h: MultiClone, branch: string): Promise<string | null> {
  return await git(h.origin, ["for-each-ref", "--format=%(objectname)", `refs/heads/${branch}`]) || null;
}

/** The production-shape index-scan seam over real directories. */
const indexFs: LifecycleIndexFs = {
  readdir: (p) => readdir(p, { withFileTypes: true }),
  readFile: (p) => readFile(p, "utf8"),
};

function teardownCtx(cloneA: string): TeardownContext {
  return {
    cwd: cloneA,
    exec: makeGitExec(cloneA),
    indexFs,
    chdir: () => {},
    readBlob: (ref, path) => readGitBlobBytes(cloneA, ref, path),
  };
}

/** Write a shipped `completed/` meta so the arc-state gate authorizes the slug. */
async function writeShippedMeta(cloneA: string, name: string): Promise<void> {
  const dir = join(cloneA, ".arc", "completed", "2026-q2", `01_${name}`);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, `meta-${name}.md`),
    `# Metadata: ${name}\n\n` +
      `| **State** | **Owner** | **Branch** | **Class** | **Priority** |\n` +
      `|-----------|-----------|------------|-----------|--------------|\n` +
      `| \`Shipped\` | \`clone-a\` | \`[none]\` | \`Novel\` | \`P1\` |\n\n---\n`,
  );
}

async function commitShippedMeta(h: MultiClone, name: string): Promise<void> {
  await writeShippedMeta(h.cloneA, name);
  const relativePath = `.arc/completed/2026-q2/01_${name}/meta-${name}.md`;
  await git(h.cloneA, ["add", "-f", "--", relativePath]);
  await git(h.cloneA, ["commit", "-m", `chore: archive ${name}`]);
  await git(h.cloneA, ["push", "origin", "main"]);
}

/**
 * Build the post-merge state for `feat/<name>` in clone A: a pushed feature branch
 * merged into `main` by `strategy`, with the remote branch deleted (so clone A's
 * tracking ref is stale) and HEAD switched back to `main`. Returns the feature
 * branch's tip sha.
 */
async function shipFeature(
  h: MultiClone,
  name: string,
  strategy: MergeStrategy,
  opts?: {
    /** Also prune clone A's local remote-tracking ref (the post-`git pull` state). */
    pruneLocalRef?: boolean;
    /** Branch to leave checked out in clone A (default `main`); set to the feature branch for the in-place case. */
    endOn?: string;
    /**
     * Reset clone A's local `main` back to its pre-merge sha after the merge is
     * pushed to origin — the realistic post-remote-merge state where `origin/main`
     * carries the merge but the local base has not yet pulled it.
     */
    staleLocalBase?: boolean;
    /**
     * Leave the feature branch's live head on the bare origin — the plain-merge
     * state on a host without delete-on-merge, where the remote branch lingers
     * for teardown to clean.
     */
    keepRemoteBranch?: boolean;
  },
): Promise<void> {
  const { cloneA, origin } = h;
  const branch = `feat/${name}`;

  await git(cloneA, ["checkout", "main"]);
  await git(cloneA, ["checkout", "-b", branch]);
  await writeFile(join(cloneA, `${name}.txt`), "feature work\n");
  await git(cloneA, ["add", `${name}.txt`]);
  await git(cloneA, ["commit", "-m", `feat: ${name}`]);
  const tip = await git(cloneA, ["rev-parse", branch]);
  await git(cloneA, ["push", "-u", "origin", branch]);

  await git(cloneA, ["checkout", "main"]);
  const preMergeMain = await git(cloneA, ["rev-parse", "main"]);
  if (strategy === "squash") {
    await git(cloneA, ["merge", "--squash", branch]);
    await git(cloneA, ["commit", "-m", `squash: ${name}`]);
  } else if (strategy === "merge-commit") {
    await git(cloneA, ["merge", "--no-ff", branch, "-m", `merge: ${name}`]);
  } else {
    // Rebase-merge: the platform rebases the branch's commit onto main (a new sha);
    // the local branch ref is untouched, so its original tip is unreachable from main.
    await writeFile(join(cloneA, "base-advance.txt"), "base moved\n");
    await git(cloneA, ["add", "base-advance.txt"]);
    await git(cloneA, ["commit", "-m", "chore: advance base"]);
    await git(cloneA, ["cherry-pick", tip]);
  }

  // The merge lands on the remote base too — the realistic post-PR-merge state
  // (`origin/main` advanced on the platform), which the teardown reap checks against.
  await git(cloneA, ["push", "origin", "main"]);
  if (opts?.staleLocalBase === true) {
    // Roll the local base back behind `origin/main`: the merge is on the remote but
    // not yet pulled, so a check against the local base would false-negative.
    await git(cloneA, ["reset", "--hard", preMergeMain]);
  }

  // Simulate delete-on-merge from the remote side: the bare origin loses the branch
  // while clone A keeps its (now stale) remote-tracking ref until prune. With
  // `keepRemoteBranch`, the live head stays instead — the plain-merge state.
  if (opts?.keepRemoteBranch !== true) {
    await git(origin, ["update-ref", "-d", `refs/heads/${branch}`]);
  }
  if (opts?.pruneLocalRef === true) {
    // the post-`git pull`/prune state: clone A's tracking ref is gone too
    await git(cloneA, ["update-ref", "-d", `refs/remotes/origin/${branch}`]);
  }
  await git(cloneA, ["checkout", opts?.endOn ?? "main"]);
}

/** give a branch its own ARC-created checkout, so teardown can run from inside it */
async function addOwnedCheckout(h: MultiClone, worktree: string, branch: string,
  createdFor: Exclude<WorktreeSubject, { kind: "errand" }> = { kind: "branch", ref: branch }): Promise<void> {
  await git(h.cloneA, ["worktree", "add", worktree, branch]);
  await ensureWorktreeMarkerIgnored(worktree, makeGitExec(worktree), nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeOwnershipMarker(worktree, { createdByArc: true, createdFor, spawningIdentity: "clone-a" });
}

/** run the Git commands a refusal prints, in the checkout it names, saving any commit on a branch called `keep` */
async function followPrintedSteps(checkout: string, text: string): Promise<void> {
  for (const [, args = ""] of text.matchAll(/run git ((?:branch|switch) .+?)(?= to keep| in that)/giu)) await git(checkout, args.replace("<name>", "keep").replaceAll("'", "").split(" "));
}

/** commit a new file in a checkout, holding its own name */
async function commitFile(cwd: string, name: string): Promise<void> {
  await writeFile(join(cwd, name), `${name}\n`);
  await git(cwd, ["add", name]);
  await git(cwd, ["commit", "-q", "-m", `chore: ${name}`]);
}

/** Build the post-squash state for a recordless cheap branch. */
async function shipCheapBranch(h: MultiClone, branch: string): Promise<void> {
  const { cloneA, origin } = h;
  const file = branch.replace("/", "-") + ".txt";

  await git(cloneA, ["checkout", "main"]);
  await git(cloneA, ["checkout", "-b", branch]);
  await writeFile(join(cloneA, file), "cheap-branch work\n");
  await git(cloneA, ["add", file]);
  await git(cloneA, ["commit", "-m", `chore: ${branch}`]);
  await git(cloneA, ["push", "-u", "origin", branch]);

  await git(cloneA, ["checkout", "main"]);
  await git(cloneA, ["merge", "--squash", branch]);
  await git(cloneA, ["commit", "-m", `squash: ${branch}`]);
  await git(cloneA, ["push", "origin", "main"]);

  // simulate delete-on-merge plus a local prune, after which `git branch -d` would
  // still reject the squash-rewritten tip
  await git(origin, ["update-ref", "-d", `refs/heads/${branch}`]);
  await git(cloneA, ["update-ref", "-d", `refs/remotes/origin/${branch}`]);
  await git(cloneA, ["checkout", "main"]);
}

/** Make local ARC user surfaces ignored, matching installed ARC projects. */
async function ignoreArcUserDir(cloneA: string): Promise<void> {
  await writeFile(join(cloneA, ".gitignore"), ".arc/user/\n");
  await git(cloneA, ["add", ".gitignore"]);
  await git(cloneA, ["commit", "-m", "chore: ignore user surfaces"]);
  await git(cloneA, ["push", "origin", "main"]);
}

async function prepareSelfTeardownWorktree(
  h: MultiClone,
  wtParent: string,
  options: { marked: boolean },
): Promise<string> {
  await shipFeature(h, "demo", "merge-commit");
  await commitShippedMeta(h, "demo");
  await writeFile(
    join(h.cloneA, ".git", "info", "exclude"),
    ".arc/completed/\n.arc/system/.internal/worktree-marker.json\n",
    { flag: "a" },
  );
  const wtPath = join(wtParent, "wt");
  await git(h.cloneA, ["worktree", "add", wtPath, "feat/demo"]);
  await writeShippedMeta(wtPath, "demo");
  if (options.marked) {
    await writeWorktreeOwnershipMarker(wtPath, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "demo" },
      spawningIdentity: "clone-a",
      now: Date.parse("2026-07-14T00:00:00.000Z"),
    });
  }
  expect(await git(wtPath, ["status", "--porcelain"])).toBe("");
  return wtPath;
}

describe("retirement authorization remote snapshot materialization", () => {
  it("classifies ancestry without materializing remote trees or blobs", async () => {
    const h = await setupMultiClone();
    const branch = "chore/remote-descendant";
    try {
      await git(h.origin, ["config", "uploadpack.allowFilter", "true"]);
      await git(h.cloneA, ["remote", "set-url", "origin", `file://${h.origin}`]);

      await git(h.cloneB, ["checkout", "-b", branch, "main"]);
      await writeFile(join(h.cloneB, "large.bin"), Buffer.alloc(4 * 1024 * 1024, 0x61));
      await git(h.cloneB, ["add", "large.bin"]);
      await git(h.cloneB, ["commit", "-m", "test: add remote-only payload"]);
      await git(h.cloneB, ["push", "origin", branch]);

      const retiringHead = await git(h.cloneA, ["rev-parse", "main"]);
      const remoteHead = await git(h.cloneB, ["rev-parse", branch]);
      const treeOid = await git(h.cloneB, ["rev-parse", `${branch}^{tree}`]);
      const blobOid = await git(h.cloneB, ["rev-parse", `${branch}:large.bin`]);
      await expect(
        git(h.cloneA, ["--no-lazy-fetch", "cat-file", "-e", `${treeOid}^{tree}`]),
      ).rejects.toThrow();
      await expect(
        git(h.cloneA, ["--no-lazy-fetch", "cat-file", "-e", `${blobOid}^{blob}`]),
      ).rejects.toThrow();

      const context = createGitRetirementAuthorizationContext(
        makeGitExec(h.cloneA),
        "main",
        async () => null,
      );
      await expect(
        context.readRemoteSourceRef("origin", branch, retiringHead),
      ).resolves.toEqual({ kind: "strict-descendant", oid: remoteHead });
      await expect(
        git(h.cloneA, ["--no-lazy-fetch", "cat-file", "-e", `${treeOid}^{tree}`]),
      ).rejects.toThrow();
      await expect(
        git(h.cloneA, ["--no-lazy-fetch", "cat-file", "-e", `${blobOid}^{blob}`]),
      ).rejects.toThrow();
    } finally {
      await h.cleanup();
    }
  });
});

describe("arc teardown — merge-strategy-independent branch reaping", () => {
  for (const strategy of ["squash", "rebase", "merge-commit"] as const) {
    it(`reaps the merged branch and prunes the stale ref on a ${strategy} ship path`, async () => {
      const h = await setupMultiClone();
      try {
        await shipFeature(h, "demo", strategy);
        await writeShippedMeta(h.cloneA, "demo");
        expect(await branchPresent(h.cloneA, "feat/demo")).toBe(true);

        const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

        expect(result.status).toBe("torn-down");
        if (result.status !== "torn-down") return;
        expect(result.branch).toBe("feat/demo");
        expect(result.branchDeleted).toBe(true);
        // The platform already deleted the remote head (delete-on-merge), so the
        // remote leg is the idempotent no-op — no deletion claimed, no notice.
        expect(result.remoteBranchDeleted).toBe(false);
        expect(result.notices.some((n) => /remote branch/i.test(n))).toBe(false);
        // No lingering local branch, and the stale tracking ref is pruned.
        expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
        const remotes = await git(h.cloneA, ["for-each-ref", "--format=%(refname)", "refs/remotes/origin"]);
        expect(remotes).not.toContain("feat/demo");
      } finally {
        await h.cleanup();
      }
    });
  }

  it("keeps the only copy under full protection when the host's base was rewound and this clone's fetch settings leave it out", async () => {
    const h = await setupMultiClone();
    const parent = await makeTempRoot("arc-teardown-narrow-authority-");
    const worktree = join(parent, "checkout");
    try {
      const before = await git(h.cloneA, ["rev-parse", "main"]);
      await shipFeature(h, "demo", "merge-commit", { pruneLocalRef: true });
      await commitShippedMeta(h, "demo");
      const tip = await git(h.cloneA, ["rev-parse", "feat/demo"]);
      await git(h.cloneA, ["reset", "--hard", before]);
      await addOwnedCheckout(h, worktree, "feat/demo", { kind: "work-unit", name: "demo" });
      // a plain fetch of main succeeds under this setting without moving origin/main, which still holds the merge
      await git(h.cloneA, ["config", "remote.origin.fetch", "+refs/heads/feat/demo:refs/remotes/origin/feat/demo"]);
      await git(h.origin, ["update-ref", "refs/heads/main", before]);

      expect(await runTeardown(teardownCtx(worktree), { subject: { kind: "slug", slug: "demo" }, base: "main", protection: "full" }))
        .toMatchObject({ status: "rejected" });

      expect(await git(h.cloneA, ["rev-parse", "feat/demo"])).toBe(tip);
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it("uses remote lifecycle authority from a stale feature checkout under full protection", async () => {
    const h = await setupMultiClone();
    try {
      await shipFeature(h, "demo", "merge-commit");
      await commitShippedMeta(h, "demo");
      await git(h.cloneA, ["checkout", "feat/demo"]);

      const staleCheckout = await runTeardown(teardownCtx(h.cloneA), {
        subject: { kind: "slug", slug: "demo" },
        base: "main",
        mode: "abandoned",
        protection: "full",
      });

      expect(staleCheckout.status).toBe("rejected");
      if (staleCheckout.status === "rejected") {
        expect(staleCheckout.reason).toMatch(/shipped|merged-safe|completed/iu);
      }
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(true);

      const shipped = await runTeardown(teardownCtx(h.cloneA), {
        subject: { kind: "slug", slug: "demo" },
        base: "main",
        protection: "full",
      });

      expect(shipped.status).toBe("torn-down");
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
    } finally {
      await h.cleanup();
    }
  });

  it("deletes the live remote head on a plain merge where origin still has the branch", async () => {
    const h = await setupMultiClone();
    try {
      // The plain-merge state on a host without delete-on-merge: the PR merged,
      // but `refs/heads/feat/demo` is still live on origin.
      await shipFeature(h, "demo", "merge-commit", { keepRemoteBranch: true });
      await writeShippedMeta(h.cloneA, "demo");
      expect(await git(h.origin, ["show-ref", "--verify", "refs/heads/feat/demo"])).toContain("feat/demo");

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branchDeleted).toBe(true);
      expect(result.remoteBranchDeleted).toBe(true);
      // Gone everywhere: local branch, the live remote head, and the tracking ref.
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
      await expect(
        git(h.origin, ["show-ref", "--verify", "--quiet", "refs/heads/feat/demo"]),
      ).rejects.toThrow();
      const remotes = await git(h.cloneA, ["for-each-ref", "--format=%(refname)", "refs/remotes/origin"]);
      expect(remotes).not.toContain("feat/demo");
    } finally {
      await h.cleanup();
    }
  });

  it("keeps a squash of several commits, here and on the host, when no landing is recorded", async () => {
    const h = await setupMultiClone();
    try {
      // two commits squashed into one: neither patch matches the squash commit, so the
      // landing is unprovable, and the host's copy of the branch is not proof
      const branch = "feat/demo";
      await git(h.cloneA, ["checkout", "main"]);
      await git(h.cloneA, ["checkout", "-b", branch]);
      await writeFile(join(h.cloneA, "demo-1.txt"), "first\n");
      await git(h.cloneA, ["add", "demo-1.txt"]);
      await git(h.cloneA, ["commit", "-m", "feat: demo part 1"]);
      await writeFile(join(h.cloneA, "demo-2.txt"), "second\n");
      await git(h.cloneA, ["add", "demo-2.txt"]);
      await git(h.cloneA, ["commit", "-m", "feat: demo part 2"]);
      await git(h.cloneA, ["push", "-u", "origin", branch]);
      await git(h.cloneA, ["checkout", "main"]);
      await git(h.cloneA, ["merge", "--squash", branch]);
      await git(h.cloneA, ["commit", "-m", "squash: demo"]);
      await git(h.cloneA, ["push", "origin", "main"]);
      await writeShippedMeta(h.cloneA, "demo");

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branchDeleted).toBe(false);
      expect(result.remoteBranchDeleted).toBe(false);
      expect(result.notices).toContainEqual(expect.stringMatching(/could not confirm.*landed.*delete it by hand/iu));
      expect(await branchPresent(h.cloneA, branch)).toBe(true);
      expect(await hostTip(h, branch)).toBe(await git(h.cloneA, ["rev-parse", branch]));
    } finally {
      await h.cleanup();
    }
  });

  it("reaps a branch whose tip is unreachable from base (the squash/rebase false-negative)", async () => {
    const h = await setupMultiClone();
    try {
      await shipFeature(h, "demo", "squash");
      await writeShippedMeta(h.cloneA, "demo");

      // The squashed tip is NOT reachable from `main` — the exact condition under
      // which a base-reachability delete (`git branch -d` against base) false-
      // negatives and leaves the branch to linger.
      await expect(
        git(h.cloneA, ["merge-base", "--is-ancestor", "feat/demo", "main"]),
      ).rejects.toThrow();
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(true);

      // teardown looks for the branch's patches in `main` instead, so it reaps the
      // branch however `main` merged it
      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branchDeleted).toBe(true);
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
    } finally {
      await h.cleanup();
    }
  });

  it("reaps a merged branch when the local tracking ref is also pruned (base patch-equivalence)", async () => {
    const h = await setupMultiClone();
    try {
      // squash ship + the tracking ref pruned: the squashed tip is unreachable from
      // `main`, so only patch identity (`git cherry`) proves the landing
      await shipFeature(h, "demo", "squash", { pruneLocalRef: true });
      await writeShippedMeta(h.cloneA, "demo");
      await expect(
        git(h.cloneA, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/feat/demo"]),
      ).rejects.toThrow();
      await expect(
        git(h.cloneA, ["merge-base", "--is-ancestor", "feat/demo", "main"]),
      ).rejects.toThrow();

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branchDeleted).toBe(true);
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
    } finally {
      await h.cleanup();
    }
  });

  it("reaps a merged branch against the refreshed remote base when the local base is stale", async () => {
    const h = await setupMultiClone();
    try {
      // The realistic post-remote-merge state: `origin/main` carries the squash, the
      // local base is rolled back behind it (not yet pulled), and the tracking ref is
      // pruned. A check against the *local* base false-negatives; only a fetch and a
      // check against `origin/main` prove the landing.
      await shipFeature(h, "demo", "squash", { staleLocalBase: true, pruneLocalRef: true });
      await writeShippedMeta(h.cloneA, "demo");
      // Local base lacks the squash; the tracking ref is gone.
      await expect(
        git(h.cloneA, ["merge-base", "--is-ancestor", "feat/demo", "main"]),
      ).rejects.toThrow();
      await expect(
        git(h.cloneA, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/feat/demo"]),
      ).rejects.toThrow();

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branchDeleted).toBe(true);
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
    } finally {
      await h.cleanup();
    }
  });

  it("relocates the primary off an in-place merged branch, then reaps it (the fault-(A) fix)", async () => {
    const h = await setupMultiClone();
    try {
      // Merge-commit ship, tracking ref pruned, branch left checked out in the
      // primary clone — the in-place WU post-merge state. The reap would be refused
      // ("branch used by worktree") without the relocation.
      await shipFeature(h, "demo", "merge-commit", { pruneLocalRef: true, endOn: "feat/demo" });
      await writeShippedMeta(h.cloneA, "demo");
      expect(await git(h.cloneA, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("feat/demo");

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branchDeleted).toBe(true);
      expect(result.worktreeRemoved).toBeNull(); // in-place: no distinct worktree removed
      expect(await git(h.cloneA, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("main");
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
      expect(result.notices.some((n) => /relocated the primary worktree/iu.test(n))).toBe(true);
    } finally {
      await h.cleanup();
    }
  });
});

describe("arc teardown --branch — recordless cheap branches over real git", () => {
  it("reaps a merged recordless chore branch when the tracking ref is pruned", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    try {
      await shipCheapBranch(h, branch);
      await expect(
        git(h.cloneA, ["merge-base", "--is-ancestor", branch, "main"]),
      ).rejects.toThrow();
      await expect(
        git(h.cloneA, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}`]),
      ).rejects.toThrow();

      const result = await runBranchTeardown(teardownCtx(h.cloneA), { branch, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.branch).toBe(branch);
      expect(result.branchDeleted).toBe(true);
      expect(await branchPresent(h.cloneA, branch)).toBe(false);
    } finally {
      await h.cleanup();
    }
  });

  it("keeps the host's branch when it has commits the landed local branch lacks", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    try {
      await shipCheapBranch(h, branch);
      await git(h.cloneA, ["push", "origin", branch]);
      await git(h.cloneB, ["fetch", "origin"]);
      await git(h.cloneB, ["checkout", "-b", branch, `origin/${branch}`]);
      await writeFile(join(h.cloneB, "newer.txt"), "only the host has this\n");
      await git(h.cloneB, ["add", "newer.txt"]);
      await git(h.cloneB, ["commit", "-m", "chore: newer"]);
      await git(h.cloneB, ["push", "origin", branch]);
      const newer = await git(h.cloneB, ["rev-parse", "HEAD"]);

      const result = await runBranchTeardown(teardownCtx(h.cloneA), { branch, base: "main" });

      expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
        notices: expect.arrayContaining([expect.stringMatching(/remote branch .*left intact.*could not confirm/iu)]) });
      expect(await git(h.origin, ["rev-parse", `refs/heads/${branch}`])).toBe(newer);
    } finally {
      await h.cleanup();
    }
  });

  it.each([false, true])("deletes the host's branch at the landed commit, a tag shares its name=%s", async (tagged) => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    try {
      await shipCheapBranch(h, branch);
      await git(h.cloneA, ["push", "origin", branch]);
      if (tagged) await git(h.cloneA, ["tag", branch, "main"]);
      expect(await runBranchTeardown(teardownCtx(h.cloneA), { branch, base: "main" }))
        .toMatchObject({ status: "torn-down", branch, branchDeleted: true, remoteBranchDeleted: true });
      expect(await branchPresent(h.cloneA, branch)).toBe(false);
      expect(await hostTip(h, branch)).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  it("keeps a pushed branch that has not landed, and settles that before it asks the host anything about it", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    try {
      await git(h.cloneA, ["checkout", "-b", branch]);
      await writeFile(join(h.cloneA, "unlanded.txt"), "unlanded\n");
      await git(h.cloneA, ["add", "unlanded.txt"]);
      await git(h.cloneA, ["commit", "-m", "chore: unlanded"]);
      await git(h.cloneA, ["push", "-u", "origin", branch]);
      await git(h.cloneA, ["checkout", "main"]);
      const ctx = teardownCtx(h.cloneA), asked: string[] = [], exec = ctx.exec;
      ctx.exec = (cmd, args, opts) => { if (args[0] === "ls-remote") asked.push(args.join(" ")); return exec(cmd, args, opts); };

      expect(await runBranchTeardown(ctx, { branch, base: "main" })).toMatchObject({ status: "torn-down",
        branchDeleted: false, remoteBranchDeleted: false, notices: [expect.stringMatching(/could not confirm.*left intact/iu)] });

      expect(asked).toEqual([]);
      expect(await branchPresent(h.cloneA, branch)).toBe(true);
      expect(await hostTip(h, branch)).toBe(await git(h.cloneA, ["rev-parse", branch]));
    } finally {
      await h.cleanup();
    }
  });

  it.each(["outside", "inside"] as const)("keeps both copies when the host's base was rewound and this clone's fetch settings leave it out, run from %s", async (from) => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    const parent = await makeTempRoot("arc-teardown-narrow-fetch-");
    const worktree = join(parent, "checkout");
    try {
      await shipCheapBranch(h, branch);
      await git(h.cloneA, ["push", "origin", branch]);
      const landed = await git(h.cloneA, ["rev-parse", "main"]), tip = await git(h.cloneA, ["rev-parse", branch]);
      // a plain fetch of main succeeds under this setting without moving origin/main
      await git(h.cloneA, ["config", "remote.origin.fetch", `+refs/heads/${branch}:refs/remotes/origin/${branch}`]);
      await git(h.origin, ["update-ref", "refs/heads/main", `${landed}~1`]);
      if (from === "inside") await addOwnedCheckout(h, worktree, branch);

      const result = await runBranchTeardown(teardownCtx(from === "inside" ? worktree : h.cloneA), { branch, base: "main" });

      if (from === "inside") expect(result).toMatchObject({ status: "rejected", reason: expect.stringMatching(/could not confirm.*landed in base/iu) });
      else expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, remoteBranchDeleted: false,
        notices: [expect.stringMatching(/could not confirm.*left intact/iu)] });
      expect(await git(h.cloneA, ["rev-parse", branch])).toBe(tip);
      expect(await hostTip(h, branch)).toBe(tip);
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it.each([
    { from: "outside", then: "nothing changes" },
    { from: "inside", then: "the host's base holds it again" },
    { from: "inside", then: "the host's base holds it again and the host has deleted the branch" },
  ] as const)("keeps the host's branch when the host's base is rewound during teardown, run from $from its checkout, until $then", async ({ from, then }) => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    const parent = await makeTempRoot("arc-teardown-rewound-base-");
    const worktree = join(parent, "checkout");
    try {
      await shipCheapBranch(h, branch);
      await git(h.cloneA, ["push", "origin", branch]);
      const landed = await git(h.cloneA, ["rev-parse", "main"]), tip = await git(h.cloneA, ["rev-parse", branch]);
      if (from === "inside") await addOwnedCheckout(h, worktree, branch);
      const ctx = teardownCtx(from === "inside" ? worktree : h.cloneA), exec = ctx.exec;
      ctx.exec = async (cmd, args, opts) => {
        const fetched = await exec(cmd, args, opts);
        if (args[0] === "fetch") await git(h.origin, ["update-ref", "refs/heads/main", `${landed}~1`]);
        return fetched;
      };

      expect(await runBranchTeardown(ctx, { branch, base: "main" }))
        .toMatchObject({ status: "torn-down", branchDeleted: from === "outside", remoteBranchDeleted: false,
          notices: expect.arrayContaining([expect.stringMatching(/left intact.*`main` that origin has now/iu)]) });
      expect(await hostTip(h, branch)).toBe(tip);

      if (from === "outside") return;
      // the branch waits with the checkout, so the same command finishes once the host's branch is settled either way
      expect(await branchPresent(h.cloneA, branch)).toBe(true);
      const hostKeepsBranch = then === "the host's base holds it again";
      await git(h.origin, ["update-ref", "refs/heads/main", landed]);
      if (!hostKeepsBranch) await git(h.origin, ["update-ref", "-d", `refs/heads/${branch}`]);
      expect(await runBranchTeardown(teardownCtx(h.cloneA), { branch, base: "main" }))
        .toMatchObject({ status: "torn-down", worktreeRemoved: expect.any(String), branchDeleted: true, remoteBranchDeleted: hostKeepsBranch });
      expect(await hostTip(h, branch)).toBeNull();
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it("gives the same reason from inside a branch's checkout as from outside when its newest commit has not landed", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    const parent = await makeTempRoot("arc-teardown-unlanded-inside-");
    const worktree = join(parent, "checkout");
    try {
      await shipCheapBranch(h, branch);
      await addOwnedCheckout(h, worktree, branch);
      await writeFile(join(worktree, "later.txt"), "later\n");
      await git(worktree, ["add", "later.txt"]);
      await git(worktree, ["commit", "-m", "chore: later"]);

      expect(await runBranchTeardown(teardownCtx(worktree), { branch, base: "main" }))
        .toMatchObject({ status: "rejected", reason: expect.stringMatching(/could not confirm.*landed in base.*retry/iu) });

      expect(await branchPresent(h.cloneA, branch)).toBe(true);
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it.each(["its own branch", "no branch"] as const)("keeps a branch's checkout when a commit is made on %s while its files are being saved", async (on) => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    const parent = await makeTempRoot("arc-teardown-commit-during-save-");
    const worktree = join(parent, "checkout");
    try {
      await shipCheapBranch(h, branch);
      await addOwnedCheckout(h, worktree, branch);
      const ctx = teardownCtx(h.cloneA);
      ctx.projectionRemovalSlots = { ...passingProjectionRemovalSlots, persist: async () => {
        if (on === "no branch") await git(worktree, ["switch", "-q", "--detach"]);
        await commitFile(worktree, "later.txt");
        return { kind: "persisted" };
      } };

      const refused = await runBranchTeardown(ctx, { branch, base: "main" });
      expect(refused).toMatchObject({ status: "rejected", reason: expect.stringMatching(/moved from commit.*retry/isu) });
      const later = await git(worktree, ["rev-parse", "HEAD"]);
      expect(await git(worktree, ["show", "HEAD:later.txt"])).toBe("later.txt");
      expect(await branchPresent(h.cloneA, branch)).toBe(true);

      if (refused.status === "rejected") await followPrintedSteps(worktree, refused.reason);
      expect(await runBranchTeardown(teardownCtx(h.cloneA), { branch, base: "main" }))
        .toMatchObject({ status: "torn-down", worktreeRemoved: expect.any(String), branchDeleted: on === "no branch" });
      expect(await git(h.cloneA, ["rev-parse", on === "no branch" ? "keep" : branch])).toBe(later);
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it("keeps a branch's leftover checkout when a commit is made while its files are being saved, then removes it after the printed steps", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    const parent = await makeTempRoot("arc-teardown-leftover-commit-");
    const worktree = join(parent, "checkout");
    try {
      await shipCheapBranch(h, branch);
      await addOwnedCheckout(h, worktree, branch);
      expect(await runBranchTeardown(teardownCtx(worktree), { branch, base: "main" }))
        .toMatchObject({ status: "torn-down", husk: { stamped: true, outcome: "created" } });
      const ctx = teardownCtx(h.cloneA);
      ctx.projectionRemovalSlots = { ...passingProjectionRemovalSlots, persist: async () => {
        await commitFile(worktree, "later.txt");
        return { kind: "persisted" };
      } };

      const refused = await runTeardownHuskSweep(ctx, { base: "main", confirmed: true });
      expect(refused).toMatchObject({ status: "swept", removed: [], left: [{ reason: expect.stringMatching(/moved from commit.*retry/isu), failed: true }] });
      expect(await git(worktree, ["show", "HEAD:later.txt"])).toBe("later.txt");

      if (refused.status === "swept") await followPrintedSteps(worktree, refused.left[0]?.reason ?? "");
      expect(await runTeardownHuskSweep(teardownCtx(h.cloneA), { base: "main", confirmed: true }))
        .toMatchObject({ status: "swept", removed: [expect.any(String)], left: [] });
      expect(await git(h.cloneA, ["show", "keep:later.txt"])).toBe("later.txt");
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it("keeps a branch's checkout when it is moved with a new commit and a link is left in its place", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    const parent = await makeTempRoot("arc-teardown-moved-checkout-");
    const worktree = join(parent, "checkout"), moved = join(parent, "moved");
    try {
      await shipCheapBranch(h, branch);
      await addOwnedCheckout(h, worktree, branch);
      const ctx = teardownCtx(h.cloneA);
      ctx.projectionRemovalSlots = { ...passingProjectionRemovalSlots, persist: async () => {
        await git(worktree, ["switch", "-q", "--detach"]);
        await commitFile(worktree, "later.txt");
        await git(h.cloneA, ["worktree", "move", worktree, moved]);
        await symlink(moved, worktree, "junction");
        return { kind: "persisted" };
      } };

      expect(await runBranchTeardown(ctx, { branch, base: "main" }))
        .toMatchObject({ status: "rejected", reason: expect.stringMatching(/no longer lists a checkout at.*git worktree list.*retry/su) });
      expect(await git(moved, ["show", "HEAD:later.txt"])).toBe("later.txt");
    } finally {
      await removeGitBackedDir(parent);
      await h.cleanup();
    }
  });

  it("says to delete the host's branch by hand when it moves during teardown, since a retry would find nothing", async () => {
    const h = await setupMultiClone();
    const branch = "chore/groom-demo";
    try {
      await shipCheapBranch(h, branch);
      await git(h.cloneA, ["push", "origin", branch]);
      const moved = await git(h.cloneA, ["rev-parse", "main"]);
      const ctx = teardownCtx(h.cloneA), exec = ctx.exec;
      ctx.exec = async (cmd, args, opts) => {
        if (args[0] === "push") await git(h.origin, ["update-ref", `refs/heads/${branch}`, moved]);
        return exec(cmd, args, opts);
      };

      const result = await runBranchTeardown(ctx, { branch, base: "main" });

      expect(result).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: false,
        notices: [expect.stringMatching(/left intact.*moved while teardown ran.*delete it by hand once its commits have landed/iu)] });
      expect(await hostTip(h, branch)).toBe(moved);
    } finally {
      await h.cleanup();
    }
  });

  it("refuses to tear down a marked recordless branch with staged changes", async () => {
    const h = await setupMultiClone();
    const branch = "chore/decompose-origin";
    const parent = await makeTempRoot("arc-decompose-candidate-teardown-");
    const worktree = join(parent, "candidate");
    try {
      await git(h.cloneA, ["worktree", "add", "-b", branch, worktree, "main"]);
      await ensureWorktreeMarkerIgnored(worktree, makeGitExec(worktree), nodeWorktreeMarkerIgnoreFs);
      await writeWorktreeOwnershipMarker(worktree, {
        createdByArc: true,
        createdFor: { kind: "branch", ref: branch },
        spawningIdentity: "clone-a",
      });
      await writeFile(join(worktree, "generated.txt"), "generated\n");
      await git(worktree, ["add", "generated.txt"]);

      const result = await runBranchTeardown(teardownCtx(h.cloneA), {
        branch,
        base: "main",
      });

      expect(result).toMatchObject({
        status: "rejected",
        reason: expect.stringMatching(/dirty worktree/iu),
      });
      expect(await branchPresent(h.cloneA, branch)).toBe(true);
      expect(await readFile(join(worktree, "generated.txt"), "utf8")).toBe("generated\n");
      expect(await git(worktree, ["diff", "--cached", "--name-only"])).toBe("generated.txt");
    } finally {
      await git(h.cloneA, ["worktree", "remove", "--force", worktree]).catch(() => undefined);
      await rm(parent, { recursive: true, force: true });
      await h.cleanup();
    }
  });

  it("preserves an unmerged recordless branch with a unique commit", async () => {
    const h = await setupMultiClone();
    const branch = "chore/decompose-origin";
    const parent = await makeTempRoot("arc-decompose-committed-candidate-");
    const worktree = join(parent, "candidate");
    try {
      await git(h.cloneA, ["worktree", "add", "-b", branch, worktree, "main"]);
      await ensureWorktreeMarkerIgnored(worktree, makeGitExec(worktree), nodeWorktreeMarkerIgnoreFs);
      await writeWorktreeOwnershipMarker(worktree, {
        createdByArc: true,
        createdFor: { kind: "branch", ref: branch },
        spawningIdentity: "clone-a",
      });
      await writeFile(join(worktree, "authored.txt"), "authored\n");
      await git(worktree, ["add", "authored.txt"]);
      await git(worktree, ["commit", "-m", "authored candidate"]);

      await runBranchTeardown(teardownCtx(h.cloneA), {
        branch,
        base: "main",
      });

      expect(await branchPresent(h.cloneA, branch)).toBe(true);
    } finally {
      await git(h.cloneA, ["worktree", "remove", "--force", worktree]).catch(() => undefined);
      await git(h.cloneA, ["branch", "-D", branch]).catch(() => undefined);
      await rm(parent, { recursive: true, force: true });
      await h.cleanup();
    }
  });
});

describe("arc teardown — worktree dispatch over real git", () => {
  it("leaves a marked self-teardown as a stamped branchless husk and reaps it from primary", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-husk-");
    try {
      await ignoreArcUserDir(h.cloneA);
      const wtPath = await prepareSelfTeardownWorktree(h, wtParent, { marked: true });
      const stampedHead = await git(wtPath, ["rev-parse", "HEAD"]);

      const created = await runTeardown(teardownCtx(wtPath), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(created.status).toBe("torn-down");
      if (created.status !== "torn-down") return;
      expect(created.husk).toMatchObject({
        worktreePath: wtPath,
        stamped: true,
        outcome: "created",
      });
      expect(created.branchDeleted).toBe(true);
      expect(created.worktreeRemoved).toBeNull();
      expect(await git(wtPath, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
      expect(await git(wtPath, ["rev-parse", "HEAD"])).toBe(stampedHead);
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
      const marker = await readWorktreeMarker(wtPath);
      expect(marker.kind).toBe("present");
      if (marker.kind === "present") {
        expect(marker.marker.husk).toMatchObject({
          sha: stampedHead,
          subject: { kind: "work-unit", name: "demo" },
          branch: "feat/demo",
        });
      }

      const replay = await runTeardown(teardownCtx(wtPath), { subject: { kind: "slug", slug: "demo" }, base: "main" });
      expect(replay.status).toBe("torn-down");
      if (replay.status !== "torn-down") return;
      expect(replay.husk?.outcome).toBe("already-husked");
      expect(replay.worktreeRemoved).toBeNull();

      const linkedUserDir = join(wtPath, ".arc", "user", "andrew");
      const primaryUserDir = join(h.cloneA, ".arc", "user", "andrew");
      await mkdir(linkedUserDir, { recursive: true });
      await writeFile(join(linkedUserDir, "FUTURE.md"), "written after husking\n");

      const removed = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });
      expect(removed.status).toBe("torn-down");
      if (removed.status !== "torn-down") return;
      expect(basename(removed.worktreeRemoved ?? "")).toBe("wt");
      expect(await readFile(join(primaryUserDir, "FUTURE.md"), "utf8")).toBe("written after husking\n");
      expect(await git(h.cloneA, ["worktree", "list"])).not.toContain(toForwardSlash(wtPath));
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("leaves markerless self-teardown live without minting cleanup provenance", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-husk-");
    try {
      const wtPath = await prepareSelfTeardownWorktree(h, wtParent, { marked: false });

      const result = await runTeardown(teardownCtx(wtPath), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(result.husk).toMatchObject({ stamped: false, outcome: "created" });
      expect(result.branchDeleted).toBe(true);
      expect(result.worktreeRemoved).toBeNull();
      expect(await git(wtPath, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
      expect((await readWorktreeMarker(wtPath)).kind).toBe("absent");
      expect(await git(h.cloneA, ["worktree", "list"])).toContain(toForwardSlash(wtPath));
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("retries a surviving local ref from inside the husk without removing its cwd", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-husk-");
    try {
      const wtPath = await prepareSelfTeardownWorktree(h, wtParent, { marked: true });
      const realExec = makeGitExec(wtPath);
      let refuseDelete = true;
      const failingExec: GitExec = async (cmd, args, opts) => {
        if (refuseDelete && args[0] === "update-ref" && args[1] === "-d") {
          refuseDelete = false;
          throw new Error("simulated ref lock");
        }
        return realExec(cmd, args, opts);
      };

      const first = await runTeardown(
        {
          cwd: wtPath,
          exec: failingExec,
          indexFs,
          chdir: () => {},
          readBlob: (ref, path) => readGitBlobBytes(wtPath, ref, path),
        },
        { subject: { kind: "slug", slug: "demo" }, base: "main" },
      );
      expect(first.status).toBe("torn-down");
      if (first.status !== "torn-down") return;
      expect(first.branchDeleted).toBe(false);
      expect(first.notices.some((notice) => /compare-and-delete/iu.test(notice))).toBe(true);
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(true);

      const replay = await runTeardown(teardownCtx(wtPath), { subject: { kind: "slug", slug: "demo" }, base: "main" });
      expect(replay.status).toBe("torn-down");
      if (replay.status !== "torn-down") return;
      expect(replay.husk?.outcome).toBe("already-husked");
      expect(replay.branchDeleted).toBe(true);
      expect(replay.worktreeRemoved).toBeNull();
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
      expect(await git(wtPath, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("refuses dirty and moved stamped husks from primary, then prunes a manually deleted husk", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-husk-");
    try {
      const wtPath = await prepareSelfTeardownWorktree(h, wtParent, { marked: true });
      const created = await runTeardown(teardownCtx(wtPath), { subject: { kind: "slug", slug: "demo" }, base: "main" });
      expect(created.status).toBe("torn-down");

      await writeFile(join(wtPath, "dirty.txt"), "dirty\n");
      const dirty = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });
      expect(dirty).toMatchObject({ status: "rejected" });
      if (dirty.status === "rejected") expect(dirty.reason).toMatch(/uncommitted/iu);
      await rm(join(wtPath, "dirty.txt"));

      await git(wtPath, ["switch", "--detach", "main"]);
      const moved = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });
      expect(moved).toMatchObject({ status: "rejected" });
      if (moved.status === "rejected") expect(moved.reason).toMatch(/head-moved/iu);
      expect(await git(h.cloneA, ["worktree", "list"])).toContain(toForwardSlash(wtPath));

      await removeGitBackedDir(wtPath);
      await git(h.cloneA, ["worktree", "prune"]);
      expect(await git(h.cloneA, ["worktree", "list"])).not.toContain(toForwardSlash(wtPath));
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("removes a linked worktree, then reaps its branch", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-wt-");
    try {
      // Ship the branch, then spawn a linked worktree checked out on it.
      await shipFeature(h, "demo", "merge-commit");
      await writeShippedMeta(h.cloneA, "demo");
      const wtPath = join(wtParent, "wt");
      await git(h.cloneA, ["worktree", "add", wtPath, "feat/demo"]);

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      // The roster reports the realpath (macOS symlinks /var → /private/var), so
      // match on the unique leaf rather than the pre-realpath form.
      expect(result.worktreeRemoved).not.toBeNull();
      expect(basename(result.worktreeRemoved ?? "")).toBe("wt");
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(false);
      const worktrees = await git(h.cloneA, ["worktree", "list"]);
      expect(worktrees).not.toContain(toForwardSlash(result.worktreeRemoved!));
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("refuses to tear down a dirty linked worktree", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-wt-");
    try {
      await shipFeature(h, "demo", "merge-commit");
      await writeShippedMeta(h.cloneA, "demo");
      const wtPath = join(wtParent, "wt");
      await git(h.cloneA, ["worktree", "add", wtPath, "feat/demo"]);
      await writeFile(join(wtPath, "uncommitted.txt"), "dirty\n");

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("rejected");
      if (result.status !== "rejected") return;
      expect(result.reason).toMatch(/dirty worktree/i);
      // Nothing reaped: the branch and worktree survive the refusal.
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(true);
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("reconciles ignored linked identity-global entries before removing a clean worktree", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-wt-");
    try {
      await ignoreArcUserDir(h.cloneA);
      await shipFeature(h, "demo", "merge-commit");
      await writeShippedMeta(h.cloneA, "demo");
      const wtPath = join(wtParent, "wt");
      await git(h.cloneA, ["worktree", "add", wtPath, "feat/demo"]);

      const primaryUserDir = join(h.cloneA, ".arc", "user", "clone-a");
      const linkedUserDir = join(wtPath, ".arc", "user", "clone-a");
      await mkdir(primaryUserDir, { recursive: true });
      await mkdir(linkedUserDir, { recursive: true });
      await writeFile(
        join(primaryUserDir, "USER-INBOX.md"),
        "# User Inbox\n\n## Errand\n\n## Work Unit\n",
      );
      await writeFile(
        join(linkedUserDir, "USER-INBOX.md"),
        [
          "# User Inbox",
          "",
          "## Errand",
          "",
          "### `[ ]` **save linked capture**",
          "",
          "- _Created:_ `2026-07-05`",
          "",
          "## Work Unit",
          "",
        ].join("\n"),
      );
      expect(await git(wtPath, ["status", "--porcelain"])).toBe("");

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("torn-down");
      if (result.status !== "torn-down") return;
      expect(basename(result.worktreeRemoved ?? "")).toBe("wt");
      expect(await readFile(join(primaryUserDir, "USER-INBOX.md"), "utf-8")).toContain("save linked capture");
      const worktrees = await git(h.cloneA, ["worktree", "list"]);
      expect(worktrees).not.toContain(toForwardSlash(result.worktreeRemoved!));
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });

  it("refuses to remove a clean linked worktree with an unreconciled unknown identity-global file", async () => {
    const h = await setupMultiClone();
    const wtParent = await makeTempRoot("arc-teardown-wt-");
    try {
      await ignoreArcUserDir(h.cloneA);
      await shipFeature(h, "demo", "merge-commit");
      await writeShippedMeta(h.cloneA, "demo");
      const wtPath = join(wtParent, "wt");
      await git(h.cloneA, ["worktree", "add", wtPath, "feat/demo"]);

      const primaryUserDir = join(h.cloneA, ".arc", "user", "clone-a");
      const linkedUserDir = join(wtPath, ".arc", "user", "clone-a");
      await mkdir(primaryUserDir, { recursive: true });
      await mkdir(linkedUserDir, { recursive: true });
      await writeFile(join(primaryUserDir, "FUTURE.md"), "primary\n");
      await writeFile(join(linkedUserDir, "FUTURE.md"), "linked\n");
      expect(await git(wtPath, ["status", "--porcelain"])).toBe("");

      const result = await runTeardown(teardownCtx(h.cloneA), { subject: { kind: "slug", slug: "demo" }, base: "main" });

      expect(result.status).toBe("rejected");
      if (result.status !== "rejected") return;
      expect(result.reason).toMatch(/identity-global user surface/i);
      expect(await readFile(join(primaryUserDir, "FUTURE.md"), "utf-8")).toBe("primary\n");
      const worktrees = await git(h.cloneA, ["worktree", "list"]);
      expect(worktrees).toContain(toForwardSlash(wtPath));
      expect(await branchPresent(h.cloneA, "feat/demo")).toBe(true);
    } finally {
      await removeGitBackedDir(wtParent);
      await h.cleanup();
    }
  });
});
