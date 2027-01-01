/** Exact-checkpoint integration merge and its fail-closed compensating exits. */

import { LandingLinkStateSchema, recordLandingLink } from "./landing-link.js";
import { z } from "zod";
import { nativeRefusalText } from "../../lib/store/native-refusal.js";
import type { DeliveryCloseoutResult } from "../../lib/delivery/closeout.js";
import { ReviewContinuationSchema, reviewContinuation } from "../review-gate/core/review-continuation.js";
import { FrontlineReviewWorkError } from "../../lib/store/kinds/review/stored-frontline.js";
import { standingAcceptedRisk, type ReviewClosure } from "../review-gate/review-closure-schema.js";
import { AcceptedReviewRiskSchema, type AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";

import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import type {
  CheckpointMovementObservation,
  CheckpointMovementPlan,
} from "./checkpoint.js";
import {
  RequiredCheckSchema,
  type RequiredChecksObservationResult,
} from "../review-gate/checks-await.js";
import {
  hostAdmissionRefusalCorrection,
  type ChangeRequestMergeObservation,
} from "../review-gate/change-request.js";
import {
  mergeMethodResolveArgv,
  type MergeMethodResolveResult,
  type MergeMethodStackPosition,
} from "../review-gate/merge-method.js";
import {
  MergeLockTransitionRequestSchema,
  type MergeLockTransitionRequest,
} from "../review-gate/merge-lock.js";
import { IntegrationBindingChangedError } from "./binding-changed.js";
import { IntegrationCheckpointMismatchError, type IntegrationCheckpointCompositionRecord } from "./checkpoint-store.js";
import {
  SpineRemedySchema,
  checkpointResumeArgv,
  spineRemedy,
  type SpineRemedy,
} from "./spine-refusal.js";
import type { SettlementExecutionResult } from "./settlement-execution.js";
import { BEHIND_HEAD_PLAN, CHECKPOINT_HOST_REASONS, CheckpointHostEvidenceSchema, observeBehindHead } from "./checkpoint-host-merge.js";
import { boundedDetail, describeAwaitedChecks, describeHeldMerge, describeMovedTarget, describeRefusedMerge, readMergeHost, resultFrame, sendAgainArgv,
  type MergeHostPort, type PlannedMerge } from "./merge-host.js";
import { describeFailedAttempt, describeUnlockedAttempt, lastReadTarget, relockAfterAttempt, unreadPlanDetail } from "./merge-approval-kept.js";
import { approvalAskedAgain, forbidsMethod, INTEGRATE_MERGE_PRODUCER, integrationApprovalAskedAgain,
  IntegrationApprovalAskedAgainSchema } from "./merge-approval-measure.js";
import { describeLockRefusal, lockRefusalChange, type LockDiagnostics } from "../review-gate/merge-lock-refusal.js";

const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);
const CheckpointHandleSchema = z.string().regex(
  /^checkpoint-v1:(?:[0-9a-f]{40}|[0-9a-f]{64}):sha256:[0-9a-f]{64}$/u,
);
const DetailSchema = z.string().trim().min(1).max(4_096);

export const IntegrationMergeRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  workUnit: SlugSchema,
  checkpointHandle: CheckpointHandleSchema,
});
export type IntegrationMergeRequest = z.infer<typeof IntegrationMergeRequestSchema>;

export const IntegrationMergeTargetSchema = z.strictObject({
  repository: z.string().min(1),
  pullRequest: z.number().int().positive(),
  baseRef: z.string().min(1),
  headRef: z.string().min(1),
  headSha: ObjectIdSchema,
});
export type IntegrationMergeTarget = z.infer<typeof IntegrationMergeTargetSchema>;

export { IntegrationBindingChangedError };

export const PinnedMergeResultSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("merged"),
    target: IntegrationMergeTargetSchema,
    providerMergeId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    state: z.literal("head-moved"),
    target: IntegrationMergeTargetSchema,
    actualHead: ObjectIdSchema,
    detail: DetailSchema,
  }),
  z.strictObject({
    state: z.literal("base-currentness-required"),
    target: IntegrationMergeTargetSchema,
    detail: DetailSchema,
  }),
  z.strictObject({
    state: z.literal("refused"),
    target: IntegrationMergeTargetSchema,
    detail: DetailSchema,
  }),
  z.strictObject({
    state: z.literal("merge-outcome-unknown"),
    target: IntegrationMergeTargetSchema,
    /** the host answered that it merged, and only where that landed is unconfirmed */
    hostMerged: z.literal(true).optional(),
    mutationDetail: DetailSchema,
    confirmationDetail: DetailSchema,
  }),
  z.strictObject({
    state: z.literal("operation-failed"),
    target: IntegrationMergeTargetSchema,
    detail: DetailSchema,
  }),
]);
export type PinnedMergeResult = z.infer<typeof PinnedMergeResultSchema>;

export type IntegrationFinalPlan =
  | {
      readonly status: "available";
      readonly target: IntegrationMergeTarget;
      readonly baseOid: string;
      readonly observation: CheckpointMovementObservation;
      readonly plan: CheckpointMovementPlan;
    }
  | {
      readonly status: "unavailable";
      readonly target: IntegrationMergeTarget;
      readonly baseOid: string | null;
      readonly detail: string;
    };

export const IntegrationMergeInvalidationReasonSchema = z.enum([
  "checkpoint-missing",
  "settlement-invalidated",
  "head-mismatch",
  "record-moved",
  "lifecycle-moved",
  "release-blocked",
  "checks-failed",
  "merge-method-moved",
  "drift-reconcile",
  "merge-blocked",
  "head-moved",
  "base-currentness-required",
]);
export type IntegrationMergeInvalidationReason = z.infer<typeof IntegrationMergeInvalidationReasonSchema>;

export const MergeBlockedReasonSchema = z.enum([
  ...CHECKPOINT_HOST_REASONS,
  "checks-failed",
  "relock-failed",
  "operation-failed",
  "host-refused",
  "host-pending",
  "merge-outcome-unknown",
  "review-closure-open",
  "base-reconcile-required",
  "base-observation-changed",
]);

/** Every reason the merge verb refuses with — invalidation plus terminal block. */
export type MergeRefusalReason =
  | IntegrationMergeInvalidationReason
  | z.infer<typeof MergeBlockedReasonSchema>;

/** every refusal reason once, for exhaustive iteration: a failed check ends one approval and keeps another */
export const MERGE_REFUSAL_REASONS: readonly MergeRefusalReason[] = [...new Set([
  ...IntegrationMergeInvalidationReasonSchema.options,
  ...MergeBlockedReasonSchema.options,
])];

/** the reasons whose remedy the refused request decides; a stop on the host's answer composes its own from what it found */
type MergeRemedyReason = Exclude<MergeRefusalReason, typeof CHECKPOINT_HOST_REASONS[number]>;

const MERGE_REMEDIES: Record<
  Exclude<MergeRemedyReason, "relock-failed" | "host-pending" | "merge-outcome-unknown" | "review-closure-open"
    | "base-reconcile-required" | "base-observation-changed">,
  (workUnit: string, baseRef?: string) => SpineRemedy
