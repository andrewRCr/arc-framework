import { canonicalDigest } from "../../../../src/lib/kernel/canonical/canonical-json.js";
/**
 * Unit tests for the `teardown` verb — the arc-state authority gate, branch
 * resolution (slug enumeration + ambiguity), and the presence-guarded dispatch
 * decisions. The git mechanics of the composed legs (worktree-kind dispatch, the
 * merge-strategy-independent delete, prune) are exercised end-to-end with real git
 * in the integration tier; here the index and git seams are spied so the
 * orchestration is asserted in isolation.
 */

import { makeHuskStamp } from "../../../helpers/worktree-husk-fixture.js";
import { describe, it, expect, onTestFinished } from "vitest";
import { fixturePath } from "../../../helpers/fixture-path.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  runBranchTeardown,
  runTeardown,
  type TeardownContext,
} from "../../../../src/lib/work-unit/verbs/teardown.js";
import { contentDigest } from "../../../../src/lib/canonical/content-digest.js";
import { validateManagedPath } from "../../../../src/lib/kernel/canonical/managed-path.js";
import { artifactGroupDigest } from "../../../../src/lib/canonical/content-digest.js";
import type { GitExec } from "../../../../src/lib/git/exec.js";
import type { LifecycleIndexFs, DirEntry } from "../../../../src/lib/work-unit/lifecycle-index.js";
import { writeWorktreeMarker, readWorktreeMarker, type WorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import type { RetirementAuthorityPort } from "../../../../src/lib/work-unit/retirement-authority.js";
import type { TeardownSelection } from "../../../../src/lib/work-unit/teardown-selection.js";
import type { RetireWorktreeOptions } from "../../../../src/lib/work-unit/teardown-worktree-transaction.js";
import { worktreePorcelainZ } from "../../../helpers/worktree-porcelain.js";
import { readCheckoutLayoutContext } from "../../../../src/lib/store/checkout-layout.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { nodeReconcileWorkUnitWorktreeFs } from "../../../../src/lib/work-unit/mutators/reconcile-work-unit-worktree.js";

const CWD = "/repo";

interface MetaSpec {
  slug: string;
  /** Lifecycle tier directory under `.arc/` (e.g. `active`, `completed`). */
  tier: string;
  state: string;
  /** Optional nested subdir under the tier. */
  subdir?: string;
  /** Optional exact branch declaration (defaults to `[none]`). */
  branch?: string;
}

function metaFixturePath(meta: MetaSpec): string {
  const root = meta.subdir === undefined
    ? `.arc/${meta.tier}`
    : `.arc/${meta.tier}/${meta.subdir}`;
  return `${root}/meta-${meta.slug}.md`;
}

function metaFixtureContent(meta: MetaSpec): string {
  return `# Metadata: ${meta.slug}\n\n`
    + `| **State** | **Owner** | **Branch** | **Class** | **Priority** |\n`
    + `|-----------|-----------|------------|-----------|--------------|\n`
    + `| \`${meta.state}\` | \`andrew\` | \`${meta.branch ?? "[none]"}\` | \`Novel\` | \`P1\` |\n\n---\n`;
}

function metaFixtureDigest(meta: MetaSpec): `sha256:${string}` {
  return artifactGroupDigest([{
    path: validateManagedPath(metaFixturePath(meta)),
    state: "present",
    contentDigest: contentDigest(new TextEncoder().encode(metaFixtureContent(meta))),
  }]);
}

/** Build an injectable index fs over a fixed set of metas (absolute-path keyed). */
function buildIndexFs(metas: MetaSpec[]): LifecycleIndexFs {
  const dirs = new Map<string, DirEntry[]>();
  const files = new Map<string, string>();

  const ensureDir = (dir: string): DirEntry[] => {
    let entries = dirs.get(dir);
    if (entries === undefined) {
      entries = [];
      dirs.set(dir, entries);
    }
    return entries;
  };
  const addChildDir = (parent: string, name: string): void => {
    const entries = ensureDir(parent);
    if (!entries.some((e) => e.name === name && e.isDirectory())) {
      entries.push({ name, isDirectory: () => true, isFile: () => false });
    }
  };

  for (const meta of metas) {
    const tierAbs = `${CWD}/.arc/${meta.tier}`;
    const dirAbs = meta.subdir === undefined ? tierAbs : `${tierAbs}/${meta.subdir}`;
    const filename = `meta-${meta.slug}.md`;
    if (meta.subdir !== undefined) {
      const segments = meta.subdir.split("/");
      let parent = tierAbs;
      for (const seg of segments) {
        addChildDir(parent, seg);
        parent = `${parent}/${seg}`;
      }
    }
    ensureDir(dirAbs).push({ name: filename, isDirectory: () => false, isFile: () => true });
    files.set(`${dirAbs}/${filename}`, metaFixtureContent(meta));
  }

  return {
    readdir: (path) => {
      const entries = dirs.get(fixturePath(path));
      if (entries === undefined) return Promise.reject(new Error(`ENOENT: ${path}`));
      return Promise.resolve(entries);
    },
    readFile: (path) => {
      const content = files.get(fixturePath(path));
      if (content === undefined) return Promise.reject(new Error(`ENOENT: ${path}`));
      return Promise.resolve(content);
    },
  };
}

const SHIPPED_META: MetaSpec = { slug: "demo", tier: "completed", state: "Shipped", subdir: "2026-q2/01_demo" };
const ACTIVE_META: MetaSpec = { slug: "demo", tier: "active", state: "Active" };
/** A parked origin with Active phase and its pointer under `backlog/planned/`. */
const PARKED_META: MetaSpec = { slug: "demo", tier: "backlog", state: "Active", subdir: "planned/demo" };
const SHIPPED_RESULT_DIGEST = metaFixtureDigest(SHIPPED_META);

/** A configurable git exec spy. Routes by command; records calls. */
interface ExecOptions {
  /** Lifecycle metas exposed by the authoritative base ref (defaults to the checkout metas). */
  baseMetas?: readonly MetaSpec[];
  /** Refs that fail authority resolution. */
  unresolvableRefs?: readonly string[];
  /** Whether refreshing the configured remote base fails. */
  fetchThrows?: boolean;
  /** Branches `for-each-ref` reports. */
  branches?: string[];
  /** branches the host has beside its base, when they differ from the local ones */
  hostBranches?: readonly string[];
  /** `git worktree list --porcelain` body. */
  worktreePorcelain?: string;
  /** Whether the branch still exists after a delete attempt (drives `branchDeleted`). */
  branchSurvivesDelete?: boolean;
  /** Whether the local `git branch -D` throws (simulates a force-delete failure). */
  branchDeleteThrows?: boolean;
  /** Whether the directional local compare-and-delete throws. */
  updateRefThrows?: boolean;
  /** `git cherry` body — default empty (every commit landed in base). */
  cherryOutput?: string;
  /** `git rev-list` body — default empty (no merge commit is missing from base). */
  revListOutput?: string;
}

function buildExec(opts: ExecOptions = {}, metas: readonly MetaSpec[] = []): { exec: GitExec; calls: string[][] } {
  const calls: string[][] = [];
  const branches = opts.branches ?? [];
  const deletedBranches = new Set<string>();
  const committedFiles = new Map(
    (opts.baseMetas ?? metas).map((meta) => [metaFixturePath(meta), metaFixtureContent(meta)]),
  );
  const exec: GitExec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const sub = args[0];
    if (sub === "for-each-ref") return { stdout: branches.join("\n") + "\n" };
    if (sub === "worktree" && args[1] === "list") {
      return { stdout: worktreePorcelainZ(opts.worktreePorcelain ?? "") };
    }
    if (sub === "rev-parse") {
      const ref = args[args.length - 1];
      if (ref !== undefined && opts.unresolvableRefs?.includes(ref)) throw new Error("unknown revision");
      return { stdout: "deadbeef\n" };
    }
    if (sub === "rev-list") return { stdout: opts.revListOutput ?? "" };
    if (sub === "cherry") return { stdout: opts.cherryOutput ?? "" }; // default: landed in base
    if (sub === "ls-remote") { // the host has its base and every listed branch at the commit rev-parse answers
      const ref = args.at(-1) ?? "";
      return { stdout: ["main", ...opts.hostBranches ?? branches].includes(ref.slice("refs/heads/".length)) ? `deadbeef\t${ref}\n` : "" };
    }
    if (sub === "ls-tree") return { stdout: [...committedFiles.keys()].join("\0") + "\0" };
    if (sub === "show") {
      const path = args[1]?.split(":", 2)[1];
      if (path !== undefined) {
        const content = committedFiles.get(path);
        if (content !== undefined) return { stdout: content };
      }
      throw new Error("not found");
    }
    if (sub === "branch" && args[1] === "-D") {
      if (opts.branchDeleteThrows) throw new Error("git branch -D failed");
      const deleted = args[2];
      if (deleted !== undefined) deletedBranches.add(deleted);
      return { stdout: "" };
    }
    if (sub === "update-ref" && args[1] === "-d") {
      if (opts.updateRefThrows) throw new Error("git update-ref failed");
      const ref = args[2];
      if (ref?.startsWith("refs/heads/")) deletedBranches.add(ref.slice("refs/heads/".length));
      return { stdout: "" };
    }
    if (sub === "show-ref") {
      if (opts.branchSurvivesDelete) return { stdout: "" };
      const ref = args[args.length - 1];
      const branch = ref?.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : undefined;
      if (branch !== undefined && branches.includes(branch) && !deletedBranches.has(branch)) {
        return { stdout: "" };
      }
      throw new Error("not found"); // ref gone → deleted
    }
    if (sub === "fetch") {
      if (opts.fetchThrows) throw new Error("fetch failed");
      return { stdout: "" };
    }
    if (sub === "status") return { stdout: "" }; // clean worktree
    return { stdout: "" };
  };
  return { exec, calls };
}

