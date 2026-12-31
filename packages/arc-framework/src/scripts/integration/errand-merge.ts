/** Exact-effect Errand terminal merge contracts and operation. */

import { z } from "zod";
import { describeCheckpointReconciliation } from "./checkpoint-reconciliation-detail.js";

import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { CanonicalDigestSchema } from "../../lib/kernel/schema/vocabulary.js";
import { LocusTokenSchema } from "../../lib/locus/schema/index.js";
import { FinishedQueueEntriesSchema } from "../../lib/errand/terminal-result.js";
import { CommitShaSchema } from "../../lib/store/links.js";
import {
  RequiredCheckSchema,
  type RequiredCheck,
  type RequiredChecksObservationResult,
} from "../review-gate/checks-await.js";
import { HostRunTreeSchema, type HostRunTree } from "./checkpoint-host-runs.js";
import {
  hostAdmissionRefusalCorrection,
  type ChangeRequestMergeObservation,
} from "../review-gate/change-request.js";
import { ReviewCommandDiagnosticSchema } from "../review-gate/core/review-command-envelope.js";
import { ReviewClosureSchema, standingAcceptedRisk, type ReviewClosure } from "../review-gate/review-closure-schema.js";
import { AcceptedReviewRiskSchema, type AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { MergeLockReleaseEnvelope } from "../review-gate/merge-lock-command-envelope.js";
import type { MergeMethodResolveResult } from "../review-gate/merge-method.js";
import { CheckpointMovementObservationSchema, type CheckpointMovementObservation, type CheckpointMovementPlan } from "./checkpoint.js";
import {
  IntegrationBindingChangedError,
  IntegrationMergeTargetSchema,
  type IntegrationMergeTarget,
  type PinnedMergeResult,
} from "./merge.js";
import { SpineRemedySchema, spineRemedy } from "./spine-refusal.js";
import type { ReconcilePlan } from "../base/reconcile-measure.js";
import { approvalAskedAgain, ERRAND_MERGE_PRODUCER, ErrandApprovalAskedAgainSchema, errandApprovalAskedAgain,
  errandApprovalBinding } from "./merge-approval-measure.js";

const DigestSchema = CanonicalDigestSchema;
const ErrandMergeIdentitySchema = z.strictObject({
  slug: SlugSchema,
  claimId: LocusTokenSchema,
  branch: z.string().trim().min(1),
  generation: z.string().regex(/^errand-v1\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-f0-9]{32}$/u),
}).superRefine((identity, context) => {
  if (identity.generation !== `errand-v1/${identity.slug}/${identity.claimId}`) {
    context.addIssue({
      code: "custom",
      path: ["generation"],
      message: "Errand generation must match the approved slug and claim",
    });
  }
});

/** Strict input for one approved Errand merge effect. */
export const ErrandMergeRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  identity: ErrandMergeIdentitySchema,
  approvedTarget: IntegrationMergeTargetSchema,
  lane: z.literal("reviewed"),
  mergeMethod: z.strictObject({
    method: z.enum(["merge", "rebase", "squash"]),
    policyFingerprint: DigestSchema,
  }),
}).superRefine((request, context) => {
  if (request.identity.branch !== request.approvedTarget.headRef) {
    context.addIssue({
      code: "custom",
      path: ["approvedTarget", "headRef"],
      message: "Approved target must name the current Errand branch",
    });
  }
});
export type ErrandMergeRequest = z.infer<typeof ErrandMergeRequestSchema>;

const resultCommon = {
  schemaVersion: z.literal(1),
  mode: z.literal("errand-merge"),
  identity: ErrandMergeIdentitySchema,
  approvedTarget: IntegrationMergeTargetSchema,
  lane: z.literal("reviewed"),
  approvalAskedAgain: ErrandApprovalAskedAgainSchema.optional(),
  hostRuns: z.array(HostRunTreeSchema).optional(),
};
const DETAIL_LIMIT = 4_096;
const DetailSchema = z.string().trim().min(1).max(DETAIL_LIMIT);
/** fit text the close returned to a result's detail, so that its length never costs the landing it is reported with */
const fitDetail = (text: string): string => text.trim().slice(0, DETAIL_LIMIT) || "The close gave no reason.";
const coordinates = z.strictObject({
  observedTarget: IntegrationMergeTargetSchema.nullable(),
  observedBaseOid: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u).nullable(),
});
const continuation = z.union([
  z.strictObject({ kind: z.literal("remedy"), remedy: SpineRemedySchema }),
  z.strictObject({ kind: z.literal("terminal-explanation"), terminalExplanation: DetailSchema }),
]);
const nonSuccess = {
  ...resultCommon,
  detail: DetailSchema,
  coordinates,
  continuation,
};

/** the merged generation's close, run by the merge for exactly the generation it landed */
const ErrandCloseStateSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("closed"), outcome: z.enum(["applied", "idempotent"]), notice: DetailSchema.optional(),
    finished: FinishedQueueEntriesSchema.optional() }),
  z.strictObject({ state: z.literal("not-run"), detail: DetailSchema, remedy: SpineRemedySchema }),
  z.strictObject({ state: z.literal("blocked"), detail: DetailSchema, remedy: SpineRemedySchema }),
]);
const mergedShape = {
  ...resultCommon,
  state: z.literal("merged"),
  providerMergeId: z.string().trim().min(1).nullable(),
  close: ErrandCloseStateSchema.optional(),
  acceptedRisk: AcceptedReviewRiskSchema.optional(),
};