> = {
  "checkpoint-missing": (workUnit) => spineRemedy(
    "A merge executes only a persisted checkpoint composition.",
    "Compose a fresh checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "settlement-invalidated": (workUnit) => spineRemedy(
    "The executed settlement is exactly what the approval covered.",
    "Re-settle the reported channel, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "head-mismatch": (workUnit) => spineRemedy(
    "A merge lands only the exact approved head.",
    "Re-checkpoint over the current head",
    checkpointResumeArgv(workUnit),
  ),
  "record-moved": (workUnit) => spineRemedy(
    "The approval covers the design unit's record as the checkpoint read it.",
    "Take the edit back and re-run the merge, or re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "lifecycle-moved": (workUnit) => spineRemedy(
    "The lifecycle stays complete from checkpoint through merge.",
    "Restore the reported lifecycle position, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "release-blocked": (workUnit) => spineRemedy(
    "The merge lock releases only through its own lifecycle gate.",
    "Resolve the reported release refusal, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "checks-failed": (workUnit) => spineRemedy(
    "Required checks are green on the exact approved head.",
    "Land a fix for the failing checks, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "merge-method-moved": (_workUnit, baseRef) => spineRemedy(
    "The merge method does not move after the checkpoint pinned it.",
    "Re-resolve the host merge-method policy",
    mergeMethodResolveArgv("non-delivery", baseRef),
  ),
  "drift-reconcile": (workUnit) => spineRemedy(
    "A merge lands only from an authoritatively clean base.",
    "Reconcile the base append-only, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "merge-blocked": (workUnit) => spineRemedy(
    "The host merge succeeds on the pinned head or the candidate stays unmerged.",
    "Resolve the reported host refusal, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "head-moved": (workUnit) => spineRemedy(
    "A merge lands only the exact approved head.",
    "Re-checkpoint over the current head",
    checkpointResumeArgv(workUnit),
  ),
  "base-currentness-required": (workUnit) => spineRemedy(
    "A host-required current base is reconciled only through a fresh typed checkpoint.",
    "Recompose the exact base and head before reconciling",
    checkpointResumeArgv(workUnit),
  ),
  "operation-failed": (workUnit) => spineRemedy(
    "A merge either lands or leaves the candidate resumable.",
    "Resolve the reported operational failure, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "host-refused": (workUnit) => spineRemedy(
    "The host must accept the exact approved-head merge under its configured policy.",
    "Resolve the reported host refusal, then re-checkpoint",
    checkpointResumeArgv(workUnit),
  ),
};

/**
 * Resolve the corrective remedy for one merge refusal.
 *
 * @param reason - The typed invalidation or blocked reason.
 * @param workUnit - The refused work unit, interpolated into slug-bearing commands.
 * @param relockRequest - Exact lock request required only by a re-lock failure.
 * @param checkpointHandle - Exact continuation handle required by retryable terminal outcomes.
 * @returns The remedy naming the failed invariant and one corrective command.
 */
export function mergeRemedy(
  reason: MergeRemedyReason,
  workUnit: string,
  relockRequest?: MergeLockTransitionRequest,
  checkpointHandle?: string,
  reconcileCoordinates?: { readonly expectedBase: string; readonly expectedHead: string },
): SpineRemedy {
  if (reason === "relock-failed") {
    const request = MergeLockTransitionRequestSchema.parse(relockRequest);
    return spineRemedy(
      "An invalidated candidate is re-locked before the operator resumes.",
      "Re-hold the merge lock",
      ["arc", "merge", "lock", "hold", "-"],
      request,
    );
  }
  if (reason === "review-closure-open") return spineRemedy(
    "The launched reviews must be settled before merging.",
    "Complete the reported obligation, then re-run",
    checkpointResumeArgv(workUnit),
  );
  if (reason === "base-reconcile-required") return mergeRemedy(
    "base-currentness-required", workUnit, undefined, checkpointHandle, reconcileCoordinates,
  );
  if (reason === "base-observation-changed") return spineRemedy(
    "The approval stays bound to the original target and merge method.",
    "Retry the same checkpoint against the newly observed base",
    ["arc", "integrate", "merge", workUnit, "--checkpoint", CheckpointHandleSchema.parse(checkpointHandle)],
  );
  if (reason === "host-pending" || reason === "merge-outcome-unknown") {
    const handle = CheckpointHandleSchema.parse(checkpointHandle);
    return reason === "host-pending"
      ? spineRemedy(
          "Host admission must resolve for the exact approved target.",
          "Retry the exact checkpoint merge",
          ["arc", "integrate", "merge", workUnit, "--checkpoint", handle],
        )
      : spineRemedy(
          "An ambiguous mutating request is confirmed before another merge attempt.",
          "Retry the exact checkpoint merge to confirm or resume",
          ["arc", "integrate", "merge", workUnit, "--checkpoint", handle],
        );
  }
  if (reason === "base-currentness-required" && reconcileCoordinates !== undefined) {
    const expectedBase = ObjectIdSchema.parse(reconcileCoordinates.expectedBase);
    const expectedHead = ObjectIdSchema.parse(reconcileCoordinates.expectedHead);
    return spineRemedy(
      "A host-required current base is reconciled only through a fresh typed checkpoint.",
      "Reconcile the exact observed base and approved head, then re-checkpoint",
      [
        "arc", "base", "merge",
        "--expected-base", expectedBase,
        "--expected-head", expectedHead,
      ],
    );
  }
  return MERGE_REMEDIES[reason](workUnit);
}

/** use the host's correction while keeping the approval for a merge outside a delivery */
function hostAdmissionRefusedRemedy(request: IntegrationMergeRequest, admission: ChangeRequestMergeObservation,
  outsideDelivery: boolean): SpineRemedy {
  const correction = hostAdmissionRefusalCorrection(admission);
  if (outsideDelivery) return spineRemedy("The approval still covers this merge.",
    `${correction ?? "Resolve the reported host refusal"}, then run the merge again`, sendAgainArgv(request));
  return correction === null ? mergeRemedy("host-refused", request.workUnit)
    : spineRemedy("The host must accept the exact approved-head merge under its configured policy.",
      `${correction}, then re-checkpoint`, checkpointResumeArgv(request.workUnit));
}

const ResultBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("integrate-merge"),
  workUnit: SlugSchema,
  approvalAskedAgain: IntegrationApprovalAskedAgainSchema.optional(),
};
const IntegrationMergeCoordinatesSchema = z.strictObject({
  approvedTarget: IntegrationMergeTargetSchema.nullable(),
  observedTarget: IntegrationMergeTargetSchema.nullable(),
  observedBaseOid: ObjectIdSchema.nullable(),
});
/** what the host answered about the merge, absent on a delivery, which does not ask it */
const AwaitedHostEvidenceShape = CheckpointHostEvidenceSchema.omit({ detail: true }).partial().shape;
const MergeNonSuccessShape = {
  detail: DetailSchema,
  coordinates: IntegrationMergeCoordinatesSchema,
};

/** the landed unit's delivery closeout, run by the merge once its landing link is written */
const MergeCloseoutStateSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("closed-out"), planIds: z.array(z.string().min(1)) }),
  z.strictObject({ state: z.literal("not-run"), detail: DetailSchema, remedy: SpineRemedySchema }),
  z.strictObject({ state: z.literal("blocked"), reason: z.string().min(1), detail: DetailSchema, remedy: SpineRemedySchema }),
]);
const MergedPayloadSchema = z.strictObject({
  approvedHead: ObjectIdSchema,
  pullRequest: z.number().int().positive(),
  target: IntegrationMergeTargetSchema,
  providerMergeId: z.string().trim().min(1).nullable(),
  landingLink: LandingLinkStateSchema,
  closeout: MergeCloseoutStateSchema.optional(),
  acceptedRisk: AcceptedReviewRiskSchema.optional(),
  note: z.string().trim().min(1).optional(),
});

/** the blocked reasons that the same approval retries */
const RETRIED_REASONS: ReadonlySet<z.infer<typeof MergeBlockedReasonSchema>> = new Set([
  "host-pending", "merge-outcome-unknown", "review-closure-open", "base-reconcile-required", "base-observation-changed",
  "host-rules-unmet", "checks-failed", "pull-request-draft",
]);

/** the blocked reasons that stop a delivery and that any other approval can retry */
const STOPS_A_DELIVERY: ReadonlySet<z.infer<typeof MergeBlockedReasonSchema>> = new Set([
  "host-refused", "operation-failed", "relock-failed",
]);

