/** Registered command-result envelopes for the public review transition protocol. */

import { HostedRequestRefusalSchema } from "./hosted-request-refusal.js";
import { ReviewClosureSchema, ReviewProposalClosureSchema } from "../review-closure-schema.js";
import { ReviewLaneRejectionSchema } from "../lane-read-schema.js";
import { z } from "zod";
import { BaseMergesBetweenFixRoundsSchema } from "./fix-round-measure.js";
import { LaterReviewSourceSchema } from "../policy/review-source-eligibility.js";
import { OrderedReviewInputSchema, ReviewDifferenceInputSchema } from "../../../lib/git/review-read-input.js";
import { NextPassFactsSchema } from "../policy/next-pass-facts-schema.js";
import { ReviewLaunchBasisSchema, ReviewLaunchSizingBindingSchema } from "./review-launch-basis.js";
import { LocalAttestStopEnvelopeSchemas } from "./local-attest-stop-envelope.js";
import { ReviewContinuationSchema } from "./review-continuation.js";
import { ReviewBreakOutShape } from "./run-fields.js";
import { NativeReviewOperationRefSchema } from "./review-operation-reference.js";
import { ReviewCommandModeSchema, ReviewCommandHeaderShape as HeaderShape,
  reviewCommandEnvelopeVariant as envelopeVariant, type ReviewCommandMode } from "./review-command-envelope-base.js";
export { ReviewCommandModeSchema, ReviewCommandDiagnosticSchema } from "./review-command-envelope-base.js";
export type { ReviewCommandMode } from "./review-command-envelope-base.js";

import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";
import { RemedySchema, StoreRefusalSchema } from "../../../lib/store/refusal.js";

import { DeliveryReviewMemberVehicleSchema } from "../../../lib/delivery/review-vehicle.js";
import { FixNotPerformedPayloadSchema } from "./fix-not-performed-envelope.js";
import {
  SpineRemedySchema,
} from "../../integration/spine-refusal.js";
import {
  ReviewPolicyResultRequestSchema,
  ReviewResolveEnvelopeSchema,
} from "../policy/review-policy-driver.js";
import { PrePublicationScopeMismatchSchema } from "./pre-publication-scope-mismatch.js";
import { CandidateApplicabilityDecisionSelectionSchema } from
  "../../../lib/work-unit/candidate-applicability-resolution.js";
import { ReviewCommandErrorCodeSchema, ReviewPrePublicationRefusalCodeSchema } from
  "./review-command-error-codes.js";
import type { ReviewPrePublicationRefusalCode } from "./review-command-error-codes.js";
import { CriteriaResponseProposalSchema, EarlierCodePassSchema, ReviewAdversarialRecordPayloadSchema,
  ReviewAdversarialUnsupportedEnvelopeSchema } from "./adversarial-record-schema.js";
import { ErrandReviewBindingSchema, StandardReviewReductionProjectionSchema } from "./advisory-records.js";
import { NormalizedReviewFindingsSchema } from "./finding-records.js";
import { StandardApprovedDispositionSetSchema, StandardProposedDispositionSetSchema } from "./disposition-records.js";
import { ProvisionalPassAssessmentSchema } from "./provisional-pass-assessment.js";
import { OfferedReviewStopSchema, ResponseStopPreviewSchema, StopUnconfirmedCriteriaSchema } from "./review-stop-command-schema.js";
import { ReviewEarlierFindingSchema, ReviewFixAnswerSchema, ReviewFixQuestionSchema } from "./review-report-inputs.js";
import { ReviewResponseAskSchema } from "./review-response-ask.js";
import { ReviewCopyInDiffSchema } from "./review-primitives.js";
import { ApprovalPolicyBindingSchema } from "../policy/approval-policy-binding.js";
import { FixAuthorizationSchema } from "./fix-authorization-records.js";
import { NormalizedLocalReviewResultSchema } from "./local-review-result.js";
import {
  GitObjectIdSchema,
  ReviewRequestV2Schema,
  ReviewTargetSchema,
} from "./gate-contract-v2-schema.js";
import { LocalReviewerPayloadSchema } from "./local-review-payload.js";
import { LocalReviewCoverageSelectionActionSchema } from "./local-review-coverage.js";
import { HostedTargetSchema } from "../hosted/request.js";
import { RefusedHostedCompletionSchema } from "../hosted/completion.js";

const IdentifierSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u);
const DurableReferenceSchema = z.string().trim().min(1);
const PersistedVersionSchema = z.number().int().nonnegative();

export {
  ReviewCommandErrorCodeSchema,
  ReviewPrePublicationRefusalCodeSchema,
  REVIEW_PRE_PUBLICATION_REFUSAL_CODES,
} from "./review-command-error-codes.js";
export type { ReviewCommandErrorCode, ReviewPrePublicationRefusalCode } from "./review-command-error-codes.js";

export {
  prePublicationCandidateRefusal,
  prePublicationRemedy,
  prePublicationRoutingMismatchRemedy,
  prePublicationTargetRemedy,
  type PrePublicationCandidateContinuation,
  type PrePublicationRoutingMismatch,
} from "./pre-publication-remedy.js";

const TargetPairPayloadSchema = z.strictObject({
  attemptedTarget: ReviewTargetSchema,
  currentTarget: ReviewTargetSchema,
});
const OperationPayloadShape = {
  operationId: IdentifierSchema,
  operationRef: NativeReviewOperationRefSchema.optional(),
  persistedVersion: PersistedVersionSchema,
};
const CurrentOperationPayloadShape = {
  ...OperationPayloadShape,
  currentTarget: ReviewTargetSchema,
};
const ReviewChunkingBasePayload = {
  target: ReviewTargetSchema,
  launchBasis: ReviewLaunchBasisSchema.optional(),
  sizedAt: ReviewLaunchSizingBindingSchema.optional(),
  selectedScope: z.enum(["whole-target", "chunked"]).optional(),
  reviewDifference: ReviewDifferenceInputSchema.optional(),
};
const ReviewChunkingMeasuredPayload = {
  ...ReviewChunkingBasePayload,
  coveragePaths: z.array(z.string().min(1)).optional(),
  metrics: z.strictObject({
    lines: z.number().int().nonnegative(),
    files: z.number().int().nonnegative(),
  }),
  thresholds: z.strictObject({
    lines: z.number().int().nonnegative(),
    files: z.number().int().nonnegative(),
  }),
};

function trippedReviewChunkingDimensions(payload: {
  metrics: { lines: number; files: number };
  thresholds: { lines: number; files: number };
}): Array<"lines" | "files"> {
  const tripped: Array<"lines" | "files"> = [];
  if (payload.thresholds.lines > 0 && payload.metrics.lines >= payload.thresholds.lines) {
    tripped.push("lines");
  }
  if (payload.thresholds.files > 0 && payload.metrics.files >= payload.thresholds.files) {
    tripped.push("files");
  }
  return tripped;
}

const ReviewChunkingBelowThresholdPayloadSchema = z.strictObject(
  ReviewChunkingMeasuredPayload,
).superRefine((payload, context) => {
  if (payload.thresholds.lines === 0 && payload.thresholds.files === 0) {
    context.addIssue({
      code: "custom",
      message: "disabled review chunking cannot produce a below-threshold result",
      path: ["thresholds"],
    });
  }
  if (trippedReviewChunkingDimensions(payload).length > 0) {
    context.addIssue({
      code: "custom",
      message: "below-threshold metrics must not trip an enabled dimension",
      path: ["metrics"],
    });
  }
});

const ReviewChunkingTrippedPayloadShape = {
  ...ReviewChunkingMeasuredPayload,
  tripped: z.array(z.enum(["lines", "files"])).min(1),
};

function refineReviewChunkingTrippedPayload(
  payload: z.infer<z.ZodObject<typeof ReviewChunkingTrippedPayloadShape>>,
  context: z.RefinementCtx,
): void {
  const expected = trippedReviewChunkingDimensions(payload);
  const exact = payload.tripped.length === expected.length
    && payload.tripped.every((dimension, index) => dimension === expected[index]);
  if (!exact) {
    context.addIssue({
      code: "custom",
      message: "tripped dimensions must exactly match every enabled metric at or above its threshold",
      path: ["tripped"],
    });
  }
}

