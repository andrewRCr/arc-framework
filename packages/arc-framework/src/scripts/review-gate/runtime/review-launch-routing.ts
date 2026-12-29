/** describe the skips and pull-request debt at a launch */
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { readConfirmedLocalResults } from "../../../lib/store/kinds/review/launch/local-confirmation.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { ReviewOutcomePort } from "../core/ports.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewLaunchReadSkip } from "../../../lib/store/kinds/review/launch/schema.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { ChunkedCodeReadChoices, ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { StandardReviewSourceIdSchema } from "../policy/review-source-id.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../policy/review-source-eligibility.js";
import type { resolveReviewChunkingCommand } from "../policy/review-chunking-command.js";
import type { z } from "zod";

type LaunchSizing = Pick<Awaited<ReturnType<typeof resolveReviewChunkingCommand>>, "state">;

type LaunchRouting = { skippedReads: ReviewLaunchReadSkip[];
  chunkedCodeRead?: ChunkedCodeReadChoices;
  owedCodeRead?: { sources: z.infer<typeof StandardReviewSourceIdSchema>[] } };

/** record availability for each read, using the recorded order when admitting a hosted read still owed on the pull request */
export async function readReviewLaunchRouting(cwd: string, basis: ReviewLaunchBasis,
  request: ReviewLaunchRequest, sizing: LaunchSizing, owedHostedSources?: readonly string[]): Promise<LaunchRouting> {
  const settings = (await readConfigSettings(cwd)).settings;
  const sources = owedHostedSources ?? resolveConfiguredLanePolicy({ lane: "standard", settings }).sources;
  const skips: ReviewLaunchReadSkip[] = [];
  if (basis.kind === "singleton" && request.criteriaReaderUnavailable === true) skips.push({ read: "criteria", reason: "no-reader" });
  if (sources.length === 0) skips.push({ read: "code", reason: "review-off" });
  const scope = request.scope;
  const eligible = selectedLaunchSources(sources, request).flatMap(source => {
    const parsed = StandardReviewSourceIdSchema.safeParse(source);
    if (!parsed.success) return [];
    const capability = REVIEW_SOURCE_CAPABILITIES[parsed.data];
    if (capability === undefined || (scope !== undefined && !capability.scopes.includes(scope))) return [];
    return request.localCodeReaderUnavailable === true && capability.nextAction === "local-prepare" ? [] : [parsed.data];
  });
  if (sources.length > 0 && eligible.length === 0) skips.push({ read: "code", reason: "no-reader" });
  const first = eligible[0];
  const permitsWhole = launchPermitsWholeTarget(request, sizing);
  return { skippedReads: skips, ...(first !== undefined && permitsWhole && REVIEW_SOURCE_CAPABILITIES[first]?.requiresPullRequest === true
    ? { owedCodeRead: { sources: eligible } } : {}),
    ...(!permitsWhole ? chunkedReaderChoices(sources, eligible) : {}) };
}

/** a sized chunked launch needs an explicit whole-target choice before a hosted request can use it */
export function launchPermitsWholeTarget(request: ReviewLaunchRequest, sizing: LaunchSizing): boolean {
  const scope = request.scope;
  return scope === "whole-target" || (scope === undefined
    && sizing.state !== "consider-chunks" && sizing.state !== "scope-selected");
}

function chunkedReaderChoices(sources: readonly string[], eligible: readonly string[]): Pick<LaunchRouting, "chunkedCodeRead"> {
  if (sources.length === 0 || eligible.includes("delegated-agent")) return {};
  return { chunkedCodeRead: { hostedSources: sources.filter(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true),
    recoverLocalReader: true, acceptedStop: true } };
}

function selectedLaunchSources(sources: readonly string[], { codeSource: source, criteriaFixesOf }: ReviewLaunchRequest): readonly string[] {
  if (source === undefined) return sources;
  const start = sources.indexOf(source);
  // an approved criteria fix names its reader before the fix is made, and the project may stop using that reader meanwhile
  if (start < 0 && criteriaFixesOf !== undefined) return sources;
  if (start < 0) throw new ReviewOwnerSelectionError("invalid-input", `The selected code reader '${source}' is not configured.`,
    { text: "Select a configured source or launch using the configured source order." });
  return sources.slice(start);
}

/** recover the ordered sources of a pull-request review that still has no launched complete result */
export async function readOwedReviewSources(input: {
  store: Store; owner: OwnerIdentity; repositoryId: string; outcomes: ReviewOutcomePort;
}): Promise<readonly string[] | undefined> {
  const launches = (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value)
    .filter(value => value.repositoryId === input.repositoryId);
  const owed = launches.filter(launch => launch.owedCodeRead !== undefined).at(-1);
  if (owed?.owedCodeRead === undefined) return undefined;
  const sources = owed.owedCodeRead.sources;
  const laterRequests = reviewLaunchRequestIds(launches.slice(launches.indexOf(owed) + 1));
  const [outcomes, confirmed] = await Promise.all([
    input.outcomes.list(), readConfirmedLocalResults(createReviewDecisionPort(input.store, input.owner)),
  ]);
  if (outcomes.status !== "complete") throw reviewFactListingError(outcomes);
  const completed = outcomes.records.some(({ value }) => value.lane === "standard" && value.effectiveCoverage === "complete"
    && value.target.repositoryId === input.repositoryId && (value.local === undefined || confirmed.has(value.attemptId))
    && sources.some(source => source === value.source.sourceId) && laterRequests.has(reviewOutcomeLaunchRequestId(value) ?? "")
    && (value.outcome === "clean" || value.outcome === "findings"));
  return completed ? undefined : sources;
}
