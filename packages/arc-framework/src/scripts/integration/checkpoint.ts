/** Typed integration checkpoint reduction over canonical boundary evidence. */
import { describeHeadMergeGate, HeadMergeGateEvidenceSchema, HeadMergeGateRefusal, observeHeadMergeGate, type HeadMergeGatePort } from "../../lib/checks/head-merge-gate.js";


import { z } from "zod";
import { ReviewOwnerSelectionError } from "../../lib/store/kinds/review/errors.js";
import { RecordVersionSchema } from "../../lib/store/identity.js";
import { describeCheckpointReconciliation } from "./checkpoint-reconciliation-detail.js";

import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { CanonicalDigestSchema, WorkUnitStateSchema } from "../../lib/kernel/schema/vocabulary.js";
import { ArcPlacementTierSchema } from "../../lib/layout/index.js";
import { BaseDriftResultSchema, type BaseDriftResult, type BaseMovement } from "../../lib/git/base-drift-types.js";
import {
  GitMergeFeasibilitySchema,
  type GitMergeFeasibility,
} from "../../lib/git/merge-feasibility.js";
import type { CandidateCurrentnessProjection } from "../../lib/work-unit/candidate-attestation.js";
import {
  CandidateApplicabilityResultSchema,
  type CandidateApplicabilityDecisionResult,
  type CandidateApplicabilityResult,
} from "../../lib/work-unit/candidate-applicability.js";
import {
  CandidateApplicabilityDecisionSelectionSchema,
  type CandidateApplicabilityResolutionSelector,
} from "../../lib/work-unit/candidate-applicability-resolution.js";
import { CandidateSubjectUncollectableError } from "../../lib/work-unit/git-candidate-subject.js";
import {
  MergeMethodSchema,
  MergeMethodStackPositionSchema,
  mergeMethodResolveArgv,
  type MergeMethodResolveResult,
  type MergeMethodStackPosition,
} from "../review-gate/merge-method.js";
import { readCheckpointVerificationTask, requireClosedVerificationTask, VerificationTaskEvidenceSchema, VerificationTaskRefusal } from "../../lib/work-unit/verification-task.js";
import { ReviewClosureSchema, standingAcceptedRisk, type ReviewClosure } from "../review-gate/review-closure-schema.js";
import { LandingReadsSchema, type LandingReads } from "../review-gate/runtime/landing-reads.js";
import { describeAcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { HEAD_CHECKS_UNREPORTED_NOTE, RequiredCheckSchema, type RequiredChecksObservationResult } from "../review-gate/checks-await.js";
import { RequiredCheckStatusSchema } from "../review-gate/status.js";
import {
  ChangeRequestMergeObservationSchema,
  hostAdmissionRefusalCorrection,
  type ChangeRequestMergeObservation,
} from "../review-gate/change-request.js";
import {
  NO_HOSTED_REVIEW_RESERVATION_DETAIL,
  PublishedRunConvergenceVerificationActionSchema,
  createRunConvergenceVerificationAction,
  type PostAttestContinuation,
} from "../review-gate/policy/integration-boundary-locus.js";
import {
  CanonicalSettlementPlanSchema,
  describeSettlementPlan,
  settlementDispositionIds,
  type CanonicalSettlementPlan,
} from "./settlement-plan.js";
import {
  CheckpointInterlockSurfaceSchema,
  composeCheckpointInterlockSurface,
  criteriaMarksSignals,
} from "./interlock-surface.js";
import type { DeliveryCheckpointArmResult } from "./delivery-checkpoint.js";
import type { DeliveryTerminalDriftResult } from "../../lib/delivery/terminal-integration.js";
import { DeliveryPlanIdSchema } from "../../lib/delivery/schema.js";
import {
  SpineRemedySchema,
  checkpointResumeArgv,
  attestArgv,
  attestNewRootArgv,
  spineRemedy,
  checkpointUnrelatedBaseRemedy,
  type SpineRemedy,
} from "./spine-refusal.js";
import { FrontlineReviewWorkError } from "../../lib/store/kinds/review/stored-frontline.js";
import type { BaseMergePort } from "../base/merge.js";
import { CheckpointReviewFactsSchema, stateReviewFacts, type CheckpointReviewObservations } from "./checkpoint-review-facts.js";
import { owedHostedReadRemedy, type OwedHostedReadFacts } from "./checkpoint-hosted-remedy.js";
import {
  CHECKPOINT_HOST_REASONS, CheckpointHostEvidenceSchema, describeCheckpointHostStop, describeHostCheckLine, readCheckpointHostMerge,
  type CheckpointHostAnswer, type CheckpointHostMergePort,
} from "./checkpoint-host-merge.js";
import { criteriaRecordRemedy } from "../review-gate/core/criteria-record-remedy.js";
import { ReviewContinuationSchema } from "../review-gate/core/review-continuation.js";
import { HostReviewStatusSchema } from "../review-gate/host-review.js";
import { HostRunTreeSchema } from "./checkpoint-host-runs.js";
import type { LandingFix } from "../review-gate/readiness-artifact-facts.js";
import {
  CheckpointReconciledResultSchema, CheckpointReplanResultSchema, handMergeRemedy, reconciledCheckpointResult,
  type CheckpointMergeFacts,
} from "./checkpoint-reconcile-result.js";

const DigestSchema = CanonicalDigestSchema;
const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);
const DetailSchema = z.string().trim().min(1).max(4_096);

export const IntegrationCheckpointRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  workUnit: SlugSchema,
});
export type IntegrationCheckpointRequest = z.infer<typeof IntegrationCheckpointRequestSchema>;

export const IntegrationLifecycleSummarySchema = z.strictObject({
  workUnit: SlugSchema,
  storageVersion: z.string().min(1),
  archiveCadence: z.enum(["with-integration", "manual"]),
  state: z.enum([
    "nonexistent", "provisional", "planned", "planning", "active", "integrating", "parked", "shipped",
  ]),
  position: z.strictObject({
    phase: WorkUnitStateSchema,
    location: ArcPlacementTierSchema,
  }).nullable(),
  artifactFacts: z.array(z.strictObject({
    code: z.string().min(1),
    path: z.string().min(1),
    message: z.string().min(1),
  })),
  complete: z.boolean(),
}).superRefine((summary, context) => {
  if (summary.complete && summary.artifactFacts.length > 0) {
    context.addIssue({
      code: "custom",
      path: ["complete"],
      message: "a lifecycle summary owing artifact facts is never complete",
    });
  }
});
export type IntegrationLifecycleSummary = z.infer<typeof IntegrationLifecycleSummarySchema>;

export const CheckpointMovementObservationSchema = z.strictObject({
  movement: z.enum(["disjoint", "overlapping", "unknown"]),
  // What left the movement unknown. The classifier reports one token for three conditions, and two of them —
  // an ambiguous base and an unrelated one — are cleared by a merge rather than by reading again.
  movementCause: z.enum(["ambiguous", "unrelated", "unavailable"]).optional(),
  // reported for the reader; whether every base commit could be classified decides no plan
  integrationEvidenceComplete: z.boolean(),
  feasibility: GitMergeFeasibilitySchema,
  admission: ChangeRequestMergeObservationSchema,
});
export type CheckpointMovementObservation = z.infer<typeof CheckpointMovementObservationSchema>;

/**
 * What clears a delivery drift refusal, which follows the pair being compared rather than the reader asking.
 *
 * Where both revisions can move, an append-only merge leaves one merge base where there were two. Where one of
 * them is pinned, that merge moves neither, so the baseline itself has to be retaken. Where the two share no
 * ancestor at all, no append-only merge reaches them: Git declines to join unrelated histories unless told to,
 * so the join is the operator's to perform. Only a condition a fresh read can settle resumes at the checkpoint.
 */
export type DeliveryClassifierCommand = "rerun-checkpoint" | "reconcile-base" | "rebaseline" | "merge-unrelated";

export type CheckpointReconciliationRule =
  | "ambiguous-merge-base" | "regenerable-conflict" | "base-currentness-required" | "overlapping";

export type CheckpointMovementPlan =
  | { state: "proceed" }
  | { state: "reconcile"; nextAction: "reconcile-base"; rule: Exclude<CheckpointReconciliationRule, "regenerable-conflict"> }
  | { state: "reconcile"; nextAction: "reconcile-regenerable"; rule: "regenerable-conflict" }
  | {
      state: "blocked";
      reason: "unsafe-reconcile" | "host-pending" | "host-refused" | "conflict" | "base-unrelated";
      detail?: string;
      paths?: string[];
    };

function coordinatesAgree(
  feasibility: GitMergeFeasibility,
  admission: ChangeRequestMergeObservation,
): boolean {
  return feasibility.base === admission.base && feasibility.head === admission.head;
}

/** Carry what left a movement unknown, for the arms that can tell the three conditions apart. */
export function checkpointMovementCause(
  status: string | undefined,
): { movementCause?: "ambiguous" | "unrelated" | "unavailable" } {
  return status === "ambiguous" || status === "unrelated" || status === "unavailable"
    ? { movementCause: status }
    : {};
}

/**
 * Whether the host admits the exact head while only its test merge lags the base.
 *
 * The host's test merge covers the exact head on an earlier base, so what lags is its own conflict reading at the
 * current base, and the exact-pair Git feasibility read beside it answers that question for the current base. The
 * host may not recompute until a later change-request event, so waiting for it can stall indefinitely.
 */
function testMergeLagsOnlyTheBase(admission: ChangeRequestMergeObservation): boolean {
  return admission.state === "unresolved" && admission.condition === "stale-base-test-merge";
}

/**
 * The readings every mutating reconciliation is held to, whatever the movement between the pair came to.
 *
 * The merge that collapses two best ancestors to one is an ordinary merge: it conflicts, and it is admitted
 * or refused, on the same terms as the reconciliation an overlapping base gets. Reading them in one place
 * ahead of any reconcile is what keeps a history that proves no overlap from buying a route past them.
 * A test merge that lags only the base bars neither a reconciliation nor a disjoint merge of a head Git merges
 * cleanly. A host refusal that a local repair can clear permits only that reconciliation; final admission is read
 * again afterwards.
 *
 * @param observation - The parsed movement observation, whose coordinates the caller has already agreed.
 * @returns The refusal the readings require, or `null` when none of them stops this pair.
 */
function mutatingReconciliationBar(observation: CheckpointMovementObservation): CheckpointMovementPlan | null {
  if (observation.feasibility.state === "unavailable") {
    return { state: "blocked", reason: "unsafe-reconcile", detail: observation.feasibility.detail };
  }
  if (observation.feasibility.state === "substantive-conflict") {
    return { state: "blocked", reason: "conflict", paths: observation.feasibility.paths };
  }
  if (observation.movement !== "unknown" && (
    testMergeLagsOnlyTheBase(observation.admission)
    || (observation.admission.state === "refused" && observation.admission.condition === "not-mergeable"
      && observation.feasibility.state === "regenerable-conflict")
  )) return null;
  if (observation.admission.state === "unresolved") {
    return { state: "blocked", reason: "host-pending", detail: observation.admission.detail };
  }
  if (observation.admission.state === "refused") {
    return { state: "blocked", reason: "host-refused", detail: observation.admission.detail };
  }
  return null;
}

