/** public result of the review policy and its launch closure check */
import { z } from "zod";
import { ReviewCommandDiagnosticSchema } from "./core/review-command-diagnostic.js";
import { ErrandReviewActSchema, ReviewResolveEnvelopeSchema } from "./policy/review-policy-driver.js";
import { ReviewClosureSchema, ReviewComparisonSchema } from "./review-closure-schema.js";

import { ReviewPassBudgetSchema } from "./core/review-pass.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import { StandardReviewObligationProjectionSchema } from "./policy/standard-review-projection-schema.js";
import { SpineRemedySchema } from "../integration/spine-refusal.js";
import { HostedRequestInputSchema } from "./runtime/hosted-request-input.js";
import { ReviewContinuationSchema } from "./core/review-continuation.js";

export const REVIEW_RESOLVE_RESULT_SCHEMA_ID = "review-resolve-envelope";

const StandardReviewTermsSchema = StandardReviewObligationProjectionSchema.unwrap()
  .pick({ obligation: true, count: true, retrigger: true });
const ReviewTermsSchema = z.strictObject({
  sources: z.array(z.string()).readonly(),
  standardReview: StandardReviewTermsSchema,
  reads: z.strictObject({ criteria: z.boolean(), code: z.boolean() })
    .describe("Reads called for by the terms, subject to reader availability and the current route"),
  afterApprovedFix: z.strictObject({ read: z.literal("fresh"), source: z.literal("read-source-rule") }),
});

/** project the configured terms using the vehicle and Class already bound by resolve */
export function projectReviewTerms(sources: readonly string[], standardReview: z.infer<typeof StandardReviewTermsSchema>,
  criteria: boolean): z.infer<typeof ReviewTermsSchema> {
  const { obligation, count, retrigger } = standardReview;
  return {
    sources, standardReview: { obligation, count, retrigger },
    reads: { criteria, code: sources.length > 0 && obligation !== "exempt" },
    afterApprovedFix: { read: "fresh", source: "read-source-rule" },
  };
}

const ClosureReturnSchema = ReviewContinuationSchema.optional()
  .describe("The recheck to run once the continuation's own step has its result, where the continuation is not that recheck");

const ErrandActResultShape = {
  schemaVersion: z.literal(1), mode: z.literal("review-resolve"),
  diagnostics: z.array(ReviewCommandDiagnosticSchema),
  errandAct: ErrandReviewActSchema,
  headSha: GitObjectIdSchema,
  baseTipSha: GitObjectIdSchema,
  closure: ReviewClosureSchema.extend({ comparison: ReviewComparisonSchema }),
  reviewTerms: ReviewTermsSchema,
};

const [staleTarget, ownerAccepted, noOp, invalidOverride, approvalRequired, chunkPending, passComplete,
  findings, coverageRequired, blocked, unavailable, awaitingChangeRequest, ready] = ReviewResolveEnvelopeSchema.options;
const CommandPolicyShape = {
  closure: ReviewClosureSchema.optional(), passBudget: ReviewPassBudgetSchema.optional(), reviewTerms: ReviewTermsSchema.optional(),
};

export const ReviewResolveCommandEnvelopeSchema = z.union([
  z.strictObject({
    ...ErrandActResultShape,
    errandAct: z.literal("push"), state: z.literal("act-ready"), nextAction: z.literal("push"),
    deferredSources: z.array(z.string()).min(1).optional(),
    continuation: SpineRemedySchema.describe("The verb that returns the push and then opens the change request"),
  }),
  z.strictObject({
    ...ErrandActResultShape,
    errandAct: z.literal("merge"), state: z.literal("act-ready"), nextAction: z.literal("request-approval"),
    continuation: ReviewContinuationSchema.describe("The Owner-approved merge of this head"),
  }),
  z.strictObject({
    ...ErrandActResultShape,
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"),
    payload: z.strictObject({ lane: z.literal("standard"), consumedPass: z.literal(false) }),
    continuation: ReviewContinuationSchema, retry: ClosureReturnSchema,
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
  unavailable.extend({ ...CommandPolicyShape, continuation: ReviewContinuationSchema.optional()
    .describe("The accepted stop's offer, where the owed read has no reader left"), retry: ClosureReturnSchema }),
  awaitingChangeRequest.extend(CommandPolicyShape),
  ready.extend({ ...CommandPolicyShape, action: HostedRequestInputSchema.optional(),
    payload: ready.shape.payload.omit({ maxPasses: true }) }),
  z.strictObject({
    schemaVersion: z.literal(1), mode: z.literal("review-resolve"),
    diagnostics: z.array(ReviewCommandDiagnosticSchema), closure: ReviewClosureSchema, reviewTerms: ReviewTermsSchema.optional(),
    state: z.literal("closure-open"), nextAction: z.literal("finish-review"),
    payload: z.strictObject({ lane: z.literal("standard"), consumedPass: z.literal(false) }), retry: ClosureReturnSchema,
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