/** Closed result for one Errand terminal merge attempt. */
export const ErrandMergeResultSchema = z.discriminatedUnion("state", [
  z.discriminatedUnion("nextAction", [
    z.strictObject({ ...mergedShape, nextAction: z.literal("complete") }),
    z.strictObject({ ...mergedShape, nextAction: z.literal("retry"), detail: DetailSchema, continuation: SpineRemedySchema }),
  ]),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("awaiting-checks"),
    nextAction: z.literal("retry"),
    reason: z.enum(["checks-pending", "checks-unavailable"]),
    availabilityCause: z.enum(["provider", "aborted", "deadline"]).nullable(),
    checks: z.array(RequiredCheckSchema),
    diagnosticFailures: z.array(RequiredCheckSchema),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("reconcile-base"),
    nextAction: z.literal("reconcile-base"),
    reason: z.literal("base-reconcile-required"),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("reconcile-regenerable"),
    nextAction: z.literal("reconcile-regenerable"),
    reason: z.literal("regenerable-reconcile-required"),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("conflict"),
    nextAction: z.literal("stop"),
    reason: z.enum(["substantive-conflict", "unsafe-reconcile"]),
    paths: z.array(z.string().trim().min(1)),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("host-pending"),
    nextAction: z.literal("retry"),
    reason: z.literal("host-admission-unresolved"),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("host-refused"),
    nextAction: z.literal("stop"),
    reason: z.literal("host-refused"),
    acceptedRisk: AcceptedReviewRiskSchema.optional(),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("invalidated"),
    nextAction: z.literal("request-approval"),
    reason: z.enum([
      "identity-moved",
      "target-moved",
      "base-moved",
      "checks-failed",
      "merge-method-moved",
    ]),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("merge-retry"),
    nextAction: z.literal("retry"),
    reason: z.literal("base-observation-changed"),
    observation: CheckpointMovementObservationSchema,
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("merge-outcome-unknown"),
    nextAction: z.literal("retry"),
    reason: z.literal("mutation-outcome-unknown"),
    mutationDetail: DetailSchema,
    confirmationDetail: DetailSchema,
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("operation-failed"),
    diagnostics: z.array(ReviewCommandDiagnosticSchema).optional(),
    nextAction: z.enum(["retry", "stop"]),
    reason: z.enum([
      "identity-observation-failed",
      "drift-observation-failed",
      "merge-method-resolution-failed",
      "lock-operation-failed",
      "provider-operation-failed",
    ]),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("review-closure-open"),
    nextAction: z.literal("retry"),
    closure: ReviewClosureSchema,
  }),
]);
export type ErrandMergeResult = z.infer<typeof ErrandMergeResultSchema>;

export type ErrandMergeFinalPlan =
  | {
      readonly status: "available";
      readonly target: IntegrationMergeTarget;
      readonly baseOid: string;
      readonly observation: CheckpointMovementObservation;
      readonly plan: CheckpointMovementPlan;
    }
  | {
      readonly status: "unavailable";
      readonly target: IntegrationMergeTarget | null;
      readonly baseOid: string | null;
      readonly detail: string;
    };

export interface ErrandMergeDependencies {
  readCurrentIdentity(): Promise<ErrandMergeRequest["identity"]>;
  readMerged(target: IntegrationMergeTarget): Promise<{
    merged: boolean;
    providerMergeId: string | null;
    confirmationDetail?: string;
  }>;
  refreshTarget(target: IntegrationMergeTarget): Promise<IntegrationMergeTarget>;
  observeChecks(target: IntegrationMergeTarget): Promise<RequiredChecksObservationResult>;
  /** the tree each host run the check read witnessed exercised, from the local history alone */
  observeHostRuns?(headSha: string, checks: readonly RequiredCheck[]): Promise<HostRunTree[]>;
  resolveMergeMethod(repository: string): Promise<MergeMethodResolveResult>;
  readFinalPlan(
    target: IntegrationMergeTarget,
    admissionOverride?: { readonly state: "base-currentness-required" | "refused"; readonly detail: string },
  ): Promise<ErrandMergeFinalPlan>;
  readClosure(identity: ErrandMergeRequest["identity"], target: IntegrationMergeTarget, baseTipSha: string): Promise<ReviewClosure | undefined>;
  releaseLock(target: IntegrationMergeTarget, identity: ErrandMergeRequest["identity"]): Promise<LockReleaseResult>;
  holdLock(target: IntegrationMergeTarget): Promise<{ state: string }>;
  /**
   * close exactly this generation once its head landed, taking the merge's confirmed answer as the host's; absent where
   * the caller closes apart
   */
  closeGeneration?(identity: ErrandMergeRequest["identity"], landed: ConfirmedErrandLanding): Promise<
    { outcome: "applied" | "idempotent"; notice?: string; finished?: z.infer<typeof FinishedQueueEntriesSchema> } | { outcome: "refused" | "error" | "confirmation-required"; detail: string }>;
  /** whether the approved generation has no live Errand left to close */
  readGenerationClosed?(identity: ErrandMergeRequest["identity"]): Promise<boolean>;
  mergePinned(
    target: IntegrationMergeTarget,
    method: "merge" | "rebase" | "squash",
  ): Promise<PinnedMergeResult>;
}

type LockReleaseResult = Pick<MergeLockReleaseEnvelope, "state" | "diagnostics">;

