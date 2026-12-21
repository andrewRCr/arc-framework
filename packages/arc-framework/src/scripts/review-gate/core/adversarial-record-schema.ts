/** Caller-approved adversarial pass input and its durable recording result. */
import { z } from "zod";
import { SlugSchema } from "../../../lib/kernel/index.js";
import { RecordVersionSchema } from "../../../lib/store/identity.js";
import { RemedySchema } from "../../../lib/store/refusal.js";
import { ReviewAdversarialActivitySchema, ReviewAdversarialPassHeaderShape, validateReviewAdversarialPassHeader } from "../../../lib/store/kinds/review/adversarial-pass/schema.js";
import { ReviewLaunchCriterionIdentitySchema } from "../../../lib/store/kinds/review/launch/criteria.js";
import { ReviewLaunchArtifactsSchema } from "../../../lib/store/kinds/review/launch/artifacts.js";
import { ReviewCommandHeaderShape, reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { ReviewCopyInDiffSchema } from "./review-primitives.js";

export const ReviewAdversarialRecordRequestSchema = z.strictObject({
  ...ReviewAdversarialPassHeaderShape, workUnit: SlugSchema, activity: ReviewAdversarialActivitySchema,
  launchId: z.uuid().optional(),
}).refine(value => value.launchId === undefined || value.activity === "criteria", {
  path: ["launchId"], message: "only a criteria pass can name a launch",
}).superRefine((value, context) => {
  validateReviewAdversarialPassHeader(value, context, value.launchId === undefined);
});
export type ReviewAdversarialRecordRequest = z.infer<typeof ReviewAdversarialRecordRequestSchema>;
const passIdentity = { launchId: z.uuid(), attemptId: z.string().min(1) };
const EarlierCodePassSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...passIdentity, kind: z.literal("local"), design: ReviewLaunchArtifactsSchema.shape.design }),
  z.strictObject({ ...passIdentity, kind: z.literal("hosted"), reviewCopyInDiff: ReviewCopyInDiffSchema }),
]);
export type EarlierCodePass = z.infer<typeof EarlierCodePassSchema>;

export const ReviewAdversarialRecordEnvelopeSchema = reviewCommandEnvelopeVariant(
  "review-adversarial-record", "recorded", "none", z.strictObject({
    key: z.strictObject({ activity: ReviewAdversarialActivitySchema, number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
    version: RecordVersionSchema,
    criteriaReadScope: z.array(ReviewLaunchCriterionIdentitySchema).min(1).optional(),
    earlierCodePasses: z.array(EarlierCodePassSchema).min(1).optional(),
  }),
);
export type ReviewAdversarialRecordEnvelope = z.infer<typeof ReviewAdversarialRecordEnvelopeSchema>;
export const ReviewAdversarialUnsupportedEnvelopeSchema = z.strictObject({
  ...ReviewCommandHeaderShape, mode: z.literal("review-adversarial-record"),
  error: z.strictObject({ code: z.literal("unsupported"), message: z.string().trim().min(1) }),
  remedy: RemedySchema,
});
