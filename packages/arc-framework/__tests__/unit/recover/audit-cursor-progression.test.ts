/**
 * Recovery audit over a task cursor that moved since the seed: an advance that closes since the seed explain is
 * progression, and every other cursor change still stops.
 */

import { describe, expect, it } from "vitest";

import type { Probe } from "../../../src/commands/status/types.js";
import type { CompactionSeed } from "../../../src/lib/compaction-seed/schema.js";
import type { LoadSetManifest } from "../../../src/lib/load-set/types.js";
import type { DerivedCheckoutRow } from "../../../src/lib/locus/derived-roster.js";
import type { DerivedLocusFrame } from "../../../src/lib/locus/derived-reader.js";
import { resolveTaskListCursor, type TaskListCursor } from "../../../src/lib/task-list/cursor.js";
import type { TaskListCursorFileResult } from "../../../src/lib/task-list/file-cursor.js";
import {
  auditRecoveryState,
  type AuditRecoveryStateOptions,
  type RecoveryAuditProbeState,
} from "../../../src/lib/recover/audit.js";
import type { RecoveryTaskListEvidence } from "../../../src/lib/recover/integration-correction.js";
import type { RecoveryLocusFrame } from "../../../src/lib/recover/locus-context.js";

const TASK_LIST = ".arc/active/tasks-demo.md";

const LOAD_SET = {
  manifestVersion: 1,
  entries: [
    { path: ".arc/system/rules/DEV-RULES.ARC.md", readMode: { kind: "full" } },
    { path: ".arc/system/workflows/arc/process-task-loop.md", readMode: { kind: "full" } },
    { path: TASK_LIST, readMode: { kind: "partial-strategic" } },
  ],
} satisfies LoadSetManifest;

const SEED_TASKS = [
  "# Task List: Demo",
  "",
  "## **Phase 3:** Build",
  "",
  "### `[x]` **3.1 Prepare the inputs**",
  "",
  "### `[ ]` **3.2 Build the change**",
  "",
  "    - `[x]` **3.2.a Write the first part**",
  "",
  "    - `[ ]` **3.2.b Write the second part**",
  "",
  "    - `[ ]` **3.2.c Write the third part**",
  "",
  "## **Phase 4:** Verify",
  "",
  "### `[ ]` **4.1 Check the first case**",
  "",
  "### `[ ]` **4.2 Check the second case**",
  "",
  "## **Phase 5:** Close",
  "",
  "### `[ ]` **5.1 Close out**",
  "",
  "## Success Criteria",
  "",
  "- `[ ]` The change works",
  "",
].join("\n");

function close(content: string, ...titles: string[]): string {
  return titles.reduce((text, title) => {
    const open = new RegExp(`\`\\[ \\]\` \\*\\*${title.replace(/\./gu, "\\.")} `, "u");
    if (!open.test(text)) throw new Error(`fixture has no open task ${title}`);
    return text.replace(open, `\`[x]\` **${title} `);
  }, content);
}

const SECOND_PART_CLOSED = close(SEED_TASKS, "3.2.b");
const PHASES_CLOSED = close(SEED_TASKS, "3.2.b", "3.2.c", "3.2", "4.1", "4.2")
  .replace("- `[ ]` The change works", "- `[x]` The change works");
const ADDED_AND_CLOSED = PHASES_CLOSED
  .replace("### `[x]` **4.2 Check the second case**", [
    "### `[x]` **4.2 Check the second case**",
    "",
    "### `[x]` **4.3 Check the added case**",
    "",
    "    - `[x]` **4.3.a Reproduce the added case**",
    "",
    "    - `[~]` **4.3.b Record the added case** — covered by 4.3.a",
  ].join("\n"))
  .replace("- `[x]` The change works", "- `[x]` The change works\n\n- `[ ]` The added case holds");

function cursorOf(content: string): TaskListCursor {
  const resolved = resolveTaskListCursor(content);
  if (resolved.status !== "found") throw new Error("fixture has no open task");
  return resolved.cursor;
}

function ok<T>(value: T): Probe<T> {
  return { ok: true, value };
}

function seed(overrides: Partial<CompactionSeed> = {}): CompactionSeed {
  return {
    schemaVersion: 2,
    stateVersion: null,
    emittedAt: "2026-12-08T15:58:40.000Z",
    repoRoot: "/repo",
    branch: "fix/demo",
    head: "a".repeat(40),
    dirty: false,
    activeWorkUnit: "demo",
    metaPath: ".arc/active/meta-demo.md",
    sessionType: "execution",
    currentWorkflow: "process-task-loop",
    taskCursor: cursorOf(SEED_TASKS),
    loadSet: LOAD_SET,
    uncommittedFiles: [],
    locus: { checkoutPath: "/repo", parentCheckoutPath: null },
    ...overrides,
  };
}

