/** JSON command envelopes for binding an exact review launch */
import { z } from "zod";
import { BaseMergesBetweenFixRoundsSchema } from "./fix-round-measure.js";
import { ReviewLaunchSizingBindingSchema } from "./review-launch-basis.js";
import { reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../lib/store/identity.js";
import { CriteriaFixSelectionSchema, CriteriaPassNumberSchema, ReviewLaunchCriteriaMarkingSchema, ReviewLaunchPostPublicationFixesSchema, ReviewLaunchSchema } from "../../../lib/store/kinds/review/launch/schema.js";
import { ReviewCanonicalDigestSchema } from "./gate-contract-v2-schema.js";
import { StandardReviewSourceIdSchema } from "../policy/review-source-id.js";
import { ReviewLaunchCriterionIdentitySchema, ReviewLaunchMarkSchema } from "../../../lib/store/kinds/review/launch/criteria.js";
import { ReviewLaunchDesignSchema } from "./review-launch-design.js";
import { ReviewFixRoundReferenceSchema } from "./review-fix-round.js";
import { ReviewContinuationSchema } from "./review-continuation.js";

export const ReviewLaunchRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  sizedAt: ReviewLaunchSizingBindingSchema.optional().describe("The sizedAt binding from the sizing run before the criteria walk."),
  scope: z.enum(["whole-target", "chunked"]).optional(),
  purpose: z.enum(["criteria-walk", "follow-up", "marks-only"]),
  marks: z.array(ReviewLaunchMarkSchema.extend({
    digest: ReviewCanonicalDigestSchema.optional().describe("The marked criterion text digest, required without a sizedAt binding."),
  })),
  previousSizing: ReviewLaunchSizingBindingSchema.optional(),
  postPublicationFixes: ReviewLaunchPostPublicationFixesSchema.optional(),
  fixRound: ReviewFixRoundReferenceSchema.optional()
    .describe("The fix round whose criteria fixes and answers this launch records, as its response printed it."),
  criteriaFixesOf: CriteriaPassNumberSchema.optional(),
  criteriaFixWitness: CriteriaFixSelectionSchema.optional(),
  criteriaReaderUnavailable: z.literal(true).optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
  codeSource: StandardReviewSourceIdSchema.optional(),
}).refine(request => request.purpose === "marks-only" || request.previousSizing === undefined,
  "Earlier sizing belongs only to a marks-only launch.");
export type ReviewLaunchRequest = z.infer<typeof ReviewLaunchRequestSchema>;

const CriteriaResultSliceSchema = z.strictObject({
  launchId: z.uuid(), pass: CriteriaPassNumberSchema, loci: z.array(z.string().min(1)),
});
export const CriteriaAmendmentSchema = z.strictObject({
  previousLaunchId: z.uuid(),
  voided: z.array(ReviewLaunchCriterionIdentitySchema),
  affected: z.array(ReviewLaunchCriterionIdentitySchema),
  carriedResults: z.array(CriteriaResultSliceSchema),
  voidedResults: z.array(CriteriaResultSliceSchema),
  marksOnly: z.boolean(),
});
export type CriteriaAmendment = z.infer<typeof CriteriaAmendmentSchema>;
const ChunkedCodeReadChoicesSchema = z.strictObject({
  hostedSources: z.array(StandardReviewSourceIdSchema),
  recoverLocalReader: z.literal(true),
  acceptedStop: z.literal(true),
});
export type ChunkedCodeReadChoices = z.infer<typeof ChunkedCodeReadChoicesSchema>;

const RecordedReviewLaunchPayloadSchema = z.strictObject({
  reference: RecordReferenceSchema,
  version: RecordVersionSchema,
  launch: ReviewLaunchSchema,
  criteriaMarks: ReviewLaunchCriteriaMarkingSchema.optional(),
  criteriaAmendment: CriteriaAmendmentSchema.optional(),
  chunkedCodeRead: ChunkedCodeReadChoicesSchema.optional(),
  /** the bound design as text, given to the criteria read the launch admits */
  design: ReviewLaunchDesignSchema.optional(),
  baseMergesBetweenFixRounds: BaseMergesBetweenFixRoundsSchema.optional(),
});
export const RecordedReviewLaunchEnvelopeSchema = reviewCommandEnvelopeVariant("review-launch", "recorded", "none",
  RecordedReviewLaunchPayloadSchema);
export const ReviewLaunchEnvelopeSchema = z.discriminatedUnion("state", [
  RecordedReviewLaunchEnvelopeSchema,
  reviewCommandEnvelopeVariant("review-launch", "no-reads", "none", z.strictObject({
    chunkedCodeRead: ChunkedCodeReadChoicesSchema.optional(),
  })),
]);

/** what the command prints: a published design unit's launch that owes its code read on the pull request names the re-entry */
export const ReviewLaunchPrintedEnvelopeSchema = z.union([...ReviewLaunchEnvelopeSchema.options,
  reviewCommandEnvelopeVariant("review-launch", "recorded", "resume-pre-publication", RecordedReviewLaunchPayloadSchema)
    .extend({ continuation: ReviewContinuationSchema })]);
