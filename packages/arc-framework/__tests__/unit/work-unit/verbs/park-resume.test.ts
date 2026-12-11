/** Unit coverage for re-attaching a parked work unit and removing its pointer. */

import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { worktreePorcelainZ } from "../../../helpers/worktree-porcelain.js";
import { describe, it, expect } from "vitest";
import { fixturePath } from "../../../helpers/fixture-path.js";

import type {
  ExecuteTransitionContext,
  SideEffectHandler,
} from "../../../../src/lib/work-unit/lifecycle-executor.js";
import type { ComposedLifecycleIndexResult } from "../../../../src/lib/work-unit/composed-lifecycle-index.js";
import {
  buildLifecycleIndex,
  type DirEntry,
  type LifecycleIndexFs,
} from "../../../../src/lib/work-unit/lifecycle-index.js";
import type { SideEffectId } from "../../../../src/lib/work-unit/lifecycle-transitions.js";
import {
  runResume,
  type ParkContext,
  type ResumeParams,
} from "../../../../src/lib/work-unit/verbs/park-resume.js";

const CWD = "/repo";
const WORKTREE = "/repo/../wt-foo";
interface MetaSpec {
  slug: string;
  /** Lifecycle tier directory under `.arc/` (e.g. `active`, `backlog/planned`). */
  tier: string;
  /** Per-WU subdir under the tier; empty for the flat `active/` layout. */
  subdir: string;
  state: string;
  branch?: string;
  cls?: string;
  cohort?: string;
}

/** The on-disk meta body for a spec. */
function metaContent(meta: MetaSpec): string {
  return (
    `# Metadata: ${meta.slug}\n\n` +
    `| **State** | **Owner** | **Branch** | **Class** | **Priority** |\n` +
    `|-----------|-----------|------------|-----------|--------------|\n` +
    `| \`${meta.state}\` | \`andrew\` | \`${meta.branch ?? "[none]"}\` | \`${meta.cls ?? "Novel"}\` | \`P1\` |\n\n` +
    `- **Cohort:** ${meta.cohort ?? "[none]"}\n- **Depends On:** [none]\n\n` +
    `- **Last Completed:** [none]\n- **Next Task:** Continue work.\n- **Blockers:** [none]\n\n` +
    `- **Next Action:** continue.\n\n---\n`
  );
}

/** Build an injectable index fs over a fixed set of metas. */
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
    let dirAbs = tierAbs;
    let parent = tierAbs;
    for (const seg of meta.subdir.split("/").filter((s) => s !== "")) {
      addChildDir(parent, seg);
      parent = `${parent}/${seg}`;
      dirAbs = parent;
    }
    const filename = `meta-${meta.slug}.md`;
    ensureDir(dirAbs).push({ name: filename, isDirectory: () => false, isFile: () => true });
    files.set(`${dirAbs}/${filename}`, metaContent(meta));
  }

  return {
    readdir: (path) => {
      const entries = dirs.get(fixturePath(path));
      return entries === undefined ? Promise.reject(new Error(`ENOENT: ${path}`)) : Promise.resolve(entries);
    },
    readFile: (path) => {
      const content = files.get(fixturePath(path));
      return content === undefined ? Promise.reject(new Error(`ENOENT: ${path}`)) : Promise.resolve(content);
    },
  };
}

interface Harness {
  ctx: ParkContext;
  calls: string[];
  removals: string[];
  worktreeOps: unknown[];
}