/** reduce movement, feasibility, and admission to one continuation */
export function composeCheckpointMovementPlan(input: {
  movement: BaseMovement;
  integrationEvidenceComplete: boolean;
  feasibility: GitMergeFeasibility;
  admission: ChangeRequestMergeObservation;
}): CheckpointMovementPlan {
  const observation = CheckpointMovementObservationSchema.parse(input);
  if (!coordinatesAgree(observation.feasibility, observation.admission)) {
    return { state: "blocked", reason: "unsafe-reconcile", detail: "Checkpoint evidence coordinates disagree." };
  }
  if (observation.movement === "unknown") {
    // Split by cause rather than by the token the three share. Two merge bases collapse to one under the
    // append-only reconcile; no merge base at all does not, because Git declines to join unrelated histories
    // unless told to, and the reconcile never tells it to. A read that failed is answered by reading again,
    // and keeps the refusal that asks for it.
    if (observation.movementCause === "unrelated") {
      return {
        state: "blocked",
        reason: "base-unrelated",
        detail: "The branch and its base share no common ancestor, so no movement between them can be proved.",
      };
    }
    if (observation.movementCause !== "ambiguous") {
      return { state: "blocked", reason: "unsafe-reconcile", detail: "Base movement is unknown." };
    }
  }
  const barred = mutatingReconciliationBar(observation);
  if (barred !== null) return barred;
  if (observation.movement === "unknown") {
    // the pair has no provable overlap to reconcile against, so the merge is the whole remedy
    return { state: "reconcile", nextAction: "reconcile-base", rule: "ambiguous-merge-base" };
  }
  return observation.feasibility.state === "regenerable-conflict"
    ? { state: "reconcile", nextAction: "reconcile-regenerable", rule: "regenerable-conflict" } as const
    : observation.admission.state === "base-currentness-required"
      ? { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" } as const
      : observation.movement === "overlapping"
        ? { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } as const
        : { state: "proceed" };
}

export const CandidateTailDiffReferenceSchema = z.strictObject({
  fromRevision: ObjectIdSchema,
  throughRevision: ObjectIdSchema,
  reference: z.string().min(1),
});

export const CheckpointRequirementSchema = z.strictObject({
  id: z.string().min(1),
  state: z.enum(["satisfied", "pending", "failure", "not-applicable"]),
  detail: z.string().min(1),
});
export type CheckpointRequirement = z.infer<typeof CheckpointRequirementSchema>;

export const CheckpointRequirementSummarySchema = z.strictObject({
  conclusion: z.enum(["satisfied", "pending", "failure"]),
  requirements: z.array(CheckpointRequirementSchema),
});
export type CheckpointRequirementSummary = z.infer<typeof CheckpointRequirementSummarySchema>;

/** The requirement identity carrying the hosted-review obligation deferred across publication. */
export const HOSTED_REVIEW_REQUIREMENT_ID = "hosted-review-reservation";

function outstanding(requirement: CheckpointRequirement): boolean {
  return requirement.state !== "satisfied" && requirement.state !== "not-applicable";
}

/** Render what the composed requirements establish, so the surface reports a read rather than a claim. */
function requirementEvidence(summary: CheckpointRequirementSummary): string {
  const open = summary.requirements.filter(outstanding);
  return open.length === 0
    ? `Every composed requirement is satisfied (${summary.requirements.length} checked).`
    : open.map(({ id, state, detail }) => `${id} is ${state}: ${detail}`).join(" ");
}

export const CheckpointStatusSummarySchema = z.strictObject({
  lifecycle: IntegrationLifecycleSummarySchema,
  changeRequest: z.strictObject({
    repository: z.string().min(1),
    pullRequest: z.number().int().positive(),
    baseRef: z.string().min(1),
    headRef: z.string().min(1),
    headSha: ObjectIdSchema,
    state: z.literal("open"),
  }),
  requiredChecks: RequiredCheckStatusSchema,
  requiredChecksDetail: z.string().min(1).optional(),
  checkEvidence: z.array(RequiredCheckSchema).optional(),
  /** the host's own review, read with the checks and apart from the hosted review ARC reserved */
  hostReview: HostReviewStatusSchema.optional(),
  /** the tree each pull-request run that reported a required check exercised */
  hostRuns: z.array(HostRunTreeSchema).optional(),
});

export const CheckpointReadyCompositionSchema = z.strictObject({
  approvedHead: ObjectIdSchema,
  candidateTailDiff: CandidateTailDiffReferenceSchema.optional(),
  approvedBase: ObjectIdSchema.optional(),
  requirementSummary: CheckpointRequirementSummarySchema,
  statusSummary: CheckpointStatusSummarySchema,
});
export type CheckpointReadyComposition = z.infer<typeof CheckpointReadyCompositionSchema>;

export const ValidatedMergeMethodSchema = z.strictObject({
  schemaVersion: z.literal(1),
  mode: z.literal("review-merge-method-resolve"),
  repository: z.string().min(1),
  stackPosition: MergeMethodStackPositionSchema,
  state: z.literal("validated"),
  nextAction: z.literal("use-method"),
  method: MergeMethodSchema,
  allowedMethods: z.array(MergeMethodSchema),
  policyFingerprint: DigestSchema,
});
export type ValidatedMergeMethod = z.infer<typeof ValidatedMergeMethodSchema>;

const BlockedMergeMethodSchema = z.strictObject({
  schemaVersion: z.literal(1),
  mode: z.literal("review-merge-method-resolve"),
  repository: z.string().min(1).nullable(),
  stackPosition: MergeMethodStackPositionSchema,
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  reason: z.enum(["invalid-input", "method-disallowed", "policy-unreadable", "merge-queue"]),
  configuredMethod: MergeMethodSchema,
  allowedMethods: z.array(MergeMethodSchema),
  policyFingerprint: DigestSchema.optional(),
  detail: z.string().min(1).optional(),
  remedy: SpineRemedySchema,
});

const ResultBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("integrate-checkpoint"),
  workUnit: SlugSchema,
  reviewFacts: CheckpointReviewFactsSchema.optional(),
};
const CheckpointCoordinatesSchema = z.strictObject({
  observedBaseOid: ObjectIdSchema.nullable(),
  observedHeadOid: ObjectIdSchema.nullable(),
});
const CheckpointNonSuccessShape = {
  detail: DetailSchema,
  coordinates: CheckpointCoordinatesSchema,
};
const CheckpointContinuationSchema = z.union([
  z.strictObject({ kind: z.literal("remedy"), remedy: SpineRemedySchema }),
  z.strictObject({ kind: z.literal("terminal-explanation"), terminalExplanation: DetailSchema }),
]);

const CheckpointBlockedBaseShape = {
  ...ResultBaseShape,
  ...CheckpointNonSuccessShape,
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  remedy: SpineRemedySchema,
};

const CandidateApplicabilityCheckpointPayloadSchema = z.union([
  CandidateApplicabilityDecisionSelectionSchema,
  CandidateApplicabilityResultSchema,
]);

const CandidateApplicabilityCheckpointResultSchema = z.strictObject({
  ...ResultBaseShape,
  ...CheckpointNonSuccessShape,
  state: z.literal("candidate-applicability"),
  nextAction: z.enum(["request-authority", "rerun-checkpoint", "stop", "upgrade"]),
  reason: z.enum([
    "authority-required",
    "candidate-moved",
    "base-moved",
    "candidate-and-base-moved",
    "snapshot-invalidated",
    "git-failure",
    "malformed-evidence",
    "merge-tree-write-tree-unsupported",
    "merge-base-missing",
    "merge-base-ambiguous",
    "residual-empty",
    "residual-unbounded",
  ]),
  continuation: CheckpointContinuationSchema,
  payload: CandidateApplicabilityCheckpointPayloadSchema,
}).superRefine((result, context) => {
  if (result.payload.state === "applicable") {
    context.addIssue({
      code: "custom",
      path: ["payload", "state"],
      message: "an applicable Candidate must be reduced to currentness before checkpoint dispatch",
    });
  }
  if (result.payload.nextAction !== result.nextAction) {
    context.addIssue({
      code: "custom",
      path: ["nextAction"],
      message: "must match the Candidate applicability result",
    });
  }
  if (result.payload.state === "decision-required" && !("resolutionSelector" in result.payload)) {
    context.addIssue({
      code: "custom",
      path: ["payload", "resolutionSelector"],
      message: "a bounded applicability decision requires its exact resolution selector",
    });
  }
  const expectedReason = result.payload.state === "decision-required"
    ? "authority-required"
    : result.payload.state === "applicable" ? null : result.payload.reason;
  if (expectedReason !== null && result.reason !== expectedReason) {
    context.addIssue({
      code: "custom",
      path: ["reason"],
      message: "must match the Candidate applicability result",
    });
  }
});

/** The attestation a publication refresh names: it keeps the recognized Candidate or refuses without re-rooting. */
const RefreshAttestArgvSchema = z.tuple([z.literal("arc"), z.literal("attest"), SlugSchema, z.literal("--json")]);

const CandidatePublicationCheckpointResultSchema = z.union([
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("candidate-publication-required"),
    nextAction: z.literal("resume-pre-publication"),
    reason: z.literal("candidate-publication-stale"),
    payload: z.strictObject({
      attestArgv: RefreshAttestArgvSchema,
      recommendedActionText: z.string().min(1),
    }),
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("candidate-publication-required"),
    nextAction: z.literal("refresh-shipped-delivery"),
    reason: z.literal("candidate-publication-stale"),
    payload: z.strictObject({
      attestArgv: RefreshAttestArgvSchema,
      recommendedActionText: z.string().min(1),
    }),
  }),
]);

const CandidatePublicationCommitCheckpointResultSchema = z.strictObject({
  ...ResultBaseShape,
  ...CheckpointNonSuccessShape,
  state: z.literal("candidate-publication-commit-required"),
  nextAction: z.literal("commit-boundary"),
  reason: z.literal("candidate-publication-boundary-staged"),
  continuation: CheckpointContinuationSchema,
  payload: z.strictObject({
    boundaryPath: z.string().min(1),
    recommendedActionText: z.string().min(1),
  }),
});


