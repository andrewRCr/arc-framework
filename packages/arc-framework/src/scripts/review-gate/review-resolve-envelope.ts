/** public result of the review policy and its launch closure check */
import { z } from "zod";
import { ReviewCommandDiagnosticSchema } from "./core/review-command-diagnostic.js";
import { ErrandReviewActSchema, ReviewResolveEnvelopeSchema } from "./policy/review-policy-driver.js";
import { ReviewClosureSchema, ReviewComparisonSchema } from "./review-closure-schema.js";

import { ReviewPassBudgetSchema } from "./core/review-pass.js";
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

const [staleTarget, ownerAccepted, noOp, invalidOverride, approvalRequired, chunkPending, passComplete,
  findings, coverageRequired, blocked, unavailable, awaitingChangeRequest, ready] = ReviewResolveEnvelopeSchema.options;
const CommandPolicyShape = { closure: ReviewClosureSchema.optional(), passBudget: ReviewPassBudgetSchema.optional() };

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
  staleTarget.extend(CommandPolicyShape),
  ownerAccepted.extend({ ...CommandPolicyShape, payload: ownerAccepted.shape.payload.omit({ completedPasses: true }) }),
  noOp.extend(CommandPolicyShape),
  invalidOverride.extend(CommandPolicyShape),
  approvalRequired.extend(CommandPolicyShape),
  chunkPending.extend({ ...CommandPolicyShape, payload: chunkPending.shape.payload.omit({ completedPasses: true }) }),
  passComplete.extend({ ...CommandPolicyShape, payload: passComplete.shape.payload.omit({ completedPasses: true }) }),
  findings.extend({ ...CommandPolicyShape, payload: findings.shape.payload.omit({ completedPasses: true }) }),
  coverageRequired.extend({ ...CommandPolicyShape, payload: coverageRequired.shape.payload.omit({ completedPasses: true }) }),
  blocked.extend(CommandPolicyShape),
  unavailable.extend(CommandPolicyShape),
  awaitingChangeRequest.extend(CommandPolicyShape),
  ready.extend({ ...CommandPolicyShape, payload: ready.shape.payload.omit({ maxPasses: true }) }),
  z.strictObject({
    schemaVersion: z.literal(1), mode: z.literal("review-resolve"),
    diagnostics: z.array(ReviewCommandDiagnosticSchema), closure: ReviewClosureSchema,
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"),
    payload: z.strictObject({ lane: z.literal("standard"), consumedPass: z.literal(false) }),
  }),
]);

/** remove internal progress numbers from the command's policy result, preserving admission bindings */
export function projectReviewResolveCommandResult(result: unknown): unknown {
  if (typeof result !== "object" || result === null || !("payload" in result)
    || typeof result.payload !== "object" || result.payload === null) return result;
  const { payload } = result;
  const publicPayload = { ...payload };
  if ("completedPasses" in publicPayload) delete publicPayload.completedPasses;
  if ("maxPasses" in publicPayload) delete publicPayload.maxPasses;
  return { ...result, payload: publicPayload };
}
