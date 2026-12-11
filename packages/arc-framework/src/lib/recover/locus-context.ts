/** Recovery projection from one exact entering-checkout frame. */

import { posix, win32 } from "node:path";
import { z } from "zod";

import { SlugSchema } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import { resolveLoadSetManifest } from "../load-set/projection.js";
import type { LoadSetManifest } from "../load-set/types.js";
import type { DerivedCheckoutRow } from "../locus/derived-roster.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import type { DerivedCheckoutSubject } from "../locus/role-derivation.js";
import {
  LocusAbsolutePathSchema,
  LocusOpaqueTextSchema,
  LocusTokenSchema,
} from "../locus/schema/index.js";
import type { TaskListCursorFileResult } from "../task-list/file-cursor.js";

/** Recovery workflow loaded for Errand sessions. */
export const RUN_ERRAND_WORKFLOW_PATH = posix.join(
  resolveArcPath({ kind: "procedure-root", family: "workflows" }),
  "arc/supplemental/run-errand.md",
);

/** Recovery workflow loaded for planning-groom sessions. */
export const DRAFT_DESIGN_WORKFLOW_PATH = posix.join(
  resolveArcPath({ kind: "procedure-root", family: "workflows" }),
  "arc/draft-design.md",
);

/** Recovery workflow loaded for housekeeping sessions. */
export const DRAIN_INBOX_WORKFLOW_PATH = posix.join(
  resolveArcPath({ kind: "procedure-root", family: "workflows" }),
  "arc/supplemental/drain-inbox.md",
);

const WorkUnitSubjectSchema = z.strictObject({
  kind: z.literal("work-unit"),
  key: LocusOpaqueTextSchema,
});

const TransientSubjectSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("partial-errand"), key: LocusOpaqueTextSchema, claimId: z.null() }),
  z.strictObject({
    kind: z.enum(["errand", "groom", "housekeep"]),
    key: LocusOpaqueTextSchema,
    claimId: LocusTokenSchema,
  }),
]);

const RecoverySubjectSchema = z.union([WorkUnitSubjectSchema, TransientSubjectSchema]);

/** Deterministic recovery frame selected from the exact entering checkout. */
export const RecoveryLocusFrameSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("none"),
    subject: z.null(),
    checkoutPath: LocusAbsolutePathSchema,
    parentCheckoutPath: z.null(),
    workflow: z.null(),
    sessionType: z.null(),
  }),
  z.strictObject({
    kind: z.literal("resolved"),
    subject: RecoverySubjectSchema,
    checkoutPath: LocusAbsolutePathSchema,
    parentCheckoutPath: LocusAbsolutePathSchema.nullable(),
    workflow: LocusOpaqueTextSchema,
    sessionType: z.enum(["planning", "execution", "prepublication", "integration"]).nullable(),
  }),
]);

export type RecoveryLocusFrame = z.infer<typeof RecoveryLocusFrameSchema>;

/** Internal projection consumed by the recover envelope composer. */
export interface RecoveryLocusContext {
  frame: RecoveryLocusFrame;
  loadSet: LoadSetManifest;
  taskCursor: TaskListCursorFileResult | null;
}

/** Fail-closed error raised when the entering checkout cannot establish its role. */
export class RecoveryLocusContextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecoveryLocusContextError";
  }
}

/**
 * Derive recovery workflow and context from the shared entering-checkout frame.
 *
 * @param options - Fresh derived frame plus identity-global context pointers
 * @returns The selected recovery frame, ordered load set, and task cursor
 */
export function deriveRecoveryLocusContext(options: {
  state: DerivedLocusFrame;
  identity: string | null;
  workingMemoryPath: string | null;
}): RecoveryLocusContext {
  const entering = options.state.entering;
  if (entering.kind === "unresolved") {
    throw new RecoveryLocusContextError(`Entering checkout is unresolved: ${entering.checkoutPath}`);
  }
  const row = entering.row;
  if (row.kind === "unresolved-checkout") {
    throw new RecoveryLocusContextError(`Entering checkout facts are unresolved: ${row.checkout.path}`);
  }
  if (row.kind === "work-unit" && row.subject.kind === "work-unit") {
    return workUnitContext(row, row.subject);
  }
  if (row.kind === "transient" && row.subject.kind !== "work-unit") {
    return transientContext(options, row, row.subject);
  }
  return {
    frame: RecoveryLocusFrameSchema.parse({
      kind: "none",
      subject: null,
      checkoutPath: row.checkout.path,
      parentCheckoutPath: null,
      workflow: null,
      sessionType: null,
    }),
    loadSet: baseLoadSet(options),
    taskCursor: null,
  };
}

