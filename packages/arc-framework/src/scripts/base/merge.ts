/** Exact-base, append-only merge procedure. */

import { z } from "zod";

import { spineRemedy } from "../integration/spine-refusal.js";
import { ReviewContinuationSchema } from "../review-gate/core/review-continuation.js";
import { ErrandApprovalAskedAgainSchema } from "../integration/merge-approval-measure.js";
import { OverlappingReconcileSchema, performedReconcile, skippedReconcile } from "./reconcile-measure.js";

const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

export const BaseMergeInputSchema = z.strictObject({
  expectedBase: ObjectIdSchema,
  expectedHead: ObjectIdSchema,
});
export type BaseMergeInput = z.infer<typeof BaseMergeInputSchema>;

const BaseMergeResultCommon = {
  schemaVersion: z.literal(1),
  mode: z.literal("base-merge"),
};
const DetailSchema = z.string().trim().min(1).max(4_096);
const BaseMergeCoordinatesSchema = z.strictObject({
  expectedBase: ObjectIdSchema.nullable(),
  expectedHead: ObjectIdSchema.nullable(),
  actualBase: ObjectIdSchema.nullable(),
  actualHead: ObjectIdSchema.nullable(),
});
const BaseMergeContinuationSchema = z.union([
  z.strictObject({ kind: z.literal("remedy"), remedy: ReviewContinuationSchema }),
  z.strictObject({ kind: z.literal("terminal-explanation"), terminalExplanation: DetailSchema }),
]);
/** Lockfiles not named `*.lock`, whose change means installed dependencies may no longer match the checkout. */
const DEPENDENCY_LOCKFILES = new Set([
  "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "bun.lockb", "go.sum", "packages.lock.json",
  "Package.resolved", "gradle.lockfile", ".terraform.lock.hcl",
]);
const REINSTALL_REMEDY = "reinstall dependencies before running checks";
const isDependencyLockfile = (name: string): boolean => name.endsWith(".lock") || DEPENDENCY_LOCKFILES.has(name);
const DependencyChangeSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("changed"),
    paths: z.array(z.string().min(1)).min(1),
    detail: DetailSchema,
  }),
  z.strictObject({ status: z.literal("unknown"), detail: DetailSchema }),
]).nullable();
type DependencyChange = z.infer<typeof DependencyChangeSchema>;
const BaseMergeNonSuccessCommon = {
  ...BaseMergeResultCommon,
  detail: DetailSchema,
  coordinates: BaseMergeCoordinatesSchema,
  continuation: BaseMergeContinuationSchema,
};

export const MergedBaseResultSchema = z.strictObject({
  ...BaseMergeResultCommon,
  state: z.literal("merged"),
  nextAction: z.literal("run-quality-gates"),
  expectedBase: ObjectIdSchema,
  expectedHead: ObjectIdSchema,
  actualHead: ObjectIdSchema,
  dependencyChange: DependencyChangeSchema,
  overlappingReconcile: OverlappingReconcileSchema.optional(),
  approvalAskedAgain: ErrandApprovalAskedAgainSchema.optional(),
});