function workUnitRow(cursor: TaskListCursorFileResult): DerivedCheckoutRow {
  return {
    kind: "work-unit",
    checkout: { folderPresent: true, path: "/repo", head: "a".repeat(40), branch: "fix/demo", detached: false, primary: true },
    markerGeneration: null,
    parentCheckoutPath: null,
    origin: null,
    identity: null,
    context: {
      kind: "resolved",
      metaPath: ".arc/active/meta-demo.md",
      owner: "andrew",
      branch: "fix/demo",
      sessionType: "execution",
      workflow: "process-task-loop",
      stage: null,
      taskListPath: TASK_LIST,
      taskCursor: cursor,
      cohortDocPath: null,
      loadSet: LOAD_SET,
      integrationBoundary: null,
    },
    lifecycleLocation: "active",
    diagnostics: [],
    subject: { kind: "work-unit", key: "demo" },
  } as DerivedCheckoutRow;
}

function probes(cursor: TaskListCursorFileResult): RecoveryAuditProbeState {
  const row = workUnitRow(cursor);
  const derived: DerivedLocusFrame = {
    roster: [row],
    entering: { kind: "selected", row },
    primaryAvailability: { kind: "occupied", checkoutPath: "/repo", subject: row.subject! },
    identityDiscovery: { kind: "absent" },
    active: { checkoutPath: "/repo", subject: { kind: "work-unit", key: "demo" }, context: row.context! },
  };
  const frame: RecoveryLocusFrame = {
    kind: "resolved",
    subject: { kind: "work-unit", key: "demo" },
    checkoutPath: "/repo",
    parentCheckoutPath: null,
    workflow: "process-task-loop",
    sessionType: "execution",
  };
  return {
    derivedLocusState: ok(derived),
    recoveryFrame: ok(frame),
    dirty: ok({ state: "clean", fileCount: 0 }),
    loadSet: ok(LOAD_SET),
    taskCursor: ok(cursor),
  };
}

async function audit(input: {
  fresh: string;
  probeCursor?: TaskListCursorFileResult;
  evidence?: RecoveryTaskListEvidence;
  seed?: CompactionSeed;
}) {
  const probeCursor = input.probeCursor ?? resolveTaskListCursor(input.fresh) as TaskListCursorFileResult;
  const requested: string[] = [];
  const options: AuditRecoveryStateOptions = {
    seed: input.seed ?? seed(),
    recover: probes(probeCursor),
    freshUncommittedFiles: [],
    freshBranch: "fix/demo",
    freshHead: "a".repeat(40),
    freshRepoRoot: "/repo",
    resolveCommittedProgress: async () => ({ advanced: false, files: new Set() }),
    resolveTaskListEvidence: async (path) => {
      requested.push(path);
      return input.evidence ?? { status: "ok", seed: SEED_TASKS, fresh: input.fresh };
    },
  };
  return { verdict: await auditRecoveryState(options), requested };
}