const IntegrationCheckpointBlockedResultSchema = z.discriminatedUnion("reason", [
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("drift-unavailable"),
    payload: z.strictObject({ drift: BaseDriftResultSchema }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("unsafe-reconcile"),
    payload: z.strictObject({
      drift: BaseDriftResultSchema,
      observation: CheckpointMovementObservationSchema,
      detail: z.string().min(1).optional(),
    }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("base-unrelated"),
    payload: z.strictObject({
      drift: BaseDriftResultSchema,
      observation: CheckpointMovementObservationSchema,
      detail: z.string().min(1).optional(),
    }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("host-pending"),
    // the movement plan's own pending admission, or a last read of the host that has no answer yet
    payload: z.union([
      z.strictObject({ observation: CheckpointMovementObservationSchema, detail: z.string().min(1) }),
      CheckpointHostEvidenceSchema,
    ]),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal(CHECKPOINT_HOST_REASONS),
    payload: CheckpointHostEvidenceSchema,
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("host-refused"),
    payload: z.strictObject({ observation: CheckpointMovementObservationSchema, detail: z.string().min(1) }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("conflict"),
    payload: z.strictObject({ observation: CheckpointMovementObservationSchema, paths: z.array(z.string().min(1)) }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("lifecycle-incomplete"),
    payload: z.strictObject({ lifecycle: IntegrationLifecycleSummarySchema }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("candidate-missing"),
    payload: z.strictObject({ workUnit: SlugSchema }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("candidate-unexplained-delta"),
    payload: z.strictObject({
      candidate: z.custom<Extract<CandidateCurrentnessProjection, { status: "blocked" }>>(),
    }),
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("blocked"),
    nextAction: z.literal("run-convergence-verification"),
    reason: z.literal("candidate-convergence-pending"),
    action: PublishedRunConvergenceVerificationActionSchema,
    payload: z.strictObject({
      candidate: z.custom<Extract<CandidateCurrentnessProjection, { status: "current" }>>(),
    }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("merge-method-blocked"),
    payload: z.strictObject({
      mergeMethod: z.union([BlockedMergeMethodSchema, ValidatedMergeMethodSchema]),
    }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("hosted-reservation-pending"),
    remedy: ReviewContinuationSchema,
    payload: z.strictObject({ requirement: CheckpointRequirementSchema }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("composition-unavailable"),
    payload: z.strictObject({ detail: z.string().min(1) }),
  }),
  z.strictObject({
    ...CheckpointBlockedBaseShape,
    reason: z.literal("review-closure-open"),
    // a criteria read unfinished after publication names its record, whose members the caller supplies
    remedy: ReviewContinuationSchema,
    payload: z.strictObject({ closure: ReviewClosureSchema }),
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("blocked"),
    nextAction: z.enum(["stop", "retarget", "reopen-and-retarget"]),
    reason: z.literal("delivery-terminal-blocked"),
    remedy: SpineRemedySchema,
    payload: z.custom<Extract<DeliveryCheckpointArmResult, { readonly status: "blocked" }>>(),
  }),
]);

/** The blocked reasons the checkpoint refuses with — derived from the refusal union itself. */
export type CheckpointBlockedReason = z.infer<typeof IntegrationCheckpointBlockedResultSchema>["reason"];

/** Every blocked reason, for exhaustive iteration. */
export const CHECKPOINT_BLOCKED_REASONS: readonly CheckpointBlockedReason[] =
  IntegrationCheckpointBlockedResultSchema.options.flatMap((option) => [...option.shape.reason.values]);

/** the reasons whose remedy the work unit alone decides; a stop on the host's answer composes its own from what it found */
type CheckpointRemedyReason =
  Exclude<CheckpointBlockedReason, "candidate-convergence-pending" | "base-unrelated" | typeof CHECKPOINT_HOST_REASONS[number]>;

const CHECKPOINT_REMEDIES: Record<CheckpointRemedyReason, (workUnit: string, baseRef?: string) => SpineRemedy> = {
  "drift-unavailable": (workUnit) => spineRemedy(
    "The checkpoint requires an authoritative base-drift read.",
    "Resolve the reported authoritative drift failure, then re-run the checkpoint",
    checkpointResumeArgv(workUnit),
  ),
  "unsafe-reconcile": (workUnit) => spineRemedy(
    "Checkpoint movement, feasibility, and admission must authorize one continuation.",
    "Refresh the typed drift and checkpoint observations, then re-run",
    checkpointResumeArgv(workUnit),
  ),
  "host-pending": (workUnit) => spineRemedy(
    "Host admission must resolve for the exact base and head.",
    "Retry the bounded checkpoint observation",
    checkpointResumeArgv(workUnit),
  ),
  "host-refused": () => spineRemedy(
    "Host admission must permit the exact change request and coordinates.",
    "Resolve the reported host policy refusal before retrying",
    ["arc", "review", "status"],
  ),
  conflict: () => spineRemedy(
    "The exact base and head must be Git-mergeable without substantive conflicts.",
    "Resolve the reported conflict paths before retrying",
    ["arc", "base", "drift", "--json"],
  ),
  "lifecycle-incomplete": (workUnit) => spineRemedy(
    "Completion Notes and the lifecycle position are verified before merge.",
    "Publish the design unit, so it is Integrating, then re-run",
    checkpointResumeArgv(workUnit),
  ),
  "candidate-missing": (workUnit) => spineRemedy(
    "Integration requires a managed Candidate attestation.",
    "Attest the candidate",
    attestArgv(workUnit),
  ),
  "candidate-unexplained-delta": (workUnit) => spineRemedy(
    "A Candidate lineage advances only on authorized transitions.",
    "Explain the reported delta through an approved response, or run full verification and root a new lineage over it",
    attestNewRootArgv(workUnit),
  ),
  "merge-method-blocked": (_workUnit, baseRef) => spineRemedy(
    "The configured merge method is allowed by host policy.",
    baseRef === undefined ? "Align the configured `merge.strategy` with the repository's allowed methods, then re-resolve"
      : "Check the target branch rules and align `merge.strategy` with the allowed methods, then re-resolve",
    mergeMethodResolveArgv("non-delivery", baseRef),
  ),
  "hosted-reservation-pending": (workUnit) => spineRemedy(
    "A hosted review reserved before publication runs before its Candidate is checkpointed.",
    "Run the reserved hosted review to a verdict, then re-run",
    ["arc", "review", "pre-publication", workUnit],
  ),
  "composition-unavailable": (workUnit) => spineRemedy(
    "The ready composition binds the exact satisfied Candidate head.",
    "Resolve the reported composition failure, then re-run",
    checkpointResumeArgv(workUnit),
  ),
  "review-closure-open": (workUnit) => spineRemedy(
    "The launched reviews must be settled before checkpoint.",
    "Complete the reported obligation, then re-run",
    checkpointResumeArgv(workUnit),
  ),
  "delivery-terminal-blocked": (workUnit) => spineRemedy(
    "A delivery Candidate reaches integration only through its exact terminal claim and member-review conjunction.",
    "Apply the returned delivery remedy or resolve its reported evidence, then re-run",
    checkpointResumeArgv(workUnit),
  ),
};

/**
 * resolve the corrective remedy for one checkpoint refusal
 *
 * @param workUnit - the refused work unit, interpolated into slug-bearing commands
 * @param baseRef - the target branch when merge-method resolution read its rules
 */
export function checkpointRemedy(reason: CheckpointRemedyReason, workUnit: string, baseRef?: string): SpineRemedy {
  return CHECKPOINT_REMEDIES[reason](workUnit, baseRef);
}

/**
 * Key a host refusal's remedy on its typed condition, so a stable condition names the correction it needs.
 *
 * @param workUnit - The refused work unit, interpolated into the checkpoint rerun.
 * @param admission - The host admission observation that refused.
 * @returns The condition's correction ahead of a checkpoint rerun, or the generic host-refusal remedy.
 */
export function checkpointHostRefusedRemedy(workUnit: string, admission: ChangeRequestMergeObservation): SpineRemedy {
  const correction = hostAdmissionRefusalCorrection(admission);
  return correction === null
    ? checkpointRemedy("host-refused", workUnit)
    : spineRemedy(
        "Host admission must permit the exact change request and coordinates.",
        `${correction}, then re-run the checkpoint`,
        checkpointResumeArgv(workUnit),
      );
}

/**
 * A checkpoint composition stopped because the branch and its base leave two equally good ancestors.
 *
 * Naming it apart from an ordinary composition failure is what lets the refusal ask for the merge. The
 * composition refusal's own remedy is the checkpoint rerun, and a rerun reads the same history and stops in the
 * same place — so on this cause the rerun alone is a remedy that provably cannot clear what it answers.
 */
export class CheckpointAmbiguousBaseError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "CheckpointAmbiguousBaseError";
  }
}

/**
 * The remedy for a composition that found two best common ancestors where it needed one.
 *
 * Unlike an absent ancestor, this pair is joined by the merge the reconcile already performs, so the command
 * stays the checkpoint rerun and the correction names the act that has to precede it.
 *
 * @param workUnit - The work unit whose checkpoint stopped.
 * @returns The remedy naming the failed invariant and the command to run once it is satisfied.
 */
export function checkpointAmbiguousBaseRemedy(workUnit: string): SpineRemedy {
  return spineRemedy(
    "A checkpoint composes over the one revision the branch contributes against, which a history leaving two "
    + "equally good ancestors does not name.",
    "Merge the configured base into the branch, then re-run",
    checkpointResumeArgv(workUnit),
  );
}

/** Stored frontline work stops the checkpoint with the shared error's remedy rather than a plain re-run. */
export function checkpointFrontlineWorkRemedy(error: FrontlineReviewWorkError, workUnit: string): SpineRemedy {
  return SpineRemedySchema.parse({ invariant: error.message, text: error.remedy.text, argv: [...checkpointResumeArgv(workUnit)] });
}

/**
 * The remedy for a durable baseline that leaves two best ancestors against the observed base.
 *
 * Merging the base in is the one remedy this pair cannot take. Both of its revisions are fixed — the baseline
 * is reduced from a durable managed record and the base is observed — so an append-only merge advances the
 * branch and leaves the compared pair, and its two best ancestors, exactly where they were. Re-pinning the
 * baseline is what moves one of them, so the remedy names the re-rooting rather than a rerun that would read
 * the identical pair and stop here again.
 *
 * @param workUnit - The work unit whose checkpoint stopped.
 * @returns The remedy naming the failed invariant and the transition that re-pins the baseline.
 */
export function checkpointRebaselineRemedy(workUnit: string): SpineRemedy {
  return spineRemedy(
    "A Candidate composes against a durable baseline naming one best ancestor with the observed base.",
    "Re-pin the durable baseline over freshly verified content by rooting a new lineage",
    attestNewRootArgv(workUnit),
  );
}

/**
 * The act the delivery drift classifier named, as the refusal the operator can act on.
 *
 * Three of the four are cleared by doing something other than running this command again, and each names a
 * different act: two joins the checkpoint will not perform on the operator's behalf, and a baseline that has
 * to be retaken because no merge moves either revision of its pair. Only the unnamed act resumes here, so only
 * it keeps the rerun.
 *
 * @param command - The act the classifier named for the pair it compared.
 * @param workUnit - The work unit whose checkpoint stopped.
 * @param baseOid - The observed base revision, which the hand join needs by name.
 * @returns The remedy for that act.
 */
function deliveryClassifierRemedy(
  command: DeliveryClassifierCommand,
  workUnit: string,
  baseOid: string,
): SpineRemedy {
  switch (command) {
    case "merge-unrelated": return checkpointUnrelatedBaseRemedy(baseOid);
    case "reconcile-base": return checkpointAmbiguousBaseRemedy(workUnit);
    case "rebaseline": return checkpointRebaselineRemedy(workUnit);
    case "rerun-checkpoint": return checkpointRemedy("delivery-terminal-blocked", workUnit);
  }
}

export const IntegrationCheckpointResultSchema = z.union([
  z.strictObject({
    ...ResultBaseShape,
    state: z.literal("ready"),
    nextAction: z.literal("request-approval"),
    payload: CheckpointReadyCompositionSchema.extend({
      checkpointHandle: z.string().regex(
        /^checkpoint-v1:(?:[0-9a-f]{40}|[0-9a-f]{64}):sha256:[0-9a-f]{64}$/u,
      ),
      mergeMethod: ValidatedMergeMethodSchema,
      interlockSurface: CheckpointInterlockSurfaceSchema,
      movementObservation: CheckpointMovementObservationSchema,
      mergeGate: HeadMergeGateEvidenceSchema.optional(),
      verificationTask: VerificationTaskEvidenceSchema.optional(),
      closure: ReviewClosureSchema.optional(),
      /** a design unit's marks and both reads' results at the approved head, null where no launch reached it */
      landingReads: LandingReadsSchema.nullable().optional(),
    }),
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("reconcile"),
    nextAction: z.enum(["reconcile-base", "reconcile-regenerable"]),
    reason: z.enum(["base-reconcile-required", "regenerable-reconcile-required"]),
    remedy: SpineRemedySchema,
    payload: z.strictObject({
      drift: BaseDriftResultSchema,
      observation: CheckpointMovementObservationSchema,
      candidateHead: ObjectIdSchema.optional(),
      approvedHead: ObjectIdSchema.optional(),
    }),
  }).superRefine((result, context) => {
    const expectedReason = result.nextAction === "reconcile-regenerable"
      ? "regenerable-reconcile-required"
      : "base-reconcile-required";
    if (result.reason !== expectedReason) {
      context.addIssue({ code: "custom", path: ["reason"], message: "must match the reconcile action" });
    }
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("terminal-rebind-required"),
    nextAction: z.literal("reconcile-delivery-state"),
    reason: z.literal("delivery-terminal-rebind-required"),
    remedy: SpineRemedySchema,
    payload: z.strictObject({
      reconcileInput: z.strictObject({
        planId: DeliveryPlanIdSchema,
        repository: z.string().min(1),
      }),
    }),
  }),
  z.strictObject({
    ...ResultBaseShape,
    ...CheckpointNonSuccessShape,
    state: z.literal("recompose-required"),
    nextAction: z.literal("rerun-checkpoint"),
    reason: z.literal("candidate-record-moved"),
    remedy: SpineRemedySchema,
    payload: z.strictObject({
      expectedRecordVersion: RecordVersionSchema,
      observedRecordVersion: RecordVersionSchema.nullable(),
    }),
  }),
  z.strictObject({
    ...ResultBaseShape, ...CheckpointNonSuccessShape,
    state: z.literal("publication-required"), nextAction: z.literal("resume-pre-publication"),
    reason: z.literal("publication-boundary-stale"), remedy: SpineRemedySchema,
  }),
  z.strictObject({
    ...ResultBaseShape, ...CheckpointNonSuccessShape,
    state: z.literal("recompose-required"), nextAction: z.literal("rerun-checkpoint"),
    reason: z.literal("publication-readiness-moved"), remedy: SpineRemedySchema,
  }),
  CheckpointReconciledResultSchema,
  CheckpointReplanResultSchema,
  CandidatePublicationCheckpointResultSchema,
  CandidatePublicationCommitCheckpointResultSchema,
  CandidateApplicabilityCheckpointResultSchema,
  IntegrationCheckpointBlockedResultSchema,
  z.strictObject({
    schemaVersion: z.literal(1),
    mode: z.literal("integrate-checkpoint"),
    workUnit: z.null(),
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    reason: z.literal("invalid-input"),
    ...CheckpointNonSuccessShape,
    remedy: SpineRemedySchema,
    payload: z.strictObject({ detail: z.string().min(1) }),
  }),
]);
export type IntegrationCheckpointResult = z.infer<typeof IntegrationCheckpointResultSchema>;

/**
 * Compose the published checkpoint refusal for invalid CLI input.
 *
 * @param detail - Validation detail safe to expose in the result payload.
 * @returns A schema-valid refusal with the checkpoint help command.
 */
export function checkpointInputRefusal(detail: string): IntegrationCheckpointResult {
  const stableDetail = boundedCheckpointDetail(detail, "The integration checkpoint request is invalid.");
  return IntegrationCheckpointResultSchema.parse({
    schemaVersion: 1,
    mode: "integrate-checkpoint",
    workUnit: null,
    state: "blocked",
    nextAction: "stop",
    reason: "invalid-input",
    detail: stableDetail,
    coordinates: { observedBaseOid: null, observedHeadOid: null },
    remedy: spineRemedy(
      "The checkpoint requires a valid design-unit slug.",
      "Review command usage",
      ["arc", "integrate", "checkpoint", "--help"],
    ),
    payload: { detail: stableDetail },
  });
}

/**
 * Compose a typed checkpoint refusal for a dependency failure at the handler boundary.
 *
 * @param workUnit - The validated work-unit slug.
 * @param detail - Dependency failure detail safe to expose in the result payload.
 * @param coordinates - Observed base and head, where the caller established them.
 * @param remedy - The act the caller proved clears this failure, when the ordinary rerun does not.
 * @returns A schema-valid refusal that routes back through checkpoint composition.
 */
export function checkpointOperationRefusal(
  workUnit: string,
  detail: string,
  coordinates: z.infer<typeof CheckpointCoordinatesSchema> = {
    observedBaseOid: null,
    observedHeadOid: null,
  },
  remedy?: SpineRemedy,
): IntegrationCheckpointResult {
  const stableDetail = boundedCheckpointDetail(detail, "The integration checkpoint operation failed.");
  return IntegrationCheckpointResultSchema.parse({
    schemaVersion: 1,
    mode: "integrate-checkpoint",
    workUnit,
    state: "blocked",
    nextAction: "stop",
    reason: "composition-unavailable",
    detail: stableDetail,
    coordinates,
    remedy: remedy ?? checkpointRemedy("composition-unavailable", workUnit),
    payload: { detail: stableDetail },
  });
}

function boundedCheckpointDetail(value: unknown, fallback: string): string {
  const detail = (typeof value === "string" ? value : "").replace(/\s+/gu, " ").trim();
  return (detail || fallback).slice(0, 4_096);
}

function checkpointCoordinates(drift: BaseDriftResult): z.infer<typeof CheckpointCoordinatesSchema> {
  return { observedBaseOid: drift.baseOid, observedHeadOid: drift.headOid };
}

export interface DeliveryDriftClassificationEvidence {
  readonly baseRevision?: string;
  readonly baselineRevision?: string;
  readonly mergeBase?: string;
  readonly substantivePaths?: readonly string[];
  readonly regenerablePaths?: readonly string[];
  readonly residualPaths?: readonly string[];
  readonly predecessorPaths?: readonly string[];
}

export type DeliveryDriftClassificationResult =
  | { readonly status: "not-applicable" }
  | {
      readonly status: "unavailable";
      readonly detail: string;
      readonly evidence: DeliveryDriftClassificationEvidence;
      readonly nextAction: {
        /** What clears this refusal, which follows the pair being compared rather than the reader that asked. */
        readonly command: DeliveryClassifierCommand;
        readonly workUnit: string;
      };
    }
  | (Exclude<DeliveryTerminalDriftResult, { readonly status: "refused" }> & {
      readonly evidence: DeliveryDriftClassificationEvidence;
    })
  | (Extract<DeliveryTerminalDriftResult, { readonly status: "refused" }> & {
      readonly evidence: DeliveryDriftClassificationEvidence;
      readonly explanation: string;
    });

/** read and compose the exact native singleton's publication and integration evidence */
export interface SingletonCheckpointPort {
  olderBoundary?: boolean;
  readBoundary(headSha: string): Promise<{
    composeReady(lifecycle: IntegrationLifecycleSummary, base: string): Promise<SingletonReadyComposition>;
  } | null>;
}

/** a ready composition with the check reading it took, whole, for the host's verdict to be weighed with */
export type ObservedReadyComposition = CheckpointReadyComposition & { checkReading: RequiredChecksObservationResult };

/** a singleton's ready composition, with the hosted command its reserved review runs next while it is still owed */
export type SingletonReadyComposition = ObservedReadyComposition & { hostedRemedy?: SpineRemedy };

export interface IntegrationCheckpointDependencies {
  /** Boundary format selected by the invocation backend. */
  readonly boundarySchemaVersion: 1 | 2;
  readDrift(workUnit: string): Promise<BaseDriftResult>;
  readSingleton?(workUnit: string): Promise<SingletonCheckpointPort | null>;
  /** whether a Candidate-path unit still has a private delivery plan */
  readDeliveryPlanPresent?(workUnit: string): Promise<boolean>;
  mergeGate?: HeadMergeGatePort;
  verification?: Parameters<typeof readCheckpointVerificationTask>[0];
  readOwedHostedRead?(workUnit: string): Promise<OwedHostedReadFacts>;
  readClosure?(workUnit: string, baseTipSha: string, headSha: string): Promise<ReviewClosure | undefined>;
  readLandingReads?(closure: ReviewClosure | undefined): Promise<LandingReads | null>;
  /** the Git port the singleton's planned base merge runs through; absent, the plan is returned unrun */
  openBaseMerge?(workUnit: string): Promise<BaseMergePort>;
  /** each fix after publication whose answers change a shipped outcome or add a deferral, or null where none is read */
  readLandingFixes?(): Promise<readonly LandingFix[] | null>;
  /** a base merge an earlier checkpoint made at the local head and did not push, or null */
  readUnpublishedReconcile?(workUnit: string, drift: BaseDriftResult): Promise<Omit<CheckpointMergeFacts, "merge"> | null>;
  classifyDeliveryDrift(workUnit: string, drift: BaseDriftResult): Promise<DeliveryDriftClassificationResult>;
  readMovementObservation(workUnit: string, drift: BaseDriftResult): Promise<{
    feasibility: GitMergeFeasibility;
    admission: ChangeRequestMergeObservation;
  }>;
  readLifecycle(workUnit: string): Promise<IntegrationLifecycleSummary>;
  readCandidate(workUnit: string, baseRevision: string): Promise<
    CandidateCurrentnessProjection | Exclude<CandidateApplicabilityResult, { state: "applicable" }> | null
  >;
  composeCandidateApplicabilityResolutionSelector(
    workUnit: string,
    decision: CandidateApplicabilityDecisionResult,
  ): Promise<CandidateApplicabilityResolutionSelector>;
  readCandidatePublication(workUnit: string, baseRevision: string): Promise<
    | { readonly status: "current" }
    | { readonly status: "refresh-required"; readonly kind: "delivery" | "singleton" }
  >;
  readDeliveryTerminalRemedy(input: {
    workUnit: string;
    candidate: Extract<CandidateCurrentnessProjection, { status: "current" }>;
    baseRevision: string;
  }): Promise<Extract<DeliveryCheckpointArmResult, { status: "blocked" }> | null>;
  composeDelivery(input: {
    workUnit: string;
    candidate: Extract<CandidateCurrentnessProjection, { status: "current" }>;
    baseRevision: string;
  }): Promise<DeliveryCheckpointArmResult>;
  readShippedDeliveryPublicationCommit(workUnit: string, baseRevision: string): Promise<
    | { readonly status: "none" }
    | { readonly status: "refresh-required" }
    | { readonly status: "commit-required"; readonly boundaryPath: string }
    | { readonly status: "blocked"; readonly detail: string }
  >;
  resolveMergeMethod(repository: string, stackPosition: MergeMethodStackPosition, baseRef?: string): Promise<MergeMethodResolveResult>;
  /** the host's own answer on the merge, read last before the handle outside a delivery */
  hostMerge: CheckpointHostMergePort;
  composeReady(input: {
    workUnit: string;
    baseRevision: string;
    lifecycle: IntegrationLifecycleSummary;
    candidate: Extract<CandidateCurrentnessProjection, { status: "current" }>;
    delivery: Extract<DeliveryCheckpointArmResult, { status: "not-applicable" | "ready" }>;
  }): Promise<ObservedReadyComposition>;
  composeSettlementPlan(input: {
    workUnit: string;
    baseRevision: string;
    composition: CheckpointReadyComposition;
  }): Promise<CanonicalSettlementPlan>;
  createHandle(input: CheckpointReadyComposition & {
    workUnit: string;
    settlementPlan: CanonicalSettlementPlan;
    mergeMethod: Extract<MergeMethodResolveResult, { state: "validated" }>;
    verificationVersion?: string;
  }): Promise<
    | { readonly status: "created"; readonly handle: string }
    | {
        readonly status: "recompose-required";
        readonly expectedRecordVersion: string;
        readonly observedRecordVersion: string | null;
      }
  >;
}

async function candidateApplicabilityResult(
  base: { schemaVersion: 1; mode: "integrate-checkpoint"; workUnit: string },
  candidate: Exclude<CandidateApplicabilityResult, { state: "applicable" }>,
  dependencies: IntegrationCheckpointDependencies,
  coordinates: z.infer<typeof CheckpointCoordinatesSchema>,
): Promise<IntegrationCheckpointResult> {
  try {
    const payload = candidate.state === "decision-required"
      ? {
          ...candidate,
          resolutionSelector: await dependencies.composeCandidateApplicabilityResolutionSelector(
            base.workUnit,
            candidate,
          ),
        }
      : candidate;
    const reason = candidate.state === "decision-required" ? "authority-required" as const : candidate.reason;
    const continuation = candidate.nextAction === "rerun-checkpoint"
      ? { kind: "remedy" as const, remedy: checkpointRemedy("composition-unavailable", base.workUnit) }
      : {
          kind: "terminal-explanation" as const,
          terminalExplanation: candidate.state === "decision-required"
            ? "An explicit authority choice is required before Candidate applicability can be settled."
            : "Follow the typed Candidate applicability result; no automatic continuation is authorized.",
        };
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "candidate-applicability",
      nextAction: candidate.nextAction,
      reason,
      detail: "Candidate applicability requires the returned typed continuation before checkpointing.",
      coordinates,
      continuation,
      payload,
    });
  } catch (error) {
    return checkpointOperationRefusal(
      base.workUnit,
      error instanceof Error ? error.message : String(error),
      coordinates,
      error instanceof CheckpointAmbiguousBaseError
        ? checkpointAmbiguousBaseRemedy(base.workUnit)
        : undefined,
    );
  }
}

function deliveryTerminalDisposition(
  workUnit: string,
  delivery: Extract<DeliveryCheckpointArmResult, { readonly status: "blocked" }>,
): {
  readonly nextAction: "stop" | "retarget" | "reopen-and-retarget";
  readonly remedy: SpineRemedy;
} {
  if ((delivery.nextAction === "retarget" || delivery.nextAction === "reopen-and-retarget")
    && delivery.planId !== undefined && delivery.remedy !== undefined) {
    return {
      nextAction: delivery.nextAction,
      remedy: spineRemedy(
        "The terminal delivery request targets the protected base before integration.",
        "Apply the exact observed failure-only remedy",
        ["arc", "delivery", "top-remedy", "-"],
        {
          planId: delivery.planId,
          action: delivery.nextAction,
          repository: delivery.remedy.repository,
          protectedBaseRef: delivery.remedy.protectedBaseRef,
        },
      ),
    };
  }
  return {
    nextAction: "stop",
    remedy: checkpointRemedy("delivery-terminal-blocked", workUnit),
  };
}

function deliveryTerminalBlockedResult(
  workUnit: string,
  coordinates: z.infer<typeof CheckpointCoordinatesSchema>,
  delivery: Extract<DeliveryCheckpointArmResult, { readonly status: "blocked" }>,
): IntegrationCheckpointResult {
  const terminal = deliveryTerminalDisposition(workUnit, delivery);
  return IntegrationCheckpointResultSchema.parse({
    schemaVersion: 1,
    mode: "integrate-checkpoint",
    workUnit,
    state: "blocked",
    nextAction: terminal.nextAction,
    reason: "delivery-terminal-blocked",
    detail: boundedCheckpointDetail(
      "detail" in delivery ? delivery.detail : undefined,
      "Delivery terminal evidence blocks checkpoint composition.",
    ),
    coordinates,
    remedy: terminal.remedy,
    payload: delivery,
  });
}

/**
 * Reduce the complete pre-approval span to one typed checkpoint verdict.
 *
 * @param input - Work-unit checkpoint request.
 * @param dependencies - Exact repository, lifecycle, review, and persistence boundaries.
 * @returns A ready, reconcile, or blocked result with its typed next action.
 */
function checkpointPostAttestContinuation(workUnit: string, reviewedHead: string): PostAttestContinuation {
  return {
    reviewedHead,
    nextAction: {
      kind: "continue-pre-publication-review",
      command: `arc review pre-publication ${workUnit}`,
      interactionText: "Resume pre-publication review after Candidate convergence verification.",
    },
    projectionDisposition: "keep-staged-until-publication",
  };
}

/** the lifecycle refusal's remedy, keyed on what its read reported missing; none of it is the archive's to settle */
function lifecycleIncompleteRemedy(workUnit: string, lifecycle: IntegrationLifecycleSummary): SpineRemedy {
  const missing = lifecycle.artifactFacts.map(({ message }) => message.trim().replace(/\.$/u, "")).join("; ");
  if (missing === "") return checkpointRemedy("lifecycle-incomplete", workUnit);
  return spineRemedy("Completion Notes and the lifecycle position are verified before merge.",
    `Compose what the lifecycle reports missing: ${missing}, then re-run`, checkpointResumeArgv(workUnit));
}

export async function checkpointIntegration(
  input: z.input<typeof IntegrationCheckpointRequestSchema>,
  dependencies: IntegrationCheckpointDependencies,
): Promise<IntegrationCheckpointResult> {
  const request = IntegrationCheckpointRequestSchema.parse(input);
  const base = {
    schemaVersion: 1 as const,
    mode: "integrate-checkpoint" as const,
    workUnit: request.workUnit,
  };
  const driftResult = BaseDriftResultSchema.safeParse(await dependencies.readDrift(request.workUnit));
  if (!driftResult.success) {
    const issue = driftResult.error.issues[0];
    const field = issue?.path.map(String).join(".") || "drift";
    return checkpointOperationRefusal(
      request.workUnit,
      `Invalid base drift field ${field}: ${issue?.message ?? "unknown validation failure"}.`,
    );
  }
  const drift = driftResult.data;
  const coordinates = checkpointCoordinates(drift);
  if ((drift.verdict !== "clean" && drift.verdict !== "reconcile") || drift.baseOid === null) {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "drift-unavailable",
      detail: drift.verdict === "unavailable"
        ? boundedCheckpointDetail(drift.detail, "Authoritative base drift is unavailable.")
        : "Authoritative base drift did not produce a healthy reading.",
      coordinates,
      remedy: checkpointRemedy("drift-unavailable", request.workUnit),
      payload: { drift },
    });
  }
  let singleton: SingletonCheckpointPort | null;
  try { singleton = await dependencies.readSingleton?.(request.workUnit) ?? null; }
  catch (error) { return checkpointCompositionFailure(base, coordinates, error, true); }
  if (singleton?.olderBoundary === true) return singletonCheckpointPublicationRequired(base, coordinates);
  // a merge made here before and left unpushed is released before anything plans against it
  const unpublished = singleton === null ? null : await dependencies.readUnpublishedReconcile?.(request.workUnit, drift) ?? null;
  if (unpublished !== null) return reconciledCheckpointResult(request.workUnit, { ...unpublished, merge: "unpublished" });
  let applicabilityAllowsReconcile = true;
  if (singleton === null && drift.verdict === "reconcile") {
    const deliveryDrift = await dependencies.classifyDeliveryDrift(request.workUnit, drift);
    if (deliveryDrift.status === "unavailable") {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "delivery-terminal-blocked",
        detail: boundedCheckpointDetail(deliveryDrift.detail, "Delivery drift classification is unavailable."),
        coordinates,
        // The classifier's own act is the answer, because three of the four are not this command again. The
        // payload carries the act as a token nothing in the tree reads, so the remedy is the only place an
        // operator meets it.
        remedy: deliveryClassifierRemedy(deliveryDrift.nextAction.command, request.workUnit, drift.baseOid),
        payload: {
          status: "blocked",
          nextAction: "stop",
          reason: "drift-classification-unavailable",
          detail: deliveryDrift.detail,
          driftEvidence: deliveryDrift.evidence,
          classifierAction: deliveryDrift.nextAction,
        },
      });
    }
    if (deliveryDrift.status === "refused") {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "delivery-terminal-blocked",
        detail: boundedCheckpointDetail(
          deliveryDrift.explanation,
          "Delivery drift classification refused this integration checkpoint.",
        ),
        coordinates,
        remedy: checkpointRemedy("delivery-terminal-blocked", request.workUnit),
        payload: {
          status: "blocked",
          nextAction: "stop",
          reason: deliveryDrift.reason,
          paths: deliveryDrift.paths,
          driftEvidence: deliveryDrift.evidence,
          explanation: deliveryDrift.explanation,
        },
      });
    }
    applicabilityAllowsReconcile = deliveryDrift.status !== "reconcile"
      || deliveryDrift.safetyClass === "residual-contained";
  }
  let preflightRemedy: Extract<DeliveryCheckpointArmResult, { status: "blocked" }> | null = null;
  if (singleton === null) try {
    const lifecycle = IntegrationLifecycleSummarySchema.parse(await dependencies.readLifecycle(request.workUnit));
    const candidate = await dependencies.readCandidate(request.workUnit, drift.baseOid);
    if (lifecycle.complete && candidate !== null
      && "status" in candidate && candidate.status === "current"
      && candidate.convergenceVerification !== "pending"
      && candidate.recognizedRevision === drift.headOid) {
      const publication = await dependencies.readCandidatePublication(request.workUnit, drift.baseOid);
      if (publication.status === "current") {
        preflightRemedy = await dependencies.readDeliveryTerminalRemedy({
          workUnit: request.workUnit,
          candidate,
          baseRevision: drift.baseOid,
        });
      }
    }
  } catch {
    // A terminal remedy needs complete proof; ordinary checkpointing retains its original reads.
  }
  if (preflightRemedy !== null) {
    return deliveryTerminalBlockedResult(request.workUnit, coordinates, preflightRemedy);
  }
  const observed = await dependencies.readMovementObservation(request.workUnit, drift);
  const observation = CheckpointMovementObservationSchema.parse({
    movement: drift.movement,
    ...checkpointMovementCause(drift.overlap?.status),
    integrationEvidenceComplete: drift.integrationEvidence?.coverage === "complete",
    feasibility: observed.feasibility,
    admission: observed.admission,
  });
  const projectedPlan = observation.feasibility.base === drift.baseOid
    && drift.headOid !== null
    && observation.feasibility.head === drift.headOid
    ? composeCheckpointMovementPlan(observation)
    : {
        state: "blocked" as const,
        reason: "unsafe-reconcile" as const,
        detail: observation.feasibility.base !== drift.baseOid
          ? "Git feasibility belongs to a different base than the drift observation."
          : "Git feasibility belongs to a different head than the drift observation.",
      };
  const movementPlan = projectedPlan.state === "reconcile" && !applicabilityAllowsReconcile
    ? {
        state: "blocked" as const,
        reason: "unsafe-reconcile" as const,
        detail: "The applicability result does not authorize this reconciliation.",
      }
    : projectedPlan;
  if (movementPlan.state === "blocked") {
    const common = {
      ...base,
      state: "blocked" as const,
      nextAction: "stop" as const,
      reason: movementPlan.reason,
      detail: boundedCheckpointDetail(
        movementPlan.detail,
        movementPlan.reason === "conflict"
          ? "Substantive conflicts prevent checkpoint composition."
          : "Exact movement evidence does not authorize checkpoint composition.",
      ),
      coordinates,
      remedy: movementPlan.reason === "base-unrelated"
        ? checkpointUnrelatedBaseRemedy(drift.baseOid)
        : movementPlan.reason === "conflict" && singleton !== null ? handMergeRemedy(request.workUnit, drift.baseOid)
        : movementPlan.reason === "host-refused"
          ? checkpointHostRefusedRemedy(request.workUnit, observation.admission)
          : checkpointRemedy(movementPlan.reason, request.workUnit),
    };
    if (movementPlan.reason === "host-pending" || movementPlan.reason === "host-refused") {
      return IntegrationCheckpointResultSchema.parse({
        ...common,
        payload: { observation, detail: movementPlan.detail },
      });
    }
    if (movementPlan.reason === "conflict") {
      return IntegrationCheckpointResultSchema.parse({
        ...common,
        payload: { observation, paths: movementPlan.paths },
      });
    }
    return IntegrationCheckpointResultSchema.parse({
      ...common,
      payload: { drift, observation, detail: movementPlan.detail },
    });
  }
  if (movementPlan.state === "reconcile") {
    if (movementPlan.nextAction === "reconcile-regenerable"
      && (singleton !== null || await dependencies.readDeliveryPlanPresent?.(request.workUnit) === false)) {
      return checkpointRegenerableConflict(base, coordinates, observation);
    }
    if (singleton !== null) {
      return singletonCheckpointReconcile({ base, drift: { ...drift, baseOid: drift.baseOid }, coordinates, observation, plan: movementPlan });
    }
  }
  if (movementPlan.state === "reconcile") {
    // The reconcile route reads the Candidate's effective target, which resolves the same two revisions the
    // drift above just classified. When that pair leaves two best ancestors the read refuses for the reason
    // the plan is already answering, so the refusal has to carry the merge rather than the rerun that reaches
    // this same stop. Every other failure keeps the composition's own answer.
    let candidate: Awaited<ReturnType<IntegrationCheckpointDependencies["readCandidate"]>>;
    try {
      candidate = await dependencies.readCandidate(request.workUnit, drift.baseOid);
    } catch (error) {
      if (!(error instanceof CandidateSubjectUncollectableError)) throw error;
      return checkpointOperationRefusal(
        request.workUnit,
        error.message,
        coordinates,
        checkpointAmbiguousBaseRemedy(request.workUnit),
      );
    }
    if (candidate === null) {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "candidate-missing",
        detail: "A managed Candidate attestation is required before reconciliation.",
        coordinates,
        remedy: checkpointRemedy("candidate-missing", request.workUnit),
        payload: { workUnit: request.workUnit },
      });
    }
    if (!("status" in candidate)) return candidateApplicabilityResult(base, candidate, dependencies, coordinates);
    if (candidate.status === "blocked") {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "candidate-unexplained-delta",
        detail: "The Candidate contains an unexplained delta from its recognized lineage.",
        coordinates,
        remedy: checkpointRemedy("candidate-unexplained-delta", request.workUnit),
        payload: { candidate },
      });
    }
    if (candidate.convergenceVerification === "pending") {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "run-convergence-verification",
        reason: "candidate-convergence-pending",
        detail: `Candidate convergence verification remains pending at ${candidate.convergenceScope} scope.`,
        coordinates,
        action: createRunConvergenceVerificationAction(
          request.workUnit,
          candidate.convergenceScope,
          checkpointPostAttestContinuation(request.workUnit, candidate.recognizedRevision),
          dependencies.boundarySchemaVersion,
        ),
        payload: { candidate },
      });
    }
    if (candidate.recognizedRevision !== observation.feasibility.head) {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "unsafe-reconcile",
        detail: "The Candidate head does not match merge observations.",
        coordinates,
        remedy: checkpointRemedy("unsafe-reconcile", request.workUnit),
        payload: { drift, observation, detail: "The Candidate head does not match merge observations." },
      });
    }
    return candidateCheckpointReconcile({ base, drift: { ...drift, baseOid: drift.baseOid }, coordinates, observation, plan: movementPlan,
      candidateHead: candidate.recognizedRevision });
  }
  const lifecycle = IntegrationLifecycleSummarySchema.parse(
    await dependencies.readLifecycle(request.workUnit),
  );
  if (!lifecycle.complete) {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "lifecycle-incomplete",
      detail: lifecycle.artifactFacts[0]?.message ?? "The design-unit lifecycle is incomplete.",
      coordinates,
      remedy: lifecycleIncompleteRemedy(request.workUnit, lifecycle),
      payload: { lifecycle },
    });
  }
  if (singleton !== null) return checkpointSingleton({
    base, drift: { ...drift, baseOid: drift.baseOid }, coordinates, observation, lifecycle, singleton, dependencies,
  });
  const candidate = await dependencies.readCandidate(request.workUnit, drift.baseOid);
  if (candidate === null) {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "candidate-missing",
      detail: "A managed Candidate attestation is required before checkpoint composition.",
      coordinates,
      remedy: checkpointRemedy("candidate-missing", request.workUnit),
      payload: { workUnit: request.workUnit },
    });
  }
  if (!("status" in candidate)) return candidateApplicabilityResult(base, candidate, dependencies, coordinates);
  if (candidate.status === "blocked") {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "candidate-unexplained-delta",
      detail: "The Candidate contains an unexplained delta from its recognized lineage.",
      coordinates,
      remedy: checkpointRemedy("candidate-unexplained-delta", request.workUnit),
      payload: { candidate },
    });
  }
  if (candidate.convergenceVerification === "pending") {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "run-convergence-verification",
      reason: "candidate-convergence-pending",
      detail: `Candidate convergence verification remains pending at ${candidate.convergenceScope} scope.`,
      coordinates,
      action: createRunConvergenceVerificationAction(
        request.workUnit,
        candidate.convergenceScope,
        checkpointPostAttestContinuation(request.workUnit, candidate.recognizedRevision),
        dependencies.boundarySchemaVersion,
      ),
      payload: { candidate },
    });
  }
  if (candidate.recognizedRevision !== observation.feasibility.head) {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "unsafe-reconcile",
      detail: "The Candidate head does not match merge observations.",
      coordinates,
      remedy: checkpointRemedy("unsafe-reconcile", request.workUnit),
      payload: { drift, observation, detail: "The Candidate head does not match merge observations." },
    });
  }
  try {
    const publication = await dependencies.readCandidatePublication(request.workUnit, drift.baseOid);
    if (publication.status === "refresh-required") {
      const publishedDelivery = publication.kind === "delivery";
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: "candidate-publication-required",
        nextAction: publishedDelivery ? "refresh-shipped-delivery" : "resume-pre-publication",
        reason: "candidate-publication-stale",
        detail: "The recognized Candidate boundary must be refreshed before checkpoint composition.",
        coordinates,
        payload: {
          attestArgv: [...attestArgv(request.workUnit), "--json"],
          recommendedActionText: publishedDelivery
            ? "Refresh the recognized delivery boundary, then rerun checkpoint."
            : "Refresh the recognized Candidate boundary, then commit a publication it keeps or settle ordinary "
              + "pre-publication review, and rerun checkpoint.",
        },
      });
    }
    const delivery = await dependencies.composeDelivery({
      workUnit: request.workUnit,
      candidate,
      baseRevision: drift.baseOid,
    });
    if (delivery.status === "terminal-rebind-required") {
      return IntegrationCheckpointResultSchema.parse({
        ...base,
        state: delivery.status,
        nextAction: delivery.nextAction,
        reason: "delivery-terminal-rebind-required",
        detail: "Delivery terminal state must be rebound to the exact current Candidate before checkpointing.",
        coordinates,
        remedy: spineRemedy(
          "Delivery terminal state is rebound through the existing exact reconciliation operation.",
          "Reconcile delivery state, then rerun the checkpoint",
          ["arc", "delivery", "reconcile", "-"],
          {
            planId: delivery.planId,
            repository: delivery.repository,
          },
        ),
        payload: {
          reconcileInput: {
            planId: delivery.planId,
            repository: delivery.repository,
          },
        },
      });
    }
    if (delivery.status === "blocked") {
      return deliveryTerminalBlockedResult(request.workUnit, coordinates, delivery);
    }
    if (lifecycle.state === "shipped" && delivery.status === "ready") {
      const publicationCommit = await dependencies.readShippedDeliveryPublicationCommit(
        request.workUnit,
        drift.baseOid,
      );
      if (publicationCommit.status === "blocked") {
        return checkpointOperationRefusal(request.workUnit, publicationCommit.detail, coordinates);
      }
      if (publicationCommit.status === "refresh-required") {
        return IntegrationCheckpointResultSchema.parse({
          ...base,
          state: "candidate-publication-required",
          nextAction: "refresh-shipped-delivery",
          reason: "candidate-publication-stale",
          detail: "The shipped delivery publication boundary must be refreshed before checkpoint composition.",
          coordinates,
          payload: {
            attestArgv: [...attestArgv(request.workUnit), "--json"],
            recommendedActionText:
              "Refresh the recognized shipped delivery boundary after delivery-state movement, then rerun checkpoint.",
          },
        });
      }
      if (publicationCommit.status === "commit-required") {
        return IntegrationCheckpointResultSchema.parse({
          ...base,
          state: "candidate-publication-commit-required",
          nextAction: "commit-boundary",
          reason: "candidate-publication-boundary-staged",
          detail: "The shipped delivery publication boundary is staged and requires a commit before checkpointing.",
          coordinates,
          continuation: {
            kind: "terminal-explanation",
            terminalExplanation: "Commit and push the exact staged boundary under the workflow gates, then rerun checkpoint.",
          },
          payload: {
            boundaryPath: publicationCommit.boundaryPath,
            recommendedActionText:
              "Commit and push the exact staged shipped delivery publication boundary, then rerun checkpoint.",
          },
        });
      }
    }
    const closure = delivery.status === "not-applicable" ? await dependencies.readClosure?.(request.workUnit, drift.baseOid, candidate.recognizedRevision) : undefined;
    const blocker = closure?.blockers[0];
    if (blocker !== undefined) return IntegrationCheckpointResultSchema.parse({ ...base, state: "blocked", nextAction: "stop",
      reason: "review-closure-open", detail: blocker.remedy, coordinates,
      remedy: checkpointRemedy("review-closure-open", request.workUnit), payload: { closure } });
    const { checkReading, ...ready } = await dependencies.composeReady({
      workUnit: request.workUnit,
      baseRevision: drift.baseOid,
      lifecycle,
      candidate,
      delivery,
    });
    return await finishReadyCheckpoint({ base, coordinates, observation, composition: CheckpointReadyCompositionSchema.parse(ready),
      checkReading, closure, lifecycle, dependencies, candidate, delivery: delivery.status === "ready",
      drift: { ...drift, baseOid: drift.baseOid } });
  } catch (error) {
    return checkpointCompositionFailure(base, coordinates, error);
  }
}