const ReviewChunkingSilentTrippedPayloadSchema = z.strictObject(
  ReviewChunkingTrippedPayloadShape,
).superRefine(refineReviewChunkingTrippedPayload);

const ReviewChunkingConsiderPayloadSchema = z.strictObject({
  ...ReviewChunkingTrippedPayloadShape,
  remedy: z.literal("review-chunks"),
  recommendedActionText: z.string().trim().min(1),
}).superRefine(refineReviewChunkingTrippedPayload);

const ReviewChunkingDeliveryBoundPayloadSchema = z.strictObject({
  ...ReviewChunkingTrippedPayloadShape,
  planId: IdentifierSchema,
  remedy: z.literal("continue-bound-delivery"),
  recommendedActionText: z.string().trim().min(1),
}).superRefine(refineReviewChunkingTrippedPayload);

export const ReviewChunkingResolveEnvelopeSchema = z.union([
  envelopeVariant(
    "review-chunking-resolve",
    "disabled",
    "none",
    z.strictObject(ReviewChunkingBasePayload),
  ),
  envelopeVariant(
    "review-chunking-resolve",
    "below-threshold",
    "continue-review",
    ReviewChunkingBelowThresholdPayloadSchema,
  ),
  envelopeVariant(
    "review-chunking-resolve",
    "consider-chunks",
    "select-review-scope",
    ReviewChunkingConsiderPayloadSchema,
  ),
  envelopeVariant(
    "review-chunking-resolve",
    "scope-selected",
    "continue-review",
    ReviewChunkingSilentTrippedPayloadSchema,
  ),
  envelopeVariant(
    "review-chunking-resolve",
    "evidence-unavailable",
    "continue-review",
    ReviewChunkingSilentTrippedPayloadSchema,
  ),
  envelopeVariant(
    "review-chunking-resolve",
    "delivery-bound",
    "continue-review",
    ReviewChunkingDeliveryBoundPayloadSchema,
  ),
]);

export const LocalPrepareEnvelopeSchema = z.union([
  envelopeVariant("review-local-prepare", "exempt", "none", z.strictObject({})),
  envelopeVariant(
    "review-local-prepare",
    "coverage-required",
    "select-coverage",
    z.strictObject({ coverageSelectionAction: LocalReviewCoverageSelectionActionSchema, nextPassFacts: NextPassFactsSchema.optional() }),
  ),
  envelopeVariant(
    "review-local-prepare",
    "review-complete",
    "reduce",
    z.strictObject({
      ...OperationPayloadShape,
      target: ReviewTargetSchema,
      readInput: OrderedReviewInputSchema.optional(),
    }),
  ),
  envelopeVariant(
    "review-local-prepare",
    "ready",
    "launch-review",
    z.strictObject({
      ...OperationPayloadShape,
      target: ReviewTargetSchema,
      request: ReviewRequestV2Schema,
      reviewerPayload: LocalReviewerPayloadSchema,
      sourceRef: DurableReferenceSchema,
      sourceDigest: CanonicalDigestSchema,
      baseMergesBetweenFixRounds: BaseMergesBetweenFixRoundsSchema.optional(),
    }),
  ),
  envelopeVariant("review-local-prepare", "unavailable", "operator-repair", z.strictObject({ laterRead: LaterReviewSourceSchema.optional() }))
    .safeExtend(ReviewBreakOutShape),
  envelopeVariant(
    "review-local-prepare",
    "stale-target",
    "prepare-current-target",
    TargetPairPayloadSchema,
  ),
]);

/** what a local result's evaluator read that the Owner should weigh, null when nothing; a local reduction always carries it */
const DisclosureLineSchema = z.string().min(1).nullable();