function buildCtx(metas: MetaSpec[], execOpts?: ExecOptions): { ctx: TeardownContext; calls: string[][] } {
  const { exec, calls } = buildExec(execOpts, metas);
  const committedFiles = new Map(metas.map((meta) => [metaFixturePath(meta), metaFixtureContent(meta)]));
  const authority: Pick<RetirementAuthorityPort, "authorize" | "revalidate"> = {
    authorize: async (request) => ({
      status: "authorized",
      authorization: request.requestedMode === "shipped" ? "merged-preserved" : "discard-confirmed",
      authorityVersion: "test-authority",
      evidence: request.requestedMode === "shipped"
        ? {
            kind: "shipped",
            expectedLifecycle: "completed",
            resultDigest: `sha256:${"0".repeat(64)}`,
            baseProofOid: request.head,
          }
        : {
            kind: "git-transition",
            transition: "abandon",
            resultDigest: `sha256:${"2".repeat(64)}`,
          },
      refs: { localOid: request.head, remote: null },
    }),
    revalidate: async () => ({ status: "valid" }),
  };
  return {
    ctx: {
      cwd: CWD,
      exec,
      indexFs: buildIndexFs(metas),
      chdir: () => {},
      serializeWorktreeOperation: async (_checkoutPath, operation) => operation(),
      authority,
      readBlob: async (_ref, path) => {
        const content = committedFiles.get(path);
        return content === undefined ? null : new TextEncoder().encode(content);
      },
    },
    calls,
  };
}

function installStatefulPrimaryProjection(
  ctx: TeardownContext,
  failures: { remote?: number; local?: number },
): () => string | null {
  const baseExec = ctx.exec;
  let primaryBranch: string | null = "plan/demo";
  let remoteFailures = failures.remote ?? 0;
  let localFailures = failures.local ?? 0;
  ctx.exec = async (cmd, args, opts) => {
    if (args[0] === "push" && args.some((arg) => arg.startsWith("--force-with-lease=")) && remoteFailures > 0) {
      remoteFailures -= 1;
      throw Object.assign(new Error("git push failed"), {
        code: 1,
        stderr: "simulated remote transport failure",
      });
    }
    if (args[0] === "update-ref" && args[1] === "-d" && localFailures > 0) {
      localFailures -= 1;
      throw new Error("simulated local ref lock");
    }
    const result = await baseExec(cmd, args, opts);
    if (args[0] === "switch" && args[1] !== undefined && args[1] !== "--detach") primaryBranch = args[1];
    return result;
  };
  ctx.scanWorktrees = async () => ({
    ok: true,
    worktrees: [{
      folderPresent: true,
      path: CWD,
      head: primaryBranch === "plan/demo" ? "abc" : "deadbeef",
      branch: primaryBranch,
      detached: false,
      primary: true,
    }],
  });
  return () => primaryBranch;
}

function installRemoteDeleteAuthority(ctx: TeardownContext, onAuthorize: () => void): void {
  const baseAuthority = ctx.authority;
  if (baseAuthority === undefined) throw new Error("missing test retirement authority");
  ctx.authority = {
    authorize: async (request) => {
      onAuthorize();
      const authorization = await baseAuthority.authorize(request);
      if (authorization.status === "refused") return authorization;
      return {
        ...authorization,
        refs: {
          localOid: request.head,
          remote: {
            remote: request.remote,
            oid: request.head,
            disposition: "delete" as const,
          },
        },
      };
    },
    revalidate: baseAuthority.revalidate,
  };
}

function enableSelfHusk(ctx: TeardownContext): () => WorktreeMarker | null {
  let stampedMarker: WorktreeMarker | null = null;
  ctx.cwd = CWD;
  ctx.worktreeFs = {
    pathExists: async () => false,
    directoryExists: async () => true,
    copyDirectory: async () => {},
    copyFileIfAbsent: async () => {},
    readFile: async () => "",
    writeFile: async () => {},
    withLock: async (_path, operation) => operation(),
    mkdir: async () => {},
    readDir: async () => [],
    removeFile: async () => {},
  };
  ctx.now = () => Date.parse("2026-07-14T20:00:00.000Z");
  ctx.stampHusk = async (_path, husk) => {
    const marker: WorktreeMarker = {
      spawnedByArc: true,
      wuName: "demo",
      createdFor: { kind: "work-unit", name: "demo" },
      spawningIdentity: "andrew",
      createdAt: "2026-07-14T19:00:00.000Z",
      husk,
    };
    stampedMarker = marker;
    return { kind: "stamped", marker };
  };
  return () => stampedMarker;
}

function markerWithHusk(pathBranch = "feat/demo"): WorktreeMarker {
  return {
    spawnedByArc: true,
    wuName: "demo",
    createdFor: { kind: "work-unit", name: "demo" },
    spawningIdentity: "andrew",
    createdAt: "2026-07-14T19:00:00.000Z",
    husk: makeHuskStamp({
      sha: "def",
      at: "2026-07-14T20:00:00.000Z",
      subject: { kind: "work-unit", name: "demo" },
      branch: pathBranch,
      authorization: "merged-preserved", remoteRef: null,
      evidence: { kind: "shipped", expectedLifecycle: "completed", resultDigest: SHIPPED_RESULT_DIGEST, baseProofOid: "abc" },
    }),
  };
}