export const IntegrationMergeResultSchema = z.union([
  z.strictObject({
    ...ResultBaseShape,
    state: z.literal("merged"),
    nextAction: z.literal("complete"),
    payload: MergedPayloadSchema,
  }),
  z.strictObject({
    ...ResultBaseShape,
    state: z.literal("merged"),
    nextAction: z.literal("archive"),
    payload: MergedPayloadSchema,
    continuation: ReviewContinuationSchema,
  }),
  z.strictObject({
    ...ResultBaseShape,
    state: z.literal("merged"),
    nextAction: z.literal("retry"),
    detail: DetailSchema,
    payload: MergedPayloadSchema,
    continuation: SpineRemedySchema,
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...MergeNonSuccessShape,
    state: z.literal("invalidated"),
    nextAction: z.enum(["checkpoint", "reconcile-base"]),
    reason: IntegrationMergeInvalidationReasonSchema,
    remedy: SpineRemedySchema,
    payload: z.record(z.string(), z.unknown()),
  }).superRefine((result, context) => {
    if (result.nextAction === "reconcile-base") {
      const expectedBase = result.coordinates.observedBaseOid;
      const expectedHead = result.coordinates.approvedTarget?.headSha ?? null;
      const argv = result.remedy.argv;
      const executable = result.reason === "base-currentness-required"
        && expectedBase !== null
        && expectedHead !== null
        && argv.length === 7
        && argv[0] === "arc"
        && argv[1] === "base"
        && argv[2] === "merge"
        && argv[3] === "--expected-base"
        && argv[4] === expectedBase
        && argv[5] === "--expected-head"
        && argv[6] === expectedHead;
      if (!executable) {
        context.addIssue({
          code: "custom",
          path: ["remedy", "argv"],
          message: "reconcile-base must carry the exact observed base and approved head",
        });
      }
    }
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...MergeNonSuccessShape,
    state: z.literal("awaiting-checks"),
    nextAction: z.literal("retry"),
    reason: z.enum(["checks-pending", "checks-unavailable"]),
    payload: z.discriminatedUnion("observationKind", [z.strictObject({
      checkpointHandle: CheckpointHandleSchema,
      approvedHead: ObjectIdSchema,
      approvedTarget: IntegrationMergeTargetSchema,
      observationKind: z.literal("pending"),
      checks: z.array(RequiredCheckSchema),
      diagnosticFailures: z.array(RequiredCheckSchema),
      ...AwaitedHostEvidenceShape,
      retry: SpineRemedySchema,
    }), z.strictObject({
      checkpointHandle: CheckpointHandleSchema,
      approvedHead: ObjectIdSchema,
      approvedTarget: IntegrationMergeTargetSchema,
      observationKind: z.literal("unavailable"),
      checks: z.array(RequiredCheckSchema),
      diagnosticFailures: z.array(RequiredCheckSchema),
      cause: z.enum(["provider", "aborted", "deadline"]),
      detail: z.string().trim().min(1),
      ...AwaitedHostEvidenceShape,
      retry: SpineRemedySchema,
    })]),
  }).superRefine((result, context) => {
    const expectedReason = result.payload.observationKind === "pending"
      ? "checks-pending"
      : "checks-unavailable";
    if (result.reason !== expectedReason) {
      context.addIssue({ code: "custom", path: ["reason"], message: "must match the checks observation" });
    }
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...MergeNonSuccessShape,
    state: z.literal("blocked"),
    nextAction: z.enum(["stop", "retry"]),
    reason: MergeBlockedReasonSchema,
    remedy: SpineRemedySchema,
    payload: z.record(z.string(), z.unknown()),
  }).superRefine((result, context) => {
    // each of these stops a delivery, and lets any other merge retry unless the host's answer says that cannot help
    if (STOPS_A_DELIVERY.has(result.reason)) return;
    if (result.nextAction !== (RETRIED_REASONS.has(result.reason) ? "retry" : "stop")) {
      context.addIssue({ code: "custom", path: ["nextAction"], message: "must match the blocked reason" });
    }
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...MergeNonSuccessShape,
    workUnit: z.null(),
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    reason: z.literal("invalid-input"),
    remedy: SpineRemedySchema,
    payload: z.strictObject({ detail: z.string().min(1) }),
  }),
]);
export type IntegrationMergeResult = z.infer<typeof IntegrationMergeResultSchema>;

/**
 * Compose the published merge refusal for invalid CLI input.
 *
 * @param detail - Validation detail safe to expose in the result payload.
 * @returns A schema-valid refusal with the merge help command.
 */
export function mergeInputRefusal(detail: string): IntegrationMergeResult {
  const stableDetail = boundedDetail(detail, "The integration merge request is invalid.");
  return IntegrationMergeResultSchema.parse({
    schemaVersion: 1,
    mode: "integrate-merge",
    workUnit: null,
    state: "blocked",
    nextAction: "stop",
    reason: "invalid-input",
    detail: stableDetail,
    coordinates: { approvedTarget: null, observedTarget: null, observedBaseOid: null },
    remedy: spineRemedy(
      "The merge requires a valid design-unit slug and checkpoint handle.",
      "Review command usage",
      ["arc", "integrate", "merge", "--help"],
    ),
    payload: { detail: stableDetail },
  });
}

/**
 * Compose a typed merge refusal for a dependency failure at the handler boundary.
 *
 * @param workUnit - The validated work-unit slug.
 * @param failure - Dependency failure detail or a refusal carrying its own remedy.
 */
export function mergeOperationRefusal(workUnit: string, failure: string | FrontlineReviewWorkError,
  checkpointHandle?: string, retry?: SpineRemedy): IntegrationMergeResult {
  const stableDetail = boundedDetail(typeof failure === "string" ? failure : failure.message, "The integration merge operation failed.");
  const remedy = failure instanceof FrontlineReviewWorkError
    ? { invariant: failure.message, text: failure.remedy.text, argv: ["arc", "integrate", "merge", workUnit,
        ...(checkpointHandle === undefined ? [] : ["--checkpoint", checkpointHandle])] }
    : retry ?? mergeRemedy("operation-failed", workUnit);
  return IntegrationMergeResultSchema.parse({
    schemaVersion: 1,
    mode: "integrate-merge",
    workUnit,
    state: "blocked",
    nextAction: "stop",
    reason: "operation-failed",
    detail: stableDetail,
    coordinates: { approvedTarget: null, observedTarget: null, observedBaseOid: null },
    remedy,
    payload: { detail: stableDetail },
    ...(checkpointHandle === undefined ? {} : { approvalAskedAgain: approvalAskedAgain(INTEGRATE_MERGE_PRODUCER,
      { checkpointHandle }, { unavailable: "The merge stopped before it compared the approved binding." }) }),
  });
}

/** say why a base the host requires was not merged in, giving the recorded reason when there is one */
function unmergedBaseExplanation(final: IntegrationFinalPlan): string {
  if (final.status === "unavailable") {
    return "The host requires the current base, but ARC could not confirm the current base and head: "
      + boundedDetail(final.detail, "The final merge state could not be read.");
  }
  const reason = final.plan.state === "blocked" ? final.plan.detail : undefined;
  return "The host requires the current base, but ARC could not safely merge it in: " + boundedDetail(reason,
    "the pull request changed, the base or the merge could not be read, the two share no history, or they conflict.");
}

const INVALIDATION_DETAILS: Record<IntegrationMergeInvalidationReason, string> = {
  "checkpoint-missing": "The persisted checkpoint composition is unavailable.",
  "settlement-invalidated": "The checkpointed settlement no longer applies to the exact approved target.",
  "head-mismatch": "The observed target no longer matches the exact approved head and change request.",
  "record-moved": "The design unit's record changed after the approval.",
  "lifecycle-moved": "The design-unit lifecycle is no longer complete at the approved checkpoint.",
  "release-blocked": "The merge lock could not be released for the exact approved target.",
  "checks-failed": "Required checks failed on the exact approved target.",
  "merge-method-moved": "The configured merge method no longer matches the checkpointed policy.",
  "drift-reconcile": "Fresh base evidence requires checkpoint reconciliation.",
  "merge-blocked": "The exact approved merge did not reach a confirmed successful result.",
  "head-moved": "The change-request head moved after approval.",
  "base-currentness-required": "The host requires reconciliation with its current target base.",
};

