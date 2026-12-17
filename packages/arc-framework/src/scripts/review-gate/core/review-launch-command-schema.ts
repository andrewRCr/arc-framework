/** JSON command envelopes for binding an exact review launch */
import { z } from "zod";
import { ReviewChunkingResolveEnvelopeSchema } from "./review-command-envelope.js";
import { reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../lib/store/identity.js";
import { CriteriaFixSelectionSchema, CriteriaPassNumberSchema, ReviewLaunchPostPublicationFixesSchema, ReviewLaunchSchema } from "../../../lib/store/kinds/review/launch/schema.js";
import { StandardReviewSourceIdSchema } from "../policy/review-source-id.js";
import { ReviewLaunchMarkSchema } from "../../../lib/store/kinds/review/launch/criteria.js";

export const ReviewLaunchRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  sizing: ReviewChunkingResolveEnvelopeSchema,
  purpose: z.enum(["criteria-walk", "follow-up"]),
  marks: z.array(ReviewLaunchMarkSchema),
  postPublicationFixes: ReviewLaunchPostPublicationFixesSchema.optional(),
  criteriaFixesOf: CriteriaPassNumberSchema.optional(),
  criteriaFixWitness: CriteriaFixSelectionSchema.optional(),
  criteriaReaderUnavailable: z.literal(true).optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
  codeSource: StandardReviewSourceIdSchema.optional(),
});
export type ReviewLaunchRequest = z.infer<typeof ReviewLaunchRequestSchema>;

export const RecordedReviewLaunchEnvelopeSchema = reviewCommandEnvelopeVariant("review-launch", "recorded", "none", z.strictObject({
  reference: RecordReferenceSchema,
  version: RecordVersionSchema,
  launch: ReviewLaunchSchema,
}));
export const ReviewLaunchEnvelopeSchema = z.discriminatedUnion("state", [
  RecordedReviewLaunchEnvelopeSchema,
  reviewCommandEnvelopeVariant("review-launch", "no-reads", "none", z.strictObject({})),
]);
