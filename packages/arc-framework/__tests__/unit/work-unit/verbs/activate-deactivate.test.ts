/**
 * Unit tests for the `activate` / `deactivate` phase-axis inverse pair.
 *
 * Both rotate a WU between `Planning` and `Active` in place (no location move):
 * `activate` raises a graduated planning WU (branch `plan/ → <type>/`, phase
 * `Active`, orientation set, satisfied dep-edges discharged); `deactivate` undoes a
 * premature activation (branch `<type>/ → plan/`, phase `Planning`, `Next Task`
 * cleared). The mutators and side-effects reach each verb as spies, so every
 * behavior is asserted over an in-memory index.
 */

import { describe, it, expect } from "vitest";
import { fixturePath } from "../../../helpers/fixture-path.js";
import { parseMetaRecord } from "../../../../src/lib/active/meta-reader.js";
import { buildLifecycleIndex } from "../../../../src/lib/work-unit/lifecycle-index.js";
import {
  applyPreparedCurrentWuReconcile,
  prepareCurrentWuReconcile,
  type CurrentWuReconcileContext,
} from "../../../../src/lib/work-unit/side-effects/discharge-dep-edges.js";

import type {
  ExecuteTransitionContext,
  SideEffectHandler,
} from "../../../../src/lib/work-unit/lifecycle-executor.js";
import type { DirEntry, LifecycleIndexFs } from "../../../../src/lib/work-unit/lifecycle-index.js";
import type { SideEffectId } from "../../../../src/lib/work-unit/lifecycle-transitions.js";
import type {
  CurrentWuReconcileHost,
  PreparedCurrentWuReconcile,
} from "../../../../src/lib/work-unit/side-effects/discharge-dep-edges.js";
import {
  runActivate,
  runDeactivate,
  type ActivateParams,
  type DeactivateParams,
} from "../../../../src/lib/work-unit/verbs/activate-deactivate.js";

const CWD = "/repo";

interface MetaSpec {
  slug: string;
  state: string;
  branch?: string;
  dependsOn?: string[];
  blockers?: string;
  archived?: boolean;
}

