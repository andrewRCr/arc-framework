/** Preserve source-selection diagnostics and executable remedies on review-status routes. */
import { z } from "zod";
import { CandidateApplicabilityDecisionSelectionSchema } from "../../lib/work-unit/candidate-applicability-resolution.js";
import { SpineRemedySchema, spineRemedy } from "../integration/spine-refusal.js";
import type { ReviewResolveEnvelope } from "./policy/review-policy-driver.js";
import { singletonNeedsLocalPrepare } from "./singleton-local-prepare-action.js";
import { reviewStatusRouteArgv, type ReviewStatusRoute } from "./status-route.js";
import { hostedSettlementRemedy, pendingHostedSettlementDetail } from "./hosted-settlement-stop.js";
import type { PendingHostedSettlement } from "./hosted-response-completion.js";
import { laterReadRemedy, selectReviewSources, type LaterReviewSource } from "./policy/review-source-eligibility.js";
import { composeHostedRequest, type HostedRequestCommandInput } from "./runtime/hosted-request-input.js";
import type { ReviewStatusPolicyJudgment } from "./status-judgment.js";
import { omitSpentReviewCeilingOverride, type StandardReviewCeilingOverrideSchema } from "./policy/review-ceiling-override.js";
import type { LaunchedReviewPassProgress } from "./core/review-pass-allocation.js";
import type { StandardReviewObligationProjection } from "./policy/standard-review-projection-schema.js";
import type { HostedProviderId } from "./hosted/request.js";

type LaterPassConsequence = z.infer<typeof StandardReviewCeilingOverrideSchema>;
type PublishedLaterRead = { passes?: LaunchedReviewPassProgress; maxPasses: number } & ({ scope: "singleton"; wholeTarget: boolean }
  | { scope: "errand"; standardReview: StandardReviewObligationProjection });
type LaterReadStatus = { state: "blocked" | "review-required"; laterRead: LaterReviewSource; detail: string }
  | { state: "approval-required"; scope: PublishedLaterRead["scope"]; detail: string; consequence: LaterPassConsequence }
  | { state: "review-required"; laterRead: Extract<LaterReviewSource, { kind: "hosted" }>; detail: string;
    scope: PublishedLaterRead["scope"]; action: HostedRequestCommandInput };

/** project the choice of reader for an exact later read without attempting dispatch */
export function projectLaterReviewStatus(submitted: Pick<ReviewStatusPolicyJudgment,
  "sourceId" | "localCodeReaderUnavailable" | "ceilingOverride" | "additionalPassAuthorization"> & {
  sources: readonly string[]; target: NonNullable<Parameters<typeof selectReviewSources>[0]["target"]>;
  laterRead: "fix" | "difference"; route: ReviewStatusRoute; published?: PublishedLaterRead;
}): z.infer<typeof ReviewDriverRefusalSchema> | LaterReadStatus {
  const passes = submitted.published?.passes;
  // a completed pass has used the override that admitted it, even where its completion was refused
  const input = passes === undefined ? submitted
    : { ...submitted, ...omitSpentReviewCeilingOverride({ ...passes, ceilingOverride: submitted.ceilingOverride }, passes.completedPasses) };
  const selection = selectReviewSources({
    sources: input.sources, target: input.target, localCodeReaderUnavailable: input.localCodeReaderUnavailable,
    ...(input.sourceId === undefined ? {} : { invocation: { mode: "force", sourceId: input.sourceId } }),
    nextPassContext: { completePasses: 0, convergence: "none", responseDue: false, incremental: null, laterRead: input.laterRead },
  });
  const refused = projectReviewSourceRefusal({ diagnostic: selection.refusal, route: input.route });
  if (refused !== null) return refused;
  const laterRead = selection.laterRead;
  if (laterRead === undefined) throw new Error("Missing reader selection for the owed review.");
  const provider = laterRead.kind === "hosted" ? laterRead.sources.find(source => selection.sources.includes(source)) : undefined;
  const { target, published } = input;
  if (laterRead.kind === "hosted" && provider !== undefined && published !== undefined && target.pullRequest !== null) {
    const { repository, pullRequest, headSha } = target;
    const { scope } = published;
    return laterPassPastCeiling(input, { repository, pullRequest, headSha }, published)
      ?? { state: "review-required", scope, laterRead, detail: "Request the complete hosted read of the later change.",
        action: laterHostedAction(input, { repository, pullRequest, headSha }, published, provider) };
  }
  const choice = laterRead.kind === "hosted" && laterRead.sources.length > 1 && input.sourceId === undefined
    ? `Choose ${laterRead.sources.join(" or ")} by naming it with --source on status. ` : "";
  return { state: laterRead.kind === "accepted-stop" ? "blocked" : "review-required", laterRead, detail: choice + laterReadRemedy(laterRead) };
}

