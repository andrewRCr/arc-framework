/** typed criterion identity and author judgment stored with a launch */
import { z } from "zod";
import { ReviewCanonicalDigestSchema } from "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";

export const ReviewLaunchMarkSchema = z.strictObject({
  locus: z.string().min(1),
  state: z.enum(["[x]", "[~]", "[ ]"]),
  evidence: z.string().trim().min(1),
  deviation: z.string().trim().min(1).nullable(),
});
export type ReviewLaunchMark = z.infer<typeof ReviewLaunchMarkSchema>;

export const ReviewLaunchCriterionSchema = ReviewLaunchMarkSchema.extend({
  headingPath: z.array(z.string().min(1)).min(1),
  ordinal: z.number().int().positive(),
  digest: ReviewCanonicalDigestSchema,
}).refine(value => value.locus === [...value.headingPath, value.ordinal].join(" > "),
  "The criterion locus must identify the exact heading path and ordinal");
export type ReviewLaunchCriterion = z.infer<typeof ReviewLaunchCriterionSchema>;
