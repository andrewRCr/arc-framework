/** public result of the review policy and its launch closure check */
import { z } from "zod";
import { ReviewCommandDiagnosticSchema } from "./core/review-command-diagnostic.js";
import { ReviewResolveEnvelopeSchema } from "./policy/review-policy-driver.js";
import { ReviewClosureSchema } from "./review-closure-schema.js";

export const ReviewResolveCommandEnvelopeSchema = z.union([
  ...ReviewResolveEnvelopeSchema.options.map(option => option.extend({ closure: ReviewClosureSchema.optional() })),
  z.strictObject({
    schemaVersion: z.literal(1), mode: z.literal("review-resolve"),
    diagnostics: z.array(ReviewCommandDiagnosticSchema), closure: ReviewClosureSchema,
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"),
    payload: z.strictObject({ lane: z.literal("standard"), consumedPass: z.literal(false) }),
  }),
]);
