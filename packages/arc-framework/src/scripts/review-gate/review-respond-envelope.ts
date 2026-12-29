/** publish the findings and separation outcomes under the same command contract */
import { z } from "zod";
import { LocalAttestStopEnvelopeSchemas } from "./core/local-attest-stop-envelope.js";
import { LocalAttestEnvelopeSchema, RespondEnvelopeSchema } from "./core/review-command-envelope.js";
import { reviewCommandEnvelopeVariant } from "./core/review-command-envelope-base.js";
import { ReviewWriteUpsPayloadSchema } from "./core/review-report-command-schema.js";
import { ReviewAskIdentityShape } from "./core/review-response-ask.js";
import { LocalPrepareRequestSchema } from "./runtime/local-prepare-request.js";

import { CriteriaResponseProposalSchema, EarlierCodePassSchema, ReviewAdversarialRecordPayloadSchema } from "./core/adversarial-record-schema.js";
import { ReviewResponseAskSchema } from "./core/review-response-ask.js";
import { OfferedReviewStopSchema, ResponseOfferedReviewStopSchema, ResponseStopPreviewSchema, StopUnconfirmedCriteriaSchema } from "./core/review-stop-command-schema.js";
import { ReviewFixAnswerSchema, ReviewFixQuestionSchema } from "./core/review-report-inputs.js";
import { ReviewPassBudgetSchema } from "./core/review-pass.js";
import { ReviewResponseLaneOfferSchema } from "./core/provisional-pass-assessment.js";
import { LaterReviewSourceSchema } from "./policy/review-source-eligibility.js";
import { ReviewProposalClosureSchema } from "./review-closure-schema.js";
import { RemedySchema } from "../../lib/store/refusal.js";
import { RefusedHostedCompletionSchema } from "./hosted/completion.js";

const AskSchema = z.strictObject(ReviewAskIdentityShape);
export const RespondSeparationEnvelopeSchema = z.union([
  reviewCommandEnvelopeVariant("review-respond", "separation-failure", "accept-or-rerun", z.strictObject({
    ask: AskSchema, stop: LocalAttestStopEnvelopeSchemas[2],
    showReportWhole: z.string().min(1), dispositionReportText: z.string().min(1),
  })),
  reviewCommandEnvelopeVariant("review-respond", "local-result-accepted", "reduce", z.strictObject({
    ask: AskSchema, attestation: LocalAttestEnvelopeSchema,
  })),
  reviewCommandEnvelopeVariant("review-respond", "rerun-local-review", "prepare-local-review", z.strictObject({
    ask: AskSchema, operationId: z.string().min(1), prepareInput: LocalPrepareRequestSchema,
  })),
]);
const CriteriaReleaseSchema = z.strictObject({
  ask: ReviewResponseAskSchema,
  criteriaRecord: ReviewAdversarialRecordPayloadSchema,
  criteriaFixFindingIds: z.array(z.string().min(1)).min(1).optional(),
  stopOffer: OfferedReviewStopSchema.optional(),
  postPublicationFixAnswers: z.array(ReviewFixAnswerSchema).min(1).optional(),
  /** the fix round's one reference, which the bounded criteria read's launch takes */
  fixRound: z.string().min(1).optional(),
  /** the approved fixes' commit message in the project's commit format */
  commitMessage: z.string().min(1).optional(),
});
export const RespondCriteriaEnvelopeSchema = z.union([
  reviewCommandEnvelopeVariant("review-respond", "awaiting-approval", "obtain-approval", z.strictObject({
    ask: ReviewResponseAskSchema,
    criteria: CriteriaResponseProposalSchema,
    codeRead: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("clean"), producerId: z.string().min(1) }),
      z.strictObject({ kind: z.literal("owed"), sources: z.array(z.string().min(1)).min(1) }),
      z.strictObject({ kind: z.literal("skipped") }),
    ]),
    criteriaFixRead: z.strictObject({ criteria: z.literal("bounded"), code: LaterReviewSourceSchema.nullable() }).optional(),
    passBudget: ReviewPassBudgetSchema,
    laneOffer: ReviewResponseLaneOfferSchema.optional(),
    closure: ReviewProposalClosureSchema.optional(),
    earlierCodePasses: z.array(EarlierCodePassSchema).min(1).optional(),
    refusedHostedCompletion: RefusedHostedCompletionSchema.optional(),
    stopOffer: ResponseOfferedReviewStopSchema.optional(),
    stopPreview: ResponseStopPreviewSchema.optional(),
    stopUnconfirmedCriteria: StopUnconfirmedCriteriaSchema.optional(),
    stopUnavailable: z.strictObject({ condition: z.string().min(1), remedy: RemedySchema }).optional(),
    postPublicationFixQuestions: z.array(ReviewFixQuestionSchema).min(1).optional(),
    showReportWhole: z.string().min(1),
    dispositionReportText: z.string().min(1),
    dispositionEvidenceText: z.string().min(1),
  })),
  reviewCommandEnvelopeVariant("review-respond", "ready-to-fix", "apply-fix",
    CriteriaReleaseSchema.required({ criteriaFixFindingIds: true }).extend({ codeSource: z.literal("delegated-agent").optional() })),
  reviewCommandEnvelopeVariant("review-respond", "settled", "none", CriteriaReleaseSchema.omit({ criteriaFixFindingIds: true })),
]);
export type RespondCriteriaEnvelope = z.infer<typeof RespondCriteriaEnvelopeSchema>;
/** the write-ups a proposal's request named, with no ask to answer */
export const RespondWriteUpsEnvelopeSchema = reviewCommandEnvelopeVariant("review-respond", "write-ups-rendered", "none", ReviewWriteUpsPayloadSchema);
export type RespondWriteUpsEnvelope = z.infer<typeof RespondWriteUpsEnvelopeSchema>;

export const ReviewRespondCommandEnvelopeSchema = z.union([
  RespondEnvelopeSchema, RespondSeparationEnvelopeSchema, RespondCriteriaEnvelopeSchema, RespondWriteUpsEnvelopeSchema,
]);
