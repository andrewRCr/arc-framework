/**
 * Recovery's reading of a task cursor that moved since the compaction seed: an advance explained by task closes since
 * the seed is progression, and any other change to the task list leaves the cursor mismatch standing.
 *
 * @module
 */

import type { CompactionSeed } from "../compaction-seed/schema.js";
import { resolveTaskListCursor, type TaskListCursor } from "../task-list/cursor.js";
import type { TaskMarker } from "../task-list/scanner.js";
import {
  sameCursorItems,
  strictlyIncreasing,
  structuralTasks,
  uniqueTasks,
  type RecoveryTaskListEvidenceResolver,
  type StructuralTask,
} from "./integration-correction.js";
import type { RecoveryAuditProbeState } from "./audit.js";

/** Whether the task-list history since the seed explains a moved cursor. */
export type TaskCursorProgression =
  | { readonly status: "not-applicable" }
  | { readonly status: "unexplained"; readonly message: string }
  | {
      readonly status: "explained";
      readonly workUnit: string;
      readonly closed: readonly string[];
      readonly added: readonly string[];
    };

const TERMINAL: ReadonlySet<TaskMarker> = new Set(["x", "~"]);

/**
 * Explain a cursor that moved since the seed in a work unit's own checkout outside integration, from the stored task
 * list at the seed's state version and now: every seed task is kept in order with its kind, title and parent; every
 * marker change on one is a close; the seed's leaf is closed; and the live cursor is the stored list's first open leaf,
 * after the seed's.
 *
 * @param input - Seed, fresh probes and the checkout-bound task-list history reader.
 * @returns The closed and added task ids when the history explains the advance, or why it does not.
 */
export async function explainTaskCursorProgression(input: {
  seed: CompactionSeed;
  recover: RecoveryAuditProbeState;
  resolveTaskListEvidence?: RecoveryTaskListEvidenceResolver;
}): Promise<TaskCursorProgression> {
  const { seed, recover } = input;
  const expected = seed.taskCursor;
  const actual = recover.taskCursor?.ok === true ? recover.taskCursor.value : null;
  if (expected === null || actual?.status !== "found" || sameCursorItems(expected, actual.cursor)) {
    return { status: "not-applicable" };
  }
  if (!recover.recoveryFrame.ok || recover.recoveryFrame.value.kind !== "resolved") return { status: "not-applicable" };
  const frame = recover.recoveryFrame.value;
  if (seed.sessionType === "integration" || frame.sessionType === "integration"
    || frame.sessionType !== seed.sessionType || frame.workflow !== seed.currentWorkflow) {
    return { status: "not-applicable" };
  }
  const taskListPath = seedTaskListPath(seed, recover);
  if (taskListPath === null || seed.activeWorkUnit === null) {
    return { status: "unexplained", message: "the seed's design unit is not this checkout's own" };
  }
  if (input.resolveTaskListEvidence === undefined) {
    return { status: "unexplained", message: "task-list history is unavailable to recovery" };
  }
  let evidence;
  try {
    evidence = await input.resolveTaskListEvidence(taskListPath);
  } catch (error) {
    return { status: "unexplained", message: error instanceof Error ? error.message : String(error) };
  }
  if (evidence.status === "unavailable") return { status: "unexplained", message: evidence.message };
  if (evidence.seed === null) return { status: "unexplained", message: "the task list has no copy at the seed" };
  const proof = provesClosesSinceSeed(expected, actual.cursor, evidence.seed, evidence.fresh);
  return typeof proof === "string"
    ? { status: "unexplained", message: proof }
    : { status: "explained", workUnit: seed.activeWorkUnit, ...proof };
}

// Only the work unit's own checkout: an Errand inheriting its parent's cursor keeps the plain comparison.
function seedTaskListPath(seed: CompactionSeed, recover: RecoveryAuditProbeState): string | null {
  if (!recover.derivedLocusState.ok) return null;
  const entering = recover.derivedLocusState.value.entering;
  return entering.kind === "selected" && entering.row.kind === "work-unit" && entering.row.subject.kind === "work-unit"
    && entering.row.subject.key === seed.activeWorkUnit && entering.row.context?.metaPath === seed.metaPath
    ? entering.row.context.taskListPath
    : null;
}

function provesClosesSinceSeed(
  expected: TaskListCursor,
  live: TaskListCursor,
  seedContent: string,
  freshContent: string,
): { closed: string[]; added: string[] } | string {
  const seedCursor = resolveTaskListCursor(seedContent);
  if (seedCursor.status !== "found" || !sameCursorItems(seedCursor.cursor, expected)) {
    return "the seed's cursor is not the stored task list's cursor at the seed";
  }
  const freshCursor = resolveTaskListCursor(freshContent);
  if (freshCursor.status !== "found" || !sameCursorItems(freshCursor.cursor, live)) {
    return "the live cursor is not the stored task list's first open task";
  }
  const seedTasks = structuralTasks(seedContent);
  const freshTasks = structuralTasks(freshContent);
  const seedById = seedTasks === null ? null : uniqueTasks(seedTasks);
  const freshById = freshTasks === null ? null : uniqueTasks(freshTasks);
  if (seedTasks === null || freshTasks === null || seedById === null || freshById === null) {
    return "the stored task list does not scan";
  }
  const closed = closesOnly(seedTasks, freshById);
  if (typeof closed === "string") return closed;
  const seedLeaf = freshById.get(expected.leaf.id);
  const liveLeaf = freshById.get(live.leaf.id);
  if (seedLeaf === undefined || !TERMINAL.has(seedLeaf.marker)) return "the seed's task is still open";
  if (liveLeaf === undefined || liveLeaf.line <= seedLeaf.line) return "the live cursor is not after the seed's task";
  const added = freshTasks.filter((task) => !seedById.has(task.id)).map((task) => task.id);
  return { closed: closed.sort(byId), added: added.sort(byId) };
}

function closesOnly(seedTasks: readonly StructuralTask[], freshById: ReadonlyMap<string, StructuralTask>): string[] | string {
  const kept = seedTasks.map((task) => freshById.get(task.id));
  if (kept.some((task) => task === undefined)) return "a task present at the seed is gone";
  if (!strictlyIncreasing(kept.map((task) => task?.line ?? 0))) return "tasks present at the seed moved out of order";
  const closed: string[] = [];
  for (const before of seedTasks) {
    const after = freshById.get(before.id);
    if (after === undefined || !sameShape(before, after)) return `task ${before.id} changed since the seed`;
    if (after.marker === before.marker) continue;
    if (before.marker !== " " || !TERMINAL.has(after.marker)) return `task ${before.id} changed state other than closing`;
    closed.push(before.id);
  }
  return closed;
}

function sameShape(before: StructuralTask, after: StructuralTask): boolean {
  return before.kind === after.kind && before.title === after.title && before.parentId === after.parentId;
}

function byId(left: string, right: string): number {
  return left.localeCompare(right, "en", { numeric: true });
}
