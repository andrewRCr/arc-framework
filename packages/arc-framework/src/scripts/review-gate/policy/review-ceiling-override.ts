/** Owner approval for one review pass beyond a lane's exhausted pass ceiling. */

import { z } from "zod";

import { ReviewCanonicalDigestSchema } from "../core/gate-contract-v2-schema.js";
import { CompletedReviewPassCountSchema, ReviewPassSchema } from "../core/review-pass.js";
import { ReviewPolicyTargetSchema } from "./review-additional-pass.js";

const CeilingJudgmentShape = {
  exhaustedPassCount: CompletedReviewPassCountSchema,
  nextPass: ReviewPassSchema,
  conditionalPassAuthorizationId: ReviewCanonicalDigestSchema.optional(),
  decisionKey: ReviewCanonicalDigestSchema.optional(),
};

function validateCeilingReference(value: { decisionKey?: string; conditionalPassAuthorizationId?: string }, context: z.RefinementCtx): void {
  if (value.decisionKey !== undefined && value.conditionalPassAuthorizationId !== undefined) {
    context.addIssue({ code: "custom", message: "Use decisionKey for an ordinary grant or conditionalPassAuthorizationId for an approved-fix grant, not both." });
  }
}

/** Caller-owned ceiling judgment, with target coordinates supplied by its composition. */
export const ReviewCeilingJudgmentSchema = z.strictObject(CeilingJudgmentShape).superRefine(validateCeilingReference).readonly();

/** One approved pass past an exhausted ceiling, bound to the exact target, lane, and pass it admits. */
export const ReviewCeilingOverrideSchema = z.strictObject({
  target: ReviewPolicyTargetSchema,
  lane: z.enum(["frontline", "standard"]),
  ...CeilingJudgmentShape,
}).superRefine(validateCeilingReference).readonly();
export type ReviewCeilingOverride = z.infer<typeof ReviewCeilingOverrideSchema>;

/** Ceiling authority returned in a standard-lane policy result. */
export const StandardReviewCeilingOverrideSchema = z.strictObject({
  target: ReviewPolicyTargetSchema,
  ...CeilingJudgmentShape,
  lane: z.literal("standard"),
}).superRefine(validateCeilingReference).readonly();

/** Remove a finished pass's ceiling authority when composing a fresh successor, preserving unspent grants. */
export function omitSpentReviewCeilingOverride<Request extends {
  completedPasses: number; ceilingOverride?: { nextPass: number; exhaustedPassCount: number };
}>(request: Request, launchedCount?: number): Request {
  const grant = request.ceilingOverride;
  const spent = grant !== undefined && (launchedCount === undefined ? grant.nextPass <= request.completedPasses
    : grant.exhaustedPassCount < launchedCount);
  return spent
    ? { ...request, ceilingOverride: undefined } : request;
}

/** Project a full ceiling grant into a relay judgment while retaining its exact authority reference. */
export function projectReviewCeilingJudgment(ceiling: ReviewCeilingOverride): Omit<ReviewCeilingOverride, "target" | "lane"> {
  return { exhaustedPassCount: ceiling.exhaustedPassCount, nextPass: ceiling.nextPass,
    ...(ceiling.conditionalPassAuthorizationId === undefined ? {} : { conditionalPassAuthorizationId: ceiling.conditionalPassAuthorizationId }),
    ...(ceiling.decisionKey === undefined ? {} : { decisionKey: ceiling.decisionKey }) };
}

/** resolve the admitted terminal ordinal for a spent ceiling grant, or the next allocation for a live one */
export function projectedCeilingPass(input: { completedPasses: number; nextLogicalPass?: number; terminalLogicalPass?: number },
  exhaustedPassCount: number): number {
  const logicalPass = exhaustedPassCount < input.completedPasses ? input.terminalLogicalPass : input.nextLogicalPass;
  return logicalPass ?? exhaustedPassCount + 1;
}