function buildCtx(metas: MetaSpec[], occupancyOk = true): Harness {
  const calls: string[] = [];
  const removals: string[] = [];
  const worktreeOps: unknown[] = [];

  const sideEffects: Partial<Record<SideEffectId, SideEffectHandler>> = {};
  for (const id of ["reconcile-roadmap", "reconcile-status-user", "user-workspace"] satisfies SideEffectId[]) {
    sideEffects[id] = () => {
      calls.push(`side:${id}`);
      return undefined;
    };
  }

  const executor: ExecuteTransitionContext = {
    exec: scriptGitExec([
      { match: ["worktree", "list", "--porcelain", "-z"], responses: [{ stdout:
        worktreePorcelainZ(`worktree ${WORKTREE}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/feat/foo\n`) }] },
      { match: { prefix: ["worktree", "lock"] }, responses: [{ stdout: "" }] },
    ]).exec,
    cwd: CWD,
    indexFs: buildIndexFs(metas),
    setPhase: async () => ({ phase: "Active" }),
    relocateArtifacts: async (params) => {
      calls.push(`relocate:${params.fromDir}->${params.toDir}`);
      return { moved: [`meta-${params.slug}.md`] };
    },
    reconcileBranch: async (op) => {
      calls.push(`branch:${op.mutation}`);
    },
    reconcileWorkUnitWorktree: async (op) => {
      worktreeOps.push(op);
      calls.push(op.mutation === "spawn" && op.inPlace ? "worktree:spawn:in-place" : `worktree:${op.mutation}`);
      if (op.mutation === "teardown") {
        return { mutation: "teardown", worktreePath: op.worktreePath, locusHopped: true };
      }
      if (op.mutation === "spawn") {
        return { mutation: "spawn", worktreePath: WORKTREE, branch: op.branch ?? null };
      }
      return { mutation: "move", from: op.from, to: op.to, locusHopped: false };
    },
    writeBranchField: async () => {},
    writeCurrentWorkflowField: async () => {},
    writeDesignField: async () => {},
    writeSoftFields: async (path, updates) => {
      calls.push(`soft:${fixturePath(path)}:${Object.keys(updates).join(",")}`);
    },
    sideEffects,
    // The `worktree-occupancy` IO guard is an injected seam
    // (the CLI binds the real worktree reads); both pass by default here.
    guardValidators: {
      "worktree-occupancy": () =>
        occupancyOk ? { ok: true } : { ok: false, message: "worktree already holds an active design unit `other`." },
    },
  };

  const fs: ParkContext["fs"] = {
    rm: async (path) => {
      removals.push(fixturePath(String(path)));
    },
    readdir: async () => [],
    rmdir: async (path) => {
      removals.push(`rmdir:${fixturePath(String(path))}`);
    },
  };
  return { ctx: { executor, fs }, calls, removals, worktreeOps };
}

const PARKED: MetaSpec = {
  slug: "foo",
  tier: "backlog/planned",
  subdir: "foo",
  state: "Active",
  branch: "feat/foo",
};
/** A parked record whose Branch is the `[none]` sentinel — no preserved branch to re-attach. */
const PARKED_NO_BRANCH: MetaSpec = {
  slug: "foo",
  tier: "backlog/planned",
  subdir: "foo",
  state: "Active",
  branch: "[none]",
};
const NESTED_PARKED: MetaSpec = {
  slug: "foo",
  tier: "backlog/planned",
  subdir: "demo-cohort/subgroup/foo",
  state: "Active",
  branch: "feat/foo",
  cohort: "demo-cohort/subgroup",
};

const BASE_RESUME: ResumeParams = {
  name: "foo",
  locationTemplate: "../{repo}-{branch}",
  repo: "arc-framework",
  spawningIdentity: "andrew",
};

