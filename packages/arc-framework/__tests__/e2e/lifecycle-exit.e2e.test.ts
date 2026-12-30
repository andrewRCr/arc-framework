/**
 * E2E for the work-unit exit choreography through the built CLI — `arc abandon`
 * and `arc teardown`, in real Git
 * repos across the **in-place** and **linked** worktree models.
 *
 * This is the coverage the unit/integration tiers structurally could not give: the
 * earlier tests drove the verb *cores* with hand-fed cross-worktree inputs the CLI
 * never generates (origin committed to `main` + a separate clean worktree), so the
 * self-teardown configuration the CLI actually produces was never exercised and a
 * teardown-ordering defect shipped uncaught. These tests drive the verbs through the
 * CLI seam and assert on-disk outcomes — never on core call-args.
 *
 * The exit contract under test: `abandon@{Planning,Active}` retires (removes or relocates) the origin's artifacts in-verb
 * but defers its branch + worktree teardown out-of-band to a post-action
 * `arc teardown <slug>`. Teardown of unshipped work covers dirty-tree refusal,
 * self-husk preservation, in-place primary-switch, and authorized exact-ref cleanup.
 * Historical planning relocations also exercise receipt-free teardown and husk replay.
 */

import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { promisify } from "node:util";

import { describe, it, expect, beforeEach, afterEach } from "vitest";

import { writeWorktreeOwnershipMarker } from "../../src/lib/git/worktree-marker.js";
import {
  runArc,
  createTempRepo,
  cleanupTempDir,
  removeGitBackedDir,
} from "./helpers.js";
import { seedParkedWorkUnit } from "../helpers/parked-work-unit.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { seededWorkUnitSubject, seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { timeLimit } from "../helpers/time-limit.js";

const execFileAsync = promisify(execFile);

/** Run a git command in `cwd`, returning trimmed stdout. */
async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout.trim();
}

/** Stage everything and commit, bypassing hooks (scaffolding, not a hook test). */
async function commitFixtureBypassingHooks(cwd: string, message: string): Promise<void> {
  await git(cwd, ["add", "-A"]);
  await git(cwd, ["-c", "core.hooksPath=/dev/null", "commit", "-m", message]);
}

/** Whether a path exists on disk. */
async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Whether a local branch ref exists in `cwd`'s repo. */
async function branchExists(cwd: string, branch: string): Promise<boolean> {
  const out = await git(cwd, ["branch", "--list", branch]);
  return out !== "";
}

/** A minimal but schema-valid `meta-<slug>.md` for a started (`Planning`) WU. */
function startedMeta(slug: string): string {
  return (
    `# Metadata: ${slug}\n\n` +
    `| **State** | **Owner** | **Branch** | **Class** | **Priority** |\n` +
    `| --------- | --------- | ----------- | --------- | ------------ |\n` +
    `| \`Planning\` | \`test-user\` | \`plan/${slug}\` | \`Novel\` | \`P1\` |\n\n` +
    `- **Cohort:** [none]\n` +
    `- **Depends On:** [none]\n\n` +
    `- **Origin:** [internal]\n` +
    `- **Design:** \`draft-${slug}.md\`\n\n---\n`
  );
}

/** A minimal active WU with a branch that outlives the checkout. */
function activeMeta(slug: string): string {
  return startedMeta(slug)
    .replace("`Planning`", "`Active`")
    .replace(`\`plan/${slug}\``, `\`feat/${slug}\``);
}