function installLockedRemoval(ctx: TeardownContext): RetireWorktreeOptions[] {
  const calls: RetireWorktreeOptions[] = [];
  ctx.readTeardownSelection = async (request) => selection(request.checkoutPath, request.subject);
  ctx.teardownWorktree = {
    retire: async (options) => {
      calls.push(options);
      await options.revalidateLocal();
      await options.retireProjection();
    },
  };
  return calls;
}

function selection(
  checkoutPath: string,
  subject: TeardownSelection["subject"],
): TeardownSelection {
  return {
    kind: "clear",
    checkout: {
      folderPresent: true,
      path: checkoutPath,
      head: checkoutPath === "/repo" ? "abc" : "def",
      branch: checkoutPath === "/repo" ? "main" : "feat/demo",
      detached: false,
      primary: checkoutPath === "/repo",
    },
    subject,
    markerGeneration: `sha256:${"d".repeat(64)}`,
  };
}

function markerWithCurrentHusk(
  remoteRef: Exclude<NonNullable<WorktreeMarker["husk"]>["remoteRef"], undefined>,
  resultDigest: `sha256:${string}` = SHIPPED_RESULT_DIGEST,
): WorktreeMarker {
  return {
    ...markerWithHusk(),
    husk: {
      ...markerWithHusk().husk!,
      authorization: "merged-preserved",
      remoteRef,
      evidence: {
        kind: "shipped",
        expectedLifecycle: "completed",
        resultDigest,
        baseProofOid: "abc",
      },
    },
  };
}

function branchMarkerWithHusk(branch: string): WorktreeMarker {
  return {
    spawnedByArc: true,
    wuName: "demo",
    createdFor: { kind: "work-unit", name: "demo" },
    spawningIdentity: "andrew",
    createdAt: "2026-07-14T19:00:00.000Z",
    husk: {
      sha: "def",
      at: "2026-07-14T20:00:00.000Z",
      subject: { kind: "branch", ref: branch },
      branch,
      authorization: "merged-preserved", remoteRef: null,
      evidence: { kind: "shipped", expectedLifecycle: "completed", resultDigest: canonicalDigest({ subject: { kind: "branch", ref: branch } }), baseProofOid: "abc" },
    },
  };
}

describe("runTeardown — arc-state authority gate", () => {
  it("authorizes a `completed/` WU through the compatibility seam when protection is omitted", async () => {
    const { ctx } = buildCtx([SHIPPED_META], { branches: [] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
  });

  it("infers receipt-backed cleanup for an unshipped work unit", async () => {
    const { ctx } = buildCtx([ACTIVE_META], {
      branches: ["feat/demo"],
      worktreePorcelain: "worktree /repo\nHEAD def\nbranch refs/heads/feat/demo\n",
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
  });

  it("refreshes the remote base before reading full-protection lifecycle authority", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      baseMetas: [SHIPPED_META],
      branches: [],
    });

    const result = await runTeardown(ctx, {
      subject: { kind: "slug", slug: "demo" },
      base: "main",
      protection: "full",
    });

    expect(result.status).toBe("torn-down");
    expect(calls).toContainEqual([
      "git",
      "ls-tree",
      "--full-tree",
      "-r",
      "--name-only",
      "deadbeef",
      "--",
      ".arc/completed/",
    ]);
    const fetchIndex = calls.findIndex((call) => call.join(" ") === "git fetch origin +refs/heads/main:refs/remotes/origin/main");
    const authorityReadIndex = calls.findIndex((call) => call[1] === "ls-tree" && call[5] === "deadbeef");
    expect(fetchIndex).toBeGreaterThanOrEqual(0);
    expect(authorityReadIndex).toBeGreaterThan(fetchIndex);
  });

  it("refuses unavailable completed evidence and completes after the same-command retry", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      baseMetas: [SHIPPED_META],
      branches: ["feat/demo"],
    });
    const baseExec = ctx.exec;
    let completedReadUnavailable = true;
    ctx.exec = async (command, args, options) => {
      if (completedReadUnavailable && args[0] === "ls-tree" && args.includes(".arc/completed/")) {
        throw new Error("completed tree unavailable");
      }
      return await baseExec(command, args, options);
    };

    const refused = await runTeardown(ctx, {
      subject: { kind: "slug", slug: "demo" },
      base: "main",
      protection: "full",
    });

    expect(refused).toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(
        /could not read completed lifecycle evidence from `origin\/main`.*retry the same teardown command/iu,
      ),
    });
    expect(calls).not.toContainEqual(expect.arrayContaining(["for-each-ref"]));

    completedReadUnavailable = false;
    const retried = await runTeardown(ctx, {
      subject: { kind: "slug", slug: "demo" },
      base: "main",
      protection: "full",
    });

    expect(retried.status).toBe("torn-down");
  });

  it("fails closed when the configured lifecycle authority ref cannot be resolved", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      branches: ["feat/demo"],
      unresolvableRefs: ["origin/main"],
    });

    const result = await runTeardown(ctx, {
      subject: { kind: "slug", slug: "demo" },
      base: "main",
      mode: "abandoned",
      protection: "full",
    });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/could not resolve lifecycle authority ref `origin\/main`/i);
    expect(result.reason).toMatch(/retry the same teardown command/i);
    expect(calls).not.toContainEqual(expect.arrayContaining(["for-each-ref"]));
  });

  it("fails closed when the full-protection lifecycle authority cannot be refreshed", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      baseMetas: [SHIPPED_META],
      fetchThrows: true,
    });

    const result = await runTeardown(ctx, {
      subject: { kind: "slug", slug: "demo" },
      base: "main",
      protection: "full",
    });

    expect(result).toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(
        /could not resolve lifecycle authority ref `origin\/main`.*retry the same teardown command/i,
      ),
    });
    expect(calls).not.toContainEqual(expect.arrayContaining(["ls-tree"]));
  });

  it("refuses a nonexistent WU", async () => {
    const { ctx } = buildCtx([], { branches: [] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "ghost" }, base: "main" });

    expect(result.status).toBe("rejected");
  });
});

describe("runTeardown — branch resolution", () => {
  it("resolves the WU branch by slug regardless of type prefix and reaps it", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main", "feat/demo"] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branch).toBe("feat/demo");
    expect(result.branchDeleted).toBe(true);
    expect(calls).toContainEqual(["git", "branch", "-D", "feat/demo"]);
  });

  it("is a no-op on the branch arm when no local branch maps (already reaped), still prunes", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branch).toBeNull();
    expect(result.branchDeleted).toBe(false);
    expect(calls.some((c) => c[1] === "branch" && c[2] === "-D")).toBe(false);
    // Prune still runs (cleans any lingering tracking refs).
    expect(calls).toContainEqual(["git", "fetch", "--prune", "origin"]);
  });

  it("refuses when more than one local branch maps to the slug (ambiguous)", async () => {
    const { ctx } = buildCtx([SHIPPED_META], { branches: ["feat/demo", "fix/demo"] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/multiple local branches|ambiguous|resolve manually/i);
  });

  it("surfaces a branch it left intact without dropping the WU", async () => {
    // `show-ref` reports the branch still present after the merged-safe delete
    const { ctx } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      branchSurvivesDelete: true,
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branchDeleted).toBe(false);
    expect(result.notices.some((n) => /left intact/i.test(n))).toBe(true);
  });
});