type CheckpointBase = { schemaVersion: 1; mode: "integrate-checkpoint"; workUnit: string };
type ObservedCheckpoint = { base: CheckpointBase; drift: BaseDriftResult & { baseOid: string };
  coordinates: ReturnType<typeof checkpointCoordinates>; observation: CheckpointMovementObservation };

function singletonCheckpointReconcile({ base, drift, coordinates, observation, plan }: ObservedCheckpoint & {
  plan: Extract<CheckpointMovementPlan, { state: "reconcile" }>;
}): IntegrationCheckpointResult {
  return IntegrationCheckpointResultSchema.parse({
    ...base, state: "reconcile", nextAction: "reconcile-base", reason: "base-reconcile-required",
    detail: describeCheckpointReconciliation(plan.rule), coordinates,
    remedy: spineRemedy("The reconcile must preserve the exact observed head and base.",
      "Apply the typed reconcile, run quality gates, push, and compose a fresh checkpoint",
      ["arc", "base", "merge", "--expected-base", observation.feasibility.base, "--expected-head", observation.feasibility.head]),
    payload: { drift, observation, approvedHead: observation.feasibility.head },
  });
}

/** a Candidate's planned base merge, which names the head its lineage recognizes */
function candidateCheckpointReconcile({ base, drift, coordinates, observation, plan, candidateHead }: ObservedCheckpoint & {
  plan: Extract<CheckpointMovementPlan, { state: "reconcile" }>; candidateHead: string;
}): IntegrationCheckpointResult {
  const regenerable = plan.nextAction === "reconcile-regenerable";
  return IntegrationCheckpointResultSchema.parse({
    ...base,
    state: "reconcile",
    nextAction: plan.nextAction,
    reason: regenerable ? "regenerable-reconcile-required" : "base-reconcile-required",
    detail: describeCheckpointReconciliation(plan.rule),
    coordinates,
    remedy: spineRemedy(
      "The base reconcile must preserve the checkpoint's exact observed base and Candidate head.",
      "Apply the typed reconcile, run quality gates, push, and compose a fresh checkpoint",
      [
        "arc", "base", "merge",
        "--expected-base", observation.feasibility.base,
        "--expected-head", candidateHead,
        ...(regenerable ? ["--regenerate-roadmap"] : []),
      ],
    ),
    payload: { drift, observation, candidateHead },
  });
}