function exactRetry(
  request: ErrandMergeRequest,
  invariant: string,
  correction: string,
): z.infer<typeof continuation> {
  return {
    kind: "remedy",
    remedy: spineRemedy(
      invariant,
      correction,
      ["arc", "errand", "merge", request.identity.slug, "-", "--json"],
      request,
    ),
  };
}

/**
 * Name what clears a host refusal, keyed on its typed condition when the observation carries one. A correction that
 * moves the head leaves the approved request stale, so only an unchanged head retries it.
 */
function hostRefusalCorrection(admission: ChangeRequestMergeObservation): string {
  return `${hostAdmissionRefusalCorrection(admission) ?? "Resolve the refusal"}, then retry the same approved request `
    + "if the head is unchanged, or compose a new request and obtain fresh approval if the correction moved it";
}

function failureDetail(error: unknown): string {
  const detail = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim();
  return detail.slice(0, 1_024) || "The operation failed without diagnostic detail.";
}

/** the host's confirmed merge commit for the exact approved request */
export interface ConfirmedErrandLanding {
  readonly target: IntegrationMergeTarget;
  readonly mergeCommitSha: string;
}

/** close the generation the merge landed, and never one claimed under the slug since */
async function closeMergedGeneration(request: ErrandMergeRequest, providerMergeId: string | null,
  dependencies: ErrandMergeDependencies, confirmationDetail?: string): Promise<z.infer<typeof ErrandCloseStateSchema> | undefined> {
  if (dependencies.closeGeneration === undefined) return undefined;
  const retry = (invariant: string, correction: string) => spineRemedy(invariant, correction,
    ["arc", "errand", "merge", request.identity.slug, "-", "--json"], request);
  // the close reads the landing from the host itself, so these stops don't need the merge run again. naming the landed
  // generation lets it finish from another checkout once the Errand's own is gone, and never close a later Errand of this name
  const closeApart = (invariant: string, correction: string) => spineRemedy(invariant,
    `The pull request has merged. ${correction}, then close the Errand from its own checkout, or from the primary one if it is gone`,
    ["arc", "errand", "close", request.identity.slug, "--confirm-foreign-generation", request.identity.generation, "--json"]);
  const landing = CommitShaSchema.safeParse(providerMergeId);
  if (!landing.success) {
    if (await dependencies.readGenerationClosed?.(request.identity).catch(() => false)) return { state: "closed", outcome: "idempotent" };
    return { state: "not-run", detail: confirmationDetail ?? "The host did not report the Errand's landing commit.",
      remedy: closeApart("The Errand closes only after the host confirms its landing commit.",
        "Resolve the reported confirmation condition") };
  }
  // a finalized Errand reads no current identity, and its close then answers idempotently
  const current = await dependencies.readCurrentIdentity().catch(() => null);
  if (current !== null && current.generation !== request.identity.generation) return { state: "not-run",
    detail: `The Errand's current generation is ${current.generation}, not the merged ${request.identity.generation}.`,
    remedy: retry("The merge closes only the generation it landed.",
      `Close the merged generation from its own checkout with \`arc errand close ${request.identity.slug}\`, or re-run the merge there`) };
  const closed = await dependencies.closeGeneration(request.identity,
    { target: request.approvedTarget, mergeCommitSha: landing.data })
    .catch((error: unknown) => ({ outcome: "error" as const, detail: failureDetail(error) }));
  if (!("detail" in closed)) return { state: "closed", ...closed, ...(closed.notice === undefined ? {} : { notice: fitDetail(closed.notice) }) };
  return { state: "blocked", detail: fitDetail(closed.detail), remedy: closeApart("The merged Errand closes after its landing.",
    "Resolve the reported condition") };
}

async function mergedResult(
  request: ErrandMergeRequest,
  providerMergeId: string | null,
  dependencies: ErrandMergeDependencies,
  facts: { acceptedRisk?: AcceptedReviewRisk; confirmationDetail?: string } = {},
): Promise<ErrandMergeResult> {
  const close = await closeMergedGeneration(request, providerMergeId, dependencies, facts.confirmationDetail);
  const pending = close !== undefined && close.state !== "closed" ? close : undefined;
  return ErrandMergeResultSchema.parse({
    schemaVersion: 1,
    mode: "errand-merge",
    state: "merged",
    ...(pending === undefined ? { nextAction: "complete" } : { nextAction: "retry",
      detail: `Errand close: ${pending.detail}`.slice(0, DETAIL_LIMIT), continuation: pending.remedy }),
    identity: request.identity,
    approvedTarget: request.approvedTarget,
    lane: request.lane,
    providerMergeId,
    ...(close === undefined ? {} : { close }),
    ...(facts.acceptedRisk === undefined ? {} : { acceptedRisk: facts.acceptedRisk }),
  });
}

function invalidatedResult(
  request: ErrandMergeRequest,
  reason: Extract<ErrandMergeResult, { state: "invalidated" }>["reason"],
  detail: string,
  observedTarget: IntegrationMergeTarget | null,
  observedBaseOid: string | null,
  observedMethod?: MergeMethodResolveResult,
): Extract<ErrandMergeResult, { state: "invalidated" }> {
  const result = ErrandMergeResultSchema.parse({
    approvalAskedAgain: errandApprovalAskedAgain(request, { reason, observedTarget, observedMethod }),
    schemaVersion: 1,
    mode: "errand-merge",
    state: "invalidated",
    nextAction: "request-approval",
    reason,
    detail,
    identity: request.identity,
    approvedTarget: request.approvedTarget,
    lane: request.lane,
    coordinates: { observedTarget, observedBaseOid },
    continuation: {
      kind: "terminal-explanation",
      terminalExplanation: "Recompose the exact Errand merge request and obtain fresh approval.",
    },
  });
  if (result.state !== "invalidated") throw new Error("Invalid Errand merge invalidation projection.");
  return result;
}

