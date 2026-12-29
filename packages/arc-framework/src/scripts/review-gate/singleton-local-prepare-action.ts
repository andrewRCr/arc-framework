/** Unstored instructions for ordinary local prepare on a published singleton's branch. */
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import { z } from "zod";
import { projectReviewCeilingJudgment } from "./policy/review-ceiling-override.js";
import { projectReviewAdditionalPassJudgment } from "./policy/review-additional-pass.js";
import { CanonicalDigestSchema, SlugSchema } from "../../lib/kernel/index.js";
import { HostedTargetSchema, type HostedRequestEnvelope } from "./hosted/request.js";
import { ReviewLaneJudgmentSchema, type ReviewResolveEnvelope } from "./policy/review-policy-driver.js";
import { StandardReviewObligationProjectionSchema, type StandardReviewObligationProjection } from "./policy/standard-review-projection-schema.js";

const SingletonLocalLineageSchema = z.union([
  z.strictObject({ workUnitId: SlugSchema, candidateId: CanonicalDigestSchema }),
  z.strictObject({ workUnitId: SlugSchema, ownerUid: z.uuid(), headSha: GitObjectIdSchema }),
]);

export const SingletonLocalPrepareActionSchema = z.strictObject({
  schemaVersion: z.literal(1), sourceId: z.literal("delegated-agent"), target: HostedTargetSchema,
  lineageBoundary: SingletonLocalLineageSchema,
  standardReview: StandardReviewObligationProjectionSchema,
  request: z.strictObject({ schemaVersion: z.literal(1), policyJudgment: ReviewLaneJudgmentSchema.optional() }),
});
export type SingletonLocalPrepareAction = z.infer<typeof SingletonLocalPrepareActionSchema>;

/** Identify the admitted ordinary local route before composing its prepare request. */
export function singletonNeedsLocalPrepare(input: {
  readonly admission: ReviewResolveEnvelope;
  readonly sourceId: string;
}, terminalPolicyState?: ReviewResolveEnvelope["state"]): boolean {
  return (input.admission.state === "ready" && input.admission.nextAction === "local-prepare")
    || (input.admission.state === "coverage-required" && terminalPolicyState === "coverage-required"
      && input.sourceId === "delegated-agent");
}

/** Compose ordinary prepare input while keeping the exact target and Candidate boundary visible. */
export function projectSingletonLocalPrepareAction(input: {
  readonly target: z.input<typeof HostedTargetSchema>;
  readonly lineageBoundary: { workUnitId: string; candidateId: string } | { workUnitId: string; ownerUid: string; headSha: string };
  readonly standardReview: StandardReviewObligationProjection;
  readonly judgment: Pick<HostedRequestEnvelope, "invocation" | "ceilingOverride" | "additionalPassAuthorization">;
}): SingletonLocalPrepareAction {
  const ceiling = input.judgment.ceilingOverride;
  const additional = input.judgment.additionalPassAuthorization;
  const policyJudgment = {
    ...(input.judgment.invocation === undefined ? {} : { invocation: input.judgment.invocation }),
    ...(ceiling === undefined ? {} : { ceilingOverride: projectReviewCeilingJudgment(ceiling) }),
    ...(additional === undefined ? {} : { additionalPassAuthorization: projectReviewAdditionalPassJudgment(additional) }),
  };
  return SingletonLocalPrepareActionSchema.parse({ schemaVersion: 1, sourceId: "delegated-agent", target: input.target,
    lineageBoundary: input.lineageBoundary, standardReview: input.standardReview,
    request: { schemaVersion: 1, ...(Object.keys(policyJudgment).length === 0 ? {} : { policyJudgment }) } });
}
