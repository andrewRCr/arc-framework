/** Registered review-source capabilities and lane, scope, and target eligibility. */
import { z } from "zod";
import { STORED_FRONTLINE_SOURCE_ELIGIBILITY } from "../../../lib/store/kinds/review/stored-frontline.js";
import type { ReviewScopeModeSchema } from "../core/review-primitives.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewPolicyCommandRequest, ReviewPolicyRequest, ReviewResolveEnvelope } from "./review-policy-driver.js";
import { changeRequestOpenArgv } from "../change-request.js";
type ReviewDiagnostic = ReviewResolveEnvelope["diagnostics"][number];
type ReviewSourceLane = ReviewPolicyCommandRequest["lane"];

interface ReviewSourceCapability {
  lanes: readonly ReviewSourceLane[];
  scopes: readonly z.infer<typeof ReviewScopeModeSchema>[];
  requiresPullRequest: boolean;
  nextAction: "local-prepare" | "hosted-request";
}

export const REVIEW_SOURCE_CAPABILITIES: Readonly<Record<string, ReviewSourceCapability>> = {
  "coderabbit-pr": {
    lanes: ["standard"],
    scopes: ["whole-target"],
    requiresPullRequest: true,
    nextAction: "hosted-request",
  },
  "codex-pr": {
    lanes: ["standard"],
    scopes: ["whole-target"],
    requiresPullRequest: true,
    nextAction: "hosted-request",
  },
  "delegated-agent": {
    lanes: ["standard"],
    scopes: ["whole-target", "chunked"],
    requiresPullRequest: false,
    nextAction: "local-prepare",
  },
};

const LOCAL_FIX_REVIEW_DIAGNOSTIC = {
  code: "material-fix-local-review-required",
  message: "The pass after material fixes must run locally on delegated-agent to re-examine the repairs.",
};

function selectDeltaReviewSources(configured: readonly string[], forced: string | undefined) {
  const reason = { code: "delta-check-local-review-required",
    message: "The delta check must run locally on delegated-agent to review the proven range." };
  if (!configured.includes("delegated-agent")) return { sources: [], refusal: {
    code: "delta-check-local-source-unconfigured",
    message: "The delta check requires delegated-agent, which review.standard_sources omits.",
  } };
  if (forced !== undefined && forced !== "delegated-agent") return { sources: [], refusal: reason };
  return { sources: ["delegated-agent"], refusal: null, reason };
}

const HOSTED_FIX_CHECK_DIAGNOSTIC = {
  code: "hosted-incremental-unsupported",
  message: "Hosted review requests use complete coverage; fix checks run locally.",
};

type ReviewSourceSelection = {
  sources: readonly string[];
  refusal: ReviewDiagnostic | null;
  reason?: ReviewDiagnostic;
  laterRead?: LaterReviewSource;
};

const LaterHostedSourceSchema = z.enum(["codex-pr", "coderabbit-pr"]);

export const LaterReviewSourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("local"), source: z.literal("delegated-agent") }),
  z.strictObject({ kind: z.literal("hosted"), sources: z.array(LaterHostedSourceSchema).min(1),
    scope: z.literal("whole-target"), coverage: z.literal("complete") }),
  z.strictObject({ kind: z.literal("accepted-stop") }),
]);
export type LaterReviewSource = z.infer<typeof LaterReviewSourceSchema>;

/** identify the native vehicles whose later reads are chosen independently of the reservation */
export function hasHeadBoundLaterReads(lineage: LaneSubjectLineage | undefined, native: boolean, fullErrand: boolean): true | undefined {
  return native && lineage?.kind === "head-bound"
    && (lineage.vehicleKind === "singleton" || (lineage.vehicleKind === "errand" && fullErrand)) ? true : undefined;
}

/** the listed sources that can run, in policy order, leaving out a local source whose reader cannot */
export function runnableReviewSources(sources: readonly string[], localCodeReaderUnavailable?: true): string[] {
  return sources.filter(source => localCodeReaderUnavailable !== true
    || REVIEW_SOURCE_CAPABILITIES[source]?.nextAction !== "local-prepare");
}