function canRetryLockRelease(diagnostics: LockReleaseResult["diagnostics"]): boolean {
  const blockers = diagnostics.filter(({ code }) => code !== "readiness-failed");
  return blockers.length > 0
    && blockers.every(({ code }) => code === "errand-branch-mismatch" || code === "errand-record-conflict");
}

function operationFailedResult(
  request: ErrandMergeRequest,
  reason: Extract<ErrandMergeResult, { state: "operation-failed" }>["reason"],
  detail: string,
  observedTarget: IntegrationMergeTarget | null,
  observedBaseOid: string | null,
  nextAction: "retry" | "stop" = "retry",
  diagnostics?: LockReleaseResult["diagnostics"],
): Extract<ErrandMergeResult, { state: "operation-failed" }> {
  const correction = diagnostics?.some(({ code }) => code === "errand-branch-mismatch")
    ? "Correct the Errand's project branch link, then retry the exact approved request"
    : "Resolve the reported failure, then retry the exact approved request";
  const result = ErrandMergeResultSchema.parse({
    schemaVersion: 1,
    mode: "errand-merge",
    state: "operation-failed",
    nextAction,
    reason,
    detail,
    ...(diagnostics === undefined ? {} : { diagnostics }),
    identity: request.identity,
    approvedTarget: request.approvedTarget,
    lane: request.lane,
    coordinates: { observedTarget, observedBaseOid },
    continuation: nextAction === "retry"
      ? exactRetry(
          request,
          "The exact Errand merge attempt remains observable and retryable after an operational failure.",
          correction,
        )
      : {
          kind: "terminal-explanation",
          terminalExplanation: "Resolve the reported operational failure before requesting fresh approval.",
        },
  });
  if (result.state !== "operation-failed") throw new Error("Invalid Errand merge failure projection.");
  return result;
}

function observationFailureResult(
  request: ErrandMergeRequest,
  error: unknown,
  reason: "identity-observation-failed" | "provider-operation-failed",
  target: IntegrationMergeTarget | null,
  baseOid: string | null,
): ErrandMergeResult {
  if (error instanceof IntegrationBindingChangedError) {
    return invalidatedResult(
      request,
      error.binding === "identity" ? "identity-moved" : "target-moved",
      error.message,
      target,
      baseOid,
    );
  }
  return operationFailedResult(request, reason, failureDetail(error), target, baseOid);
}

/** Compose a typed adapter-boundary failure for one otherwise valid exact request. */
export function errandMergeOperationRefusal(
  requestInput: ErrandMergeRequest,
  detail: string,
): ErrandMergeResult {
  const request = ErrandMergeRequestSchema.parse(requestInput);
  return { ...operationFailedResult(request, "provider-operation-failed", detail, request.approvedTarget, null),
    approvalAskedAgain: approvalAskedAgain(ERRAND_MERGE_PRODUCER, errandApprovalBinding(request),
      { unavailable: "The merge stopped before it compared the approved binding." }) };
}

function finalPlanIsExact(
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  target: IntegrationMergeTarget,
): boolean {
  return final.target.repository.toLowerCase() === target.repository.toLowerCase()
    && final.target.pullRequest === target.pullRequest
    && final.target.baseRef === target.baseRef
    && final.target.headRef === target.headRef
    && final.target.headSha === target.headSha
    && final.observation.feasibility.base === final.baseOid
    && final.observation.feasibility.head === target.headSha
    && final.observation.admission.repository.toLowerCase() === target.repository.toLowerCase()
    && final.observation.admission.changeRequest === target.pullRequest
    && final.observation.admission.base === final.baseOid
    && final.observation.admission.head === target.headSha;
}

async function withReheldTarget(
  request: ErrandMergeRequest,
  dependencies: ErrandMergeDependencies,
  target: IntegrationMergeTarget,
  baseOid: string | null,
  result: ErrandMergeResult,
): Promise<ErrandMergeResult> {
  try {
    const hold = await dependencies.holdLock(target);
    if (hold.state !== "held" && hold.state !== "no-lock") {
      throw new Error(`Merge-lock hold returned '${hold.state}'.`);
    }
    return result;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return operationFailedResult(
      request,
      "lock-operation-failed",
      `The exact target could not be re-held after ${result.state}: ${detail}`,
      target,
      baseOid,
      "stop",
      result.state === "operation-failed" ? result.diagnostics : undefined,
    );
  }
}

function errandBaseReconcileRemedy(
  request: ErrandMergeRequest,
  expectedBase: string,
  manual: boolean,
  invariant: string,
  correction: string,
  plan?: ReconcilePlan,
) {
  return spineRemedy(invariant, correction, ["arc", "errand", "merge", request.identity.slug, "-", "--json"],
    { kind: "reconcile-base", request, expectedBase, manual, ...(plan === undefined ? {} : { plan }) });
}