describe("runResume", () => {
  it("refuses a divergent parked subject before reading or removing checkout files", async () => {
    const { ctx, calls, removals } = buildCtx([PARKED]);
    const composed: ComposedLifecycleIndexResult = {
      index: await buildLifecycleIndex({ cwd: CWD, fs: ctx.executor.indexFs }),
      recordsBySlug: new Map(),
      qualityFacts: { warnings: [], resultMarks: [], bySlug: new Map() },
      worktreePathBySlug: new Map(),
      liveRefs: {},
      reachable: true,
      readQuality: "reachable",
    };
    ctx.composed = composed;
    ctx.executor.indexFs.readFile = () => Promise.reject(new Error("filesystem read must not occur"));

    const result = await runResume(ctx, BASE_RESUME);

    expect(result).toEqual({
      status: "rejected",
      reason: "Cannot resume `foo`: composed lifecycle truth does not grant current-checkout write authority.",
    });
    expect(calls).toEqual([]);
    expect(removals).toEqual([]);
  });

  it("re-attaches the preserved branch and removes the pointer-record (no relocate)", async () => {
    const { ctx, calls, removals } = buildCtx([PARKED]);

    const result = await runResume(ctx, BASE_RESUME);

    expect(result.status).toBe("resumed");
    if (result.status !== "resumed") return;
    if (result.outcome.status === "ok") {
      expect(result.outcome.verb).toBe("resume");
      expect(result.outcome.to).toEqual({ phase: "Active", location: "active" });
    }
    expect(result.metaPath).toBe(".arc/active/meta-foo.md");
    expect(result.branch).toBe("feat/foo");
    // Spawn re-attaches in a fresh worktree — no deferred checkout to hand back.
    expect(result.inPlaceCheckoutPending).toBe(false);
    // Re-attach: the worktree spawns; no relocate, no branch re-creation.
    expect(calls).toContain("worktree:spawn");
    expect(calls.some((c) => c.startsWith("relocate:"))).toBe(false);
    expect(calls.some((c) => c.startsWith("branch:"))).toBe(false);
    // The tracked-branch pointer-record is removed and its emptied dir pruned.
    expect(removals).toContain("/repo/.arc/backlog/planned/foo/meta-foo.md");
    expect(removals).toContain("rmdir:/repo/.arc/backlog/planned/foo");
  });

  it("threads the configured post-create script into spawned resume worktrees", async () => {
    const { ctx, worktreeOps } = buildCtx([PARKED]);

    const result = await runResume(ctx, { ...BASE_RESUME, postCreateScript: "npm run setup:worktree" });

    expect(result.status).toBe("resumed");
    expect(worktreeOps[0]).toMatchObject({ mutation: "spawn", postCreateScript: "npm run setup:worktree" });
  });

  it("resolves and removes a nested cohort pointer from the lifecycle index", async () => {
    const { ctx, removals } = buildCtx([NESTED_PARKED]);

    const result = await runResume(ctx, BASE_RESUME);

    expect(result.status).toBe("resumed");
    expect(removals).toContain(
      "/repo/.arc/backlog/planned/demo-cohort/subgroup/foo/meta-foo.md",
    );
    expect(removals).toContain("rmdir:/repo/.arc/backlog/planned/demo-cohort/subgroup/foo");
  });

  it("re-attaches in place (`--here`) — removes the pointer but defers the checkout", async () => {
    const { ctx, calls, removals, worktreeOps } = buildCtx([PARKED]);

    const result = await runResume(ctx, { name: "foo", inPlace: true });

    expect(result.status).toBe("resumed");
    if (result.status !== "resumed") return;
    expect(result.metaPath).toBe(".arc/active/meta-foo.md");
    // The physical checkout is deferred to the caller (commit the pointer removal first),
    // so the verb hands back the branch + the pending signal.
    expect(result.branch).toBe("feat/foo");
    expect(result.inPlaceCheckoutPending).toBe(true);
    // In-place placement (no fresh worktree, no relocate, no branch leg).
    expect(calls).toContain("worktree:spawn:in-place");
    expect(calls).not.toContain("worktree:spawn");
    expect(calls.some((c) => c.startsWith("relocate:"))).toBe(false);
    expect(calls.some((c) => c.startsWith("branch:"))).toBe(false);
    expect(removals).toContain("/repo/.arc/backlog/planned/foo/meta-foo.md");
    expect(worktreeOps[0]).toMatchObject({
      mutation: "spawn",
      inPlace: true,
      branch: "feat/foo",
      wuName: "foo",
      deferCheckout: true,
    });
  });

  it("rejects cleanly when the parked record has no preserved branch (`[none]`)", async () => {
    const { ctx, calls, removals } = buildCtx([PARKED_NO_BRANCH]);

    const result = await runResume(ctx, BASE_RESUME);

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/no preserved branch|nothing to resume/i);
    // Clean rejection before the spawn: no opaque `git worktree add <path> [none]`,
    // no pointer removal.
    expect(calls.some((c) => c.startsWith("worktree:"))).toBe(false);
    expect(removals).toEqual([]);
  });

  it("refuses when the checkout already holds an active WU (worktree-occupancy guard)", async () => {
    const { ctx, calls, removals } = buildCtx([PARKED], /* occupancyOk */ false);

    const result = await runResume(ctx, { name: "foo", inPlace: true });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/already holds an active design unit/i);
    // Refusal is total — no placement, no pointer removal.
    expect(calls.some((c) => c.startsWith("relocate:") || c.startsWith("worktree:"))).toBe(false);
    expect(removals).toEqual([]);
  });

  it("reports partial application when the pointer removal fails after re-attach", async () => {
    const { ctx, calls } = buildCtx([PARKED]);
    ctx.fs.rm = async () => {
      throw new Error("EACCES: permission denied");
    };

    const result = await runResume(ctx, BASE_RESUME);

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/partially applied/i);
    // The branch re-attach (spawn) already ran — the failure is post-mutation.
    expect(calls).toContain("worktree:spawn");
  });

  it("returns a structured advisory when deferred ROADMAP reconciliation throws", async () => {
    const { ctx } = buildCtx([PARKED]);
    ctx.executor.sideEffects!["reconcile-roadmap"] = async () => {
      throw new Error("renderer unavailable");
    };

    const result = await runResume(ctx, BASE_RESUME);

    expect(result).toMatchObject({
      status: "resumed",
      outcome: {
        status: "ok",
        advisories: ["Resume completed, but ROADMAP reconciliation failed: renderer unavailable."],
      },
    });
  });
});

describe("resume input validation", () => {
  it("rejects resume when the name is not a path-safe slug", async () => {
    const { ctx, calls, removals } = buildCtx([PARKED]);

    const result = await runResume(ctx, { ...BASE_RESUME, name: "../escape" });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/slug-safe/i);
    expect(calls.some((c) => c.startsWith("worktree:"))).toBe(false);
    expect(removals).toEqual([]);
  });
});