const NotAttestableResultSchema = NormalizedLocalReviewResultSchema.refine(
  (result) => result.status !== "complete" || result.result === null,
  { message: "complete results with a verdict are attestable" },
);
export const LocalAttestEnvelopeSchema = z.union([
  envelopeVariant(
    "review-local-attest",
    "attested-current",
    "reduce",
    z.strictObject({
      ...OperationPayloadShape,
      target: ReviewTargetSchema,
      sourceRef: DurableReferenceSchema.optional(),
      receiptRef: DurableReferenceSchema,
      receiptRecorded: z.literal(true),
      disclosureLine: DisclosureLineSchema,
    }).refine(payload => payload.sourceRef !== undefined || payload.operationRef !== undefined,
      { path: ["sourceRef"], message: "omitting the source record requires a native operation reference" }),
  ),
  envelopeVariant(
    "review-local-attest",
    "stale-target",
    "prepare-current-target",
    z.union([
      z.strictObject({
        ...OperationPayloadShape,
        receiptRecorded: z.literal(false),
        attemptedTarget: ReviewTargetSchema,
        currentTarget: ReviewTargetSchema,
      }),
      z.strictObject({
        ...OperationPayloadShape,
        receiptRecorded: z.literal(true),
        receiptRef: DurableReferenceSchema,
        attemptedTarget: ReviewTargetSchema,
        currentTarget: ReviewTargetSchema,
      }),
    ]),
  ),
  envelopeVariant(
    "review-local-attest",
    "expired",
    "rerun-review",
    z.strictObject(OperationPayloadShape),
  ),
  envelopeVariant(
    "review-local-attest",
    "terminal-operation",
    "rerun-review",
    z.strictObject(OperationPayloadShape),
  ),
  envelopeVariant(
    "review-local-attest",
    "not-attestable",
    "rerun-review",
    z.strictObject({
      ...OperationPayloadShape,
      result: NotAttestableResultSchema,
    }),
  ),
  ...LocalAttestStopEnvelopeSchemas,
]);

const HostedSettlementPlanSchema = z.strictObject({
  actorIdentity: IdentifierSchema,
  beforeFixFindingIds: z.array(IdentifierSchema),
  afterFixFindingIds: z.array(IdentifierSchema),
});
const DispositionSupersessionResultSchema = z.strictObject({
  status: z.enum(["published", "replayed"]),
  predecessorDispositionSetId: CanonicalDigestSchema,
  successorDispositionSetId: CanonicalDigestSchema,
  carriedFindingIds: z.array(IdentifierSchema),
  reopenedFindingIds: z.array(IdentifierSchema),
});
const DispositionSupersessionRefusalPayloadSchema = z.strictObject({
  operationId: IdentifierSchema,
  predecessorDispositionSetId: CanonicalDigestSchema,
  reason: z.enum([
    "head-moved",
    "unexpected-dirty-paths",
    "predecessor-unavailable",
    "predecessor-not-current",
    "fix-consumed",
    "dirty-paths-without-fix-authorization",
    "successor-conflict",
    "hosted-settlement-conflict",
  ]),
  detail: z.string().trim().min(1),
  attemptedTarget: ReviewTargetSchema.optional(),
  currentHeadSha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u).optional(),
  unexpectedPaths: z.array(z.string().trim().min(1)).optional(),
  currentDispositionSetId: CanonicalDigestSchema.optional(),
});