function manualBaseReconcile(
  request: ErrandMergeRequest,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
): z.infer<typeof continuation> | null {
  const { observation, plan, baseOid } = final;
  const { feasibility } = observation;
  if (plan.state !== "blocked" || plan.reason !== "conflict" || feasibility.state !== "substantive-conflict"
    || feasibility.paths.length === 0 || feasibility.base !== baseOid
    || feasibility.head !== request.approvedTarget.headSha) return null;
  return {
    kind: "remedy",
    remedy: errandBaseReconcileRemedy(request, baseOid, true,
      "A manual reconcile must preserve the observed base and approved Errand head.",
      "Reproduce the exact conflict in the Errand checkout"),
  };
}

function reconcileResult(
  request: ErrandMergeRequest,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  plan: Extract<CheckpointMovementPlan, { state: "reconcile" }>,
): ErrandMergeResult {
  const { nextAction } = plan;
  const regenerable = nextAction === "reconcile-regenerable";
  return ErrandMergeResultSchema.parse({
    schemaVersion: 1,
    mode: "errand-merge",
    state: regenerable ? "reconcile-regenerable" : "reconcile-base",
    nextAction,
    reason: regenerable ? "regenerable-reconcile-required" : "base-reconcile-required",
    detail: describeCheckpointReconciliation(plan.rule),
    identity: request.identity,
    approvedTarget: request.approvedTarget,
    lane: request.lane,
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid },
    continuation: {
      kind: "remedy",
      remedy: errandBaseReconcileRemedy(request, final.baseOid, regenerable,
        "The base reconcile must preserve the exact observed base and approved Errand head.",
        regenerable ? "Reproduce the exact conflict in the Errand checkout"
          : "Apply the typed reconcile, then compose a fresh approved merge request",
        // the reconcile hands the plan's overlap on, so its result can join it to the endpoints it merges
        plan.rule === "regenerable-conflict" ? undefined : { rule: plan.rule, movement: final.observation.movement }),
    },
  });
}

/** Execute one approved direct Errand merge effect. */
export async function mergeErrand(
  requestInput: ErrandMergeRequest,
  dependencies: ErrandMergeDependencies,
): Promise<ErrandMergeResult> {
  const request = ErrandMergeRequestSchema.parse(requestInput);
  let hostRuns: HostRunTree[] | undefined;
  // the runs come from the check read the merge already makes, so a run that reads no checks states no trees
  const result = await runErrandMerge(request, { ...dependencies, observeChecks: async target => {
    const checks = await dependencies.observeChecks(target);
    if ("checks" in checks) hostRuns = await dependencies.observeHostRuns?.(target.headSha, checks.checks);
    return checks;
  } });
  return ErrandMergeResultSchema.parse({ ...result, ...(hostRuns === undefined ? {} : { hostRuns }),
    approvalAskedAgain: result.approvalAskedAgain ?? errandApprovalAskedAgain(request) });
}