describe("runTeardown — worktree dispatch (presence guard)", () => {
  const PRIMARY_PORCELAIN = "worktree /repo\nHEAD abc\nbranch refs/heads/main\n";

  it("refuses unresolved selection before removing an otherwise authorized linked worktree", async () => {
    const porcelain = PRIMARY_PORCELAIN
      + "\nworktree /repo-feat-demo\nHEAD def\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.readTeardownSelection = async () => ({
      kind: "manual",
      reason: "cross-identity",
      message: "The teardown target belongs to another identity.",
    });

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).resolves.toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(/another identity/iu),
    });
    expect(calls).not.toContainEqual(["git", "worktree", "remove", "/repo-feat-demo"]);
  });

  it("surfaces a selection generation change from locked pre-removal revalidation", async () => {
    const porcelain = PRIMARY_PORCELAIN
      + "\nworktree /repo-feat-demo\nHEAD def\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.readTeardownSelection = async (request) => selection(request.checkoutPath, request.subject);
    ctx.teardownWorktree = {
      retire: async () => { throw new Error("target selection changed under lock"); },
    };

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).resolves.toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(/selection changed under lock/iu),
    });
    expect(calls).not.toContainEqual(["git", "worktree", "remove", "/repo-feat-demo"]);
  });

  it("surfaces marker evidence failure from the serialized transaction", async () => {
    const porcelain = PRIMARY_PORCELAIN
      + "\nworktree /repo-feat-demo\nHEAD def\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.readTeardownSelection = async (request) => selection(request.checkoutPath, request.subject);
    ctx.teardownWorktree = {
      retire: async () => { throw new Error("ownership marker generation changed under lock"); },
    };

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).resolves.toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(/marker generation changed/iu),
    });
    expect(calls).not.toContainEqual(["git", "worktree", "remove", "/repo-feat-demo"]);
  });

  it("revalidates lifecycle subject authority without remote work inside the target lock", async () => {
    const porcelain = PRIMARY_PORCELAIN
      + "\nworktree /repo-feat-demo\nHEAD def\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    const marker: WorktreeMarker = {
      spawnedByArc: true,
      wuName: "demo",
      createdFor: { kind: "work-unit", name: "demo" },
      spawningIdentity: "andrew",
      createdAt: "2026-07-21T00:00:00.000Z",
    };
    ctx.readTeardownSelection = async (request) => selection(request.checkoutPath, request.subject);
    ctx.readMarker = async () => ({ kind: "present", marker });
    const baseExec = ctx.exec;
    let insideLock = false;
    ctx.exec = async (command, args, options) => {
      if (insideLock && ["fetch", "push", "ls-remote"].includes(args[0] ?? "")) {
        throw new Error("remote command entered target lock");
      }
      if (insideLock && args[0] === "ls-tree") return { stdout: "" };
      return await baseExec(command, args, options);
    };
    ctx.teardownWorktree = {
      retire: async (options) => {
        insideLock = true;
        try {
          await options.revalidateLocal();
          await options.retireProjection();
        } finally {
          insideLock = false;
        }
      },
    };

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).resolves.toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(/lifecycle authority changed/iu),
    });
    expect(calls).not.toContainEqual(["git", "worktree", "remove", "/repo-feat-demo"]);
  });

  it("in-place arm: branch lives in the primary worktree → relocate to base, no worktree removal", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    let retired = false;
    ctx.readTeardownSelection = async (request) => selection(request.checkoutPath, request.subject);
    ctx.teardownWorktree = {
      retire: async (options) => {
        expect(options.expectedSelection).toMatchObject({ checkout: { path: "/repo" } });
        await options.retireProjection();
        retired = true;
      },
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    // The branch maps to the primary worktree → no distinct worktree to remove,
    // but the primary must be switched off the branch before the delete.
    expect(result.worktreeRemoved).toBeNull();
    expect(calls.some((c) => c[1] === "worktree" && c[2] === "remove")).toBe(false);
    expect(calls).toContainEqual(["git", "switch", "main"]);
    // The relocation precedes the branch delete (a checked-out branch can't be deleted).
    const switchIdx = calls.findIndex((c) => c[1] === "switch");
    const deleteIdx = calls.findIndex((c) => c[1] === "branch" && c[2] === "-D");
    expect(switchIdx).toBeLessThan(deleteIdx);
    // The refreshed remote base is fast-forwarded into the local base after the switch.
    expect(calls).toContainEqual(["git", "merge", "--ff-only", "origin/main"]);
    expect(retired).toBe(true);
    expect(result.notices.some((n) => /relocated the primary worktree/i.test(n))).toBe(true);
  });

  it("linked arm: branch lives in a distinct worktree → that worktree is removed", async () => {
    const porcelain =
      PRIMARY_PORCELAIN +
      "\nworktree /repo-feat-demo\nHEAD def\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.worktreeRemoved).toBe("/repo-feat-demo");
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo-feat-demo"]);
    // Worktree removal precedes the branch delete (a checked-out branch can't be deleted).
    const removeIdx = calls.findIndex((c) => c[1] === "worktree" && c[2] === "remove");
    const deleteIdx = calls.findIndex((c) => c[1] === "branch" && c[2] === "-D");
    expect(removeIdx).toBeLessThan(deleteIdx);
  });

  it("routes an authorized linked WU through the target-lock removal driver", async () => {
    const porcelain = PRIMARY_PORCELAIN
      + "\nworktree /repo-feat-demo\nHEAD def\nbranch refs/heads/feat/demo\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    const marker: WorktreeMarker = {
      spawnedByArc: true,
      wuName: "demo",
      createdFor: { kind: "work-unit", name: "demo" },
      spawningIdentity: "andrew",
      createdAt: "2026-07-21T00:00:00.000Z",
    };
    ctx.readMarker = async () => ({ kind: "present", marker });
    const retirementCalls = installLockedRemoval(ctx);

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).resolves.toMatchObject({
      status: "torn-down",
      worktreeRemoved: "/repo-feat-demo",
    });
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo-feat-demo"]);
    expect(retirementCalls[0]).toMatchObject({
      expectedSelection: {
        kind: "clear",
        checkout: { path: "/repo-feat-demo", head: "def" },
        subject: { kind: "work-unit", name: "demo" },
      },
    });
  });
});