describe("task-cursor progression since the seed", () => {
  it("accepts the next leaf after the seed's leaf closed", async () => {
    const { verdict, requested } = await audit({ fresh: SECOND_PART_CLOSED });

    expect(requested).toEqual([TASK_LIST]);
    expect(verdict.status).toBe("ready");
    expect(verdict.taskCursor).toMatchObject({ match: true, actual: { status: "found", cursor: cursorOf(SECOND_PART_CLOSED) } });
    expect(verdict.explainedDrift).toContainEqual({
      kind: "task-cursor-progression",
      message: "the task list changed since the seed only by closes and added tasks, so the cursor advance is progression",
      detail: { workUnit: "demo", closed: ["3.2.b"], added: [] },
    });
  });

  it("accepts closes that carry the cursor across parents and phases, ignoring success criteria", async () => {
    const { verdict } = await audit({ fresh: PHASES_CLOSED });

    expect(verdict.status).toBe("ready");
    expect(verdict.taskCursor).toMatchObject({ match: true, actual: { status: "found", cursor: cursorOf(PHASES_CLOSED) } });
    expect(verdict.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "task-cursor-progression",
      detail: { workUnit: "demo", closed: ["3.2", "3.2.b", "3.2.c", "4.1", "4.2"], added: [] },
    }));
  });

  it("accepts tasks added and closed since the seed", async () => {
    const { verdict } = await audit({ fresh: ADDED_AND_CLOSED });

    expect(verdict.status).toBe("ready");
    expect(verdict.explainedDrift).toContainEqual(expect.objectContaining({
      kind: "task-cursor-progression",
      detail: { workUnit: "demo", closed: ["3.2", "3.2.b", "3.2.c", "4.1", "4.2"], added: ["4.3", "4.3.a", "4.3.b"] },
    }));
  });

  it.each([
    ["a closed task reopened", "task 3.1 changed state other than closing",
      close(SEED_TASKS, "3.2.b").replace("### `[x]` **3.1 Prepare", "### `[ ]` **3.1 Prepare")],
    ["a seed task deleted", "a task present at the seed is gone",
      SECOND_PART_CLOSED.replace("    - `[ ]` **3.2.c Write the third part**\n\n", "")],
    ["a seed task retitled", "task 4.1 changed since the seed",
      SECOND_PART_CLOSED.replace("**4.1 Check the first case**", "**4.1 Check another case**")],
    ["seed tasks reordered", "tasks present at the seed moved out of order", SECOND_PART_CLOSED
      .replace("### `[ ]` **4.1 Check the first case**", "### `[ ]` **4.0 placeholder**")
      .replace("### `[ ]` **4.2 Check the second case**", "### `[ ]` **4.1 Check the first case**")
      .replace("### `[ ]` **4.0 placeholder**", "### `[ ]` **4.2 Check the second case**")],
    ["an open task is added before the seed's open leaf", "the seed's task is still open", SEED_TASKS.replace(
      "    - `[ ]` **3.2.b Write the second part**",
      "    - `[ ]` **3.2.d Write an inserted part**\n\n    - `[ ]` **3.2.b Write the second part**",
    )],
    ["an open task is inserted before the seed's closed leaf", "the live cursor is not after the seed's task",
      SECOND_PART_CLOSED.replace(
        "    - `[x]` **3.2.b Write the second part**",
        "    - `[ ]` **3.2.d Write an inserted part**\n\n    - `[x]` **3.2.b Write the second part**",
      )],
  ])("stops when %s", async (_case, why, fresh) => {
    const { verdict } = await audit({ fresh });

    expect(verdict.status).toBe("stop");
    expect(verdict.stopReasons).toContainEqual(expect.objectContaining({
      kind: "task-cursor-mismatch",
      detail: expect.objectContaining({ progression: why }),
    }));
    expect(verdict.explainedDrift).not.toContainEqual(expect.objectContaining({ kind: "task-cursor-progression" }));
  });

  it("stops when every task closed since the seed, leaving no open task", async () => {
    const allClosed = close(PHASES_CLOSED, "5.1");
    const { verdict, requested } = await audit({ fresh: allClosed, probeCursor: { status: "no-open-task" } });

    expect(verdict.status).toBe("stop");
    expect(verdict.stopReasons).toContainEqual(expect.objectContaining({ kind: expect.stringMatching(/^task-cursor-/u) }));
    expect(requested).toEqual([]);
  });

  it("stops when the live cursor differs from the store's task list, as after an unsaved edit", async () => {
    const { verdict } = await audit({
      fresh: SECOND_PART_CLOSED,
      probeCursor: { status: "found", cursor: cursorOf(PHASES_CLOSED) },
    });

    expect(verdict.stopReasons).toContainEqual(expect.objectContaining({
      kind: "task-cursor-mismatch",
      detail: expect.objectContaining({ progression: "the live cursor is not the stored task list's first open task" }),
    }));
  });

  it("stops when the seed's cursor is not the stored task list's cursor at the seed", async () => {
    const { verdict } = await audit({
      fresh: PHASES_CLOSED,
      seed: seed({ taskCursor: cursorOf(SECOND_PART_CLOSED) }),
      evidence: { status: "ok", seed: SEED_TASKS, fresh: PHASES_CLOSED },
    });

    expect(verdict.stopReasons).toContainEqual(expect.objectContaining({
      kind: "task-cursor-mismatch",
      detail: expect.objectContaining({ progression: "the seed's cursor is not the stored task list's cursor at the seed" }),
    }));
  });

  it("stops, naming why, when the task-list history is unavailable", async () => {
    const { verdict } = await audit({
      fresh: SECOND_PART_CLOSED,
      evidence: { status: "unavailable", message: "The recovery seed has no state version." },
    });

    expect(verdict.stopReasons).toContainEqual(expect.objectContaining({
      kind: "task-cursor-mismatch",
      detail: expect.objectContaining({ progression: "The recovery seed has no state version." }),
    }));
  });

  it("stops when the stored task list has no seed-time copy", async () => {
    const { verdict } = await audit({
      fresh: SECOND_PART_CLOSED,
      evidence: { status: "ok", seed: null, fresh: SECOND_PART_CLOSED },
    });

    expect(verdict.stopReasons).toContainEqual(expect.objectContaining({
      kind: "task-cursor-mismatch",
      detail: expect.objectContaining({ progression: "the task list has no copy at the seed" }),
    }));
  });

  it("reads no history when the cursor did not move", async () => {
    const { verdict, requested } = await audit({ fresh: SEED_TASKS });

    expect(verdict.status).toBe("ready");
    expect(requested).toEqual([]);
  });
});