/** build an injectable index fs over a fixed set of `active/` and archived metas */
function buildIndexFs(metas: MetaSpec[]): LifecycleIndexFs & { files: Map<string, string> } {
  const activeDir = `${CWD}/.arc/active`;
  const completedDir = `${CWD}/.arc/completed`;
  const entries = new Map<string, DirEntry[]>([[activeDir, []], [completedDir, []]]);
  const files = new Map<string, string>();

  for (const meta of metas) {
    const filename = `meta-${meta.slug}.md`;
    const dir = meta.archived ? completedDir : activeDir;
    entries.get(dir)?.push({ name: filename, isDirectory: () => false, isFile: () => true });
    files.set(
      `${dir}/${filename}`,
      `# Metadata: ${meta.slug}\n\n` +
        `| **State** | **Owner** | **Branch** | **Class** | **Priority** |\n` +
        `|-----------|-----------|------------|-----------|--------------|\n` +
        `| \`${meta.state}\` | \`andrew\` | \`${meta.branch ?? "feat/foo"}\` | \`Novel\` | \`P1\` |\n\n` +
        `- **Depends On:** ${meta.dependsOn?.map((name) => `\`${name}\``).join(", ") || "[none]"}\n` +
        `- **Last Completed:** [none]\n- **Next Task:** Task 1.1 — do.\n- **Blockers:** ${meta.blockers ?? "[none]"}\n\n` +
        `- **Next Action:** continue.\n\n---\n`,
    );
  }

  return {
    files,
    readdir: (path) => {
      const listed = entries.get(fixturePath(path));
      return listed === undefined ? Promise.reject(new Error(`ENOENT: ${path}`)) : Promise.resolve(listed);
    },
    readFile: (path) => {
      const content = files.get(fixturePath(path));
      return content === undefined ? Promise.reject(new Error(`ENOENT: ${path}`)) : Promise.resolve(content);
    },
  };
}

interface Harness {
  ctx: ExecuteTransitionContext & CurrentWuReconcileHost;
  calls: string[];
  softFields: string[];
  currentWorkflow: string[];
  files: Map<string, string>;
}

function buildCtx(metas: MetaSpec[]): Harness {
  const calls: string[] = [];
  const softFields: string[] = [];
  const currentWorkflow: string[] = [];

  // Register every side-effect the activate / deactivate edges declare; only the
  // edge's own declared set fires per transition.
  const sideEffects: Partial<Record<SideEffectId, SideEffectHandler>> = {};
  for (const id of [
    "reconcile-roadmap",
    "reconcile-status-user",
    "user-workspace",
  ] satisfies SideEffectId[]) {
    sideEffects[id] = () => {
      calls.push(`side:${id}`);
      return undefined;
    };
  }

  const prepared: PreparedCurrentWuReconcile = {
    slug: "foo",
    plan: {
      status: "ready",
      dependency: {
        before: [],
        after: [],
        replacements: [],
        drops: [],
        discharged: [],
        live: [],
        conflicts: [],
      },
      trackedReferences: { edits: [] },
      advisories: [],
    },
    edits: [],
  };
  const indexFs = buildIndexFs(metas);
  const ctx = {
    cwd: CWD,
    indexFs,
    setPhase: async (params) => {
      calls.push(`setPhase:${params.phase}`);
      // The result is unused by the executor; return a valid sentinel phase.
      return { phase: "Planning" };
    },
    relocateArtifacts: async (params) => {
      calls.push(`relocate:${params.fromDir}->${params.toDir}`);
      return { moved: [] };
    },
    reconcileBranch: async (op) => {
      calls.push(op.mutation === "rename" ? `branch:rename:${op.branch}->${op.toBranch}` : `branch:${op.mutation}`);
    },
    reconcileWorkUnitWorktree: async () => ({ mutation: "spawn", worktreePath: "/wt", branch: "x" }),
    writeBranchField: async () => {},
    writeCurrentWorkflowField: async (_path, stage) => {
      currentWorkflow.push(stage);
    },
    writeDesignField: async () => {},
    writeSoftFields: async (path, updates) => {
      softFields.push(...Object.keys(updates));
    },
    currentWuReconcile: {
      prepare: async () => {
        calls.push("reconcile:prepare");
        return { status: "clean", prepared };
      },
      apply: async () => {
        calls.push("reconcile:apply");
        return { status: "clean", prepared };
      },
    },
    sideEffects,
  } satisfies ExecuteTransitionContext & CurrentWuReconcileHost;

  return { ctx, calls, softFields, currentWorkflow, files: indexFs.files };
}

const ACTIVE: MetaSpec = { slug: "foo", state: "Active", branch: "feat/foo" };
const PLANNING: MetaSpec = { slug: "foo", state: "Planning", branch: "plan/foo" };

describe("runActivate — raise a planning WU to Active", () => {
  const params: ActivateParams = {
    name: "foo",
    toBranch: "feat/foo",
    baseBranch: "main",
    nextTask: "Task 1.1 — first task.",
    nextAction: "Begin Task 1.1.",
  };

  it("reports Blockers mentioning a discharged dependency without rewriting the text", async () => {
    const blockers = "`done` must land first (`Depends On`).";
    const { ctx, files } = buildCtx([
      { ...PLANNING, dependsOn: ["done"], blockers },
      { slug: "done", state: "Shipped", branch: "[none]", archived: true },
    ]);
    const reconcile: CurrentWuReconcileContext = {
      index: await buildLifecycleIndex({ cwd: CWD, fs: ctx.indexFs }),
      queryDisposition: async () => { throw new Error("No retired dependency is present"); },
      readFile: (path) => ctx.indexFs.readFile(`${CWD}/${path}`),
      writeFile: async (path, content) => { files.set(`${CWD}/${path}`, content); },
      stagePaths: async () => {},
      captureIndexState: async () => ({ indexFile: "/index", commit: async () => {}, rollback: async () => {} }),
    };
    ctx.currentWuReconcile = {
      prepare: (op) => prepareCurrentWuReconcile(reconcile, op),
      apply: (prepared) => applyPreparedCurrentWuReconcile(reconcile, prepared),
    };

    const result = await runActivate(ctx, params);

    expect(result.status).toBe("activated");
    if (result.status !== "activated") return;
    expect(result.reconcile.prepared.plan.dependency.discharged).toEqual(["done"]);
    expect(result.report).toEqual(expect.arrayContaining([
      expect.stringContaining("Blockers mentions discharged dependencies: `done`."),
      expect.stringContaining("Clear or restate"),
    ]));
    expect(parseMetaRecord(await ctx.indexFs.readFile(`${CWD}/${result.metaPath}`)))
      .toMatchObject({ dependsOn: [], blockers });
  });

  it("refuses a base-naming meta before reconciliation or mutation", async () => {
    const { ctx, calls } = buildCtx([{ slug: "foo", state: "Planning", branch: "main" }]);
    const result = await runActivate(ctx, params);
    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toContain("git switch -c feat/foo");
    expect(result.reason).toContain("Branch");
    expect(result.reason).toContain("arc activate");
    expect(calls).toEqual([]);
  });

  it("rotates plan/ onto the working branch, sets Active, and writes the orientation inputs", async () => {
    const { ctx, calls, softFields } = buildCtx([PLANNING]);

    const result = await runActivate(ctx, params);

    expect(result.status).toBe("activated");
    if (result.status !== "activated") return;
    if (result.outcome.status === "ok") {
      expect(result.outcome.verb).toBe("activate");
      expect(result.outcome.from).toEqual({ phase: "Planning", location: "active" });
      expect(result.outcome.to).toEqual({ phase: "Active", location: "active" });
    }
    // The meta stays in active/ — no location move.
    expect(result.metaPath).toBe(".arc/active/meta-foo.md");
    expect(calls).toContain("branch:rename:plan/foo->feat/foo");
    expect(calls).toContain("setPhase:Active");
    expect(calls.some((c) => c.startsWith("relocate:"))).toBe(false);
    // The orientation soft fields are written from caller inputs (never fabricated).
    expect(softFields).toContain("Next Task");
    expect(softFields).toContain("Next Action");
  });

  it("prepares and applies the exact current-WU reconcile around the transition", async () => {
    const { ctx, calls } = buildCtx([PLANNING]);

    await runActivate(ctx, params);

    expect(calls.indexOf("reconcile:prepare")).toBeLessThan(calls.indexOf("setPhase:Active"));
    expect(calls.indexOf("reconcile:apply")).toBeLessThan(calls.indexOf("setPhase:Active"));
    expect(calls).not.toContain("side:discharge-dep-edges");
  });

  it("rejects a reconcile conflict before phase or branch mutation", async () => {
    const { ctx, calls } = buildCtx([PLANNING]);
    ctx.currentWuReconcile.prepare = async () => ({
      status: "conflict",
      prepared: {
        slug: "foo",
        plan: {
          status: "conflict",
          dependency: {
            before: ["retired"],
            after: ["retired"],
            replacements: [],
            drops: [],
            discharged: [],
            live: ["retired"],
            conflicts: [{ edge: "retired", subject: "retired", reason: "ambiguous-evidence" }],
          },
          trackedReferences: { edits: [] },
          advisories: [],
        },
        edits: [],
      },
      reason: "ambiguous-evidence",
    });

    const result = await runActivate(ctx, params);

    expect(result.status).toBe("rejected");
    expect(calls.some((call) => call.startsWith("setPhase:") || call.startsWith("branch:"))).toBe(false);
  });

  it("returns explicit stale-preflight recovery without mutating the transition", async () => {
    const { ctx, calls } = buildCtx([PLANNING]);
    const inspected = await ctx.currentWuReconcile.prepare({ slug: "foo", metaPath: ".arc/active/meta-foo.md" });
    ctx.currentWuReconcile.apply = async () => ({
      status: "conflict",
      prepared: inspected.prepared,
      reason: "stale-content",
    });

    const result = await runActivate(ctx, params);

    expect(result.status).toBe("reconcile-failed");
    if (result.status !== "reconcile-failed") return;
    expect(result.reason).toMatch(/stale|rerun/i);
    expect(calls.some((call) => call.startsWith("setPhase:") || call.startsWith("branch:"))).toBe(false);
  });

  it("names process-task-loop in Current Workflow as State: Active takes over", async () => {
    const { ctx, currentWorkflow } = buildCtx([PLANNING]);

    await runActivate(ctx, params);

    expect(currentWorkflow).toEqual(["process-task-loop"]);
  });

  it("rejects activating a WU that is not a planning WU on its branch", async () => {
    const { ctx, calls } = buildCtx([ACTIVE]);

    const result = await runActivate(ctx, params);

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/activate|planning/i);
    expect(calls.some((c) => c.startsWith("setPhase:") || c.startsWith("branch:"))).toBe(false);
  });

  it("rejects an invalid name before reading or dispatching", async () => {
    const { ctx, calls } = buildCtx([PLANNING]);
    let reads = 0;
    ctx.indexFs.readFile = () => {
      reads += 1;
      return Promise.reject(new Error("unexpected read"));
    };

    const result = await runActivate(ctx, { ...params, name: "../foo" });

    expect(result.status).toBe("rejected");
    expect(reads).toBe(0);
    expect(calls).toEqual([]);
  });
});

const BASE: DeactivateParams = { name: "foo" };

describe("runDeactivate — the narrow undo", () => {
  it("rotates the branch back to plan/ and drops the phase to Planning, no location move", async () => {
    const { ctx, calls, softFields } = buildCtx([ACTIVE]);

    const result = await runDeactivate(ctx, BASE);

    expect(result.status).toBe("deactivated");
    if (result.status !== "deactivated") return;
    if (result.outcome.status === "ok") {
      expect(result.outcome.verb).toBe("deactivate");
      expect(result.outcome.from).toEqual({ phase: "Active", location: "active" });
      expect(result.outcome.to).toEqual({ phase: "Planning", location: "active" });
    }
    // The meta stays in active/ — no location move.
    expect(result.metaPath).toBe(".arc/active/meta-foo.md");
    expect(calls).toContain("branch:rename:feat/foo->plan/foo");
    expect(calls).toContain("setPhase:Planning");
    expect(calls.some((c) => c.startsWith("relocate:"))).toBe(false);
    // The just-activated Next Task and the stale Active-phase Next Action are both
    // cleared (the activation is undone — neither pointer survives the drop to Planning).
    expect(softFields).toContain("Next Task");
    expect(softFields).toContain("Next Action");
  });

  it("does not touch Current Workflow (the activate write is one-directional)", async () => {
    const { ctx, currentWorkflow } = buildCtx([ACTIVE]);

    await runDeactivate(ctx, BASE);

    expect(currentWorkflow).toEqual([]);
  });
});

describe("runDeactivate — illegal sources", () => {
  it("rejects deactivating a WU that is not Active (only an active WU qualifies)", async () => {
    const { ctx, calls } = buildCtx([PLANNING]);

    const result = await runDeactivate(ctx, BASE);

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.reason).toMatch(/deactivate|active/i);
    expect(calls.some((c) => c.startsWith("setPhase:") || c.startsWith("branch:"))).toBe(false);
  });

  it("rejects an invalid name before reading or dispatching", async () => {
    const { ctx, calls } = buildCtx([ACTIVE]);
    let reads = 0;
    ctx.indexFs.readFile = () => {
      reads += 1;
      return Promise.reject(new Error("unexpected read"));
    };

    const result = await runDeactivate(ctx, { name: "../foo" });

    expect(result.status).toBe("rejected");
    expect(reads).toBe(0);
    expect(calls).toEqual([]);
  });
});