/** Scaffold the preserved branch and worktree for an Active unit. */
async function scaffoldActiveWu(repo: string, slug: string): Promise<{ worktree: string; branch: string }> {
  const branch = `feat/${slug}`;
  const dir = join(repo, ".arc", "active");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `meta-${slug}.md`), activeMeta(slug));
  await writeFile(join(dir, `draft-${slug}.md`), `# Draft: ${slug}\n\n- **Purpose:** active work\n\n---\n`);
  await commitFixtureBypassingHooks(repo, `scaffold active ${slug}`);

  await git(repo, ["branch", branch]);
  const worktree = join(dirname(repo), `${basename(repo)}-${slug}-active`);
  await git(repo, ["worktree", "add", worktree, branch]);
  await writeFile(
    join(worktree, ".arc", "active", `draft-${slug}.md`),
    `# Draft: ${slug}\n\n- **Purpose:** preserved active work\n\n---\n`,
  );
  await commitFixtureBypassingHooks(worktree, `advance ${branch}`);

  await rm(join(repo, ".arc", "active", `meta-${slug}.md`));
  await rm(join(repo, ".arc", "active", `draft-${slug}.md`));
  await commitFixtureBypassingHooks(repo, `remove active ${slug} projection from base`);
  return { worktree, branch };
}

/**
 * Scaffold a started (`Planning`) WU on disk in `active/` plus its real
 * `plan/<slug>` branch carrying an unmerged commit. Returns once the origin
 * commit on `main` and the plan branch both exist.
 *
 * `model`:
 * - `in-place` — the primary worktree is left checked out on `plan/<slug>`.
 * - `linked`   — the primary stays on `main`; `plan/<slug>` lives in a linked
 *   worktree whose path is returned.
 */
async function scaffoldStartedWu(
  repo: string,
  slug: string,
  model: "in-place" | "linked",
): Promise<{ worktree?: string }> {
  const dir = join(repo, ".arc", "active");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `meta-${slug}.md`), startedMeta(slug));
  await writeFile(join(dir, `draft-${slug}.md`), `# Draft: ${slug}\n\n- **Purpose:** —\n\n---\n`);
  await commitFixtureBypassingHooks(repo, `scaffold origin ${slug}`);

  // Cut the plan branch and give it an unmerged commit (not reachable from main).
  if (model === "in-place") {
    await git(repo, ["checkout", "-b", `plan/${slug}`]);
    await writeFile(join(repo, ".arc", "active", `draft-${slug}.md`), `# Draft: ${slug}\n\n- **Purpose:** drafting\n\n---\n`);
    await commitFixtureBypassingHooks(repo, `wip on plan/${slug}`);
    return {};
  }
  // linked: create the branch with an unmerged commit in a linked worktree.
  await git(repo, ["branch", `plan/${slug}`]);
  const worktree = join(dirname(repo), `${basename(repo)}-${slug}`);
  await git(repo, ["worktree", "add", worktree, `plan/${slug}`]);
  await writeFile(join(worktree, ".arc", "active", `draft-${slug}.md`), `# Draft: ${slug}\n\n- **Purpose:** drafting\n\n---\n`);
  await commitFixtureBypassingHooks(worktree, `wip on plan/${slug}`);
  return { worktree };
}

/** Commit the exact relocation of a planning branch's artifact group. */
async function commitPlanningRelocation(worktree: string, slug: string): Promise<string> {
  const planned = `.arc/backlog/planned/${slug}`;
  await mkdir(join(worktree, planned), { recursive: true });
  await git(worktree, ["mv", `.arc/active/meta-${slug}.md`, `${planned}/meta-${slug}.md`]);
  await git(worktree, ["mv", `.arc/active/draft-${slug}.md`, `${planned}/draft-${slug}.md`]);
  await commitFixtureBypassingHooks(worktree, `relocate planning artifacts for ${slug}`);
  return git(worktree, ["rev-parse", "HEAD"]);
}