describe("runTeardown — linked self-husk", () => {
  const SELF_PORCELAIN =
    "worktree /primary\nHEAD abc\nbranch refs/heads/main\n\n"
    + "worktree /repo\nHEAD def\nbranch refs/heads/feat/demo\n";

  it("refuses when the retirement port cannot authorize the live projection", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);
    ctx.authority = {
      authorize: async () => ({ status: "refused", reason: "evidence-missing" }),
      revalidate: async () => ({ status: "refused", reason: "authority-conflict" }),
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result).toMatchObject({ status: "rejected", huskRefusal: "authorization-refused" });
    expect(calls.some((call) => call[1] === "switch" && call[2] === "--detach")).toBe(false);
  });

  it("detaches, stamps, and reaps refs while retaining the current worktree", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.worktreeRemoved).toBeNull();
    expect(result.husk).toEqual({
      worktreePath: "/repo",
      subject: { kind: "work-unit", name: "demo" },
      branch: "feat/demo",
      stamped: true,
      outcome: "created",
    });
    expect(calls).toContainEqual(["git", "switch", "--detach", "def"]);
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
    expect(calls.findIndex((call) => call[1] === "switch")).toBeLessThan(
      calls.findIndex((call) => call[1] === "update-ref" && call[2] === "-d"),
    );
  });

  it("selects abandoned self-teardown by exact checkout subject without lease evidence", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    const readStampedMarker = enableSelfHusk(ctx);
    let request: unknown;
    ctx.readTeardownSelection = async (input) => {
      request = input;
      return selection(input.checkoutPath, input.subject);
    };

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" }))
      .resolves.toMatchObject({ status: "torn-down", husk: { outcome: "created" } });
    expect(readStampedMarker()?.husk).toEqual({
      sha: "def",
      at: "2026-07-14T20:00:00.000Z",
      subject: { kind: "work-unit", name: "demo" },
      branch: "feat/demo",
      authorization: "discard-confirmed",
      remoteRef: null,
      evidence: {
        kind: "git-transition",
        transition: "abandon",
        resultDigest: `sha256:${"2".repeat(64)}`,
      },
    });
    expect(request).toMatchObject({ checkoutPath: "/repo", subject: { kind: "work-unit", name: "demo" } });
    expect(calls).toContainEqual(["git", "switch", "--detach", "def"]);
  });

  it("refuses unrelated ownership during abandoned self-teardown", async () => {
    const { ctx, calls } = buildCtx([ACTIVE_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);
    ctx.readTeardownSelection = async () => ({
      kind: "manual",
      reason: "subject-mismatch",
      message: "The teardown target belongs to a different subject.",
    });

    await expect(runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" }))
      .resolves.toMatchObject({ status: "rejected", reason: expect.stringMatching(/different subject/iu) });
    expect(calls).not.toContainEqual(["git", "switch", "--detach", "def"]);
  });

  it("refuses a dirty self-worktree before detach", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);
    const baseExec = ctx.exec;
    ctx.exec = async (cmd, args, opts) =>
      args[0] === "status" ? { stdout: " M dirty.ts" } : baseExec(cmd, args, opts);

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "rejected", huskRefusal: "dirty" });
    expect(calls.some((call) => call[1] === "switch" && call[2] === "--detach")).toBe(false);
  });

  it("refuses unproven preservation before detach", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
      revListOutput: "unpublished\n",
      cherryOutput: "+ unmerged\n",
    });
    enableSelfHusk(ctx);
    ctx.authority = {
      authorize: async () => ({ status: "refused", reason: "preservation-unproven" }),
      revalidate: async () => ({ status: "refused", reason: "authority-conflict" }),
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "rejected", huskRefusal: "authorization-refused" });
    expect(calls.some((call) => call[1] === "switch" && call[2] === "--detach")).toBe(false);
  });

  it("refuses a blocked user-surface reconcile before detach", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);
    const directory = (name: string) => ({ name, isDirectory: () => true, isFile: () => false });
    const file = (name: string) => ({ name, isDirectory: () => false, isFile: () => true });
    if (ctx.worktreeFs === undefined) throw new Error("self-husk filesystem seam missing");
    ctx.worktreeFs.readDir = async (path) => fixturePath(path).endsWith("/.arc/user")
      ? [directory("andrew")]
      : [file("FUTURE.md")];
    ctx.worktreeFs.readFile = async (path) => fixturePath(path).startsWith("/repo/.arc/user") ? "linked\n" : "primary\n";

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "rejected", huskRefusal: "user-surfaces" });
    expect(calls.some((call) => call[1] === "switch" && call[2] === "--detach")).toBe(false);
  });

  it("refuses when the mutating user-surface reconcile becomes blocked", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);
    const directory = (name: string) => ({ name, isDirectory: () => true, isFile: () => false });
    const file = (name: string) => ({ name, isDirectory: () => false, isFile: () => true });
    if (ctx.worktreeFs === undefined) throw new Error("self-husk filesystem seam missing");
    ctx.worktreeFs.readDir = async (path) => fixturePath(path).endsWith("/.arc/user")
      ? [directory("andrew")]
      : [file("FUTURE.md")];
    let linkedReads = 0;
    ctx.worktreeFs.readFile = async (path) => {
      if (fixturePath(path).startsWith("/repo/.arc/user")) {
        linkedReads += 1;
        return "linked\n";
      }
      return linkedReads === 1 ? "linked\n" : "primary\n";
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "rejected", huskRefusal: "user-surfaces" });
    expect(calls.some((call) => call[1] === "switch" && call[2] === "--detach")).toBe(false);
  });

  it("completes as an externally managed husk when stamping fails", async () => {
    const { ctx } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
    });
    enableSelfHusk(ctx);
    ctx.stampHusk = async () => { throw new Error("disk full"); };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.husk).toMatchObject({ stamped: false, outcome: "created" });
    expect(result.notices).toContain("Could not stamp the detached worktree (disk full).");
  });

  it("returns a retained-branch husk when local deletion fails after detach", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: SELF_PORCELAIN,
      updateRefThrows: true,
      branchSurvivesDelete: true,
    });
    enableSelfHusk(ctx);

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branchDeleted).toBe(false);
    expect(result.husk?.outcome).toBe("created");
    expect(result.notices.some((notice) => /compare-and-delete/iu.test(notice))).toBe(true);
    expect(calls.some((call) => call[1] === "push")).toBe(false);
    expect(calls).toContainEqual(["git", "fetch", "--prune", "origin"]);
  });

  it("skips compare-and-delete when the stamped local branch is already reaped", async () => {
    // Post-integration husk cleanup: the branch was reaped earlier; the husk still
    // carries a stamped localOid. A compare-and-delete would only noise with
    // "unable to resolve reference" while the summary correctly reports already reaped.
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["main"],
      worktreePorcelain: porcelain,
      updateRefThrows: true,
    });
    ctx.readMarker = async () => ({
      kind: "present",
      marker: markerWithCurrentHusk({
        remote: "origin",
        oid: "def",
        disposition: "delete",
      }),
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branchDeleted).toBe(true);
    expect(result.notices.some((notice) => /compare-and-delete/iu.test(notice))).toBe(false);
    expect(calls.some((call) => call[1] === "update-ref" && call[2] === "-d")).toBe(false);
  });
});