const DispositionPayloadSchema = z.strictObject({
  operationId: IdentifierSchema,
  dispositionRecordRef: DurableReferenceSchema,
  dispositionReportText: z.string().trim().min(1),
  dispositions: StandardApprovedDispositionSetSchema.optional(),
  criteriaRecord: ReviewAdversarialRecordPayloadSchema.optional(),
  stopOffer: OfferedReviewStopSchema.optional(),
  criteriaFixFindingIds: z.array(z.string().min(1)).min(1).optional(),
  postPublicationFixAnswers: z.array(ReviewFixAnswerSchema).min(1).optional(),
  /**
   * The request the response evaluated, at the reviewed head; after a fix advances the head, re-enter at the new head.
   */
  policyRequest: ReviewPolicyResultRequestSchema.optional(),
  policy: ReviewResolveEnvelopeSchema.optional(),
  conditionalPassAuthorizationId: CanonicalDigestSchema.optional(),
  supersession: DispositionSupersessionResultSchema.optional(),
  hostedSettlementPlan: HostedSettlementPlanSchema.optional(),
  /** the fix round's one reference, which every later step in the round takes in place of this payload */
  fixRound: z.string().min(1).optional(),
  /** the approved fix's commit message in the project's commit format */
  commitMessage: z.string().min(1).optional(),
  /** the committed head that holds the verified fix */
  fixHeadSha: GitObjectIdSchema.optional(),
});
const DeliveryMemberResponsePayloadSchema = z.strictObject({
  ...DispositionPayloadSchema.shape,
  fixAuthorizationId: CanonicalDigestSchema,
  currentTarget: ReviewTargetSchema,
  hostedFixTarget: HostedTargetSchema,
});
const DeliveryCorrectionActionSchema = z.strictObject({
  argv: z.tuple([
    z.literal("arc"), z.literal("delivery"), z.literal("review-fix"), z.literal("continue"),
    z.literal("-"),
  ]),
  input: z.strictObject({
    repository: z.string().trim().min(1),
    remote: z.string().trim().min(1),
  }),
});
const ConditionalAuthorityWithdrawalPayloadSchema = z.strictObject({
  operationId: IdentifierSchema,
  authorizationId: CanonicalDigestSchema,
  dispositionSetId: CanonicalDigestSchema,
  replayed: z.boolean(),
});
const ConditionalAuthorityWithdrawalRefusalPayloadSchema = z.strictObject({
  operationId: IdentifierSchema,
  authorizationId: CanonicalDigestSchema,
  dispositionSetId: CanonicalDigestSchema,
  reason: z.enum(["consumed", "superseded", "stale-current-set", "foreign-authority"]),
  detail: z.string().trim().min(1),
});
const RespondEnvelopeVariants = z.union([
  envelopeVariant(
    "review-respond",
    "awaiting-approval",
    "obtain-approval",
    z.strictObject({
      operationId: IdentifierSchema,
      proposal: StandardProposedDispositionSetSchema,
      ask: ReviewResponseAskSchema.optional(),
      criteria: CriteriaResponseProposalSchema.optional(),
      earlierCodePasses: z.array(EarlierCodePassSchema).min(1).optional(),
      earlierFindings: z.array(ReviewEarlierFindingSchema).min(1).optional(),
      /** the lane's findings an earlier look's approved response rejected, as the lane read projects them */
      earlierRejections: z.array(ReviewLaneRejectionSchema).min(1).optional(),
      closure: ReviewProposalClosureSchema.optional(),
      stopOffer: OfferedReviewStopSchema.optional(),
      stopPreview: ResponseStopPreviewSchema.optional(),
      stopUnconfirmedCriteria: StopUnconfirmedCriteriaSchema.optional(),
      stopUnavailable: z.strictObject({ condition: z.string().min(1), remedy: RemedySchema }).optional(),
      postPublicationFixQuestions: z.array(ReviewFixQuestionSchema).min(1).optional(),
      reviewCopyInDiff: ReviewCopyInDiffSchema.optional(),
      refusedHostedCompletion: RefusedHostedCompletionSchema.optional(),
      supersession: z.strictObject({
        predecessorDispositionSetId: CanonicalDigestSchema,
        expectedFixPaths: z.array(z.string().trim().min(1)),
      }).optional(),
      showReportWhole: z.string().trim().min(1),
      dispositionReportText: z.string().trim().min(1),
      dispositionEvidenceText: z.string().trim().min(1),
      provisionalPassAssessment: ProvisionalPassAssessmentSchema,
      approvalPolicyBinding: ApprovalPolicyBindingSchema,
    }),
  ),
  envelopeVariant(
    "review-respond",
    "ready-to-fix",
    "apply-fix",
    z.strictObject({
      ...DispositionPayloadSchema.shape,
      fixAuthorization: FixAuthorizationSchema,
      reentryCommand: z.literal("respond-verified-fix"),
    }),
  ),
  envelopeVariant(
    "review-respond",
    "delivery-correction-required",
    "continue-delivery-correction",
    z.strictObject({
      ...DispositionPayloadSchema.shape,
      fixAuthorization: FixAuthorizationSchema,
      deliveryMember: DeliveryReviewMemberVehicleSchema,
      correctionAction: DeliveryCorrectionActionSchema,
    }),
  ),
  envelopeVariant(
    "review-respond",
    "ready-to-settle",
    "settle-hosted",
    z.strictObject({
      ...DispositionPayloadSchema.shape,
      hostedSettlementPlan: HostedSettlementPlanSchema,
    }),
  ),
  envelopeVariant(
    "review-respond",
    "supersession-refused",
    "stop",
    DispositionSupersessionRefusalPayloadSchema,
  ),
  envelopeVariant(
    "review-respond",
    "conditional-authority-withdrawn",
    "stop",
    ConditionalAuthorityWithdrawalPayloadSchema,
  ),
  envelopeVariant(
    "review-respond",
    "conditional-authority-withdrawal-refused",
    "stop",
    ConditionalAuthorityWithdrawalRefusalPayloadSchema,
  ),
  envelopeVariant("review-respond", "settled", "reduce", DispositionPayloadSchema),
  envelopeVariant("review-respond", "already-settled", "reduce", DispositionPayloadSchema),
  // A settled hosted response has no operation to reduce; its lane continues through policy or status.
  envelopeVariant("review-respond", "settled", "continue-review", DispositionPayloadSchema),
  envelopeVariant("review-respond", "already-settled", "continue-review", DispositionPayloadSchema),
  envelopeVariant("review-respond", "fix-not-performed", "complete-verified-fix", FixNotPerformedPayloadSchema),
  envelopeVariant(
    "review-respond",
    "stale-target",
    "stop",
    z.strictObject({
      operationId: IdentifierSchema,
      ...TargetPairPayloadSchema.shape,
      errand: ErrandReviewBindingSchema,
      detail: z.string().min(1),
    }),
  ),
  envelopeVariant(
    "review-respond",
    "stale-target",
    "prepare-current-target",
    z.strictObject({
      operationId: IdentifierSchema,
      ...TargetPairPayloadSchema.shape,
    }),
  ),
  envelopeVariant(
    "review-respond",
    "candidate-advanced",
    "continue-review",
    z.strictObject({
      operationId: IdentifierSchema,
      candidateId: CanonicalDigestSchema,
      responseId: CanonicalDigestSchema,
      recordPath: DurableReferenceSchema.optional(),
      implementationChanged: z.boolean(),
      dispositionReportText: z.string().trim().min(1),
      policyRequest: ReviewPolicyResultRequestSchema,
      conditionalPassAuthorizationId: CanonicalDigestSchema.optional(),
    }),
  ),
  envelopeVariant(
    "review-respond",
    "candidate-current",
    "continue-review",
    z.strictObject({
      operationId: IdentifierSchema,
      candidateId: CanonicalDigestSchema,
      recordPath: DurableReferenceSchema.optional(),
      implementationChanged: z.boolean(),
      dispositionReportText: z.string().trim().min(1),
      policyRequest: ReviewPolicyResultRequestSchema,
      conditionalPassAuthorizationId: CanonicalDigestSchema.optional(),
    }),
  ),
  recordedFixVariant("singleton-advanced"), recordedFixVariant("singleton-current"),
  recordedFixVariant("errand-advanced"), recordedFixVariant("errand-current"),
  envelopeVariant(
    "review-respond",
    "delivery-member-advanced",
    "continue-review",
    DeliveryMemberResponsePayloadSchema,
  ),
  envelopeVariant(
    "review-respond",
    "delivery-member-current",
    "continue-review",
    DeliveryMemberResponsePayloadSchema,
  ),
  // Settlement-replay invalidations. The replay runs unattended behind the merge verb, where an
  // exception is only legible as an operation failure, so each refusal carries its own state.
  envelopeVariant(
    "review-respond",
    "actor-mismatch",
    "respond-again",
    z.strictObject({
      operationId: IdentifierSchema,
      actor: z.enum(["approver", "proposer"]),
    }),
  ),
  envelopeVariant(
    "review-respond",
    "missing-record",
    "respond-again",
    z.strictObject({ operationId: IdentifierSchema }),
  ),
]);
export type RespondEnvelope = z.infer<typeof RespondEnvelopeVariants>;
/** a head-bound vehicle's recorded fix, whose next look can name what follows its continuation or stands in for it */
function recordedFixVariant<State extends "singleton-advanced" | "singleton-current" | "errand-advanced" | "errand-current">(state: State) {
  return envelopeVariant("review-respond", state, "continue-review",
    DispositionPayloadSchema.extend({ fixAuthorizationId: CanonicalDigestSchema })).extend({ retry: ReviewContinuationSchema.optional()
    .describe("The step to run once the continuation's own is done, or in its place where the Owner declines that one"),
    ...ReviewBreakOutShape });
}