/** the Owner's decision a later complete pass needs first, where the ceiling is spent and no grant takes it */
function laterPassPastCeiling(input: ReviewStatusPolicyJudgment, target: HostedRequestCommandInput["target"],
  { scope, passes, maxPasses }: PublishedLaterRead): Extract<LaterReadStatus, { state: "approval-required" }> | undefined {
  if (passes === undefined || passes.completePasses < maxPasses || input.ceilingOverride !== undefined
    || input.additionalPassAuthorization !== undefined) return undefined;
  return { state: "approval-required", scope,
    detail: `The later change needs a complete hosted read, and ${passes.completePasses} of ${maxPasses} configured complete `
      + "standard-review passes are used. Another needs an exact one-pass Owner override.",
    consequence: { target, lane: "standard", exhaustedPassCount: passes.completedPasses, nextPass: passes.next } };
}

function laterHostedAction(input: ReviewStatusPolicyJudgment, target: HostedRequestCommandInput["target"],
  published: PublishedLaterRead, provider: HostedProviderId) {
  const { sourceId, ceilingOverride, additionalPassAuthorization, localCodeReaderUnavailable } = input;
  const errandReview = published.scope === "errand" ? published.standardReview : undefined;
  return composeHostedRequest({ target, provider, errandReview, ceilingOverride, additionalPassAuthorization,
    ...(errandReview === undefined && sourceId !== undefined ? { invocation: { mode: "force", sourceId } } : {}) },
  { launch: true, wholeTarget: published.scope === "singleton" && published.wholeTarget, localCodeReaderUnavailable }).stdin;
}

export const ReviewDriverRefusalReasonSchema = z.enum([
  "material-fix-local-review-required", "material-fix-local-source-unconfigured", "hosted-incremental-unsupported", "singleton-local-coverage-required",
  "delta-check-local-review-required", "delta-check-local-source-unconfigured", "hosted-settlement-required",
  "candidate-applicability-required", "candidate-new-root-required", "candidate-publication-refresh-required",
  "source-attempt-terminal", "local-cancellation-pending",
]);
export const ReviewDriverRefusalSchema = z.strictObject({
  state: z.literal("blocked"), reason: ReviewDriverRefusalReasonSchema,
  detail: z.string().min(1), remedy: SpineRemedySchema,
  stopRemedy: SpineRemedySchema.optional(),
  applicability: CandidateApplicabilityDecisionSelectionSchema.optional(),
});

/** Carry a driver's source refusal without discarding its code or inventing an unavailable local action. */
export function projectReviewDriverRefusal(input: {
  readonly policy: ReviewResolveEnvelope;
  readonly route: ReviewStatusRoute;
  readonly allowOwnerStop?: boolean;
}): z.infer<typeof ReviewDriverRefusalSchema> | null {
  if (input.policy.state !== "unavailable") return null;
  const diagnostic = input.policy.diagnostics.find(item => ReviewDriverRefusalReasonSchema.safeParse(item.code).success);
  return projectReviewSourceRefusal({ diagnostic, route: input.route, allowOwnerStop: input.allowOwnerStop });
}