function invalidationDetail(
  reason: IntegrationMergeInvalidationReason,
  payload: Record<string, unknown>,
): string {
  const settlement = payload.settlement;
  if (reason === "settlement-invalidated" && typeof settlement === "object"
    && settlement !== null && "reason" in settlement
    && settlement.reason === "fix-not-performed") {
    return "The approved fix lacks a verified response. Complete the approved fix and its verifiedFix "
      + "response, then compose a fresh checkpoint for the resulting exact head.";
  }
  if (typeof payload.detail === "string") return boundedDetail(payload.detail, INVALIDATION_DETAILS[reason]);
  const final = payload.final;
  if (typeof final === "object" && final !== null && "detail" in final) {
    return boundedDetail((final as { readonly detail?: unknown }).detail, INVALIDATION_DETAILS[reason]);
  }
  return INVALIDATION_DETAILS[reason];
}

function mergeCoordinates(
  approvedTarget: IntegrationMergeTarget | undefined,
  payload: Record<string, unknown>,
): z.infer<typeof IntegrationMergeCoordinatesSchema> {
  const final = typeof payload.final === "object" && payload.final !== null
    ? payload.final as { readonly target?: unknown; readonly baseOid?: unknown }
    : null;
  const merge = typeof payload.merge === "object" && payload.merge !== null
    ? payload.merge as { readonly target?: unknown }
    : null;
  const observedTarget = [payload.liveTarget, final?.target, merge?.target, payload.target, approvedTarget]
    .map((candidate) => IntegrationMergeTargetSchema.safeParse(candidate))
    .find((candidate) => candidate.success)?.data ?? null;
  const observedBaseCandidate = payload.observedBaseOid ?? payload.baseOid ?? final?.baseOid;
  const observedBase = ObjectIdSchema.safeParse(observedBaseCandidate);
  return {
    approvedTarget: approvedTarget ?? null,
    observedTarget,
    observedBaseOid: observedBase.success ? observedBase.data : null,
  };
}

function sameTarget(observed: IntegrationMergeTarget, approved: IntegrationMergeTarget): boolean {
  return observed.repository.toLowerCase() === approved.repository.toLowerCase() && observed.pullRequest === approved.pullRequest
    && observed.baseRef === approved.baseRef && observed.headRef === approved.headRef && observed.headSha === approved.headSha;
}

/** a lock's answer, with what its refusal reports */
interface LockAnswer { readonly state: string; readonly diagnostics?: LockDiagnostics }

export interface IntegrationMergeDependencies {
  readonly stateOffBranch?: boolean;
  readCheckpoint(workUnit: string, handle: string): Promise<IntegrationCheckpointCompositionRecord | null>;
  validateCheckpointOwnership?(record: IntegrationCheckpointCompositionRecord, landed: boolean): Promise<void>;
  executeSettlement(record: IntegrationCheckpointCompositionRecord): Promise<SettlementExecutionResult>;
  readStatus(workUnit: string): Promise<{
    actualHead: string;
    lifecycleComplete: boolean;
    lifecycleVersion: string | null;
    landingEvidenceUnread?: string;
    target: IntegrationMergeTarget;
  }>;
  readMerged(target: IntegrationMergeTarget): Promise<
    { merged: false; providerMergeId: null }
    | { merged: true; providerMergeId: string | null; /** Why exact confirmation named no merge commit. */ confirmationDetail?: string }
  >;
  writeLandingCommit?(workUnit: string, sha: string, checkpoint: IntegrationCheckpointCompositionRecord): Promise<void>;
  /** close out the landed unit's delivery records; absent where its caller closes out apart */
  closeoutDelivery?(target: IntegrationMergeTarget, checkpoint: IntegrationCheckpointCompositionRecord):
    Promise<DeliveryCloseoutResult | { status: "not-run"; detail: string } | undefined>;
  /** the archive a confirmed merge leaves owed under the default cadence, or null where none is */
  readArchiveContinuation?(target: IntegrationMergeTarget, checkpoint: IntegrationCheckpointCompositionRecord):
    Promise<{ prUrl: string } | null>;
  refreshTarget(target: IntegrationMergeTarget): Promise<IntegrationMergeTarget>;
  releaseLock(target: IntegrationMergeTarget): Promise<LockAnswer>;
  holdLock(target?: IntegrationMergeTarget): Promise<LockAnswer>;
  createLockRequest(target?: IntegrationMergeTarget): Promise<MergeLockTransitionRequest>;
  observeChecks(target: IntegrationMergeTarget, delivery?: boolean): Promise<RequiredChecksObservationResult>;
  /** the host's own answer on the merge, read last before it is sent outside a delivery */
  hostMerge: MergeHostPort;
  resolveMergeMethod(repository: string, stackPosition: MergeMethodStackPosition, baseRef?: string): Promise<MergeMethodResolveResult>;
  readConfiguredBase(): Promise<string>;
  readClosure?(workUnit: string, baseTipSha: string, headSha: string): Promise<ReviewClosure | undefined>;
  readFinalPlan(
    target: IntegrationMergeTarget,
    admissionOverride?: { readonly state: "base-currentness-required" | "refused"; readonly detail: string },
  ): Promise<IntegrationFinalPlan>;
  mergePinned(
    target: IntegrationMergeTarget,
    method: "merge" | "rebase" | "squash",
  ): Promise<PinnedMergeResult>;
}

/** one run of the merge command */
interface MergeAttempt {
  readonly request: IntegrationMergeRequest;
  readonly dependencies: IntegrationMergeDependencies;
  /** false until the checkpoint is read, since only it says whether it is a delivery's */
  outsideDelivery: boolean;
}

async function invalidated(
  attempt: MergeAttempt,
  reason: IntegrationMergeInvalidationReason,
  payload: Record<string, unknown>,
  target?: IntegrationMergeTarget,
  { remedy, lastRead }: { remedy?: SpineRemedy; lastRead?: IntegrationMergeTarget } = {},
): Promise<IntegrationMergeResult> {
  return await restoreIntegrationMergeLock(attempt, reason, payload, target, lastRead)
    ?? describeInvalidation(attempt.request, reason, payload, target, remedy);
}

function describeInvalidation(
  request: IntegrationMergeRequest,
  reason: IntegrationMergeInvalidationReason,
  payload: Record<string, unknown>,
  target?: IntegrationMergeTarget,
  remedy?: SpineRemedy,
): IntegrationMergeResult {
  return IntegrationMergeResultSchema.parse({
    ...resultFrame(request),
    state: "invalidated",
    nextAction: "checkpoint",
    reason,
    detail: invalidationDetail(reason, payload),
    coordinates: mergeCoordinates(target, payload),
    remedy: remedy ?? mergeRemedy(reason, request.workUnit),
    payload,
  });
}

/** keep the approval after a step that failed without showing a change, with the lock put back first */
async function keepApproval(attempt: MergeAttempt, payload: Record<string, unknown> & { detail: string },
  target: IntegrationMergeTarget): Promise<IntegrationMergeResult> {
  return await restoreIntegrationMergeLock(attempt, "merge-blocked", payload, target)
    ?? IntegrationMergeResultSchema.parse(describeFailedAttempt(attempt.request, { payload,
      detail: invalidationDetail("merge-blocked", payload), coordinates: mergeCoordinates(target, payload) }));
}

/** put the draft lock back after an attempt that stopped, or return the result where it may still be off */
async function restoreIntegrationMergeLock(attempt: MergeAttempt, reason: IntegrationMergeInvalidationReason,
  payload: Record<string, unknown>, target?: IntegrationMergeTarget, lastRead?: IntegrationMergeTarget):
Promise<IntegrationMergeResult | undefined> {
  if (!attempt.outsideDelivery || target === undefined) return restoreDeliveryLock(attempt, reason, payload, target);
  const coordinates = mergeCoordinates(target, payload);
  const leftOff = await relockAfterAttempt(attempt.dependencies, { followed: invalidationDetail(reason, payload),
    lastRead: lastRead ?? lastReadTarget(target, coordinates.observedTarget) });
  return leftOff === undefined ? undefined
    : IntegrationMergeResultSchema.parse(describeUnlockedAttempt(attempt.request, leftOff, { reason, coordinates }));
}