describe("runTeardown — detached husk replay", () => {
  it("selects one exact absolute husk path when repeated retirements exist", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk-one\nHEAD def\ndetached\n\n"
      + "worktree /repo.husk-two\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk() });

    const ambiguous = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });
    expect(ambiguous).toMatchObject({ status: "rejected" });

    const selected = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", huskPath: "/repo.husk-two" });
    expect(selected).toMatchObject({ status: "torn-down", worktreeRemoved: "/repo.husk-two" });
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo.husk-two"]);
  });

  it("refuses a relative husk selector", async () => {
    const { ctx } = buildCtx([SHIPPED_META], { branches: ["main"] });
    expect(await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", huskPath: "relative/husk" })).toMatchObject({
      status: "rejected",
      reason: expect.stringMatching(/absolute/iu),
    });
  });

  it("removes an exact clean stamped candidate from outside", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk() });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.worktreeRemoved).toBe("/repo.husk");
    expect(result.husk?.outcome).toBe("already-husked");
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo.husk"]);
  });

  it("contains a malformed sibling marker without blocking healthy local teardown", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n\n"
      + "worktree /repo.broken\nHEAD bad\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async (path) => path === "/repo.broken"
      ? { kind: "malformed", message: "invalid marker", path: `${path}/marker.json` }
      : { kind: "present", marker: markerWithHusk() };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", huskPath: "/repo.husk" });

    expect(result).toMatchObject({ status: "torn-down", worktreeRemoved: "/repo.husk" });
    if (result.status !== "torn-down") return;
    expect(result.notices).toContainEqual(expect.stringMatching(/skipped malformed.*repo\.broken/iu));
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo.husk"]);
  });

  it("removes a landed husk whose stamp recorded a remote head to keep, without asking for that head again", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({
      kind: "present",
      marker: markerWithCurrentHusk({ remote: "origin", oid: "def", disposition: "retain" }),
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "torn-down", worktreeRemoved: "/repo.husk", remoteBranchDeleted: false });
    expect(calls.some((call) => call[1] === "push" || call[1] === "ls-remote")).toBe(false);
  });

  it("keeps a husk while the base the host has now does not hold its branch, and removes it once it does", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], hostBranches: ["feat/demo"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({
      kind: "present",
      marker: markerWithCurrentHusk({ remote: "origin", oid: "def", disposition: "delete" }),
    });
    const baseExec = ctx.exec;
    ctx.exec = async (cmd, args, opts) => args[0] === "ls-remote" && args.at(-1) === "refs/heads/main" ? { stdout: "" } : baseExec(cmd, args, opts);
    const run = () => runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(await run()).toMatchObject({ status: "torn-down", worktreeRemoved: null, remoteBranchDeleted: false,
      notices: expect.arrayContaining([expect.stringMatching(/left intact.*`main` that origin has now.*retry teardown once that base holds them/u)]) });
    expect(calls.some((call) => call[1] === "push")).toBe(false);

    ctx.exec = baseExec;
    expect(await run()).toMatchObject({ status: "torn-down", worktreeRemoved: "/repo.husk", remoteBranchDeleted: true });
  });

  it("resolves a branchless replay's persisted leased delete before physical husk removal", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], hostBranches: ["feat/demo"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({
      kind: "present",
      marker: markerWithCurrentHusk({
        remote: "origin",
        oid: "def",
        disposition: "delete",
      }),
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "torn-down", worktreeRemoved: "/repo.husk", remoteBranchDeleted: true });
    const remoteIdx = calls.findIndex((call) => call[1] === "push" && call.some((arg) => arg.includes("force-with-lease")));
    const removeIdx = calls.findIndex((call) => call[1] === "worktree" && call[2] === "remove");
    expect(remoteIdx).toBeGreaterThanOrEqual(0);
    expect(remoteIdx).toBeLessThan(removeIdx);
  });

  it("vetoes replay when a completed-locus restart declares the stamped branch", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const restartedMeta: MetaSpec = { ...SHIPPED_META, branch: "feat/demo" };
    const { ctx, calls } = buildCtx([restartedMeta], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.readMarker = async () => ({
      kind: "present",
      marker: markerWithCurrentHusk(null, metaFixtureDigest(restartedMeta)),
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, worktreeRemoved: null });
    expect(calls.some((call) => call[1] === "update-ref" && call[2] === "-d")).toBe(false);
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
  });

  it("never removes a replayed husk from inside its own cwd", async () => {
    const porcelain =
      "worktree /primary\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk() });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.worktreeRemoved).toBeNull();
    expect(result.husk?.outcome).toBe("already-husked");
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
  });

  it("rejects a surviving ref that disagrees with the husk's stamped branch", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["fix/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk("feat/demo") });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/stamped branch.*does not match `fix\/demo`/iu);
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
    expect(calls.some((call) => call[1] === "branch" && call[2] === "-D")).toBe(false);
  });

  it("rejects a checked-out same-slug branch that disagrees with the husk's stamped branch", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.fix\nHEAD fed\nbranch refs/heads/fix/demo\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["fix/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk("feat/demo") });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/stamped branch.*does not match `fix\/demo`/iu);
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
    expect(calls.some((call) => call[1] === "branch" && call[2] === "-D")).toBe(false);
  });

  it("refuses multiple detached worktrees with the same exact terminal identity", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk-one\nHEAD def\ndetached\n\n"
      + "worktree /repo.husk-two\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk() });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/multiple detached worktrees/iu);
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
  });

  it("returns truthful retained-ref state when an inside-husk retry still cannot delete", async () => {
    const porcelain =
      "worktree /primary\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], {
      branches: ["feat/demo"],
      worktreePorcelain: porcelain,
      updateRefThrows: true,
      branchSurvivesDelete: true,
    });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk() });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.husk?.outcome).toBe("already-husked");
    expect(result.branchDeleted).toBe(false);
    expect(result.worktreeRemoved).toBeNull();
    expect(result.notices).toHaveLength(1);
    expect(result.notices[0]).toMatch(/Could not compare-and-delete local branch/iu);
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
  });

  it("refuses a candidate whose live HEAD moved past its stamp", async () => {
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD moved\ndetached\n";
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["main"], worktreePorcelain: porcelain });
    ctx.readMarker = async () => ({ kind: "present", marker: markerWithHusk() });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("rejected");
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
  });
});

describe("runTeardown — base refresh before the landing proof", () => {
  it("fetches `origin/<base>` before the merged-safe delete (order-independent reap)", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["feat/demo"] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    // The base is refreshed (fetch `origin main`) ahead of the landing-gated
    // delete, so a stale local base can't false-negative a merged branch.
    const fetchIdx = calls.findIndex(
      (c) => c[1] === "fetch" && c[2] === "origin" && c[3] === "+refs/heads/main:refs/remotes/origin/main",
    );
    const deleteIdx = calls.findIndex((c) => c[1] === "branch" && c[2] === "-D");
    expect(fetchIdx).toBeGreaterThanOrEqual(0);
    expect(fetchIdx).toBeLessThan(deleteIdx);
  });
});

describe("runTeardown — remote-head cleanup (shipped)", () => {
  it("deletes the live remote head when the landed-in-base proof holds", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["feat/demo"] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branchDeleted).toBe(true);
    expect(result.remoteBranchDeleted).toBe(true);
    expect(calls).toContainEqual(["git", "push", "origin", "--force-with-lease=refs/heads/feat/demo:deadbeef", ":refs/heads/feat/demo"]);
    // The landed proof is read before the local delete consumes the branch ref.
    const cherryIdx = calls.findIndex((c) => c[1] === "cherry");
    const deleteIdx = calls.findIndex((c) => c[1] === "branch" && c[2] === "-D");
    expect(cherryIdx).toBeGreaterThanOrEqual(0);
    expect(cherryIdx).toBeLessThan(deleteIdx);
  });

  it("keeps a branch it cannot confirm landed, and its remote head, though the two are the same", async () => {
    // `cherry` reports an unlanded commit, as it does for a squash of several commits
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["feat/demo"], cherryOutput: "+ deadbeef" });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result).toMatchObject({ status: "torn-down", branchDeleted: false, remoteBranchDeleted: false,
      notices: [expect.stringMatching(/could not confirm that branch `feat\/demo` landed.*left intact/iu)] });
    expect(calls.some((c) => c[1] === "push" || c[1] === "ls-remote" || (c[1] === "branch" && c[2] === "-D"))).toBe(false);
  });

  it("treats an already-gone remote head as the idempotent no-op (delete-on-merge)", async () => {
    const { ctx } = buildCtx([SHIPPED_META], { branches: ["feat/demo"] });
    const baseExec = ctx.exec;
    ctx.exec = async (cmd, args) => {
      if (args[0] === "push" && args.includes(":refs/heads/feat/demo")) {
        throw Object.assign(new Error("git push failed"), {
          code: 1,
          stderr: "remote ref does not exist",
        });
      }
      return baseExec(cmd, args);
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branchDeleted).toBe(true);
    expect(result.remoteBranchDeleted).toBe(false);
    expect(result.notices.some((n) => /remote/i.test(n))).toBe(false);
  });

  it("degrades an actionable remote-head delete failure to a notice, still torn-down", async () => {
    const { ctx } = buildCtx([SHIPPED_META], { branches: ["feat/demo"] });
    const baseExec = ctx.exec;
    ctx.exec = async (cmd, args) => {
      if (args[0] === "push" && args.includes(":refs/heads/feat/demo")) throw new Error("connection refused");
      return baseExec(cmd, args);
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branchDeleted).toBe(true);
    expect(result.remoteBranchDeleted).toBe(false);
    expect(result.notices.some((n) => /could not delete the remote branch/i.test(n))).toBe(true);
  });
});