export const BaseMergeResultSchema = z.discriminatedUnion("state", [
  MergedBaseResultSchema,
  z.strictObject({
    ...BaseMergeResultCommon,
    state: z.literal("skipped-clean"),
    nextAction: z.literal("continue-reconcile"),
    expectedBase: ObjectIdSchema,
    expectedHead: ObjectIdSchema,
    overlappingReconcile: OverlappingReconcileSchema.optional(),
  }),
  z.strictObject({
    ...BaseMergeNonSuccessCommon,
    state: z.literal("base-moved"),
    reason: z.literal("base-moved"),
    nextAction: z.literal("rerun-checkpoint"),
    expectedBase: ObjectIdSchema,
    expectedHead: ObjectIdSchema,
    actualBase: ObjectIdSchema,
    actualHead: ObjectIdSchema,
  }),
  z.strictObject({
    ...BaseMergeNonSuccessCommon,
    state: z.literal("head-moved"),
    reason: z.literal("head-moved"),
    nextAction: z.literal("rerun-checkpoint"),
    expectedBase: ObjectIdSchema,
    expectedHead: ObjectIdSchema,
    actualBase: ObjectIdSchema,
    actualHead: ObjectIdSchema,
  }),
  z.strictObject({
    ...BaseMergeNonSuccessCommon,
    state: z.literal("head-contained-by-base"),
    reason: z.literal("head-contained-by-base"),
    nextAction: z.literal("rerun-checkpoint"),
    expectedBase: ObjectIdSchema,
    expectedHead: ObjectIdSchema,
    actualBase: ObjectIdSchema,
    actualHead: ObjectIdSchema,
  }),
  z.strictObject({
    ...BaseMergeNonSuccessCommon,
    state: z.literal("conflict"),
    reason: z.literal("merge-conflict"),
    nextAction: z.literal("stop"),
    expectedBase: ObjectIdSchema,
    expectedHead: ObjectIdSchema,
    actualBase: ObjectIdSchema,
    actualHead: ObjectIdSchema,
    conflictedPaths: z.array(z.string().min(1)).min(1).optional(),
  }),
  z.strictObject({
    ...BaseMergeNonSuccessCommon,
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    reason: z.enum(["invalid-input", "operational-failure"]),
    expectedBase: ObjectIdSchema.nullable(),
    expectedHead: ObjectIdSchema.nullable(),
    actualBase: ObjectIdSchema.nullable(),
    actualHead: ObjectIdSchema.nullable(),
  }),
]);
export type BaseMergeResult = z.infer<typeof BaseMergeResultSchema>;

/** Mutable repository boundary used by the exact-base merge reducer. */
export interface BaseMergePort {
  refreshBase(): Promise<string>;
  refreshHead(): Promise<string>;
  isAncestor(ancestorOid: string, descendantOid: string): Promise<boolean>;
  mergeAppendOnly(baseOid: string, headOid: string): Promise<
    | { status: "merged"; headOid: string }
    | { status: "conflict"; detail: string; conflictedPaths?: string[] }
    | { status: "head-moved"; actualHead: string }
  >;
  changedPaths(fromOid: string, toOid: string): Promise<string[]>;
}

type EndpointObservation = { actualBase: string; actualHead: string };
type EndpointObservationResult =
  | ({ status: "available" } & EndpointObservation)
  | {
      status: "unavailable";
      error: unknown;
      actualBase: string | null;
      actualHead: null;
    };

async function observeEndpoints(port: BaseMergePort): Promise<EndpointObservationResult> {
  let actualBase: string;
  try {
    actualBase = ObjectIdSchema.parse(await port.refreshBase());
  } catch (error) {
    return { status: "unavailable", error, actualBase: null, actualHead: null };
  }
  try {
    return {
      status: "available",
      actualBase,
      actualHead: ObjectIdSchema.parse(await port.refreshHead()),
    };
  } catch (error) {
    return { status: "unavailable", error, actualBase, actualHead: null };
  }
}

function endpointMovement(
  request: BaseMergeInput,
  observation: { actualBase: string; actualHead: string },
): BaseMergeResult | null {
  if (observation.actualBase !== request.expectedBase) {
    return {
      schemaVersion: 1,
      mode: "base-merge",
      state: "base-moved",
      reason: "base-moved",
      nextAction: "rerun-checkpoint",
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualBase: observation.actualBase,
      actualHead: observation.actualHead,
      detail: "The configured base moved after the checkpoint authorized the merge.",
      coordinates: coordinates(request, observation),
      continuation: checkpointTerminalContinuation(),
    };
  }
  if (observation.actualHead !== request.expectedHead) {
    return {
      schemaVersion: 1,
      mode: "base-merge",
      state: "head-moved",
      reason: "head-moved",
      nextAction: "rerun-checkpoint",
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualBase: observation.actualBase,
      actualHead: observation.actualHead,
      detail: "The local Candidate head moved after the checkpoint authorized the merge.",
      coordinates: coordinates(request, observation),
      continuation: checkpointTerminalContinuation(),
    };
  }
  return null;
}

/**
 * Merge only the base revision approved by the preceding checkpoint. Its result names the endpoints of a reconcile it
 * performed; the plan that called for the reconcile is not among its inputs, so the overlap it answers is the caller's.
 */
