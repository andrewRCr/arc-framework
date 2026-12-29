/** typed requests and results for an Owner's accepted review stop */
import { z } from "zod";
import { AcceptedReviewRiskSchema, AcceptedStopAnswerSchema, AcceptedStopDisclosureSchema, AcceptedStopOfferSchema, AcceptedStopTermsSchema } from
  "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { AcceptedStopDecisionSchema } from "../../../lib/store/kinds/review/decision/schema.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../lib/store/identity.js";
import { ReviewLaunchCriterionIdentitySchema } from "../../../lib/store/kinds/review/launch/criteria.js";
import { ReviewFixRoundReferenceSchema } from "./review-fix-round.js";

const offerReference = z.string().min(1).describe("The offerReference the offered stop printed, unchanged.");

export const ReviewStopRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ schemaVersion: z.literal(1), action: z.literal("offer"), terms: AcceptedStopTermsSchema.optional() }),
  z.strictObject({ schemaVersion: z.literal(1), action: z.literal("accept"), offerReference,
    judgment: AcceptedStopAnswerSchema.extend({ mode: z.literal("owner-accepted") }),
    fixRound: ReviewFixRoundReferenceSchema.optional()
      .describe("The fix round whose answers the stop records, where no launch follows its fixes.") }),
]);
export type ReviewStopRequest = z.infer<typeof ReviewStopRequestSchema>;

const header = { schemaVersion: z.literal(1), mode: z.literal("review-stop"), diagnostics: z.tuple([]) };
export const OfferedReviewStopSchema = z.strictObject({ ...header, state: z.literal("offered"),
  nextAction: z.literal("obtain-owner-acceptance"), disclosure: AcceptedStopDisclosureSchema,
  payload: z.strictObject({ offer: AcceptedStopOfferSchema, offerReference }) });
export type OfferedReviewStop = z.infer<typeof OfferedReviewStopSchema>;
export const ReviewStopEnvelopeSchema = z.discriminatedUnion("state", [
  OfferedReviewStopSchema,
  z.strictObject({ ...header, state: z.literal("owner-accepted"), nextAction: z.literal("none"),
    payload: z.strictObject({ reference: RecordReferenceSchema, version: RecordVersionSchema, decision: AcceptedStopDecisionSchema,
      startingPoint: AcceptedStopOfferSchema.shape.pair, acceptedRisk: AcceptedReviewRiskSchema }) }),
]);
export type ReviewStopEnvelope = z.infer<typeof ReviewStopEnvelopeSchema>;

const ResponseStopDisclosureSchema = AcceptedStopDisclosureSchema.extend({
  fixTerms: z.string().min(1).optional(),
});
export const ResponseOfferedReviewStopSchema = OfferedReviewStopSchema.extend({ disclosure: ResponseStopDisclosureSchema });
export type ResponseOfferedReviewStop = z.infer<typeof ResponseOfferedReviewStopSchema>;

export const ResponseStopPreviewSchema = z.strictObject({
  offer: AcceptedStopOfferSchema,
  criteriaFixFindingIds: z.array(z.string().min(1)).min(1),
  disclosure: ResponseStopDisclosureSchema.optional(),
});
export type ResponseStopPreview = z.infer<typeof ResponseStopPreviewSchema>;
export const StopUnconfirmedCriteriaSchema = z.array(ReviewLaunchCriterionIdentitySchema).min(1);