export const RespondEnvelopeSchema: z.ZodType<RespondEnvelope> = RespondEnvelopeVariants;

const ReductionBasePayload = {
  ...CurrentOperationPayloadShape,
};
const ReductionResponseSourceSchema = z.strictObject({
  kind: z.literal("attested-local"),
  receiptRef: DurableReferenceSchema,
});
export const ReduceEnvelopeSchema = z.union([
  envelopeVariant(
    "review-reduce",
    "findings",
    "respond",
    z.strictObject({
      ...ReductionBasePayload,
      projection: StandardReviewReductionProjectionSchema,
      responseSource: ReductionResponseSourceSchema,
      disclosureLine: DisclosureLineSchema.optional(),
    }),
  ),
  envelopeVariant(
    "review-reduce",
    "settled",
    "none",
    z.strictObject({
      ...ReductionBasePayload,
      projection: StandardReviewReductionProjectionSchema,
      disclosureLine: DisclosureLineSchema.optional(),
    }),
  ),
  envelopeVariant(
    "review-reduce",
    "advisory-complete",
    "none",
    z.strictObject({
      ...ReductionBasePayload,
      projection: StandardReviewReductionProjectionSchema,
      disclosureLine: DisclosureLineSchema.optional(),
    }),
  ),
  envelopeVariant(
    "review-reduce",
    "retryable",
    "retry",
    z.strictObject({
      ...ReductionBasePayload,
      retryCommand: z.literal("local-attest"),
      requestRef: DurableReferenceSchema,
    }),
  ),
  envelopeVariant(
    "review-reduce",
    "stale-target",
    "prepare-current-target",
    z.strictObject({
      ...OperationPayloadShape,
      ...TargetPairPayloadSchema.shape,
    }),
  ),
]);
export type ReviewReduceEnvelope = z.infer<typeof ReduceEnvelopeSchema>;

