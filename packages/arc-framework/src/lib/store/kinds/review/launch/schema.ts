/** immutable inputs for one review launch */
import { z } from "zod";
import { ReviewIdentifierSchema } from "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { ReviewLaunchArtifactsSchema } from "./artifacts.js";
import { ReviewLaunchBindingSchema } from "./binding.js";
import { ReviewLaunchCriterionSchema } from "./criteria.js";

const header = {
  schemaVersion: z.literal(1),
  id: z.uuid(),
  repositoryId: ReviewIdentifierSchema,
  recordedAt: z.iso.datetime({ offset: true }),
};
const [errand, singleton] = ReviewLaunchBindingSchema.options;

export const ReviewLaunchPostPublicationFixesSchema = z.array(z.strictObject({
  fixId: ReviewIdentifierSchema,
  shippedOutcomeChanged: z.boolean(),
  addsDeferral: z.boolean(),
})).min(1).refine(answers => new Set(answers.map(answer => answer.fixId)).size === answers.length,
  "Each post-publication fix must have one answer");

export const CriteriaPassNumberSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const ReviewLaunchSchema = z.union([
  z.strictObject({ ...header, binding: errand }),
  z.strictObject({ ...header, binding: singleton, artifacts: ReviewLaunchArtifactsSchema,
    criteria: z.array(ReviewLaunchCriterionSchema), postPublicationFixes: ReviewLaunchPostPublicationFixesSchema.optional(),
    criteriaRead: z.strictObject({ fixesOf: CriteriaPassNumberSchema }).optional() }),
]);
export type ReviewLaunch = z.infer<typeof ReviewLaunchSchema>;

/** decode a launch with the diagnostic retained for the registry */
export function decodeReviewLaunch(content: string): { success: true; data: ReviewLaunch } | { success: false; error: string } {
  try {
    const parsed = ReviewLaunchSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed : { success: false, error: z.prettifyError(parsed.error) };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