export async function mergeExpectedBase(input: BaseMergeInput, port: BaseMergePort): Promise<BaseMergeResult> {
  const result = await mergeExactBase(input, port);
  if (result.state === "skipped-clean") {
    return { ...result, overlappingReconcile: skippedReconcile("arc base merge", result.expectedBase, result.expectedHead) };
  }
  return result.state !== "merged" ? result : { ...result, overlappingReconcile: performedReconcile("arc base merge",
    { base: result.expectedBase, head: result.expectedHead, mergedHead: result.actualHead }, undefined,
    "This merge is given its two commits and not the plan that called for it, so the overlap it answers is not observed here.") };
}

async function mergeExactBase(
  input: BaseMergeInput,
  port: BaseMergePort,
): Promise<BaseMergeResult> {
  const request = BaseMergeInputSchema.parse(input);
  let endpointRead = await observeEndpoints(port);
  if (endpointRead.status === "unavailable") {
    return blockedBaseMergeResult({
      reason: "operational-failure",
      detail: endpointRead.error,
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualBase: endpointRead.actualBase,
      actualHead: endpointRead.actualHead,
    });
  }
  let observation: EndpointObservation = endpointRead;
  const initialMovement = endpointMovement(request, observation);
  if (initialMovement !== null) return initialMovement;
  let containsBase: boolean;
  try {
    containsBase = await port.isAncestor(request.expectedBase, request.expectedHead);
  } catch (error) {
    return blocked(request.expectedBase, request.expectedHead, error, observation);
  }
  if (containsBase) {
    return {
      schemaVersion: 1,
      mode: "base-merge",
      state: "skipped-clean",
      nextAction: "continue-reconcile",
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
    };
  }
  let containsHead: boolean;
  try {
    containsHead = await port.isAncestor(request.expectedHead, request.expectedBase);
  } catch (error) {
    return blocked(request.expectedBase, request.expectedHead, error, observation);
  }
  if (containsHead) {
    return {
      schemaVersion: 1,
      mode: "base-merge",
      state: "head-contained-by-base",
      reason: "head-contained-by-base",
      nextAction: "rerun-checkpoint",
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualBase: observation.actualBase,
      actualHead: observation.actualHead,
      detail: "The approved Candidate head is already contained by the refreshed base.",
      coordinates: coordinates(request, observation),
      continuation: checkpointTerminalContinuation(),
    };
  }
  endpointRead = await observeEndpoints(port);
  if (endpointRead.status === "unavailable") {
    return blockedBaseMergeResult({
      reason: "operational-failure",
      detail: endpointRead.error,
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualBase: endpointRead.actualBase,
      actualHead: endpointRead.actualHead,
    });
  }
  observation = endpointRead;
  const preMergeMovement = endpointMovement(request, observation);
  if (preMergeMovement !== null) return preMergeMovement;
  let outcome: Awaited<ReturnType<BaseMergePort["mergeAppendOnly"]>>;
  try {
    outcome = await port.mergeAppendOnly(
      request.expectedBase,
      request.expectedHead,
    );
  } catch (error) {
    return blocked(request.expectedBase, request.expectedHead, error, observation);
  }
  if (outcome.status === "head-moved") {
    const actualHead = ObjectIdSchema.safeParse(outcome.actualHead);
    if (!actualHead.success) {
      return blocked(request.expectedBase, request.expectedHead, actualHead.error, observation);
    }
    return {
      schemaVersion: 1,
      mode: "base-merge",
      state: "head-moved",
      reason: "head-moved",
      nextAction: "rerun-checkpoint",
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualBase: observation.actualBase,
      actualHead: actualHead.data,
      detail: "The local Candidate head moved immediately before the append-only merge.",
      coordinates: coordinates(request, { actualBase: observation.actualBase, actualHead: actualHead.data }),
      continuation: checkpointTerminalContinuation(),
    };
  }
  if (outcome.status === "merged") {
    const actualHead = ObjectIdSchema.safeParse(outcome.headOid);
    if (!actualHead.success) {
      return blocked(request.expectedBase, request.expectedHead, actualHead.error, observation);
    }
    return {
      schemaVersion: 1,
      mode: "base-merge",
      state: "merged",
      nextAction: "run-quality-gates",
      expectedBase: request.expectedBase,
      expectedHead: request.expectedHead,
      actualHead: actualHead.data,
      dependencyChange: await readBaseMergeDependencyChange(port, request.expectedHead, actualHead.data),
    };
  }
  return projectBaseMergeConflict(request, observation, outcome);
}