describe("runTeardown — abandoned mode (un-shipped / force)", () => {
  const PRIMARY_PORCELAIN = "worktree /repo\nHEAD abc\nbranch refs/heads/main\n";

  it("accepts a parked (`backlog/planned/`) origin — un-shipped arc-state", async () => {
    const { ctx } = buildCtx([PARKED_META], {
      branches: ["plan/demo"],
      worktreePorcelain: "worktree /repo\nHEAD def\nbranch refs/heads/plan/demo\n",
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result.status).toBe("torn-down");
  });

  it("accepts a retired (removed → nonexistent) origin — no meta on disk", async () => {
    const { ctx } = buildCtx([], {
      branches: ["plan/demo"],
      worktreePorcelain: "worktree /repo\nHEAD def\nbranch refs/heads/plan/demo\n",
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result.status).toBe("torn-down");
  });

  it("refuses a remotely shipped WU under full protection even when the checkout is stale", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["feat/demo"] });

    ctx.indexFs = buildIndexFs([ACTIVE_META]);
    const result = await runTeardown(ctx, {
      subject: { kind: "slug", slug: "demo" },
      base: "main",
      mode: "abandoned",
      protection: "full",
    });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/shipped|merged-safe|completed/i);
    expect(calls).toContainEqual([
      "git",
      "ls-tree",
      "--full-tree",
      "-r",
      "--name-only",
      "deadbeef",
      "--",
      ".arc/completed/",
    ]);
  });

  it("refuses an unregistered non-shipped branch without retirement authority", async () => {
    const { ctx, calls } = buildCtx([], { branches: ["plan/demo"] });
    ctx.authority = {
      authorize: async () => ({ status: "refused", reason: "projection-mismatch" }),
      revalidate: async () => ({ status: "refused", reason: "authority-conflict" }),
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result).toMatchObject({ status: "rejected", huskRefusal: "authorization-refused" });
    expect(calls.some((call) => call[1] === "branch" && call[2] === "-D")).toBe(false);
    expect(calls.some((call) => call[1] === "push")).toBe(false);
  });

  it("mode selection routes correctly: shipped uses the landing-gated delete, not force", async () => {
    const { ctx, calls } = buildCtx([SHIPPED_META], { branches: ["feat/demo"] });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "shipped" });

    expect(result.status).toBe("torn-down");
    // The merged-safe path proves the landing before any delete; the force path
    // never does. The remote head is deleted here only because the landed-in-base
    // proof holds (the spy's `cherry` reports every commit landed).
    expect(calls.some((c) => c[1] === "rev-list" || c[1] === "cherry")).toBe(true);
    expect(calls).toContainEqual(["git", "push", "origin", "--force-with-lease=refs/heads/feat/demo:deadbeef", ":refs/heads/feat/demo"]);
  });

  it("in-place arm under abandoned mode: authorizes, switches the primary, then compare-deletes", async () => {
    const porcelain = "worktree /repo\nHEAD abc\nbranch refs/heads/plan/demo\n";
    const { ctx, calls } = buildCtx([PARKED_META], {
      branches: ["plan/demo"],
      worktreePorcelain: porcelain,
    });

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.worktreeRemoved).toBeNull();
    expect(calls.some((c) => c[1] === "worktree" && c[2] === "remove")).toBe(false);
    expect(calls).toContainEqual(["git", "switch", "main"]);
    // The relocation precedes the exact compare-delete (a checked-out branch can't be deleted).
    const switchIdx = calls.findIndex((c) => c[1] === "switch");
    const deleteIdx = calls.findIndex((c) => c[1] === "update-ref" && c[2] === "-d");
    expect(switchIdx).toBeLessThan(deleteIdx);
  });

  it("keeps the abandoned primary branch checked out when remote cleanup fails, then retries", async () => {
    const { ctx, calls } = buildCtx([], {
      branches: ["plan/demo"],
      worktreePorcelain: "worktree /repo\nHEAD abc\nbranch refs/heads/plan/demo\n",
    });
    const currentPrimaryBranch = installStatefulPrimaryProjection(ctx, { remote: 1 });
    let authorizationCount = 0;
    installRemoteDeleteAuthority(ctx, () => { authorizationCount += 1; });

    const first = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(first).toMatchObject({ status: "torn-down", branchDeleted: false, remoteBranchDeleted: false });
    if (first.status !== "torn-down") return;
    expect(first.notices.some((notice) => /simulated remote transport failure/iu.test(notice))).toBe(true);
    expect(currentPrimaryBranch()).toBe("plan/demo");
    expect(calls.some((call) => call[1] === "switch")).toBe(false);

    const retry = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(retry).toMatchObject({ status: "torn-down", branchDeleted: true, remoteBranchDeleted: true });
    expect(authorizationCount).toBe(2);
    expect(currentPrimaryBranch()).toBe("main");
  });

  it("restores the abandoned primary branch when local CAS fails, then retries", async () => {
    const { ctx, calls } = buildCtx([], {
      branches: ["plan/demo"],
      worktreePorcelain: "worktree /repo\nHEAD abc\nbranch refs/heads/plan/demo\n",
    });
    const currentPrimaryBranch = installStatefulPrimaryProjection(ctx, { local: 1 });
    let authorizationCount = 0;
    const baseAuthority = ctx.authority;
    if (baseAuthority === undefined) throw new Error("missing test retirement authority");
    ctx.authority = {
      authorize: async (request) => {
        authorizationCount += 1;
        return await baseAuthority.authorize(request);
      },
      revalidate: baseAuthority.revalidate,
    };

    const first = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(first).toMatchObject({ status: "torn-down", branchDeleted: false });
    if (first.status !== "torn-down") return;
    expect(first.notices.some((notice) => /simulated local ref lock/iu.test(notice))).toBe(true);
    expect(first.notices.some((notice) => /Restored the primary worktree/iu.test(notice))).toBe(true);
    expect(currentPrimaryBranch()).toBe("plan/demo");
    expect(calls.filter((call) => call[1] === "switch")).toEqual([
      ["git", "switch", "main"],
      ["git", "switch", "plan/demo"],
    ]);

    const retry = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(retry).toMatchObject({ status: "torn-down", branchDeleted: true });
    expect(authorizationCount).toBe(2);
    expect(currentPrimaryBranch()).toBe("main");
  });

  it("linked arm under abandoned mode stamps and detaches before ref cleanup, then removes the resolved husk", async () => {
    const porcelain =
      PRIMARY_PORCELAIN +
      "\nworktree /repo-plan-demo\nHEAD def\nbranch refs/heads/plan/demo\n";
    const { ctx, calls } = buildCtx([PARKED_META], {
      branches: ["plan/demo"],
      worktreePorcelain: porcelain,
    });
    enableSelfHusk(ctx);

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.worktreeRemoved).toBe("/repo-plan-demo");
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo-plan-demo"]);
    expect(calls).toContainEqual(["git", "switch", "--detach", "def"]);
    const removeIdx = calls.findIndex((c) => c[1] === "worktree" && c[2] === "remove");
    const deleteIdx = calls.findIndex((c) => c[1] === "update-ref" && c[2] === "-d");
    expect(deleteIdx).toBeLessThan(removeIdx);
  });

  it.each([
    {
      label: "linked worktree",
      porcelain:
        PRIMARY_PORCELAIN
        + "\nworktree /repo-plan-demo\nHEAD def\nbranch refs/heads/plan/demo\n",
    },
    {
      label: "in-place primary worktree",
      porcelain: "worktree /repo\nHEAD def\nbranch refs/heads/plan/demo\n",
    },
  ])("refuses a $label before projection mutation when retirement authority is missing", async ({ porcelain }) => {
    const { ctx, calls } = buildCtx([PARKED_META], {
      branches: ["plan/demo"],
      worktreePorcelain: porcelain,
    });
    ctx.authority = {
      authorize: async () => ({ status: "refused", reason: "evidence-missing" }),
      revalidate: async () => ({ status: "refused", reason: "authority-conflict" }),
    };

    const result = await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main", mode: "abandoned" });

    expect(result).toMatchObject({
      status: "rejected",
      huskRefusal: "authorization-refused",
    });
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
    expect(calls.some((call) => call[1] === "switch")).toBe(false);
    expect(calls.some((call) => call[1] === "branch" && call[2] === "-D")).toBe(false);
    expect(calls.some((call) => call[1] === "update-ref" && call[2] === "-d")).toBe(false);
  });
});