async function runErrandMerge(request: ErrandMergeRequest, dependencies: ErrandMergeDependencies,
  observeAfterBaseMove = false): Promise<ErrandMergeResult> {
  // the landed head is read first, because a close after it retires the identity a replay would otherwise need
  const existing = await dependencies.readMerged(request.approvedTarget);
  if (existing.merged) return mergedResult(request, existing.providerMergeId, dependencies, existing);
  let identity: ErrandMergeRequest["identity"];
  try {
    identity = await dependencies.readCurrentIdentity();
  } catch (error) {
    return observationFailureResult(request, error, "identity-observation-failed", null, null);
  }
  const identityInvalidation = validateErrandMergeBinding(request, {
    identity,
    target: request.approvedTarget,
    baseOid: null,
  });
  if (identityInvalidation !== null) return identityInvalidation;
  let target: IntegrationMergeTarget;
  try {
    target = IntegrationMergeTargetSchema.parse(await dependencies.refreshTarget(request.approvedTarget));
  } catch (error) {
    return observationFailureResult(request, error, "provider-operation-failed", null, null);
  }
  const initialInvalidation = validateErrandMergeBinding(request, {
    identity,
    target,
    baseOid: null,
  });
  if (initialInvalidation !== null) return initialInvalidation;
  const checks = await dependencies.observeChecks(target);
  if (checks.state === "pending" || checks.state === "unavailable") {
    const unavailable = checks.state === "unavailable";
    return ErrandMergeResultSchema.parse({
      schemaVersion: 1,
      mode: "errand-merge",
      state: "awaiting-checks",
      nextAction: "retry",
      reason: unavailable ? "checks-unavailable" : "checks-pending",
      detail: checks.detail ?? "Required checks are still pending on the exact approved head.",
      identity: request.identity,
      approvedTarget: request.approvedTarget,
      lane: request.lane,
      coordinates: { observedTarget: target, observedBaseOid: null },
      availabilityCause: unavailable ? checks.cause : null,
      checks: checks.checks,
      diagnosticFailures: checks.diagnosticFailures,
      continuation: exactRetry(
        request,
        "Required checks must settle on the exact approved Errand head before merge.",
        "Retry after external check progress",
      ),
    });
  }
  if (checks.state === "failed") {
    return invalidatedResult(
      request,
      "checks-failed",
      "Required checks failed on the exact approved Errand head.",
      target,
      null,
    );
  }
  if (checks.state === "stale-target") {
    return invalidatedResult(
      request,
      "target-moved",
      "The change-request head moved after approval.",
      { ...target, headSha: checks.actualHeadSha },
      null,
    );
  }
  if (checks.state === "target-mismatch") {
    return invalidatedResult(
      request,
      "target-moved",
      "The observed repository no longer matches the approved target.",
      { ...target, repository: checks.actualRepository },
      null,
    );
  }
  try {
    target = IntegrationMergeTargetSchema.parse(await dependencies.refreshTarget(target));
  } catch (error) {
    return observationFailureResult(request, error, "provider-operation-failed", target, null);
  }
  try {
    identity = await dependencies.readCurrentIdentity();
  } catch (error) {
    return observationFailureResult(request, error, "identity-observation-failed", target, null);
  }
  const postChecksInvalidation = validateErrandMergeBinding(request, {
    identity,
    target,
    baseOid: null,
  });
  if (postChecksInvalidation !== null) return postChecksInvalidation;
  const mergeMethod = await dependencies.resolveMergeMethod(target.repository);
  if (mergeMethod.state !== "validated") {
    return operationFailedResult(
      request,
      "merge-method-resolution-failed",
      "The configured merge method could not be resolved for the approved repository.",
      target,
      null,
    );
  }
  if (mergeMethod.repository?.toLowerCase() !== target.repository.toLowerCase()
    || mergeMethod.stackPosition !== "non-delivery"
    || mergeMethod.method !== request.mergeMethod.method
    || mergeMethod.policyFingerprint !== request.mergeMethod.policyFingerprint) {
    return invalidatedResult(
      request,
      "merge-method-moved",
      "The configured merge method no longer matches the approved policy binding.",
      target,
      null,
      mergeMethod,
    );
  }
  const final = await dependencies.readFinalPlan(target);
  if (final.status === "unavailable") {
    return operationFailedResult(
      request,
      "drift-observation-failed",
      final.detail,
      final.target,
      final.baseOid,
    );
  }
  if (!finalPlanIsExact(final, target)) {
    return invalidatedResult(
      request,
      "target-moved",
      "The final merge evidence no longer describes the exact approved Errand target.",
      final.target,
      final.baseOid,
    );
  }
  if (final.plan.state === "blocked") {
    const common = {
      schemaVersion: 1 as const,
      mode: "errand-merge" as const,
      identity: request.identity,
      approvedTarget: request.approvedTarget,
      lane: request.lane,
      coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid },
    };
    if (final.plan.reason === "host-pending") {
      return ErrandMergeResultSchema.parse({
        ...common,
        state: "host-pending",
        nextAction: "retry",
        reason: "host-admission-unresolved",
        detail: final.plan.detail ?? "Host admission remains unresolved for the exact approved target.",
        continuation: exactRetry(
          request,
          "Host admission must resolve for the exact approved Errand target.",
          "Retry the same approved request",
        ),
      });
    }
    if (final.plan.reason === "host-refused") {
      return ErrandMergeResultSchema.parse({
        ...common,
        state: "host-refused",
        nextAction: "stop",
        reason: "host-refused",
        detail: final.plan.detail ?? "The host refused the exact approved Errand merge.",
        continuation: exactRetry(
          request,
          "The host must accept the exact approved Errand target under its configured policy.",
          hostRefusalCorrection(final.observation.admission),
        ),
      });
    }
    const paths = final.plan.reason === "conflict" ? final.plan.paths ?? [] : [];
    return ErrandMergeResultSchema.parse({
      ...common,
      state: "conflict",
      nextAction: "stop",
      reason: final.plan.reason === "conflict" ? "substantive-conflict" : "unsafe-reconcile",
      detail: final.plan.detail ?? (final.plan.reason === "conflict"
        ? "The exact Errand merge has substantive conflicts."
        : "The exact evidence does not authorize a safe reconcile."),
      paths,
      continuation: manualBaseReconcile(request, final) ?? {
        kind: "terminal-explanation",
        terminalExplanation: "Repair the base or merge evidence, then recompose the exact Errand merge request.",
      },
    });
  }
  // a reconcile replaces this head, so closure is read when the reconciled head is considered for merge
  if (final.plan.state === "reconcile") {
    return reconcileResult(request, final, final.plan);
  }
  const closure = await dependencies.readClosure(identity, final.target, final.baseOid);
  if (closure !== undefined && closure.blockers.length > 0) return errandClosureRefusal(request, final, closure);
  if (observeAfterBaseMove) return errandBaseObservationRetry(request, final);
  const acceptedRisk = standingAcceptedRisk(closure);
  try {
    identity = await dependencies.readCurrentIdentity();
  } catch (error) {
    return observationFailureResult(request, error, "identity-observation-failed", final.target, final.baseOid);
  }
  const finalInvalidation = validateErrandMergeBinding(request, {
    identity,
    target: final.target,
    baseOid: final.baseOid,
  });
  if (finalInvalidation !== null) return finalInvalidation;
  let release: LockReleaseResult;
  try {
    release = await dependencies.releaseLock(target, identity);
  } catch (error) {
    return withReheldTarget(
      request,
      dependencies,
      target,
      final.baseOid,
      operationFailedResult(
        request,
        "lock-operation-failed",
        failureDetail(error),
        target,
        final.baseOid,
        "stop",
      ),
    );
  }
  if (release.state !== "released" && release.state !== "no-lock") {
    return withReheldTarget(
      request,
      dependencies,
      target,
      final.baseOid,
      operationFailedResult(
        request,
        "lock-operation-failed",
        "The exact Errand merge lock could not be released.",
        target,
        final.baseOid,
        canRetryLockRelease(release.diagnostics) ? "retry" : "stop",
        release.diagnostics,
      ),
    );
  }
  let merged: PinnedMergeResult;
  try {
    merged = await dependencies.mergePinned(target, mergeMethod.method);
  } catch (error) {
    const mutationDetail = failureDetail(error);
    try {
      const confirmed = await dependencies.readMerged(target);
      if (confirmed.merged) return await mergedResult(request, confirmed.providerMergeId, dependencies,
        { acceptedRisk, confirmationDetail: confirmed.confirmationDetail });
      return await withReheldTarget(
        request,
        dependencies,
        target,
        final.baseOid,
        operationFailedResult(
          request,
          "provider-operation-failed",
          mutationDetail,
          target,
          final.baseOid,
        ),
      );
    } catch (confirmationError) {
      return ErrandMergeResultSchema.parse({
        schemaVersion: 1,
        mode: "errand-merge",
        state: "merge-outcome-unknown",
        nextAction: "retry",
        reason: "mutation-outcome-unknown",
        detail: "The exact Errand merge effect could not be confirmed.",
        identity: request.identity,
        approvedTarget: request.approvedTarget,
        lane: request.lane,
        coordinates: { observedTarget: target, observedBaseOid: final.baseOid },
        mutationDetail,
        confirmationDetail: failureDetail(confirmationError),
        continuation: exactRetry(
          request,
          "An ambiguous mutating request is confirmed before another merge attempt.",
          "Retry the exact approved request to confirm or resume",
        ),
      });
    }
  }
  if (merged.state === "merge-outcome-unknown") {
    // the close this prints reads the landing, base included, from the host before it removes anything
    if (merged.hostMerged) return mergedResult(request, null, dependencies, { acceptedRisk, confirmationDetail: merged.confirmationDetail });
    return ErrandMergeResultSchema.parse({
      schemaVersion: 1,
      mode: "errand-merge",
      state: "merge-outcome-unknown",
      nextAction: "retry",
      reason: "mutation-outcome-unknown",
      detail: "The exact Errand merge effect could not be confirmed.",
      identity: request.identity,
      approvedTarget: request.approvedTarget,
      lane: request.lane,
      coordinates: { observedTarget: merged.target, observedBaseOid: final.baseOid },
      mutationDetail: merged.mutationDetail,
      confirmationDetail: merged.confirmationDetail,
      continuation: exactRetry(
        request,
        "An ambiguous mutating request is confirmed before another merge attempt.",
        "Retry the exact approved request to confirm or resume",
      ),
    });
  }
  if (merged.state === "head-moved") {
    const movedTarget = { ...merged.target, headSha: merged.actualHead };
    return withReheldTarget(
      request,
      dependencies,
      movedTarget,
      final.baseOid,
      invalidatedResult(
        request,
        "target-moved",
        merged.detail,
        movedTarget,
        final.baseOid,
      ),
    );
  }
  if (merged.state === "refused") {
    let refusedPlan: ErrandMergeFinalPlan;
    try {
      refusedPlan = await dependencies.readFinalPlan(target, {
        state: "refused",
        detail: merged.detail,
      });
    } catch (error) {
      return withReheldTarget(
        request,
        dependencies,
        merged.target,
        final.baseOid,
        operationFailedResult(
          request,
          "drift-observation-failed",
          failureDetail(error),
          merged.target,
          final.baseOid,
        ),
      );
    }
    if (refusedPlan.status === "unavailable") {
      return withReheldTarget(
        request,
        dependencies,
        merged.target,
        refusedPlan.baseOid,
        operationFailedResult(
          request,
          "drift-observation-failed",
          refusedPlan.detail,
          refusedPlan.target,
          refusedPlan.baseOid,
        ),
      );
    }
    if (!finalPlanIsExact(refusedPlan, target)) {
      return withReheldTarget(
        request,
        dependencies,
        refusedPlan.target,
        refusedPlan.baseOid,
        invalidatedResult(
          request,
          "target-moved",
          "The target moved while the definitive host refusal was being classified.",
          refusedPlan.target,
          refusedPlan.baseOid,
        ),
      );
    }
    if (refusedPlan.baseOid !== final.baseOid) {
      return reobserveErrandAfterBaseMove(request, dependencies, refusedPlan);
    }
    if (refusedPlan.plan.state === "blocked" && refusedPlan.plan.reason === "host-refused") {
      return withReheldTarget(
        request,
        dependencies,
        refusedPlan.target,
        refusedPlan.baseOid,
        ErrandMergeResultSchema.parse({
          schemaVersion: 1,
          mode: "errand-merge",
          state: "host-refused",
          nextAction: "stop",
          reason: "host-refused",
          detail: refusedPlan.plan.detail ?? merged.detail,
          ...(acceptedRisk === undefined ? {} : { acceptedRisk }),
          identity: request.identity,
          approvedTarget: request.approvedTarget,
          lane: request.lane,
          coordinates: { observedTarget: refusedPlan.target, observedBaseOid: refusedPlan.baseOid },
          continuation: exactRetry(
            request,
            "The host must accept the exact approved Errand target under its configured policy.",
            hostRefusalCorrection(refusedPlan.observation.admission),
          ),
        }),
      );
    }
    return withReheldTarget(
      request,
      dependencies,
      refusedPlan.target,
      refusedPlan.baseOid,
      operationFailedResult(
        request,
        "provider-operation-failed",
        "The definitive host refusal did not reduce to a matching terminal plan.",
        refusedPlan.target,
        refusedPlan.baseOid,
        "stop",
      ),
    );
  }
  if (merged.state === "base-currentness-required") {
    let currentnessPlan: ErrandMergeFinalPlan;
    try {
      currentnessPlan = await dependencies.readFinalPlan(target, {
        state: "base-currentness-required",
        detail: merged.detail,
      });
    } catch (error) {
      return withReheldTarget(
        request,
        dependencies,
        merged.target,
        final.baseOid,
        operationFailedResult(
          request,
          "drift-observation-failed",
          failureDetail(error),
          merged.target,
          final.baseOid,
        ),
      );
    }
    if (currentnessPlan.status === "unavailable") {
      return withReheldTarget(
        request,
        dependencies,
        merged.target,
        currentnessPlan.baseOid,
        operationFailedResult(
          request,
          "drift-observation-failed",
          currentnessPlan.detail,
          currentnessPlan.target,
          currentnessPlan.baseOid,
        ),
      );
    }
    if (!finalPlanIsExact(currentnessPlan, target)) {
      return withReheldTarget(
        request,
        dependencies,
        currentnessPlan.target,
        currentnessPlan.baseOid,
        invalidatedResult(
          request,
          "target-moved",
          "The target moved while the host currentness requirement was being classified.",
          currentnessPlan.target,
          currentnessPlan.baseOid,
        ),
      );
    }
    if (currentnessPlan.baseOid !== final.baseOid) {
      return reobserveErrandAfterBaseMove(request, dependencies, currentnessPlan);
    }
    if (currentnessPlan.plan.state === "reconcile") {
      return withReheldTarget(
        request,
        dependencies,
        currentnessPlan.target,
        currentnessPlan.baseOid,
        reconcileResult(request, currentnessPlan, currentnessPlan.plan),
      );
    }
    return withReheldTarget(
      request,
      dependencies,
      currentnessPlan.target,
      currentnessPlan.baseOid,
      operationFailedResult(
        request,
        "provider-operation-failed",
        "The host requires the current base, but ARC could not safely merge it in: "
          + ((currentnessPlan.plan.state === "blocked" ? currentnessPlan.plan.detail : undefined)
            ?? "the base or the merge could not be read, the two share no history, or they conflict."),
        currentnessPlan.target,
        currentnessPlan.baseOid,
        "stop",
      ),
    );
  }
  if (merged.state === "operation-failed") {
    return withReheldTarget(
      request,
      dependencies,
      merged.target,
      final.baseOid,
      operationFailedResult(
        request,
        "provider-operation-failed",
        merged.detail,
        merged.target,
        final.baseOid,
      ),
    );
  }
  return mergedResult(request, merged.providerMergeId, dependencies, { acceptedRisk });
}