// The in-repo store stages artifact changes on the work unit's branch. Teardown
// reads its authority from Git history. The ref-store cases below exercise retirement
// and cleanup through a single command.
describe("lifecycle exit choreography (CLI seam)", () => {
  useInRepoStoreForEach();
  let repo: string;
  const worktrees: string[] = [];
  const externalDirs: string[] = [];

  beforeEach(async () => {
    repo = await createTempRepo("arc-exit-");
    worktrees.length = 0;
    externalDirs.length = 0;
    const init = await runArc(
      ["init", "--yes", "--name", "test-project", "--pm-mode", "arc-in-git", "--tools", "codex"],
      repo,
    );
    expect(init.exitCode).toBe(0);
    // Seed the tracked ROADMAP used by the in-repo lifecycle.
    await mkdir(join(repo, ".arc", "backlog"), { recursive: true });
    await writeFile(join(repo, ".arc", "backlog", "ROADMAP.md"), "# Roadmap\n");
    await commitFixtureBypassingHooks(repo, "arc init");
    const origin = await mkdtemp(join(tmpdir(), "arc-exit-origin-"));
    externalDirs.push(origin);
    await git(origin, ["init", "--bare", "--initial-branch=main"]);
    await git(repo, ["remote", "add", "origin", origin]);
    await git(repo, ["push", "-u", "origin", "main"]);
  });

  afterEach(async () => {
    const errors: unknown[] = [];
    for (const wt of worktrees) {
      await git(repo, ["worktree", "remove", "--force", wt]).catch(() => undefined);
      try {
        await removeGitBackedDir(wt);
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      await cleanupTempDir(repo);
    } catch (error) {
      errors.push(error);
    }
    for (const path of externalDirs.reverse()) {
      try {
        await removeGitBackedDir(path);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(errors, "Lifecycle-exit fixture cleanup failed.");
    }
  });

  // Historical planning relocations remain valid teardown evidence.
  it("full-protection planning relocation round-trips to a stamped planning husk", async () => {
    const configPath = join(repo, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf8");
    await writeFile(configPath, config.replace("branch.protection: partial", "branch.protection: full"));
    await commitFixtureBypassingHooks(repo, "set full branch protection");
    const { worktree } = await scaffoldStartedWu(repo, "solo", "linked");
    if (worktree !== undefined) worktrees.push(worktree);
    await writeWorktreeOwnershipMarker(worktree!, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "solo" },
      spawningIdentity: "test-user",
    });
    await commitPlanningRelocation(worktree!, "solo");
    await git(repo, ["merge", "--no-ff", "plan/solo", "-m", "land parked solo"]);
    await git(repo, ["push", "origin", "main"]);

    const teardown = await runArc(["teardown", "solo"], worktree!);

    expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(0);
    expect(await branchExists(repo, "plan/solo")).toBe(false);
    expect(await git(worktree!, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");

    const replay = await runArc(["teardown", "solo", "--husk", worktree!], worktree!);
    expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);

    const plannedMeta = join(repo, ".arc/backlog/planned/solo/meta-solo.md");
    await writeFile(plannedMeta, `${await readFile(plannedMeta, "utf8")}\n`);
    await commitFixtureBypassingHooks(repo, "change parked bytes");
    await git(repo, ["push", "origin", "main"]);

    const changedReplay = await runArc(["teardown", "solo", "--husk", worktree!], worktree!);
    expect(changedReplay.exitCode, changedReplay.stdout + changedReplay.stderr).toBe(1);
    expect(changedReplay.stdout + changedReplay.stderr).toMatch(/retirement evidence mismatch/iu);
    expect(await pathExists(worktree!)).toBe(true);
  }, timeLimit("derived65685ms"));

  it("partial-protection planning relocation preserves receipt-free teardown authority", async () => {
    const origin = `${repo}-origin.git`;
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", origin]);
    await git(repo, ["remote", "set-url", "origin", origin]);
    await git(repo, ["push", "-u", "origin", "main"]);
    try {
      const { worktree } = await scaffoldStartedWu(repo, "solo", "linked");
      expect(worktree).toBeDefined();
      worktrees.push(worktree!);

      // The base receives the exact planned tree without merging the planning branch.
      await git(repo, ["rm", ".arc/active/meta-solo.md", ".arc/active/draft-solo.md"]);
      await commitFixtureBypassingHooks(repo, "remove in-flight solo from base");
      const transition = await commitPlanningRelocation(worktree!, "solo");
      await writeWorktreeOwnershipMarker(worktree!, {
        createdByArc: true,
        createdFor: { kind: "work-unit", name: "solo" },
        spawningIdentity: "test-user",
      });
      await git(repo, ["restore", "--source", transition, "--staged", "--worktree", "--", ".arc/backlog/planned/solo"]);
      await commitFixtureBypassingHooks(repo, "land planning relocation locally");

      const teardown = await runArc(["teardown", "solo"], worktree!);

      expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(0);
      expect(await branchExists(repo, "plan/solo")).toBe(false);
    } finally {
      await removeGitBackedDir(origin);
    }
  }, timeLimit("derived65685ms"));

  // -------------------------------------------------------------------------
  // arc abandon (CLI) — remove artifacts in-verb, defer teardown out-of-band
  // -------------------------------------------------------------------------

  it("fails closed when historical abandon evidence does not bind the retiring branch", async () => {
    const { worktree, branch } = await scaffoldActiveWu(repo, "mono");
    worktrees.push(worktree);
    await writeWorktreeOwnershipMarker(worktree, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "mono" },
      spawningIdentity: "test-user",
    });

    await seedParkedWorkUnit({ repo, slug: "mono", worktree, reason: "superseded" });
    expect(await pathExists(worktree)).toBe(false);
    expect(await branchExists(repo, branch)).toBe(true);
    expect(await pathExists(join(repo, ".arc/backlog/planned/mono/meta-mono.md"))).toBe(true);

    const sessionNotes = join(repo, ".arc", "user", "test-user", "mono", "SESSION-NOTES.md");
    await mkdir(dirname(sessionNotes), { recursive: true });
    await writeFile(sessionNotes, "# Session Notes\n");

    const abandon = await runArc(["abandon", "mono", "--yes"], repo);
    expect(abandon.exitCode, abandon.stdout + abandon.stderr).toBe(0);
    expect(await branchExists(repo, branch)).toBe(true);
    expect(await pathExists(join(repo, ".arc/backlog/planned/mono/meta-mono.md"))).toBe(false);
    expect(abandon.stdout + abandon.stderr).toMatch(/`arc teardown mono`/);

    await commitFixtureBypassingHooks(repo, "abandon parked mono");
    const teardown = await runArc(["teardown", "mono"], repo);

    expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(1);
    expect(teardown.stdout + teardown.stderr).toMatch(/retirement evidence is missing/iu);
    expect(await branchExists(repo, branch)).toBe(true);
    expect(await pathExists(sessionNotes)).toBe(true);
  }, timeLimit("derived65685ms"));

  it.each(["commit", "discard"] as const)("abandon names staged paths and retries after %s repair", async (repair) => {
    await scaffoldStartedWu(repo, "mono", "in-place");
    const paths = ["staged one.txt", "staged-two.txt"];
    for (const path of paths) await writeFile(join(repo, path), "unrelated change\n");
    await git(repo, ["add", "--", ...paths]);
    const head = await git(repo, ["rev-parse", "HEAD"]);
    const index = await git(repo, ["write-tree"]);
    const metaPath = join(repo, ".arc/active/meta-mono.md");
    const draftPath = join(repo, ".arc/active/draft-mono.md");
    const meta = await readFile(metaPath, "utf8");
    const draft = await readFile(draftPath, "utf8");
    const args = ["abandon", "mono", "--yes"];

    const refused = await runArc(args, repo);
    const output = refused.stdout + refused.stderr;
    expect(refused.exitCode, output).toBe(1);
    for (const path of paths) expect(output).toContain(JSON.stringify(path));
    expect(output).toMatch(/commit.*or clear.*index.*retry/iu);
    expect(await git(repo, ["rev-parse", "HEAD"])).toBe(head);
    expect(await git(repo, ["write-tree"])).toBe(index);
    expect(await readFile(metaPath, "utf8")).toBe(meta);
    expect(await readFile(draftPath, "utf8")).toBe(draft);
    expect(await pathExists(join(repo, ".arc/system/.internal/transitions/mono.json"))).toBe(false);

    if (repair === "commit") await commitFixtureBypassingHooks(repo, "commit unrelated staged changes");
    else {
      await git(repo, ["restore", "--staged", "--", ...paths]);
      await Promise.all(paths.map((path) => rm(join(repo, path))));
    }
    const retried = await runArc(args, repo);
    expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
    expect(await pathExists(metaPath)).toBe(false);
    expect(await pathExists(draftPath)).toBe(false);
    for (const path of paths) {
      if (repair === "commit") expect(await readFile(join(repo, path), "utf8")).toBe("unrelated change\n");
      else expect(await pathExists(join(repo, path))).toBe(false);
    }
  }, timeLimit("derived65685ms"));

  it("arc abandon refuses a started work unit outside its recorded source branch", async () => {
    const { worktree } = await scaffoldStartedWu(repo, "mono", "linked");
    expect(worktree).toBeDefined();
    if (worktree !== undefined) worktrees.push(worktree);

    const result = await runArc(["abandon", "mono", "--yes"], repo);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/must run from the source branch/);
    expect(await pathExists(join(repo, ".arc/active/meta-mono.md"))).toBe(true);
    expect(await pathExists(join(worktree!, ".arc/active/meta-mono.md"))).toBe(true);
  });

  it("arc abandon removes the started WU's artifacts but defers branch + worktree teardown", async () => {
    const { worktree } = await scaffoldStartedWu(repo, "mono", "linked");
    expect(worktree).toBeDefined();
    if (worktree !== undefined) worktrees.push(worktree);

    const result = await runArc(["abandon", "mono", "--yes"], worktree!);

    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    // Artifacts and lean transition history are staged together on the retiring
    // branch; the branch + worktree linger for the post-action reap.
    expect(await pathExists(join(worktree!, ".arc/active/meta-mono.md"))).toBe(false);
    const staged = await git(worktree!, ["diff", "--cached", "--name-only"]);
    expect(staged).toContain(".arc/active/meta-mono.md");
    expect(staged).toContain(".arc/system/.internal/transitions/mono.json");
    expect(staged).not.toContain("retirement-receipts");
    expect(await branchExists(repo, "plan/mono")).toBe(true);
    expect(await pathExists(worktree!)).toBe(true);
    expect(result.stdout + result.stderr).toMatch(/`arc teardown mono`/);
  });

  it("arc abandon → commit → ordinary teardown closes its workspace and leaves a stamped linked husk", async () => {
    const { worktree } = await scaffoldStartedWu(repo, "mono", "linked");
    if (worktree !== undefined) worktrees.push(worktree);
    const sessionNotes = join(worktree!, ".arc", "user", "test-user", "mono", "SESSION-NOTES.md");
    await mkdir(dirname(sessionNotes), { recursive: true });
    await writeFile(sessionNotes, "# Session Notes\n");
    await writeWorktreeOwnershipMarker(worktree!, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "mono" },
      spawningIdentity: "test-user",
    });

    const abandon = await runArc(["abandon", "mono", "--yes"], worktree!);
    expect(abandon.exitCode, abandon.stdout + abandon.stderr).toBe(0);
    expect(await pathExists(sessionNotes)).toBe(true);
    // The removal is staged-but-uncommitted (a dirty tree); commit it so the
    // post-action teardown reaps from a clean worktree, per the ceremony.
    await commitFixtureBypassingHooks(worktree!, "abandon mono");

    const teardown = await runArc(["teardown", "mono"], worktree!);

    expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(0);
    expect(await branchExists(repo, "plan/mono")).toBe(false);
    expect(await pathExists(worktree!)).toBe(true);
    expect(await git(worktree!, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
    expect(await pathExists(sessionNotes)).toBe(false);

    const replay = await runArc(["teardown", "mono", "--husk", worktree!], worktree!);
    expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
    expect(await pathExists(worktree!)).toBe(true);
  });

  it("arc abandon → commit → teardown preserves a retained primary projection", async () => {
    await scaffoldStartedWu(repo, "mono", "in-place");

    const abandon = await runArc(["abandon", "mono", "--yes"], repo);
    expect(abandon.exitCode, abandon.stdout + abandon.stderr).toBe(0);
    await commitFixtureBypassingHooks(repo, "abandon mono");

    const teardown = await runArc(["teardown", "mono"], repo);

    expect(teardown.exitCode).toBe(0);
    // The base projection still declares the retiring branch, so exact authority
    // leaves both that ref and its registered primary projection intact for retry.
    expect(await pathExists(repo)).toBe(true);
    expect(await git(repo, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("plan/mono");
    expect(await branchExists(repo, "plan/mono")).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Teardown of unshipped work
  // -------------------------------------------------------------------------

  it("refuses primary-side linked cleanup from unrelated historical deletion", async () => {
    const { worktree } = await scaffoldStartedWu(repo, "mono", "linked");
    if (worktree !== undefined) worktrees.push(worktree);
    // Retire the origin (remove its active/ meta) so it is un-shipped, then reap.
    await rm(join(repo, ".arc/active/meta-mono.md"));
    await rm(join(repo, ".arc/active/draft-mono.md"));
    await commitFixtureBypassingHooks(repo, "retire origin mono");
    await writeWorktreeOwnershipMarker(worktree!, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "mono" },
      spawningIdentity: "test-user",
    });

    const result = await runArc(["teardown", "mono"], repo);

    expect(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/retirement evidence is missing/iu);
    expect(await branchExists(repo, "plan/mono")).toBe(true);
  });

  it("deletes a remote source ref that is a strict ancestor of the committed transition", async () => {
    await scaffoldStartedWu(repo, "mono", "in-place");
    await git(repo, ["push", "-u", "origin", "plan/mono"]);
    const remoteSourceHead = await git(repo, ["rev-parse", "refs/remotes/origin/plan/mono"]);
    // Primary is checked out on plan/mono; retire the origin there.
    await rm(join(repo, ".arc/active/meta-mono.md"));
    await rm(join(repo, ".arc/active/draft-mono.md"));
    await commitFixtureBypassingHooks(repo, "retire origin mono");
    await expect(git(repo, ["merge-base", "--is-ancestor", remoteSourceHead, "plan/mono"]))
      .resolves.toBe("");

    const baseWorktree = join(dirname(repo), `${basename(repo)}-mono-base-retirement`);
    await git(repo, ["worktree", "add", baseWorktree, "main"]);
    await rm(join(baseWorktree, ".arc/active/meta-mono.md"));
    await rm(join(baseWorktree, ".arc/active/draft-mono.md"));
    await commitFixtureBypassingHooks(baseWorktree, "retire base projection mono");
    await git(repo, ["worktree", "remove", baseWorktree]);

    const result = await runArc(["teardown", "mono"], repo);

    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    expect(await pathExists(repo)).toBe(true);
    expect(await branchExists(repo, "plan/mono")).toBe(false);
    await expect(git(repo, ["ls-remote", "--exit-code", "--heads", "origin", "refs/heads/plan/mono"]))
      .rejects.toThrow();
  });

  it("refuses linked self-teardown from unrelated historical deletion", async () => {
    const { worktree } = await scaffoldStartedWu(repo, "mono", "linked");
    if (worktree !== undefined) worktrees.push(worktree);
    await rm(join(repo, ".arc/active/meta-mono.md"));
    await rm(join(repo, ".arc/active/draft-mono.md"));
    await commitFixtureBypassingHooks(repo, "retire origin mono");
    await writeWorktreeOwnershipMarker(worktree!, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "mono" },
      spawningIdentity: "test-user",
    });

    // Invoke from *inside* the worktree being torn down — the locus-hop must let the
    // process complete despite its cwd disappearing.
    const result = await runArc(["teardown", "mono"], worktree!);

    expect(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/retirement evidence is missing/iu);
    expect(await branchExists(repo, "plan/mono")).toBe(true);
    expect(await pathExists(worktree!)).toBe(true);
  });

  it("refuses to tear down a dirty worktree", async () => {
    const { worktree } = await scaffoldStartedWu(repo, "mono", "linked");
    if (worktree !== undefined) worktrees.push(worktree);
    await writeWorktreeOwnershipMarker(worktree!, {
      createdByArc: true,
      createdFor: { kind: "work-unit", name: "mono" },
      spawningIdentity: "test-user",
    });
    const abandon = await runArc(["abandon", "mono", "--yes"], worktree!);
    expect(abandon.exitCode, abandon.stdout + abandon.stderr).toBe(0);
    await commitFixtureBypassingHooks(worktree!, "abandon mono");
    // Leave uncommitted work in the linked worktree.
    await writeFile(join(worktree!, "dirty.txt"), "uncommitted\n");

    const result = await runArc(["teardown", "mono"], repo);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/dirty worktree|uncommitted/i);
    // Nothing reaped — the refusal is before any mutation.
    expect(await branchExists(repo, "plan/mono")).toBe(true);
    expect(await pathExists(worktree!)).toBe(true);
  });
});