/** put the lock back for a delivery, or before the checkpoint says which it is; a lock left off then stops the merge */
async function restoreDeliveryLock(
  { request, dependencies }: MergeAttempt,
  reason: IntegrationMergeInvalidationReason,
  payload: Record<string, unknown>,
  target?: IntegrationMergeTarget,
): Promise<IntegrationMergeResult | undefined> {
  let holdRequest: MergeLockTransitionRequest | null = null;
  try {
    const holdTarget = target === undefined
      ? undefined
      : await dependencies.refreshTarget(target);
    holdRequest = await dependencies.createLockRequest(holdTarget);
    const hold = await dependencies.holdLock(holdTarget);
    if (hold.state !== "held" && hold.state !== "no-lock") throw new Error("lock hold was refused");
  } catch (error) {
    const relockFailed = holdRequest !== null;
    const detail = boundedDetail(error instanceof Error ? error.message : String(error),
      "The merge lock could not be restored after invalidation.");
    return IntegrationMergeResultSchema.parse({
      ...resultFrame(request),
      state: "blocked",
      nextAction: "stop",
      reason: relockFailed ? "relock-failed" : "operation-failed",
      detail,
      coordinates: mergeCoordinates(target, payload),
      remedy: relockFailed
        ? mergeRemedy("relock-failed", request.workUnit, holdRequest ?? undefined)
        : mergeRemedy("operation-failed", request.workUnit),
      payload: {
        invalidationReason: reason,
        detail,
      },
    });
  }
  return undefined;
}

async function checkpointOwnershipRefusal({ request, dependencies, outsideDelivery }: MergeAttempt,
  checkpoint: IntegrationCheckpointCompositionRecord, landed: boolean): Promise<IntegrationMergeResult | undefined> {
  const { workUnit } = request;
  // A landed retry under the name bound by the handle keeps its generation after slug reuse.
  if (landed && workUnit === checkpoint.workUnit) return undefined;
  try {
    await dependencies.validateCheckpointOwnership?.(checkpoint, landed);
    return undefined;
  } catch (error) {
    if (error instanceof FrontlineReviewWorkError) throw error;
    const detail = boundedDetail(nativeRefusalText(error) ?? (error instanceof Error ? error.message : String(error)),
      "The checkpoint's owner could not be read.");
    // no retry can use a checkpoint that names no owner, or another generation's
    const unusable = checkpoint.nativeOwnership === undefined || error instanceof IntegrationBindingChangedError;
    return !outsideDelivery || unusable ? mergeOperationRefusal(workUnit, detail)
      : IntegrationMergeResultSchema.parse(describeFailedAttempt(request, { detail, coordinates: mergeCoordinates(checkpoint.target, {}) }));
  }
}

type MergeCloseoutState = z.infer<typeof MergeCloseoutStateSchema>;

/** close out a landed unit whose link is settled; an unwritten link is repaired first, by the same retry */
async function closeoutLandedUnit(request: IntegrationMergeRequest, checkpoint: IntegrationCheckpointCompositionRecord,
  target: IntegrationMergeTarget, landingLink: z.infer<typeof LandingLinkStateSchema>, dependencies: IntegrationMergeDependencies):
Promise<MergeCloseoutState | undefined> {
  if (dependencies.closeoutDelivery === undefined) return undefined;
  const retry = (invariant: string, text: string) => spineRemedy(invariant, text,
    ["arc", "integrate", "merge", request.workUnit, "--checkpoint", request.checkpointHandle]);
  if (landingLink.state === "not-written") return { state: "not-run",
    detail: "Delivery closeout waits for the landing link, which is not written yet.",
    remedy: retry("The landed unit closes out after its landing link.",
      "Repair the landing link's reported condition, then re-run the merge, which writes the link and closes out without merging again") };
  // a confirmed merge stays merged whatever its closeout meets, so a failed read is reported, not raised
  const closed = await dependencies.closeoutDelivery(target, checkpoint).catch((error: unknown) => ({ status: "not-run" as const,
    detail: boundedDetail(error instanceof Error ? error.message : String(error), "Delivery closeout failed without detail.") }));
  if (closed === undefined) return undefined;
  if (closed.status === "closed-out") return { state: "closed-out", planIds: [...closed.planIds] };
  if (closed.status === "not-run") return { state: "not-run", detail: closed.detail,
    remedy: retry("The landed unit's delivery closeout needs its records.", "Resolve the reported condition, then re-run the merge") };
  return { state: "blocked", reason: closed.reason, detail: closed.recommendedActionText,
    remedy: retry("The landed unit's delivery closeout stopped.",
      "Resolve the reported condition, then re-run the merge, which resumes the closeout without merging again") };
}

function pendingLandingStep(landingLink: Awaited<ReturnType<typeof recordLandingLink>>, closeout: MergeCloseoutState | undefined) {
  if (landingLink.state === "not-written") return { effect: "Landing link", ...landingLink };
  return closeout !== undefined && closeout.state !== "closed-out" ? { effect: "Delivery closeout", ...closeout } : null;
}

async function completeMergedIntegration(request: IntegrationMergeRequest, checkpoint: IntegrationCheckpointCompositionRecord,
  target: IntegrationMergeTarget, providerMergeId: string | null,
  dependencies: IntegrationMergeDependencies, facts: { confirmationDetail?: string; acceptedRisk?: AcceptedReviewRisk; note?: string } = {}):
Promise<IntegrationMergeResult> {
  const writeLandingCommit = dependencies.writeLandingCommit?.bind(dependencies);
  const landingLink = await recordLandingLink({ workUnit: request.workUnit, checkpointHandle: request.checkpointHandle,
    providerMergeId, write: writeLandingCommit === undefined ? undefined
      : (workUnit, sha) => writeLandingCommit(workUnit, sha, checkpoint), confirmationDetail: facts.confirmationDetail });
  const closeout = await closeoutLandedUnit(request, checkpoint, target, landingLink, dependencies);
  const payload = { approvedHead: checkpoint.approvedHead, pullRequest: target.pullRequest, target, providerMergeId, landingLink,
    ...(closeout === undefined ? {} : { closeout }), ...(facts.acceptedRisk === undefined ? {} : { acceptedRisk: facts.acceptedRisk }),
    ...(facts.note === undefined ? {} : { note: facts.note }) };
  const base = { schemaVersion: 1, mode: "integrate-merge", workUnit: request.workUnit, state: "merged", payload };
  const pending = pendingLandingStep(landingLink, closeout);
  if (pending !== null) return IntegrationMergeResultSchema.parse({ ...base, nextAction: "retry",
    detail: boundedDetail(`${pending.effect}: ${pending.detail}`, pending.detail), continuation: pending.remedy });
  const archive = await dependencies.readArchiveContinuation?.(target, checkpoint) ?? null;
  if (archive === null) return IntegrationMergeResultSchema.parse({ ...base, nextAction: "complete" });
  return IntegrationMergeResultSchema.parse({ ...base, nextAction: "archive", continuation: reviewContinuation({
    invariant: "The unit landed and closed out, and the default cadence archives it with its integration.",
    correction: "Archive it", argv: ["arc", "archive", request.workUnit, "--pr-url", archive.prUrl] }) });
}

/** Execute the exact persisted post-approval span and merge only its approved head. */
export async function mergeIntegration(
  input: z.input<typeof IntegrationMergeRequestSchema>,
  dependencies: IntegrationMergeDependencies,
): Promise<IntegrationMergeResult> {
  const request = IntegrationMergeRequestSchema.parse(input);
  const attempt: MergeAttempt = { request, dependencies, outsideDelivery: false };
  const result = await runIntegrationMerge(attempt);
  return result.approvalAskedAgain !== undefined || result.workUnit === null ? result : IntegrationMergeResultSchema.parse({
    ...result, approvalAskedAgain: integrationApprovalAskedAgain(request.checkpointHandle, result, attempt.outsideDelivery) });
}