async function reobserveErrandAfterBaseMove(request: ErrandMergeRequest, dependencies: ErrandMergeDependencies,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>): Promise<ErrandMergeResult> {
  const reheld = await withReheldTarget(request, dependencies, final.target, final.baseOid, errandBaseObservationRetry(request, final));
  return reheld.state === "merge-retry" ? runErrandMerge(request, dependencies, true) : reheld;
}

function errandBaseObservationRetry(request: ErrandMergeRequest,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>): ErrandMergeResult {
  return ErrandMergeResultSchema.parse({
    schemaVersion: 1, mode: "errand-merge", identity: request.identity, approvedTarget: request.approvedTarget, lane: request.lane,
    state: "merge-retry", nextAction: "retry", reason: "base-observation-changed",
    detail: "The base moved while classifying the host response.",
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid }, observation: final.observation,
    continuation: exactRetry(request, "The target and merge policy still bind the approved Errand merge.",
      "Retry the approved request against the newly observed base"),
  });
}

function errandClosureRefusal(request: ErrandMergeRequest, final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  closure: ReviewClosure): ErrandMergeResult {
  const detail = closure.blockers[0]?.remedy ?? "Finish the launched review before merging.";
  return ErrandMergeResultSchema.parse({
    schemaVersion: 1, mode: "errand-merge", identity: request.identity, approvedTarget: request.approvedTarget, lane: request.lane,
    state: "review-closure-open", nextAction: "retry", closure, detail,
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid },
    continuation: exactRetry(request, "The launched reviews must be settled before merging.", detail),
  });
}

