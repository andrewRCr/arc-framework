/** public result of the review policy and its launch closure check */
import { z } from "zod";
import { ReviewCommandDiagnosticSchema } from "./core/review-command-diagnostic.js";
import { ErrandReviewActSchema, ReviewResolveEnvelopeSchema } from "./policy/review-policy-driver.js";
import { ReviewClosureSchema, ReviewComparisonSchema } from "./review-closure-schema.js";

import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import { SpineRemedySchema } from "../integration/spine-refusal.js";

const ErrandActResultShape = {
  schemaVersion: z.literal(1), mode: z.literal("review-resolve"),
  diagnostics: z.array(ReviewCommandDiagnosticSchema),
  errandAct: ErrandReviewActSchema,
  headSha: GitObjectIdSchema,
  baseTipSha: GitObjectIdSchema,
  closure: ReviewClosureSchema.extend({ comparison: ReviewComparisonSchema }),
};

export const ReviewResolveCommandEnvelopeSchema = z.union([
  z.strictObject({
    ...ErrandActResultShape,
    errandAct: z.literal("push"), state: z.literal("act-ready"), nextAction: z.literal("push"),
    deferredSources: z.array(z.string()).min(1).optional(),
  }),
  z.strictObject({
    ...ErrandActResultShape,
    errandAct: z.literal("merge"), state: z.literal("act-ready"), nextAction: z.literal("request-approval"),
  }),
  z.strictObject({
    ...ErrandActResultShape,
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"),
    payload: z.strictObject({ lane: z.literal("standard"), consumedPass: z.literal(false) }),
    continuation: SpineRemedySchema,
  }),
  ...ReviewResolveEnvelopeSchema.options.map(option => option.extend({ closure: ReviewClosureSchema.optional() })),
  z.strictObject({
    schemaVersion: z.literal(1), mode: z.literal("review-resolve"),
    diagnostics: z.array(ReviewCommandDiagnosticSchema), closure: ReviewClosureSchema,
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"),
    payload: z.strictObject({ lane: z.literal("standard"), consumedPass: z.literal(false) }),
  }),
]);