function projectBaseMergeConflict(
  request: BaseMergeInput,
  observation: EndpointObservation,
  outcome: { detail: string; conflictedPaths?: string[] },
): BaseMergeResult {
  return {
    schemaVersion: 1,
    mode: "base-merge",
    state: "conflict",
    reason: "merge-conflict",
    nextAction: "stop",
    expectedBase: request.expectedBase,
    expectedHead: request.expectedHead,
    actualBase: observation.actualBase,
    actualHead: observation.actualHead,
    detail: sanitizeBaseMergeDetail(outcome.detail),
    ...(outcome.conflictedPaths === undefined ? {} : { conflictedPaths: outcome.conflictedPaths }),
    coordinates: coordinates(request, observation),
    continuation: {
      kind: "terminal-explanation",
      terminalExplanation: "No safe automated continuation exists; resolve the conflict and recompose the owning checkpoint.",
    },
  };
}

/** report lockfiles changed by an append-only base merge */
export async function readBaseMergeDependencyChange(
  port: BaseMergePort,
  fromOid: string,
  toOid: string,
): Promise<DependencyChange> {
  let changed: string[];
  try {
    changed = await port.changedPaths(fromOid, toOid);
  } catch (error) {
    return {
      status: "unknown",
      detail: sanitizeBaseMergeDetail(
        `Could not read which files the merge changed (${sanitizeBaseMergeDetail(error)}); ${REINSTALL_REMEDY}.`,
      ),
    };
  }
  const paths = changed.filter((path) => isDependencyLockfile(path.slice(path.lastIndexOf("/") + 1))).sort();
  if (paths.length === 0) return null;
  return {
    status: "changed",
    paths,
    detail: sanitizeBaseMergeDetail(`The absorbed base changed ${paths.join(", ")}; ${REINSTALL_REMEDY}.`),
  };
}

function coordinates(
  request: { expectedBase: string | null; expectedHead: string | null },
  observation?: { actualBase: string | null; actualHead: string | null },
) {
  return {
    expectedBase: request.expectedBase,
    expectedHead: request.expectedHead,
    actualBase: observation?.actualBase ?? null,
    actualHead: observation?.actualHead ?? null,
  };
}

function checkpointTerminalContinuation() {
  return {
    kind: "terminal-explanation" as const,
    terminalExplanation: "This command has no design-unit identity; recompose the owning checkpoint before retrying.",
  };
}

/** Normalize one agent-facing base-merge diagnostic. */
export function sanitizeBaseMergeDetail(value: unknown): string {
  const detail = (value instanceof Error ? value.message : String(value)).replace(/\s+/gu, " ").trim();
  return detail.slice(0, 4_096) || "The base-merge operation failed without diagnostic detail.";
}

/** Compose a schema-valid blocked base-merge result at a handler or adapter boundary. */
export function blockedBaseMergeResult(input: {
  reason: "invalid-input" | "operational-failure";
  detail: unknown;
  expectedBase: string | null;
  expectedHead: string | null;
  actualBase?: string | null;
  actualHead?: string | null;
}): Extract<BaseMergeResult, { state: "blocked" }> {
  const observation = { actualBase: input.actualBase ?? null, actualHead: input.actualHead ?? null };
  return {
    schemaVersion: 1,
    mode: "base-merge",
    state: "blocked",
    nextAction: "stop",
    reason: input.reason,
    detail: sanitizeBaseMergeDetail(input.detail),
    expectedBase: input.expectedBase,
    expectedHead: input.expectedHead,
    ...observation,
    coordinates: coordinates(input, observation),
    continuation: input.reason === "invalid-input"
      ? {
          kind: "remedy",
          remedy: spineRemedy(
            "The base merge requires exact base and Candidate commit object IDs.",
            "Review command usage",
            ["arc", "base", "merge", "--help"],
          ),
        }
      : {
          kind: "terminal-explanation",
          terminalExplanation: "Resolve the reported operational failure and recompose the owning checkpoint before retrying.",
        },
  };
}

function blocked(
  expectedBase: string,
  expectedHead: string,
  error: unknown,
  observation?: { actualBase: string; actualHead: string },
): BaseMergeResult {
  return blockedBaseMergeResult({
    reason: "operational-failure",
    detail: error,
    expectedBase,
    expectedHead,
    ...observation,
  });
}
