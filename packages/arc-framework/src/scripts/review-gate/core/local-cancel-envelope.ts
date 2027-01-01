/** Public outcomes for cancelling a local review dispatch without evaluator evidence. */

import { z } from "zod";
import { ReviewIdentifierSchema } from "./gate-contract-v2-schema.js";
import { reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { ReviewContinuationSchema } from "./review-continuation.js";
import { NativeReviewOperationRefSchema } from "./review-operation-reference.js";

const LocalCancelPayloadSchema = z.strictObject({
  operationId: ReviewIdentifierSchema,
  operationRef: NativeReviewOperationRefSchema.optional(),
  outcome: z.enum(["recorded", "already-ended"]).optional(),
  sourceRelease: z.enum(["released", "retained", "retry-cancel"]).optional(),
  releaseRemedy: z.string().optional(),
  persistedVersion: z.number().int().nonnegative(),
});

export const LocalCancelEnvelopeSchema = z.union([
  reviewCommandEnvelopeVariant("review-local-cancel", "cancelled", "rerun-review", LocalCancelPayloadSchema).safeExtend({
    retry: ReviewContinuationSchema.optional().describe("The review that replaces a cancelled additional pass on a fresh approval, beside its retry on the approved terms"),
  }),
  reviewCommandEnvelopeVariant("review-local-cancel", "cancelled", "finish-cancel", LocalCancelPayloadSchema),
  reviewCommandEnvelopeVariant("review-local-cancel", "terminal-operation", "resume-review", LocalCancelPayloadSchema),
]);
