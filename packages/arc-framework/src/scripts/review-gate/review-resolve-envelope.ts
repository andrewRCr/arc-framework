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
import { HostHoldFindingSchema } from "./host-hold-finding.js";
import { HostMergeVerdictSchema } from "./host-merge-verdict.js";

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

const TextSchema = z.string().trim().min(1);

const MergeNotReadyShape = {
  ...ErrandActResultShape,
  errandAct: z.literal("merge"), state: z.literal("merge-not-ready"),
  baseTipSha: GitObjectIdSchema.optional().describe("The base the merge command's plan saw, where it saw one"),
  closure: ErrandActResultShape.closure.optional().describe("Absent where the plan answered before review was read"),
  detail: TextSchema,
  verdict: HostMergeVerdictSchema.optional().describe("The host's answer, where the act got as far as asking"),
  findings: z.array(HostHoldFindingSchema).optional(),
  unread: z.array(TextSchema).optional().describe("What ARC could not read"),
  otherRules: z.array(TextSchema).optional().describe("The branch's other rules, where nothing found explains the hold"),
  continuation: ReviewContinuationSchema,
};

const HostAllowsShape = {
  verdict: HostMergeVerdictSchema,
  note: TextSchema.optional().describe("Where ARC's own check reading differs from the host's answer, or found no report"),
};

/** a merge its command would not send now, with what to do first */
export const ErrandMergeNotReadySchema = z.discriminatedUnion("nextAction", [
  z.strictObject({
    ...MergeNotReadyShape, nextAction: z.literal("await"),
    reason: z.enum(["host-rules-unmet", "checks-pending"]), retry: ClosureReturnSchema,
  }),
  z.strictObject({
    ...MergeNotReadyShape, nextAction: z.literal("stop"),
    reason: z.enum([
      "host-refused", "base-unrelated", "substantive-conflict",
      "host-rules-unmet", "host-state-unrecognized", "pull-request-draft", "rebase-unavailable", "checks-failed",
    ]),
    release: ReviewContinuationSchema.optional()
      .describe("The release alone, which the approver may direct so that a missing review can be asked for"),
  }),
  z.strictObject({
    ...MergeNotReadyShape, nextAction: z.literal("retry"),
    reason: z.enum(["drift-observation-failed", "unsafe-reconcile", "host-pending"]),
  }),
  z.strictObject({
    ...MergeNotReadyShape, nextAction: z.literal("reconcile-base"), reason: z.literal("base-reconcile-required"),
  }),
  z.strictObject({
    ...MergeNotReadyShape, nextAction: z.literal("reconcile-regenerable"), reason: z.literal("regenerable-reconcile-required"),
  }),
]);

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
    errandAct: z.literal("merge"), state: z.literal("act-ready"), nextAction: z.literal("request-approval"), ...HostAllowsShape,
    continuation: ReviewContinuationSchema.describe("The Owner-approved merge of this head"),
  }),
  z.strictObject({
    ...ErrandActResultShape,
    errandAct: z.literal("merge"), state: z.literal("act-ready"), nextAction: z.literal("merge-given"), ...HostAllowsShape,
    // a plain remedy has no member the caller could be asked to add
    continuation: SpineRemedySchema.describe("The merge of this head by an approval given ahead, which needs no ask"),
  }),
  ...ErrandMergeNotReadySchema.options,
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