/** Compare a fresh Errand identity and target with one approved merge request. */
export function validateErrandMergeBinding(
  requestInput: ErrandMergeRequest,
  observed: {
    readonly identity: ErrandMergeRequest["identity"];
    readonly target: ErrandMergeRequest["approvedTarget"];
    readonly baseOid: string | null;
  },
): Extract<ErrandMergeResult, { state: "invalidated" }> | null {
  const request = ErrandMergeRequestSchema.parse(requestInput);
  const identityMatches = observed.identity.slug === request.identity.slug
    && observed.identity.claimId === request.identity.claimId
    && observed.identity.branch === request.identity.branch
    && observed.identity.generation === request.identity.generation;
  const targetMatches = observed.target.repository.toLowerCase()
      === request.approvedTarget.repository.toLowerCase()
    && observed.target.pullRequest === request.approvedTarget.pullRequest
    && observed.target.baseRef === request.approvedTarget.baseRef
    && observed.target.headRef === request.approvedTarget.headRef
    && observed.target.headSha === request.approvedTarget.headSha;
  const reason = !identityMatches ? "identity-moved" as const
    : !targetMatches ? "target-moved" as const
      : null;
  if (reason === null) return null;
  const detail = reason === "identity-moved"
    ? "The current Errand identity no longer matches the approved generation."
    : "The current change-request target no longer matches the approved target.";
  return invalidatedResult(request, reason, detail, observed.target, observed.baseOid);
}