const ResumeBasePayload = {
  ...CurrentOperationPayloadShape,
};
export const LocalResumeResponsePlanSchema = z.strictObject({
  schemaVersion: z.literal(1),
  target: ReviewTargetSchema,
  source: z.strictObject({
    kind: z.literal("attested-local"),
    receiptRef: DurableReferenceSchema,
  }),
  findings: NormalizedReviewFindingsSchema.refine((findings) => findings.length > 0),
});
export const LocalResumeEnvelopeSchema = z.union([
  envelopeVariant(
    "review-local-resume",
    "suspended",
    "wait",
    z.strictObject(ResumeBasePayload),
  ),
  envelopeVariant(
    "review-local-resume",
    "review-complete",
    "reduce",
    z.strictObject({ ...ResumeBasePayload, receiptRef: DurableReferenceSchema, disclosureLine: DisclosureLineSchema }),
  ),
  envelopeVariant(
    "review-local-resume",
    "respond-to-findings",
    "respond",
    z.strictObject({
      ...ResumeBasePayload,
      receiptRef: DurableReferenceSchema,
      responsePlan: LocalResumeResponsePlanSchema,
      disclosureLine: DisclosureLineSchema,
    }),
  ),
  envelopeVariant(
    "review-local-resume",
    "stale-target",
    "prepare-current-target",
    z.strictObject({
      ...OperationPayloadShape,
      ...TargetPairPayloadSchema.shape,
    }),
  ),
  envelopeVariant(
    "review-local-resume",
    "expired",
    "rerun-review",
    z.strictObject(ResumeBasePayload),
  ),
  envelopeVariant(
    "review-local-resume",
    "terminal-operation",
    "rerun-review",
    z.strictObject(ResumeBasePayload),
  ),
]);