describe("lifecycle exit on the store (CLI seam)", () => {
  let repo: string;
  let checkouts: string;

  beforeEach(async ({ onTestFinished }) => {
    const root = await createTempRepo("arc-exit-store-");
    repo = root;
    onTestFinished(async () => {
      await git(root, ["worktree", "prune"]).catch(() => undefined);
      await cleanupTempDir(root);
    });
    const init = await runArc(["init", "--yes", "--name", "test-project"], repo);
    expect(init.exitCode, init.stdout + init.stderr).toBe(0);
    await commitFixtureBypassingHooks(repo, "arc init");
    const origin = await mkdtemp(join(tmpdir(), "arc-exit-store-origin-"));
    onTestFinished(() => removeGitBackedDir(origin));
    const checkoutRoot = await mkdtemp(join(tmpdir(), "arc-exit-store-wt-"));
    checkouts = checkoutRoot;
    onTestFinished(() => removeGitBackedDir(checkoutRoot));
    await git(origin, ["init", "--bare", "--initial-branch=main"]);
    await git(repo, ["remote", "add", "origin", origin]);
    await git(repo, ["push", "-u", "origin", "main"]);
    const designated = await runArc(["store", "remote", "origin", "push"], repo);
    expect(designated.exitCode, designated.stdout + designated.stderr).toBe(0);
  });

  /** An Active work unit held in the store, its created branch carrying unlanded work in the linked checkout ARC
   * spawned for it, projected there as spawning leaves it, and published to origin. */
  async function startedInLinkedCheckout(slug: string) {
    const { meta } = await seedWorkUnit(repo, slug, { identity: "test-user", branch: `feat/${slug}`,
      meta: { state: "Active", owner: "test-user", branch: `feat/${slug}` } });
    await writeFile(join(repo, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });
    const worktree = join(checkouts, slug);
    await git(repo, ["worktree", "add", "-b", `feat/${slug}`, worktree, "main"]);
    await writeWorktreeMarker(worktree, { spawnedByArc: true, wuName: slug, createdFor: seededWorkUnitSubject(meta),
      spawningIdentity: "test-user", createdAt: "2026-10-24T00:00:00.000Z" });
    const saved = await runArc(["save"], worktree);
    expect(saved.exitCode, saved.stdout + saved.stderr).toBe(0);
    await writeFile(join(worktree, "work.txt"), "unlanded\n");
    await commitFixtureBypassingHooks(worktree, `work on ${slug}`);
    await git(worktree, ["-c", "core.hooksPath=/dev/null", "push", "-u", "origin", `feat/${slug}`]);
    return { worktree, record: () => readStoreRecord(repo, SlugSchema.parse("test-user"), meta.reference) };
  }

  it("abandons a started work unit from the primary, retiring its record and reaping the checkout and branch ARC created", async () => {
    const h = await startedInLinkedCheckout("mono");

    const abandon = await runArc(["abandon", "mono", "--yes"], repo);

    expect(abandon.exitCode, abandon.stdout + abandon.stderr).toBe(0);
    await expect(h.record()).rejects.toThrow(/not-found/u);
    expect(await pathExists(h.worktree)).toBe(false);
    expect(await git(repo, ["branch", "--list", "feat/mono"])).toBe("");
    expect(await git(repo, ["ls-remote", "--heads", "origin", "feat/mono"])).toBe("");
    expect(await git(repo, ["branch", "--show-current"])).toBe("main");
  });
});