/** stop a delivery on its required checks, which it reads before anything else, or return nothing where they let it go on */
async function stopDeliveryOnChecks(attempt: MergeAttempt, target: IntegrationMergeTarget): Promise<IntegrationMergeResult | undefined> {
  const { request, dependencies } = attempt;
  const checks = await dependencies.observeChecks(target, true);
  switch (checks.state) {
    case "pending": return IntegrationMergeResultSchema.parse(describeAwaitedChecks({ request, target, baseOid: null },
      { observationKind: "pending", checks: checks.checks, diagnosticFailures: checks.diagnosticFailures },
      checks.detail ?? "Required checks are still pending on the exact approved target."));
    case "unavailable": return IntegrationMergeResultSchema.parse(describeAwaitedChecks({ request, target, baseOid: null },
      { observationKind: "unavailable", checks: checks.checks, diagnosticFailures: checks.diagnosticFailures, cause: checks.cause,
        detail: checks.detail }, boundedDetail(checks.detail, "Required-check evidence is unavailable.")));
    case "failed": return invalidated(attempt, "checks-failed", { checks: checks.checks }, target);
    case "stale-target": return invalidated(attempt, "head-mismatch",
      { approvedHead: target.headSha, actualHead: checks.actualHeadSha }, target);
    case "target-mismatch": return invalidated(attempt, "head-mismatch",
      { approvedRepository: target.repository, actualRepository: checks.actualRepository }, target);
    case "green":
    case "not-required":
    case "unreported": {
      const liveTarget = IntegrationMergeTargetSchema.parse(await dependencies.refreshTarget(target));
      const unmoved = liveTarget.repository === target.repository && liveTarget.pullRequest === target.pullRequest
        && liveTarget.baseRef === target.baseRef && liveTarget.headRef === target.headRef && liveTarget.headSha === target.headSha;
      return unmoved ? undefined : invalidated(attempt, "head-mismatch",
        { approvedHead: target.headSha, actualHead: liveTarget.headSha, checkpointTarget: target, liveTarget }, target);
    }
  }
}

/** keep the host's note if the merge can go ahead, or restore the draft lock before reporting a stop */
async function stopOnHostAnswer(attempt: MergeAttempt, merge: PlannedMerge,
  reading: { lockLifted: boolean; checks?: RequiredChecksObservationResult }):
Promise<{ stopped?: IntegrationMergeResult; note?: string }> {
  const { request, dependencies } = attempt, { target } = merge;
  const { outcome, mergeLock } = await readMergeHost(merge, reading, dependencies.hostMerge);
  if (outcome.outcome === "proceed") return { note: outcome.note };
  if (outcome.outcome === "target-moved") {
    const moved = describeMovedTarget(target, outcome);
    return { stopped: await invalidated(attempt, "head-mismatch", moved, target, { lastRead: lastReadTarget(target, moved.liveTarget) }) };
  }
  const relocked = (reason: IntegrationMergeInvalidationReason) => reading.lockLifted
    ? restoreIntegrationMergeLock(attempt, reason, { detail: outcome.detail }, target) : undefined;
  if (outcome.outcome === "reconcile") {
    const final = { ...merge.final, observation: observeBehindHead(merge.final.observation, outcome.detail), plan: BEHIND_HEAD_PLAN };
    if (dependencies.stateOffBranch === false) return { stopped: await invalidated(attempt, "drift-reconcile", { final }, target) };
    return { stopped: await relocked("base-currentness-required") ?? integrationReconcileRequired(request, final) };
  }
  const held = describeHeldMerge(merge, { outcome, mergeLock }, reading.checks);
  return { stopped: await relocked("merge-blocked") ?? IntegrationMergeResultSchema.parse({ ...held,
    detail: boundedDetail(held.detail, "The host does not allow this merge now.") }) };
}

/** report a plan's host refusal or pending answer before the draft lock is lifted */
function hostPlanStop({ request, outsideDelivery }: MergeAttempt, target: IntegrationMergeTarget,
  { target: observedTarget, baseOid, observation }: Extract<IntegrationFinalPlan, { status: "available" }>,
  plan: { reason: "host-pending" | "host-refused"; detail?: string }): IntegrationMergeResult {
  const { reason, detail } = plan;
  const { workUnit, checkpointHandle } = request;
  const refused = reason === "host-refused";
  const retry = !refused || outsideDelivery;
  return IntegrationMergeResultSchema.parse({
    ...resultFrame(request), state: "blocked", nextAction: retry ? "retry" : "stop", reason,
    detail: boundedDetail(detail, refused ? "The host refused the exact approved merge." : "Host admission remains unresolved."),
    coordinates: { approvedTarget: target, observedTarget, observedBaseOid: baseOid },
    remedy: refused ? hostAdmissionRefusedRemedy(request, observation.admission, outsideDelivery)
      : mergeRemedy("host-pending", workUnit, undefined, checkpointHandle),
    payload: { ...(retry ? { checkpointHandle } : {}), target: observedTarget, baseOid, detail, observation },
  });
}

/** keep the approval if the only outstanding lifecycle fact is a read that failed */
function stopOnIncompleteLifecycle(attempt: MergeAttempt, target: IntegrationMergeTarget, unread: string | undefined):
Promise<IntegrationMergeResult> {
  return attempt.outsideDelivery && unread !== undefined ? keepApproval(attempt, { detail: unread }, target)
    : invalidated(attempt, "lifecycle-moved", {}, target);
}