/** Render the source selector's own refusal before a continuation has acquired its review admission. */
export function projectReviewSourceRefusal(input: {
  readonly diagnostic?: ReviewResolveEnvelope["diagnostics"][number] | null;
  readonly route: ReviewStatusRoute;
  readonly allowOwnerStop?: boolean;
}): z.infer<typeof ReviewDriverRefusalSchema> | null {
  const diagnostic = input.diagnostic;
  const parsed = ReviewDriverRefusalReasonSchema.safeParse(diagnostic?.code);
  if (diagnostic === undefined || diagnostic === null || !parsed.success) return null;
  const reason = parsed.data;
  const delta = reason === "delta-check-local-review-required" || reason === "delta-check-local-source-unconfigured";
  const unconfigured = reason === "material-fix-local-source-unconfigured" || reason === "delta-check-local-source-unconfigured";
  const correction = delta
    ? unconfigured ? "Add delegated-agent to review.standard_sources so the delta check can run locally, then re-run status"
      : "Run the delta check locally on delegated-agent, then re-run status"
    : unconfigured
    ? "Add delegated-agent to review.standard_sources"
      + (input.allowOwnerStop === true ? ", or take the Owner's stop accepting that the fixes have not been re-examined" : "")
      + ", then re-run status"
    : reason === "hosted-incremental-unsupported"
      ? "Run the local fix check on delegated-agent, then re-run status"
      : "Re-run the next pass on delegated-agent to re-examine the repairs";
  return ReviewDriverRefusalSchema.parse({ state: "blocked", reason, detail: diagnostic.message,
    remedy: spineRemedy(diagnostic.message, correction,
      [...reviewStatusRouteArgv(input.route), ...(unconfigured ? [] : ["--source", "delegated-agent"])]) });
}

/** Refuse hosted incremental dispatch while preserving the caller's exact local retry route. */
export function projectHostedIncrementalRefusal(route: ReviewStatusRoute): z.infer<typeof ReviewDriverRefusalSchema> {
  const refusal = projectReviewSourceRefusal({ route, diagnostic: { code: "hosted-incremental-unsupported",
    message: "Hosted review requests use complete coverage; fix checks run locally." } });
  if (refusal === null) throw new Error("Hosted incremental refusal is missing its registered diagnostic.");
  return refusal;
}

/** Keep singleton coverage choices on the local prepare admission that can preserve them. */
export function projectSingletonLocalCoverageRefusal(input: {
  readonly route: ReviewStatusRoute;
  readonly coverage?: "complete" | "incremental";
  readonly request?: Parameters<typeof singletonNeedsLocalPrepare>[0];
  readonly terminalPolicyState?: ReviewResolveEnvelope["state"];
}): z.infer<typeof ReviewDriverRefusalSchema> | null {
  if (input.coverage === undefined || input.request === undefined
    || !singletonNeedsLocalPrepare(input.request, input.terminalPolicyState)) return null;
  const detail = "Review status cannot carry --coverage to the singleton's ordinary local prepare request.";
  return ReviewDriverRefusalSchema.parse({ state: "blocked", reason: "singleton-local-coverage-required", detail,
    remedy: spineRemedy(detail,
      "Re-run status without --coverage, then select local prepare's offered choice through coverageAdmission",
      reviewStatusRouteArgv(input.route)) });
}

/** Stop the next look until the hosted response it follows is settled on the host. */
export function projectHostedSettlementRefusal(pending: PendingHostedSettlement): z.infer<typeof ReviewDriverRefusalSchema> {
  return ReviewDriverRefusalSchema.parse({ state: "blocked", reason: "hosted-settlement-required",
    detail: pendingHostedSettlementDetail(pending), remedy: hostedSettlementRemedy(pending, "re-running status") });
}