/** whether a pass can run only on a pull request: some source can run it, and each that can needs one */
export function runsOnlyOnPullRequest(runnable: readonly string[]): boolean {
  return runnable.length > 0 && runnable.every(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
}

/** select the available reader independently of the first pass and of hosted source rank */
export function selectLaterReviewSource(input: {
  sources: readonly string[]; hasPullRequest: boolean; localCodeReaderUnavailable?: true;
}): LaterReviewSource {
  if (input.localCodeReaderUnavailable !== true && input.sources.includes("delegated-agent")) {
    return { kind: "local", source: "delegated-agent" };
  }
  const hosted = LaterHostedSourceSchema.options.filter(source => input.sources.includes(source));
  return input.hasPullRequest && hosted.length > 0
    ? { kind: "hosted", sources: hosted, scope: "whole-target", coverage: "complete" }
    : { kind: "accepted-stop" };
}

/** state the continuation available for an owed later read */
export function laterReadRemedy(source: LaterReviewSource): string {
  switch (source.kind) {
    case "local": return "Run arc review local prepare on delegated-agent for the owed read.";
    case "hosted": return "Submit an explicit whole-target complete pass through arc review hosted request, "
      + "recover the local reader, or obtain an Owner-accepted stop.";
    case "accepted-stop": return "Obtain an Owner-accepted stop through arc review stop.";
  }
}

type SourceSelectionRequest = Pick<ReviewPolicyRequest, "invocation" | "sources" | "selectionSources" | "configuredSources"
  | "nextPassContext" | "chosenCoverage" | "heldAdditionalPass" | "laterReadSource"> & {
    target?: ReviewPolicyRequest["target"]; scopeSelection?: ReviewPolicyRequest["scopeSelection"]; localCodeReaderUnavailable?: true;
    completedPasses?: number;
  };

function firstHostedSelection(request: SourceSelectionRequest, ordered: readonly string[], forced?: string): ReviewSourceSelection | undefined {
  if (request.localCodeReaderUnavailable !== true || request.heldAdditionalPass === true || request.nextPassContext?.laterRead !== undefined
    || (request.completedPasses ?? request.nextPassContext?.completePasses ?? 0) > 0
    || request.scopeSelection?.mode === "chunked" || request.chosenCoverage === "incremental") return undefined;
  const sources = ordered.filter(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
  const start = forced === undefined ? 0 : sources.indexOf(forced);
  if (start < 0 || sources.length === 0) return undefined;
  // the first eligible hosted source keeps its place even before publication
  return { sources: sources.slice(start), refusal: null };
}

function laterReviewSelection(request: SourceSelectionRequest, configured: readonly string[], forced?: string): ReviewSourceSelection {
  const laterRead = selectLaterReviewSource({ sources: request.nextPassContext?.completePassSources ?? configured, hasPullRequest: request.target?.pullRequest != null,
    localCodeReaderUnavailable: request.localCodeReaderUnavailable });
  const refuse = (code: string, message: string) => ({ sources: [], laterRead, refusal: { code, message } });
  if (laterRead.kind === "accepted-stop") return refuse("later-read-accepted-stop",
    "No configured reader can run this read. Obtain an Owner-accepted stop through arc review stop.");
  if (laterRead.kind === "local") {
    if (forced === undefined || forced === laterRead.source) return { sources: [laterRead.source], laterRead, refusal: null };
    return request.nextPassContext?.laterRead === "difference"
      ? refuse("delta-check-local-review-required", "Run the delta check locally on delegated-agent.")
      : refuse("material-fix-local-review-required", "Run the fix's read locally on delegated-agent.");
  }
  if (request.scopeSelection?.mode === "chunked" || request.chosenCoverage === "incremental") {
    return refuse("hosted-incremental-unsupported",
      "Choose an explicit whole-target complete hosted pass, recover a local reader, or obtain an Owner-accepted stop.");
  }
  const sources = laterRead.sources.filter(source => forced === undefined || source === forced);
  return sources.length === 1 ? { sources, laterRead, refusal: null }
    : refuse("later-read-hosted-selection-required",
      "Select a configured hosted source for an explicit whole-target complete pass, recover a local reader, or obtain an Owner-accepted stop.");
}

function selectMaterialFixReviewSources(configured: readonly string[], selection: readonly string[],
  forced: string | undefined): ReviewSourceSelection {
  if (!configured.includes("delegated-agent")) {
    return { sources: [], refusal: {
      code: "material-fix-local-source-unconfigured",
      message: "The pass after material fixes requires delegated-agent, which review.standard_sources omits.",
    } };
  }
  if ((forced !== undefined && forced !== "delegated-agent") || !selection.includes("delegated-agent")) {
    return { sources: [], refusal: LOCAL_FIX_REVIEW_DIAGNOSTIC };
  }
  return { sources: ["delegated-agent"], refusal: null, reason: LOCAL_FIX_REVIEW_DIAGNOSTIC };
}

/** Select fresh-pass candidates without changing the list that binds recorded attempts. */
export function selectReviewSources(request: SourceSelectionRequest): ReviewSourceSelection {
  const forced = request.invocation?.mode === "force" ? request.invocation.sourceId : undefined;
  const ordered = request.selectionSources ?? request.sources;
  const configured = request.configuredSources ?? ordered;
  const admissible = request.nextPassContext?.completePassSources;
  const selection = admissible === undefined ? ordered : ordered.filter(source => admissible.includes(source));
  // a held pass reads the whole change where it can run, so no rule for a fix's or a difference's read picks its source
  const later = request.heldAdditionalPass === true ? undefined : request.nextPassContext;
  if (request.localCodeReaderUnavailable === true || later?.laterRead !== undefined) {
    return firstHostedSelection(request, selection, forced)
      ?? laterReviewSelection(request, configured, request.laterReadSource ?? forced);
  }
  if (later?.incremental?.basis === "delta-check") {
    return selectDeltaReviewSources(configured, forced);
  }
  if (later?.convergence === "unconverged") {
    return selectMaterialFixReviewSources(configured, selection, forced);
  }
  // A chosen fix check after a converged look runs locally, whatever the configured rank of the complete pass beside it.
  if (request.chosenCoverage === "incremental"
    && later?.incremental?.basis === "fix-check" && configured.includes("delegated-agent")) {
    return forced === undefined || forced === "delegated-agent" ? { sources: ["delegated-agent"], refusal: null }
      : { sources: [], refusal: HOSTED_FIX_CHECK_DIAGNOSTIC };
  }
  if (admissible !== undefined && selection.length === 0) {
    return { sources: [], refusal: {
      code: "no-admissible-complete-source",
      message: "No configured complete reader can run at the observed head and base. Restore an admissible reader or obtain an Owner-accepted stop through arc review stop.",
    } };
  }
  if (forced !== undefined && !selection.includes(forced)) {
    return { sources: [], refusal: {
      code: "selected-source-ineligible",
      message: `Explicitly selected review source '${forced}' is outside the current selection policy.`,
    } };
  }
  return { sources: selection.slice(forced === undefined ? 0 : selection.indexOf(forced)), refusal: null };
}

/** Describe source eligibility for one lane, scope, and target. */
export function sourceDiagnostic(
  sourceId: string,
  lane: ReviewSourceLane,
  scope: z.infer<typeof ReviewScopeModeSchema>,
  pullRequest: number | null,
  sourceUse: "registered-source" | "stored-attempt" = "registered-source",
): ReviewDiagnostic | null {
  const capability: Pick<ReviewSourceCapability, "lanes" | "scopes" | "requiresPullRequest"> | undefined =
    sourceUse === "stored-attempt" && sourceId === STORED_FRONTLINE_SOURCE_ELIGIBILITY.sourceId
      ? STORED_FRONTLINE_SOURCE_ELIGIBILITY
      : REVIEW_SOURCE_CAPABILITIES[sourceId];
  if (capability === undefined) {
    return { code: "unknown-source", message: `Review source '${sourceId}' has no registered capability.` };
  }
  if (!capability.lanes.includes(lane)) {
    return { code: "source-lane-ineligible", message: `Review source '${sourceId}' cannot satisfy the ${lane} lane.` };
  }
  if (!capability.scopes.includes(scope)) {
    return { code: "source-scope-ineligible", message: `Review source '${sourceId}' cannot satisfy ${scope} scope.` };
  }
  if (capability.requiresPullRequest && pullRequest === null) {
    return { code: "source-awaits-change-request", message: `Review source '${sourceId}' requires a pull request.` };
  }
  return null;
}

/**
 * the source whose pass waits for a pull request that does not exist yet: the first in the selection that needs one,
 * where no source ahead of it can run now.
 *
 * @param selection - The sources to choose from, in policy order; those already passed over at this target; and what
 *   the pass asks of a source.
 */
export function sourceAwaitingPullRequest(selection: { sources: readonly string[]; passedOver?: ReadonlySet<string>;
  lane: ReviewSourceLane; scope: z.infer<typeof ReviewScopeModeSchema>; pullRequest: number | null }): string | undefined {
  const { sources, passedOver, lane, scope, pullRequest } = selection;
  if (scope !== "whole-target" || pullRequest !== null) return undefined;
  const needsPullRequest = (source: string) => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true;
  const next = sources.find(source => passedOver?.has(source) !== true
    && (needsPullRequest(source) || sourceDiagnostic(source, lane, scope, pullRequest) === null));
  return next !== undefined && needsPullRequest(next) ? next : undefined;
}

/** Carry the opening verb once, on the reserved source's missing-PR diagnostic. */
export function changeRequestContinuation(
  diagnostics: readonly ReviewDiagnostic[],
  reserved: ReviewDiagnostic | null | undefined,
  reservation: { headSha: string; sourceId: string },
): ReviewDiagnostic[] {
  const command = changeRequestOpenArgv({ headRef: "<branch>", headSha: reservation.headSha, sources: [reservation.sourceId] });
  const continuation = `Open it with \`${command.join(" ")}\`; an Errand adds \`-\` and gives it this review request on stdin. `
    + "Follow the result's continuation to the first hosted request.";
  return diagnostics.map(diagnostic => diagnostic === reserved
    ? { ...diagnostic, message: `${diagnostic.message} ${continuation}` }
    : diagnostic);
}