function workUnitContext(
  row: DerivedCheckoutRow,
  subject: Extract<DerivedCheckoutSubject, { kind: "work-unit" }>,
): RecoveryLocusContext {
  const context = requireWorkUnitContext(row, "entering");
  return {
    frame: RecoveryLocusFrameSchema.parse({
      kind: "resolved",
      subject: { kind: subject.kind, key: subject.key },
      checkoutPath: row.checkout.path,
      parentCheckoutPath: null,
      workflow: recoveryWorkflowForWorkUnit(context),
      sessionType: context.sessionType,
    }),
    loadSet: context.loadSet,
    taskCursor: context.sessionType === "planning" ? null : context.taskCursor,
  };
}

function transientContext(
  options: {
    state: DerivedLocusFrame;
    identity: string | null;
    workingMemoryPath: string | null;
  },
  row: DerivedCheckoutRow,
  subject: Exclude<DerivedCheckoutSubject, { kind: "work-unit" }>,
): RecoveryLocusContext {
  const parent = resolveParentWorkUnit(options.state.roster, row.parentCheckoutPath);
  const workflow = transientWorkflow(subject);
  const parentLoadSet = parent === null || row.parentCheckoutPath === null ? null
    : anchorParentArtifacts(parent, row.parentCheckoutPath, options.identity);
  return {
    frame: RecoveryLocusFrameSchema.parse({
      kind: "resolved",
      subject,
      checkoutPath: row.checkout.path,
      parentCheckoutPath: row.parentCheckoutPath,
      workflow: workflow.name,
      sessionType: parent?.sessionType ?? null,
    }),
    loadSet: appendRecoveryWorkflow(parentLoadSet ?? baseLoadSet(options), workflow.path),
    taskCursor: parent?.sessionType === "planning" ? null : parent?.taskCursor ?? null,
  };
}

type RecoveryParentWorkUnitContext = NonNullable<DerivedCheckoutRow["context"]> & { workflow: string; workUnit: string };

/**
 * Anchor the parent work unit's own artifacts to the parent checkout.
 *
 * A transient's recovery reads from its own checkout, where the parent's meta, task list, session notes, and cohort
 * document do not exist. The shared ARC context and workflows stay checkout-relative.
 */
function anchorParentArtifacts(
  parent: RecoveryParentWorkUnitContext,
  parentCheckoutPath: string,
  identity: string | null,
): LoadSetManifest {
  const owned = new Set([
    parent.metaPath,
    parent.taskListPath,
    parent.cohortDocPath,
    parentSessionNotesPath(parent.workUnit, identity),
  ]);
  return {
    manifestVersion: parent.loadSet.manifestVersion,
    entries: parent.loadSet.entries.map((entry) => owned.has(entry.path)
      ? { ...entry, path: anchorParentPath(parentCheckoutPath, entry.path) }
      : entry),
  };
}

/**
 * Resolve a parent-owned load-set path from the parent checkout, joined in the checkout path's own style.
 *
 * @param parentCheckoutPath - The transient's marker parent checkout
 * @param path - A path the parent's load set names; an absolute path is returned unchanged
 * @returns The path a transient's recovery reads the parent artifact from
 */
export function anchorParentPath(parentCheckoutPath: string, path: string): string {
  if (posix.isAbsolute(path) || win32.isAbsolute(path)) return path;
  return parentCheckoutPath.startsWith("/") ? posix.join(parentCheckoutPath, path) : win32.join(parentCheckoutPath, path);
}