async function runIntegrationMerge(attempt: MergeAttempt, observeAfterBaseMove = false): Promise<IntegrationMergeResult> {
  const { request, dependencies } = attempt;
  const base = resultFrame(request);
  let checkpoint: IntegrationCheckpointCompositionRecord | null = null;
  let target: IntegrationMergeTarget | undefined;
  let preMergeBaseOid: string | undefined;
  let acceptedRisk: AcceptedReviewRisk | undefined;
  let note: string | undefined;
  let planned: PlannedMerge | undefined;
  try {
    checkpoint = await dependencies.readCheckpoint(request.workUnit, request.checkpointHandle);
    if (checkpoint === null) {
      return await invalidated(attempt, "checkpoint-missing", { checkpointHandle: request.checkpointHandle });
    }
    target = IntegrationMergeTargetSchema.parse(checkpoint.target);
    attempt.outsideDelivery = checkpoint.mergeMethod.stackPosition === "non-delivery";
    const existing = await dependencies.readMerged(target);
    const refusal = await checkpointOwnershipRefusal(attempt, checkpoint, existing.merged);
    if (refusal !== undefined) return refusal;
    if (existing.merged) return await completeMergedIntegration(request, checkpoint, target,
      existing.providerMergeId, dependencies, { confirmationDetail: existing.confirmationDetail });
    if (!observeAfterBaseMove) {
      const settlement = await dependencies.executeSettlement(checkpoint);
      if (settlement.state === "invalidated") {
        return await invalidated(attempt, "settlement-invalidated", { settlement }, target);
      }
    }

    const status = await dependencies.readStatus(request.workUnit);
    const liveTarget = IntegrationMergeTargetSchema.parse(status.target);
    if (
      status.actualHead !== checkpoint.approvedHead
      || liveTarget.headSha !== checkpoint.approvedHead
      || liveTarget.repository !== checkpoint.target.repository
      || liveTarget.pullRequest !== checkpoint.target.pullRequest
      || liveTarget.baseRef !== checkpoint.target.baseRef
      || liveTarget.headRef !== checkpoint.target.headRef
      || (!attempt.outsideDelivery && status.lifecycleVersion !== checkpoint.lifecycleVersion)
    ) {
      return await invalidated(attempt, "head-mismatch", {
        approvedHead: checkpoint.approvedHead,
        actualHead: status.actualHead,
        checkpointTarget: checkpoint.target,
        liveTarget,
        checkpointLifecycleVersion: checkpoint.lifecycleVersion,
        liveLifecycleVersion: status.lifecycleVersion,
      }, target);
    }
    target = liveTarget;
    // a delivery's changed record was answered above, as a moved head
    if (status.lifecycleVersion !== checkpoint.lifecycleVersion) {
      const versions = { checkpointLifecycleVersion: checkpoint.lifecycleVersion, liveLifecycleVersion: status.lifecycleVersion };
      const configuredBase = await dependencies.readConfiguredBase();
      return configuredBase === target.baseRef ? await invalidated(attempt, "record-moved", versions, target)
        : await invalidated(attempt, "head-mismatch", { configuredBase, targetBase: target.baseRef, ...versions }, target);
    }
    if (!status.lifecycleComplete) return await stopOnIncompleteLifecycle(attempt, target, status.landingEvidenceUnread);
    const configuredBaseBeforeRelease = await dependencies.readConfiguredBase();
    if (configuredBaseBeforeRelease !== target.baseRef) {
      return await invalidated(attempt, "head-mismatch", {
        configuredBase: configuredBaseBeforeRelease,
        targetBase: target.baseRef,
      }, target);
    }

    if (!attempt.outsideDelivery) {
      const stopped = await stopDeliveryOnChecks(attempt, target);
      if (stopped !== undefined) return stopped;
    }

    const stackPosition = checkpoint.mergeMethod.stackPosition;
    const baseRef = stackPosition === "non-delivery" ? target.baseRef : undefined;
    const mergeMethod = await dependencies.resolveMergeMethod(target.repository, stackPosition, baseRef);
    if (attempt.outsideDelivery && mergeMethod.state === "blocked" && !forbidsMethod(mergeMethod)) {
      return await keepApproval(attempt, { mergeMethod, detail: boundedDetail(mergeMethod.detail, "The merge method's rules could not be read.") }, target);
    }
    if (
      mergeMethod.state !== "validated"
      || mergeMethod.repository?.toLowerCase() !== target.repository.toLowerCase()
      || mergeMethod.stackPosition !== checkpoint.mergeMethod.stackPosition
      || mergeMethod.method !== checkpoint.mergeMethod.method
      || (!attempt.outsideDelivery && mergeMethod.policyFingerprint !== checkpoint.mergeMethod.policyFingerprint)
    ) {
      const resolver = mergeMethod.state === "blocked" && (attempt.outsideDelivery || mergeMethod.reason === "merge-queue") ? mergeMethod : null;
      return await invalidated(attempt, "merge-method-moved", {
        mergeMethod,
        approvedMergeMethod: checkpoint.mergeMethod,
        ...(resolver?.detail === undefined ? {} : { detail: resolver.detail }),
      }, target, { remedy: resolver?.remedy ?? MERGE_REMEDIES["merge-method-moved"](base.workUnit, baseRef) });
    }

    {
      const final = await dependencies.readFinalPlan(target);
      if (final.status === "unavailable") {
        if (observeAfterBaseMove) return integrationBaseObservationRetry(request, final);
        return attempt.outsideDelivery ? await keepApproval(attempt, { final, detail: final.detail }, target)
          : await invalidated(attempt, "drift-reconcile", { final }, target);
      }
      const exactTarget = sameTarget(final.target, target);
      const observedTarget = final.observation.feasibility.head === target.headSha
        && final.observation.admission.repository.toLowerCase() === target.repository.toLowerCase()
        && final.observation.admission.changeRequest === target.pullRequest
        && final.observation.admission.head === target.headSha;
      const observedBase = final.observation.feasibility.base === final.baseOid && final.observation.admission.base === final.baseOid;
      const unread = attempt.outsideDelivery ? unreadPlanDetail(final) : null;
      if (!exactTarget || !observedTarget || (!observedBase && unread === null)) {
        return await invalidated(attempt, "head-mismatch", { target, final }, target);
      }
      if (unread !== null) return await keepApproval(attempt, { final, detail: unread }, target);
      if (final.plan.state === "blocked" && (final.plan.reason === "host-pending" || final.plan.reason === "host-refused")) {
        return hostPlanStop(attempt, target, final, { reason: final.plan.reason, detail: final.plan.detail });
      }
      if (final.plan.state !== "proceed") {
        if (final.plan.state === "reconcile" && attempt.outsideDelivery && dependencies.stateOffBranch !== false) {
          return integrationReconcileRequired(request, final);
        }
        return await invalidated(attempt, "drift-reconcile", { final }, target);
      }
      const closure = attempt.outsideDelivery ? await dependencies.readClosure?.(request.workUnit, final.baseOid, final.target.headSha) : undefined;
      const blocker = closure?.blockers[0];
      if (blocker !== undefined) return IntegrationMergeResultSchema.parse({
        ...base, state: "blocked", nextAction: "retry", reason: "review-closure-open", detail: blocker.remedy,
        coordinates: { approvedTarget: target, observedTarget: final.target, observedBaseOid: final.baseOid },
        remedy: spineRemedy("The launched reviews must be settled before merging.", blocker.remedy,
          ["arc", "integrate", "merge", request.workUnit, "--checkpoint", request.checkpointHandle]),
        payload: { closure },
      });
      if (observeAfterBaseMove) return integrationBaseObservationRetry(request, final);
      preMergeBaseOid = final.baseOid;
      acceptedRisk = standingAcceptedRisk(closure);
      if (stackPosition === "non-delivery") planned = { request, target, method: mergeMethod.method, final };
    }
    if (planned !== undefined) {
      const answer = await stopOnHostAnswer(attempt, planned, { lockLifted: false, checks: await dependencies.observeChecks(target, false) });
      if (answer.stopped !== undefined) return answer.stopped;
      note = answer.note;
    }
    const configuredBaseBeforeMerge = await dependencies.readConfiguredBase();
    if (configuredBaseBeforeMerge !== target.baseRef) {
      return await invalidated(attempt, "head-mismatch", {
        configuredBase: configuredBaseBeforeMerge,
        targetBase: target.baseRef,
      }, target);
    }

    const release = await dependencies.releaseLock(target);
    if (release.state !== "released" && release.state !== "no-lock") {
      return attempt.outsideDelivery && lockRefusalChange(release.diagnostics) === null
        ? await keepApproval(attempt, { release, detail: describeLockRefusal(release.diagnostics) }, target)
        : await invalidated(attempt, "release-blocked", { release }, target);
    }

    if (planned !== undefined && release.state === "released") {
      const answer = await stopOnHostAnswer(attempt, planned, { lockLifted: true });
      if (answer.stopped !== undefined) return answer.stopped;
      note = answer.note ?? note;
    }

    const merged = await dependencies.mergePinned(target, mergeMethod.method);
    if (merged.state === "refused") {
      const mergedDetail = boundedDetail(merged.detail, "The host refused the exact approved merge.");
      const final = await dependencies.readFinalPlan(target, {
        state: "refused",
        detail: mergedDetail,
      });
      if (attempt.outsideDelivery && final.status === "unavailable") {
        return await keepApproval(attempt, { final, detail: `${mergedDetail} ARC could not plan the merge again: ${final.detail}` }, target);
      }
      if (final.status === "unavailable" || !sameTarget(final.target, target)) {
        return await invalidated(attempt, "head-mismatch", { target, final }, target);
      }
      if (final.baseOid !== preMergeBaseOid) {
        if (attempt.outsideDelivery && dependencies.stateOffBranch !== false) {
          const failure = await restoreIntegrationMergeLock(attempt, "drift-reconcile", { final }, target);
          return failure ?? await runIntegrationMerge(attempt, true);
        }
        return await invalidated(attempt, "drift-reconcile", {
          target,
          final,
          detail: "The target base moved while the definitive host refusal was being classified.",
          previousBaseOid: preMergeBaseOid,
          observedBaseOid: final.baseOid,
        }, target);
      }
      const relocked = await invalidated(
        attempt,
        "merge-blocked",
        { merge: { ...merged, detail: mergedDetail } },
        target,
      );
      if (relocked.state === "blocked") return relocked;
      if (planned !== undefined) return IntegrationMergeResultSchema.parse(await describeRefusedMerge(planned,
        { detail: mergedDetail, observation: final.observation, acceptedRisk }, dependencies.hostMerge));
      return IntegrationMergeResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "host-refused",
        detail: mergedDetail,
        coordinates: {
          approvedTarget: target,
          observedTarget: merged.target,
          observedBaseOid: final.baseOid,
        },
        remedy: mergeRemedy("host-refused", request.workUnit),
        payload: {
          target: merged.target,
          baseOid: final.baseOid,
          detail: mergedDetail,
          observation: final.observation,
          ...(acceptedRisk === undefined ? {} : { acceptedRisk }),
        },
      });
    }
    if (merged.state === "merge-outcome-unknown") {
      const mutationDetail = boundedDetail(merged.mutationDetail, "The mutating request was not conclusive.");
      const confirmationDetail = boundedDetail(
        merged.confirmationDetail,
        "Exact merged-state confirmation was unavailable.",
      );
      return IntegrationMergeResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "retry",
        reason: "merge-outcome-unknown",
        detail: "The exact approved merge effect could not be confirmed.",
        coordinates: {
          approvedTarget: target,
          observedTarget: merged.target,
          observedBaseOid: preMergeBaseOid,
        },
        remedy: mergeRemedy(
          "merge-outcome-unknown",
          request.workUnit,
          undefined,
          request.checkpointHandle,
        ),
        payload: {
          checkpointHandle: request.checkpointHandle,
          target: merged.target,
          mutationDetail,
          confirmationDetail,
        },
      });
    }
    if (merged.state === "base-currentness-required") {
      const mergedDetail = boundedDetail(
        merged.detail,
        "The host requires reconciliation with its current target base.",
      );
      const final = await dependencies.readFinalPlan(target, {
        state: "base-currentness-required",
        detail: mergedDetail,
      });
      if (final.status === "available" && final.baseOid !== preMergeBaseOid) {
        if (attempt.outsideDelivery && dependencies.stateOffBranch !== false) {
          const failure = await restoreIntegrationMergeLock(attempt, "drift-reconcile", { final }, target);
          return failure ?? await runIntegrationMerge(attempt, true);
        }
        return await invalidated(attempt, "drift-reconcile", {
          target,
          final,
          detail: "The target base moved while the host currentness requirement was being classified.",
          previousBaseOid: preMergeBaseOid,
          observedBaseOid: final.baseOid,
        }, target);
      }
      if (attempt.outsideDelivery && unreadPlanDetail(final) !== null) {
        return await keepApproval(attempt, { final, detail: unmergedBaseExplanation(final) }, target);
      }
      const reconcileAuthorized = final.status === "available"
        && sameTarget(final.target, target)
        && final.plan.state === "reconcile"
        && final.plan.nextAction === "reconcile-base";
      const relocked = await invalidated(
        attempt,
        "base-currentness-required",
        {
          target: merged.target,
          detail: mergedDetail,
          ...(final.status === "available"
            ? { baseOid: final.baseOid, observation: final.observation }
            : {}),
          ...(reconcileAuthorized
            ? {}
            : {
                terminalExplanation: unmergedBaseExplanation(final),
              }),
        },
        target,
      );
      if (relocked.state === "blocked") return relocked;
      return reconcileAuthorized
        ? IntegrationMergeResultSchema.parse({
            ...relocked,
            nextAction: "reconcile-base",
            remedy: mergeRemedy(
              "base-currentness-required",
              request.workUnit,
              undefined,
              undefined,
              { expectedBase: final.baseOid, expectedHead: target.headSha },
            ),
          })
        : relocked;
    }
    if (merged.state === "head-moved") {
      return await invalidated(attempt, "head-moved", {
        target: merged.target,
        actualHead: merged.actualHead,
        detail: boundedDetail(merged.detail, "The change-request head moved after approval."),
      }, target, { lastRead: { ...target, headSha: merged.actualHead } });
    }
    if (merged.state === "operation-failed") {
      const mergedDetail = boundedDetail(
        merged.detail,
        "The provider operation failed before mutation was established.",
      );
      if (attempt.outsideDelivery) return await keepApproval(attempt, { target: merged.target, observedBaseOid: preMergeBaseOid, detail: mergedDetail }, target);
      const relocked = await invalidated(
        attempt,
        "merge-blocked",
        { merge: { ...merged, detail: mergedDetail } },
        target,
      );
      if (relocked.state === "blocked") return relocked;
      return IntegrationMergeResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "operation-failed",
        detail: mergedDetail,
        coordinates: {
          approvedTarget: target,
          observedTarget: merged.target,
          observedBaseOid: preMergeBaseOid,
        },
        remedy: mergeRemedy("operation-failed", request.workUnit),
        payload: { target: merged.target, detail: mergedDetail },
      });
    }
    return await completeMergedIntegration(request, checkpoint, merged.target, merged.providerMergeId, dependencies, { acceptedRisk, note });
  } catch (error) {
    if (error instanceof IntegrationCheckpointMismatchError) return mergeOperationRefusal(request.workUnit, error.message);
    if (error instanceof FrontlineReviewWorkError) return mergeOperationRefusal(request.workUnit, error, request.checkpointHandle);
    if (target !== undefined) {
      try {
        const recovered = await dependencies.readMerged(target);
        if (recovered.merged && checkpoint !== null) {
          const refusal = await checkpointOwnershipRefusal(attempt, checkpoint, true);
          return refusal ?? await completeMergedIntegration(request, checkpoint, target,
            recovered.providerMergeId, dependencies, { confirmationDetail: recovered.confirmationDetail, acceptedRisk, note });
        }
      } catch {
        // Without exact merged-state evidence the compensating lock remains the safe fallback.
      }
    }
    const failureDetail = boundedDetail(
      error instanceof Error ? error.message : String(error),
      "The integration merge operation failed without diagnostic detail.",
    );
    if (attempt.outsideDelivery && target !== undefined) return keepApproval(attempt, { detail: failureDetail }, target);
    const result = await invalidated(attempt, "merge-blocked", {
      detail: failureDetail,
    }, target);
    if (result.state === "invalidated") {
      return IntegrationMergeResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "operation-failed",
        detail: result.detail,
        coordinates: result.coordinates,
        remedy: mergeRemedy("operation-failed", request.workUnit),
        payload: result.payload,
      });
    }
    return result;
  }
}