function checkpointRegenerableConflict(base: CheckpointBase, coordinates: ReturnType<typeof checkpointCoordinates>,
  observation: CheckpointMovementObservation): IntegrationCheckpointResult {
  const { feasibility } = observation;
  return IntegrationCheckpointResultSchema.parse({ ...base, state: "blocked", nextAction: "stop", reason: "conflict",
    detail: "The base conflicts only in regenerable paths, which the typed base merge does not regenerate.", coordinates,
    remedy: handMergeRemedy(base.workUnit, feasibility.base),
    payload: { observation, paths: feasibility.state === "regenerable-conflict" ? feasibility.paths : [] } });
}

async function checkpointSingleton(input: ObservedCheckpoint & {
  lifecycle: IntegrationLifecycleSummary; singleton: SingletonCheckpointPort; dependencies: IntegrationCheckpointDependencies;
}): Promise<IntegrationCheckpointResult> {
  const { base, drift, coordinates, observation, lifecycle, singleton, dependencies } = input;
  const head = observation.feasibility.head;
  const observed: CheckpointReviewObservations = {};
  const withReview = (result: IntegrationCheckpointResult) => stateReviewFacts(result, { observed });
  try {
    const boundary = await singleton.readBoundary(head);
    const closure = await dependencies.readClosure?.(base.workUnit, drift.baseOid, head);
    observed.closure = closure;
    const blocker = closure?.blockers[0];
    if (blocker !== undefined) return IntegrationCheckpointResultSchema.parse({ ...base, state: "blocked", nextAction: "stop",
      reason: "review-closure-open", detail: blocker.remedy, coordinates,
      remedy: owedHostedReadRemedy(closure, observation.admission, head,
        blocker.kind === "code-read-owed" ? await dependencies.readOwedHostedRead?.(base.workUnit) : undefined) ?? (blocker.kind === "criteria-read-unfinished"
        ? criteriaRecordRemedy(base.workUnit, blocker)
        : spineRemedy("Review closure remains open.", blocker.remedy, checkpointResumeArgv(base.workUnit))), payload: { closure } });
    if (boundary === null) return withReview(singletonCheckpointPublicationRequired(base, coordinates));
    const { hostedRemedy, checkReading, ...ready } = await boundary.composeReady(lifecycle, drift.baseOid);
    const composition = CheckpointReadyCompositionSchema.parse(ready);
    return await finishReadyCheckpoint({ base, coordinates, observation, composition, checkReading, closure, lifecycle, dependencies,
      delivery: false, drift, ...(hostedRemedy === undefined ? {} : { hostedRemedy }) });
  } catch (error) {
    return withReview(checkpointCompositionFailure(base, coordinates, error, true));
  }
}