function parentSessionNotesPath(workUnit: string, identity: string | null): string | null {
  const owner = SlugSchema.safeParse(identity);
  const unit = SlugSchema.safeParse(workUnit);
  if (!owner.success || !unit.success) return null;
  return resolveArcPath({
    kind: "user-document",
    identity: owner.data,
    document: { kind: "session-notes", workUnit: unit.data },
  });
}

/** Resolve inherited context only for the exact selected transient and its healthy marker parent. */
export function resolveRecoveryParentContext(state: DerivedLocusFrame, frame: RecoveryLocusFrame): RecoveryParentWorkUnitContext | null {
  if (frame.kind !== "resolved" || frame.subject.kind === "work-unit" || state.entering.kind !== "selected") return null;
  const row = state.entering.row;
  if (row.kind !== "transient" || row.subject.kind === "work-unit"
    || row.checkout.path !== frame.checkoutPath || row.parentCheckoutPath !== frame.parentCheckoutPath
    || row.subject.kind !== frame.subject.kind || row.subject.key !== frame.subject.key
    || row.subject.claimId !== frame.subject.claimId || transientWorkflow(row.subject).name !== frame.workflow) return null;
  const parent = resolveParentWorkUnit(state.roster, row.parentCheckoutPath);
  return parent?.sessionType === frame.sessionType ? parent : null;
}

function resolveParentWorkUnit(
  rows: readonly DerivedCheckoutRow[],
  parentCheckoutPath: string | null,
): RecoveryParentWorkUnitContext | null {
  if (parentCheckoutPath === null) return null;
  const matches = rows.filter((row) => row.checkout.path === parentCheckoutPath);
  const parent = matches.length === 1 ? matches[0] : undefined;
  if (parent === undefined
    || parent.kind !== "work-unit"
    || parent.subject.kind !== "work-unit"
    || parent.diagnostics.length > 0
    || parent.context === null
    || parent.context.workflow === null) return null;
  return { ...parent.context, workflow: parent.context.workflow, workUnit: parent.subject.key };
}

function requireWorkUnitContext(
  row: DerivedCheckoutRow,
  label: string,
): NonNullable<DerivedCheckoutRow["context"]> & { workflow: string } {
  if (row.context === null || row.context.workflow === null) {
    throw new RecoveryLocusContextError(`Selected ${label} design-unit projection is incomplete`);
  }
  return { ...row.context, workflow: row.context.workflow };
}

function recoveryWorkflowForWorkUnit(
  context: NonNullable<DerivedCheckoutRow["context"]> & { workflow: string },
): string {
  if (context.sessionType !== "planning") return context.workflow;
  if (context.stage === null) {
    throw new RecoveryLocusContextError("Selected planning design-unit projection has no stage");
  }
  return context.stage;
}

/** Resolve the owning workflow for an already selected transient subject. */
export function transientWorkflow(
  subject: Exclude<DerivedCheckoutSubject, { kind: "work-unit" }>,
): { name: string; path: string } {
  switch (subject.kind) {
    case "errand":
    case "partial-errand":
      return { name: "run-errand", path: RUN_ERRAND_WORKFLOW_PATH };
    case "groom":
      return { name: "draft-design", path: DRAFT_DESIGN_WORKFLOW_PATH };
    case "housekeep":
      return { name: "drain-inbox", path: DRAIN_INBOX_WORKFLOW_PATH };
  }
}

function baseLoadSet(options: {
  identity: string | null;
  workingMemoryPath: string | null;
}): LoadSetManifest {
  return resolveLoadSetManifest({
    identity: options.identity,
    workingMemoryPath: options.workingMemoryPath,
    activeWorkUnit: null,
    metaPath: null,
    sessionType: null,
    planningStage: null,
    taskListPath: null,
    cohortDocPath: null,
  });
}

/** Append one governing recovery workflow without duplicating an existing entry. */
export function appendRecoveryWorkflow(loadSet: LoadSetManifest, path: string): LoadSetManifest {
  if (loadSet.entries.some((entry) => entry.path === path)) return loadSet;
  return {
    manifestVersion: loadSet.manifestVersion,
    entries: [...loadSet.entries, { path, readMode: { kind: "full" } }],
  };
}