function integrationReconcileRequired(request: IntegrationMergeRequest,
  final: Extract<IntegrationFinalPlan, { status: "available" }>): IntegrationMergeResult {
  const { workUnit, checkpointHandle } = request;
  const { target, baseOid } = final;
  const remedy = final.plan.state === "reconcile" && final.plan.nextAction === "reconcile-regenerable"
    ? spineRemedy("The base conflicts in regenerable paths.", "Re-enter the checkpoint for the hand-merge instructions",
      ["arc", "integrate", "checkpoint", workUnit])
    : spineRemedy("The exact approved head must merge cleanly into the observed base.",
      "Reconcile the observed base. If reconciliation changes the head, obtain approval for that head",
      ["arc", "base", "merge", "--expected-base", baseOid, "--expected-head", target.headSha]);
  return IntegrationMergeResultSchema.parse({
    schemaVersion: 1, mode: "integrate-merge", workUnit, state: "blocked", nextAction: "retry",
    reason: "base-reconcile-required", detail: "The observed base requires reconciliation before the approved merge.",
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: baseOid },
    remedy,
    payload: { checkpointHandle, plan: final.plan, observation: final.observation },
  });
}

function integrationBaseObservationRetry(request: IntegrationMergeRequest, final: IntegrationFinalPlan): IntegrationMergeResult {
  const { workUnit, checkpointHandle } = request;
  return IntegrationMergeResultSchema.parse({
    schemaVersion: 1, mode: "integrate-merge", workUnit, state: "blocked", nextAction: "retry",
    reason: "base-observation-changed",
    detail: final.status === "available" ? "The base moved while classifying the host response." : final.detail,
    coordinates: { approvedTarget: final.target, observedTarget: final.target, observedBaseOid: final.baseOid },
    remedy: mergeRemedy("base-observation-changed", workUnit, undefined, checkpointHandle),
    payload: { checkpointHandle, ...(final.status === "available" ? { observation: final.observation } : {}) },
  });
}