function singletonCheckpointPublicationRequired(base: CheckpointBase, coordinates: ReturnType<typeof checkpointCoordinates>):
IntegrationCheckpointResult {
  return IntegrationCheckpointResultSchema.parse({ ...base, state: "publication-required",
    reason: "publication-boundary-stale", nextAction: "resume-pre-publication", coordinates,
    detail: "The publication boundary does not establish current readiness at the approved head.",
    remedy: spineRemedy("Publication readiness is required at the current head.", "Resolve pre-publication, then retry the checkpoint",
      ["arc", "review", "pre-publication", base.workUnit]) });
}

function checkpointCompositionFailure(base: CheckpointBase, coordinates: ReturnType<typeof checkpointCoordinates>,
  error: unknown, singleton = false): IntegrationCheckpointResult {
  const detail = boundedCheckpointDetail(error instanceof Error ? error.message : String(error),
    "Checkpoint composition failed without diagnostic detail.");
  return IntegrationCheckpointResultSchema.parse({
    ...base,
    state: "blocked",
    nextAction: "stop",
    reason: "composition-unavailable",
    detail,
    coordinates,
    remedy: checkpointFailureRemedy(error, base.workUnit, singleton),
    payload: { detail },
  });
}

function checkpointFailureRemedy(error: unknown, workUnit: string, singleton: boolean): SpineRemedy {
  if (error instanceof CheckpointAmbiguousBaseError) return checkpointAmbiguousBaseRemedy(workUnit);
  if (error instanceof FrontlineReviewWorkError) return checkpointFrontlineWorkRemedy(error, workUnit);
  const retry = checkpointResumeArgv(workUnit);
  if (error instanceof HeadMergeGateRefusal) return spineRemedy(error.condition, error.repair, retry);
  if (error instanceof ReviewOwnerSelectionError) return spineRemedy(error.condition, error.remedy.text, retry);
  if (error instanceof VerificationTaskRefusal) return spineRemedy(error.message, error.repair, retry);
  return readyCompositionRemedy(workUnit, singleton);
}