describe("runBranchTeardown — recordless cheap branches", () => {
  it("routes a spawned cheap-branch checkout through target-lock removal", async () => {
    const branch = "chore/groom-demo";
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + `worktree /repo.groom-demo\nHEAD def\nbranch refs/heads/${branch}\n`;
    const { ctx, calls } = buildCtx([], { branches: [branch], worktreePorcelain: porcelain });
    const marker: WorktreeMarker = {
      spawnedByArc: true,
      createdFor: { kind: "branch", ref: branch },
      spawningIdentity: "andrew",
      createdAt: "2026-07-21T00:00:00.000Z",
    };
    ctx.readMarker = async () => ({ kind: "present", marker });
    installLockedRemoval(ctx);

    await expect(runBranchTeardown(ctx, { branch, base: "main" })).resolves.toMatchObject({
      status: "torn-down",
      worktreeRemoved: "/repo.groom-demo",
    });
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo.groom-demo"]);
  });

  it("reaps an exact recordless chore branch without an arc-state gate", async () => {
    const { ctx, calls } = buildCtx([], { branches: ["chore/groom-demo"] });

    const result = await runBranchTeardown(ctx, { branch: "chore/groom-demo", base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branch).toBe("chore/groom-demo");
    expect(result.branchDeleted).toBe(true);
    expect(calls).toContainEqual(["git", "branch", "-D", "chore/groom-demo"]);
    // The cheap-branch path shares the shipped arm, so a lingering live remote
    // head is cleaned under the same landed-in-base proof.
    expect(calls).toContainEqual(["git", "push", "origin", "--force-with-lease=refs/heads/chore/groom-demo:deadbeef", ":refs/heads/chore/groom-demo"]);
    // Exact ref enumeration is projection-only; no lifecycle-index gate is involved.
    expect(calls).toContainEqual([
      "git",
      "for-each-ref",
      "--format=%(refname:lstrip=2)",
      "refs/heads/chore/groom-demo",
    ]);
  });

  it("husks a recordless self-worktree using the terminal branch subject", async () => {
    const branch = "chore/groom-demo";
    const porcelain =
      "worktree /primary\nHEAD abc\nbranch refs/heads/main\n\n"
      + `worktree /repo\nHEAD def\nbranch refs/heads/${branch}\n`;
    const { ctx, calls } = buildCtx([], { branches: [branch], worktreePorcelain: porcelain });
    enableSelfHusk(ctx);

    const result = await runBranchTeardown(ctx, { branch, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.husk).toMatchObject({
      subject: { kind: "branch", ref: branch },
      branch,
      stamped: true,
      outcome: "created",
    });
    expect(result.worktreeRemoved).toBeNull();
    expect(calls.some((call) => call[1] === "worktree" && call[2] === "remove")).toBe(false);
  });

  it("is idempotent when the recordless branch is already absent", async () => {
    const { ctx, calls } = buildCtx([], { branches: [] });

    const result = await runBranchTeardown(ctx, { branch: "chore/groom-demo", base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.branch).toBeNull();
    expect(result.branchDeleted).toBe(false);
    expect(calls.some((c) => c[1] === "branch" && c[2] === "-D")).toBe(false);
    expect(calls).toContainEqual(["git", "fetch", "--prune", "origin"]);
  });

  it("removes an exact stamped recordless husk from outside", async () => {
    const branch = "chore/groom-demo";
    const porcelain =
      "worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n"
      + "worktree /repo.husk\nHEAD def\ndetached\n";
    const { ctx, calls } = buildCtx([], { branches: [], worktreePorcelain: porcelain });
    const marker = branchMarkerWithHusk(branch);
    ctx.readMarker = async () => ({ kind: "present", marker });
    installLockedRemoval(ctx);

    const result = await runBranchTeardown(ctx, { branch, base: "main" });

    expect(result.status).toBe("torn-down");
    if (result.status !== "torn-down") return;
    expect(result.husk).toMatchObject({
      subject: { kind: "branch", ref: branch },
      branch,
      outcome: "already-husked",
    });
    expect(result.worktreeRemoved).toBe("/repo.husk");
    expect(calls).toContainEqual(["git", "worktree", "remove", "/repo.husk"]);
  });

  it("refuses non-chore branches so WU and errand records keep their authoritative teardown paths", async () => {
    const { ctx, calls } = buildCtx([], { branches: ["feat/demo"] });

    const result = await runBranchTeardown(ctx, { branch: "feat/demo", base: "main" });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/chore\/<slug>|cheap branches/i);
    expect(calls).toEqual([]);
  });

  it.each(["chore/", "chore/groom demo", "chore/groom/demo"])(
    "refuses malformed chore branch `%s` before the absence fallback",
    async (branch) => {
      const { ctx, calls } = buildCtx([], { branches: [] });

      const result = await runBranchTeardown(ctx, { branch, base: "main" });

      expect(result.status).toBe("rejected");
      if (result.status !== "rejected") return;
      expect(result.reason).toMatch(/slug-safe/i);
      expect(calls).toEqual([]);
    },
  );
});

it("invalidates an anchored checkout's cached claim after in-repo teardown releases its marker", async () => {
  const root = await mkdtemp(join(tmpdir(), "teardown-in-repo-layout-"));
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }); beginProjectionCommand(); });
  await writeWorktreeMarker(root, { spawnedByArc: false, wuName: "demo", createdFor: { kind: "work-unit", name: "demo" },
    spawningIdentity: "andrew", createdAt: "2026-11-05T00:00:00Z" });
  const porcelain = `worktree /repo\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`
    + `worktree ${root}\nHEAD ${"b".repeat(40)}\nbranch refs/heads/feat/demo\n`;
  const { ctx } = buildCtx([SHIPPED_META], { branches: ["feat/demo"], worktreePorcelain: porcelain });
  ctx.readMarker = readWorktreeMarker;
  ctx.worktreeFs = { ...nodeReconcileWorkUnitWorktreeFs, directoryExists: async () => true };
  expect((await readCheckoutLayoutContext(root)).claim).toBe("demo");
  expect(await runTeardown(ctx, { subject: { kind: "slug", slug: "demo" }, base: "main" })).toMatchObject({ status: "torn-down" });
  expect(await readWorktreeMarker(root)).toEqual({ kind: "absent" });
  expect((await readCheckoutLayoutContext(root)).claim).toBeNull();
});