export const ReviewCommandErrorEnvelopeSchema = z.union([
  HostedRequestRefusalSchema,
  ReviewAdversarialUnsupportedEnvelopeSchema,
  ...ReviewCommandModeSchema.options
    .filter((mode) => mode !== "review-pre-publication")
    .flatMap((mode) => ReviewCommandErrorCodeSchema.options
      .filter((code) => code !== "project-identity-unavailable" && code !== "store-refused")
      .map((code) => errorVariant(mode, code))),
  ...ReviewCommandModeSchema.options
    .filter((mode) => mode !== "review-pre-publication")
    .map((mode) => remedialErrorVariant(mode, "project-identity-unavailable")),
  // An off-branch store's refusal keeps its code, class, and remedy whole beside the command's corrective route.
  ...ReviewCommandModeSchema.options
    .map((mode) => remedialErrorVariant(mode, "store-refused").extend({ refusal: StoreRefusalSchema })),
  // The pre-publication verb is the review spine's middle verb, so its refusals carry the same
  // corrective guidance the checkpoint and merge verbs do.
  ...ReviewPrePublicationRefusalCodeSchema.options
    .filter((code) => code !== "scope-judgment-required" && code !== "store-refused"
      && code !== "candidate-unexplained-delta" && code !== "review-closure-open")
    .map((code) => remedialErrorVariant("review-pre-publication", code)),
  remedialErrorVariant("review-pre-publication", "scope-judgment-required")
    .extend({ scopeMismatch: PrePublicationScopeMismatchSchema }),
  // an open closure's remedy can ask the caller for input, and keeps its re-entry and a criteria finding's response beside it
  remedialErrorVariant("review-pre-publication", "review-closure-open")
    .extend({ remedy: ReviewContinuationSchema, closure: ReviewClosureSchema, retry: ReviewContinuationSchema.optional(),
      findingsRemedy: ReviewContinuationSchema.optional() }),
  // A bounded decision carries its exact resolution selector; other unrecognized Candidates carry none.
  remedialErrorVariant("review-pre-publication", "candidate-unexplained-delta")
    .extend({ applicability: CandidateApplicabilityDecisionSelectionSchema.optional() }),
  // A native work-item selection refusal carries its repair on every command; respond, resolve, local prepare, hosted
  // request also carry corrective continuations for uncommitted fixes, moved heads, and unavailable producers.
  ...ReviewCommandModeSchema.options
    .filter((mode) => mode !== "review-pre-publication")
    .flatMap((mode) => (["invalid-input", "corrupt-state"] as const).map((code) => remedialErrorVariant(mode, code))),
  // a hosted request whose launch needs its criteria marked again names the sizing and marks it adds
  errorVariant("review-hosted-request", "invalid-input").extend({ remedy: ReviewContinuationSchema }),
]);

function errorVariant<Mode extends ReviewCommandMode, Code extends ReviewPrePublicationRefusalCode>(
  mode: Mode,
  code: Code,
) {
  return z.strictObject({
    ...HeaderShape,
    mode: z.literal(mode),
    error: z.strictObject({
      code: z.literal(code),
      message: z.string().trim().min(1),
    }),
    ...ReviewBreakOutShape,
  });
}

function remedialErrorVariant<Mode extends ReviewCommandMode, Code extends ReviewPrePublicationRefusalCode>(
  mode: Mode,
  code: Code,
) {
  return errorVariant(mode, code).extend({ remedy: SpineRemedySchema });
}