function readyCompositionRemedy(workUnit: string, singleton: boolean): SpineRemedy {
  if (!singleton) return checkpointRemedy("composition-unavailable", workUnit);
  return spineRemedy("The checkpoint requires the current head and review evidence.",
    "Resolve the reported condition and retry the checkpoint", checkpointResumeArgv(workUnit));
}

function hostedReservationRemedy(workUnit: string, singleton: boolean): SpineRemedy {
  if (!singleton) return checkpointRemedy("hosted-reservation-pending", workUnit);
  return spineRemedy("The reserved hosted review is still owed.", "Run it to a verdict and re-run pre-publication",
    ["arc", "review", "pre-publication", workUnit]);
}

interface ReadyCheckpointInput extends ObservedCheckpoint {
  lifecycle: IntegrationLifecycleSummary;
  candidate?: Extract<CandidateCurrentnessProjection, { status: "current" }>;
  composition: CheckpointReadyComposition;
  checkReading: RequiredChecksObservationResult;
  closure: ReviewClosure | undefined;
  dependencies: IntegrationCheckpointDependencies;
  delivery: boolean;
  hostedRemedy?: SpineRemedy;
}

async function finishReadyCheckpoint(input: ReadyCheckpointInput): Promise<IntegrationCheckpointResult> {
  const observed = { closure: input.closure, hostReview: input.composition.statusSummary.hostReview };
  if (input.delivery || (observed.closure === undefined && observed.hostReview === undefined)) return evaluateReadyCheckpoint(input);
  try {
    return stateReviewFacts(await evaluateReadyCheckpoint(input), { observed });
  } catch (error) {
    return stateReviewFacts(checkpointCompositionFailure(input.base, input.coordinates, error, true), { observed });
  }
}

function checkpointMergeMethodRefusal(
  { base, coordinates, delivery }: ReadyCheckpointInput,
  mergeMethod: MergeMethodResolveResult,
  baseRef?: string,
): IntegrationCheckpointResult {
  return IntegrationCheckpointResultSchema.parse({
    ...base,
    state: "blocked",
    nextAction: "stop",
    reason: "merge-method-blocked",
    detail: boundedCheckpointDetail(
      "detail" in mergeMethod ? mergeMethod.detail : undefined,
      "The configured merge method is not available under current host policy.",
    ),
    coordinates,
    remedy: !delivery && mergeMethod.state === "blocked" ? mergeMethod.remedy
      : checkpointRemedy("merge-method-blocked", base.workUnit, baseRef),
    payload: { mergeMethod },
  });
}

async function evaluateReadyCheckpoint(input: ReadyCheckpointInput): Promise<IntegrationCheckpointResult> {
  const { base, coordinates, candidate, composition, dependencies, delivery, drift } = input;
  const request = base;
  const hostedReview = composition.requirementSummary.requirements
    .find(({ id }) => id === HOSTED_REVIEW_REQUIREMENT_ID);
  // name the outstanding reservation so the operator can discharge the exact hosted look
  if (hostedReview !== undefined && outstanding(hostedReview)) {
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "hosted-reservation-pending",
      detail: hostedReview.detail,
      coordinates,
      remedy: input.hostedRemedy ?? hostedReservationRemedy(request.workUnit, candidate === undefined),
      payload: { requirement: hostedReview },
    });
  }
  assertReadyCheckpointBinding(input);
  const [stackPosition, baseRef] = delivery ? ["top", undefined] as const
    : ["non-delivery", composition.statusSummary.changeRequest.baseRef] as const;
  const mergeMethod = await dependencies.resolveMergeMethod(
    composition.statusSummary.changeRequest.repository,
    stackPosition,
    baseRef,
  );
  if (mergeMethod.state !== "validated"
    || mergeMethod.repository?.toLowerCase() !== composition.statusSummary.changeRequest.repository.toLowerCase()
    || mergeMethod.stackPosition !== stackPosition) {
    return checkpointMergeMethodRefusal(input, mergeMethod, baseRef);
  }
  const verificationTask = !delivery && dependencies.verification !== undefined
    ? requireClosedVerificationTask(await readCheckpointVerificationTask(dependencies.verification, request.workUnit,
      composition.statusSummary.changeRequest.headRef)).task : undefined;
  const mergeGate = !delivery && dependencies.mergeGate !== undefined
    ? await observeHeadMergeGate(dependencies.mergeGate, composition.approvedHead) : undefined;
  const landingReads = await readyLandingReads(input);
  const settlementPlan = CanonicalSettlementPlanSchema.parse(await dependencies.composeSettlementPlan({
    workUnit: request.workUnit,
    baseRevision: drift.baseOid,
    composition,
  }));
  // the host is asked last, so a check still running never hides a stop ARC could already name
  const host = delivery ? undefined : await readCheckpointHostMerge({ composition, checks: input.checkReading, method: mergeMethod.method,
    headContainsBase: drift.behind === 0 }, dependencies.hostMerge);
  const stopped = host === undefined ? undefined : checkpointHostResult(input, host);
  if (stopped !== undefined) return stopped;
  const handleResult = await dependencies.createHandle({
    workUnit: request.workUnit,
    ...composition,
    settlementPlan,
    mergeMethod,
    ...(candidate === undefined && verificationTask !== undefined ? { verificationVersion: verificationTask.version } : {}),
  });
  if (handleResult.status === "recompose-required") return recomposeCheckpoint(input, handleResult);
  return renderReadyCheckpoint(input, { handle: handleResult.handle, mergeMethod, mergeGate, verificationTask, settlementPlan, hostedReview,
    landingReads, checkLine: readyCheckLine(composition, host) });
}

