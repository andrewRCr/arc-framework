/** The Owner's decision before another complete hosted pass on an Errand head changed after its review converged. */

import { z } from "zod";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import { HostedProviderIdSchema } from "./hosted/request.js";
import { HostedRequestCommandInputSchema, type HostedRequestCommandInput } from "./runtime/hosted-request-input.js";
import { usesLaunchedReviewAuthority } from "./runtime/accepted-stop-policy.js";
import { errandHostedLaunch } from "./review-resolve-continuations.js";
import type { ReviewInvocationInput } from "./runtime/invocation.js";
import type { ReviewResult } from "./core/review-result.js";
import type { ReviewScopeMode } from "./core/review-primitives.js";
import type { ReviewAdditionalPassAuthorization, ReviewCeilingOverride } from "./policy/review-policy-driver.js";
import type { StandardReviewObligationProjection } from "./policy/standard-review-projection-schema.js";
import type { RoutedReviewObligation } from "./status.js";

/** A complete hosted pass held for the Owner, with the stop that accepts the residual risk instead. */
export const ErrandReviewContinuationDecisionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  kind: z.literal("errand-review-continuation"),
  reviewedHeadSha: GitObjectIdSchema,
  completePasses: z.number().int().positive(),
  maxPasses: z.number().int().positive(),
  choices: z.tuple([z.literal("request-complete-pass"), z.literal("owner-directed-stop")]),
  hostedAction: HostedRequestCommandInputSchema,
  interactionText: z.string().min(1),
});
export type ErrandReviewContinuationDecision = z.infer<typeof ErrandReviewContinuationDecisionSchema>;

/**
 * Hold the next complete hosted pass for the Owner once the claim's last review converged and the head moved.
 *
 * @param input - The last reviewed head, the claim's pass count, and the hosted request the policy admits.
 * @returns The decision whose `hostedAction` is requested only when the Owner chooses the pass.
 */
export function errandReviewContinuationDecision(input: {
  readonly reviewedHeadSha: string;
  readonly completePasses: number;
  readonly maxPasses: number;
  readonly hostedAction: HostedRequestCommandInput;
}): ErrandReviewContinuationDecision {
  return ErrandReviewContinuationDecisionSchema.parse({
    schemaVersion: 1,
    kind: "errand-review-continuation",
    ...input,
    choices: ["request-complete-pass", "owner-directed-stop"],
    interactionText: `The last review, at ${input.reviewedHeadSha}, converged, and the head has changed since. `
      + `Another complete hosted pass would use ${String(input.completePasses + 1)} of ${String(input.maxPasses)} `
      + "configured passes. Request it, or stop review and accept the unreviewed change as residual risk.",
  });
}

/** project the recorded Errand review terms onto its next request */
export function projectStandardReview(result: ReviewResult): StandardReviewObligationProjection {
  const requirement = result.requirement;
  return {
    obligation: requirement.obligation, reasons: requirement.reasons,
    rubricVersion: requirement.rubricVersion, rubricDigest: requirement.rubricDigest,
    retrigger: requirement.retrigger, count: requirement.count,
  };
}

/** offer the exact complete hosted request admitted by the next-pass rule */
export async function errandHostedRequestObligation(input: {
  readonly invocation: ReviewInvocationInput;
  readonly localCodeReaderUnavailable?: true;
  readonly policyTarget: HostedRequestCommandInput["target"];
  readonly result: ReviewResult;
  readonly sourceId: string;
  readonly scope: ReviewScopeMode;
  readonly detail: string;
  readonly ceilingOverride?: ReviewCeilingOverride;
  readonly additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
}): Promise<RoutedReviewObligation> {
  const provider = HostedProviderIdSchema.safeParse(input.sourceId);
  if (!provider.success) return { state: "review-required", detail: input.detail };
  const launch = await usesLaunchedReviewAuthority(input.invocation, input.result.admission.lineage)
    ? errandHostedLaunch({ scope: input.scope === "whole-target" ? undefined : input.scope,
      localCodeReaderUnavailable: input.localCodeReaderUnavailable }) : undefined;
  return {
    state: "review-required", scope: "errand",
    detail: `${input.detail} The next hosted pass reviews complete coverage.`,
    action: {
      schemaVersion: 1, target: input.policyTarget, provider: provider.data, coverage: "complete",
      vehicle: { kind: "errand", standardReview: projectStandardReview(input.result) },
      ...(launch === undefined ? {} : { launch }),
      ...(input.ceilingOverride === undefined ? {} : { ceilingOverride: input.ceilingOverride }),
      ...(input.additionalPassAuthorization === undefined ? {}
        : { additionalPassAuthorization: input.additionalPassAuthorization }),
    },
  };
}