/** the result the host's answer calls for, or nothing where it allows the merge */
function checkpointHostResult(input: ReadyCheckpointInput, { outcome, mergeLock }: CheckpointHostAnswer): IntegrationCheckpointResult | undefined {
  const { base, coordinates, composition } = input;
  switch (outcome.outcome) {
    case "proceed": return undefined;
    // the composition no longer describes the pull request, so this fails as any other stale composition does
    case "target-moved": throw new Error(outcome.detail);
    case "reconcile": return checkpointHostReconcile(input, outcome.detail);
    case "wait":
    case "stop":
    case "retry": {
      const stop = describeCheckpointHostStop({ outcome, mergeLock }, composition, base.workUnit);
      return stop.reason === "composition-unavailable"
        ? checkpointOperationRefusal(base.workUnit, stop.detail, coordinates, stop.remedy)
        : IntegrationCheckpointResultSchema.parse({ ...base, ...stop, state: "blocked", nextAction: "stop", coordinates,
          detail: boundedCheckpointDetail(stop.detail, "The host does not allow this merge now.") });
    }
  }
}

/** the base merge a plan gives where the branch must contain its base, observed as that plan would observe it */
function checkpointHostReconcile({ base, drift, coordinates, observation: observed, candidate }: ReadyCheckpointInput, detail: string):
IntegrationCheckpointResult {
  const { repository, changeRequest, baseRef, base: baseOid, head } = observed.admission;
  const observation: CheckpointMovementObservation = { ...observed,
    admission: { repository, changeRequest, baseRef, base: baseOid, head, state: "base-currentness-required", detail } };
  const plan = { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" } as const;
  const reconcile = { base, drift, coordinates, observation, plan };
  return candidate === undefined ? singletonCheckpointReconcile(reconcile)
    : candidateCheckpointReconcile({ ...reconcile, candidateHead: candidate.recognizedRevision });
}

/** a delivery's check line states ARC's own reading; every other states the host's verdict */
function readyCheckLine({ statusSummary: { requiredChecks: checks } }: CheckpointReadyComposition, host: CheckpointHostAnswer | undefined):
{ clean: boolean; evidence: string } {
  if (host?.outcome.outcome === "proceed") return describeHostCheckLine(host.outcome);
  return { clean: checks === "green" || checks === "not-required",
    evidence: checks === "unreported" ? HEAD_CHECKS_UNREPORTED_NOTE : `Required-check state is ${checks} on the exact approved head.` };
}

/** a design unit's marks and reads at the approved head, which the Candidate and delivery paths do not show */
function readyLandingReads({ candidate, delivery, dependencies, closure }: ReadyCheckpointInput): Promise<LandingReads | null | undefined> {
  return candidate === undefined && !delivery ? dependencies.readLandingReads?.(closure) ?? Promise.resolve(undefined)
    : Promise.resolve(undefined);
}

function assertReadyCheckpointBinding(input: ReadyCheckpointInput): void {
  const { candidate, composition, drift, observation, lifecycle } = input;
  if (
    (candidate === undefined ? composition.approvedBase !== drift.baseOid || composition.candidateTailDiff !== undefined
      || composition.approvedHead !== observation.feasibility.head
      : composition.approvedHead !== candidate.recognizedRevision
        || composition.candidateTailDiff?.throughRevision !== composition.approvedHead)
    || composition.statusSummary.changeRequest.headSha !== composition.approvedHead
    || composition.statusSummary.changeRequest.repository.toLowerCase()
      !== observation.admission.repository.toLowerCase()
    || composition.statusSummary.changeRequest.pullRequest !== observation.admission.changeRequest
    || composition.statusSummary.lifecycle.workUnit !== lifecycle.workUnit
    || composition.requirementSummary.conclusion !== "satisfied"
  ) {
    throw new Error(candidate === undefined ? "ready composition does not bind the exact approved request, base and head"
      : "ready composition does not bind the exact approved request and Candidate head");
  }
}

function recomposeCheckpoint(input: ReadyCheckpointInput,
  handleResult: Extract<Awaited<ReturnType<IntegrationCheckpointDependencies["createHandle"]>>, { status: "recompose-required" }>,
): IntegrationCheckpointResult {
  const { base, coordinates, candidate } = input;
  const request = base;
  if (candidate === undefined) {
    return IntegrationCheckpointResultSchema.parse({ ...base, state: "recompose-required", nextAction: "rerun-checkpoint",
      reason: "publication-readiness-moved", detail: "The publication boundary or review readiness moved before approval.",
      coordinates, remedy: readyCompositionRemedy(base.workUnit, true) });
  }
    return IntegrationCheckpointResultSchema.parse({
      ...base,
      state: "recompose-required",
      nextAction: "rerun-checkpoint",
      reason: "candidate-record-moved",
      detail: "The Candidate record changed before checkpoint persistence completed.",
      coordinates,
      remedy: checkpointRemedy("composition-unavailable", request.workUnit),
      payload: {
        expectedRecordVersion: RecordVersionSchema.parse(handleResult.expectedRecordVersion),
        observedRecordVersion: handleResult.observedRecordVersion === null
          ? null : RecordVersionSchema.parse(handleResult.observedRecordVersion),
      },
    });
}

function renderReadyCheckpoint(input: ReadyCheckpointInput, observations: {
  handle: string; mergeMethod: Extract<MergeMethodResolveResult, { state: "validated" }>;
  mergeGate?: z.infer<typeof HeadMergeGateEvidenceSchema>; verificationTask?: z.infer<typeof VerificationTaskEvidenceSchema>;
  settlementPlan: CanonicalSettlementPlan; hostedReview?: CheckpointRequirement; landingReads?: LandingReads | null;
  checkLine: { clean: boolean; evidence: string };
}): IntegrationCheckpointResult {
  const { base, observation, candidate, composition, closure } = input;
  const { handle: checkpointHandle, mergeMethod, mergeGate, verificationTask, settlementPlan, hostedReview, landingReads, checkLine } = observations;
  const settledDispositions = settlementDispositionIds(settlementPlan);
  const acceptedRisk = standingAcceptedRisk(closure);
  const interlockSurface = composeCheckpointInterlockSurface({
    approvedHead: composition.approvedHead,
    repository: composition.statusSummary.changeRequest.repository,
    pullRequest: composition.statusSummary.changeRequest.pullRequest,
    baseRef: composition.statusSummary.changeRequest.baseRef,
    observedBase: composition.approvedBase ?? observation.admission.base,
    method: mergeMethod.method,
    candidateTailReference: composition.candidateTailDiff?.reference,
    closureEvidence: candidate === undefined ? describeSingletonClosure(closure) : undefined,
    verificationEvidence: candidate === undefined ? describeSingletonVerification(mergeGate, verificationTask) : undefined,
    reviewLanding: acceptedRisk === undefined ? hostedReview?.detail ?? NO_HOSTED_REVIEW_RESERVATION_DETAIL
      : describeAcceptedReviewRisk(acceptedRisk),
    signals: [
      {
        kind: "base-drift",
        label: "Base drift",
        clean: observation.movement === "disjoint"
          && observation.feasibility.state === "clean"
          && (observation.admission.state === "mergeable" || testMergeLagsOnlyTheBase(observation.admission)),
        evidence: `Movement is ${observation.movement}; Git feasibility is ${observation.feasibility.state}; `
          + `host admission is ${observation.admission.state}.`,
      },
      candidate === undefined ? {
        kind: "closure", label: "Review closure", clean: true, evidence: describeSingletonClosure(closure),
      } : {
        kind: "candidate", label: "Candidate", clean: true,
        evidence: `Candidate ${candidate.candidateId} is current and converged at ${composition.approvedHead}.`,
      },
      ...criteriaMarksSignals(landingReads, acceptedRisk),
      {
        kind: "lifecycle",
        label: "Lifecycle",
        clean: true,
        evidence: `Lifecycle is complete at ${composition.statusSummary.lifecycle.state}.`,
      },
      {
        kind: "change-request",
        label: "Change request",
        clean: true,
        evidence: "The change request is open on the exact approved head.",
      },
      {
        kind: "requirements",
        label: "Requirements",
        clean: acceptedRisk === undefined && !composition.requirementSummary.requirements.some(outstanding),
        evidence: [requirementEvidence(composition.requirementSummary),
          mergeGate === undefined ? "" : describeHeadMergeGate(mergeGate)].filter(Boolean).join(" "),
      },
      {
        kind: "required-checks",
        label: "Required checks",
        ...checkLine,
      },
      {
        kind: "merge-method",
        label: "Merge method",
        clean: true,
        evidence: `${mergeMethod.method} is allowed by policy ${mergeMethod.policyFingerprint}.`,
      },
      {
        kind: "settlement",
        label: "Settlement",
        clean: settledDispositions.length === 0,
        evidence: describeSettlementPlan(settlementPlan),
      },
      {
        kind: "checkpoint",
        label: "Checkpoint",
        clean: true,
        evidence: `The approved composition is persisted as ${checkpointHandle}.`,
      },
    ],
  });
  return IntegrationCheckpointResultSchema.parse({
    ...base,
    state: "ready",
    nextAction: "request-approval",
    payload: {
      ...composition,
      checkpointHandle,
      mergeMethod,
      interlockSurface,
      movementObservation: observation,
      closure, mergeGate, verificationTask, ...(landingReads === undefined ? {} : { landingReads }),
    },
  });

}

function describeSingletonClosure(closure: ReviewClosure | undefined): string {
  const risk = standingAcceptedRisk(closure);
  if (risk !== undefined) return describeAcceptedReviewRisk(risk);
  const look = closure?.creditedLook;
  return look !== undefined ? `Review ${look.producerId} carries from ${look.headSha}.`
    : "Closure is satisfied.";
}


function describeSingletonVerification(mergeGate?: z.infer<typeof HeadMergeGateEvidenceSchema>,
  task?: z.infer<typeof VerificationTaskEvidenceSchema>): string {
  return [mergeGate === undefined ? "" : describeHeadMergeGate(mergeGate),
    task === undefined ? "" : `Closed Verification task ${task.id}, version ${task.version}.`].filter(Boolean).join(" ");
}
