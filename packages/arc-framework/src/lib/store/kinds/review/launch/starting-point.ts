/** read the standing starting point in an owner's launch order */
import { deriveLocalReadStartingPoint, type LocalReadConclusion } from "../../../../git/local-read-starting-point.js";
import { buildLocalCompleteReviewInput, orderedReviewDifference, type OrderedLocalRead } from "../../../../git/review-read-input.js";
import type { GitExec } from "../../../../git/exec.js";
import type { ReviewStartingPoint } from "../../../../git/review-comparison.js";
import type { ReviewOutcomePort } from "../../../../../scripts/review-gate/core/ports.js";
import type { Store } from "../../../contract.js";
import type { OwnerIdentity } from "../../../identity.js";
import { reviewFactListingError } from "../fact-access.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "./access.js";
import { reviewOutcomeLaunchRequestId } from "./request-id.js";
import { reviewOutcomeKey } from "../outcome/key.js";
import { readConfirmedLocalResults } from "./local-confirmation.js";
import { createReviewDecisionPort } from "../decision/access.js";
import type { ReviewLaunch } from "./schema.js";
import { readAcceptedStop, readAcceptedStopPair } from "../decision/accepted-stop.js";
import { reviewDecisionKey } from "../decision/key.js";

type AcceptedStop = NonNullable<Awaited<ReturnType<typeof readAcceptedStop>>>;
type StartingPointResult = { kind: "read"; startingPoint: null }
  | { kind: "read"; startingPoint: ReviewStartingPoint; outcome: ReviewOutcome; observedMergeBase?: { baseTipSha: string; headSha: string } }
  | { kind: "unavailable"; detail: string };

type LocalGit = { cwd: string; exec: GitExec; beforeMergeBase?: () => Promise<unknown> };

type StartingPointInput = LocalGit & {
  store: Store;
  owner: OwnerIdentity;
  repositoryId: string;
  outcomes: ReviewOutcomePort;
};

/** find the newest launched read or, when requested, the Owner's accepted pair */
export async function readLatestReviewStartingPoint(input: StartingPointInput & { includeAcceptedStop?: true }):
Promise<{ kind: "read"; startingPoint: ReviewStartingPoint | null } | { kind: "unavailable"; detail: string }> {
  const launches = await repositoryLaunches(input);
  const stop = input.includeAcceptedStop === true ? await readAcceptedStop(input) : undefined;
  const result = await readLaunchStartingPoint(input, launches, stop);
  if (result.kind === "unavailable") return result;
  const startingPoint = result.startingPoint ?? (stop === undefined ? null
    : await readAcceptedStopPair(input, stop.value.choice, launches));
  return { kind: "read", startingPoint };
}

/** find the newest credited pair together with the exact immutable result behind it */
export async function readLatestReviewStartingPointEvidence(input: StartingPointInput, after?: AcceptedStop): Promise<StartingPointResult> {
  return readLaunchStartingPoint(input, await repositoryLaunches(input), after);
}

async function repositoryLaunches(input: StartingPointInput): Promise<ReviewLaunch[]> {
  return (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === input.repositoryId);
}

async function readLaunchStartingPoint(input: StartingPointInput, launches: readonly ReviewLaunch[],
  after?: AcceptedStop): Promise<StartingPointResult> {
  const active = reviewLaunchRequestIds(launches);
  if (active.size === 0) return { kind: "read", startingPoint: null };
  const outcomes = await input.outcomes.list();
  if (outcomes.status !== "complete") throw reviewFactListingError(outcomes);
  const confirmed = await readConfirmedLocalResults(createReviewDecisionPort(input.store, input.owner));
  const endings = new Map(outcomes.records.flatMap(({ value }) => {
    const id = reviewOutcomeLaunchRequestId(value);
    const concluded = value.local === undefined || confirmed.has(reviewOutcomeKey(value));
    return concluded && id !== null && active.has(id) ? [[id, value] as const] : [];
  }));
  let standing: StartingPointResult = { kind: "read", startingPoint: null };
  let later: StartingPointResult = { kind: "read", startingPoint: null };
  for (const launch of launches) {
    const outcome = launch.codeRead === undefined ? undefined : endings.get(launch.codeRead.requestId);
    if (outcome === undefined) continue;
    const result = await startingPointForLaunch(input, launch, outcome, standing);
    if (result.kind === "read" && result.startingPoint === null) continue;
    standing = result;
    if (after !== undefined && readEndedAfterStop(outcome, after)) later = result;
  }
  return after === undefined ? standing : later;
}

function readEndedAfterStop(outcome: ReviewOutcome, stop: AcceptedStop): boolean {
  if (stop.value.decidedAt === null) return true;
  const order = Date.parse(outcome.endedAt) - Date.parse(stop.value.decidedAt);
  return order > 0 || (order === 0 && reviewOutcomeKey(outcome).localeCompare(reviewDecisionKey(stop.value)) > 0);
}

async function startingPointForLaunch(git: LocalGit, launch: ReviewLaunch, outcome: ReviewOutcome | undefined,
  standing: StartingPointResult):
Promise<StartingPointResult> {
  const { codeRead, binding } = launch;
  const headSha = binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha;
  if (outcome === undefined || outcome.lane !== "standard"
    || outcome.lineage.kind === "delivery-member" || outcome.target.headSha !== headSha
    || outcome.target.repositoryId !== launch.repositoryId
    || (outcome.outcome !== "clean" && outcome.outcome !== "findings")) {
    return { kind: "read", startingPoint: null };
  }
  if (codeRead?.kind === "hosted") {
    const completion = outcome.hosted?.sealedResult?.completion;
    return completion?.kind === "starting-point" && outcome.effectiveCoverage === "complete"
      ? { kind: "read", startingPoint: completion.startingPoint, outcome }
      : { kind: "read", startingPoint: null };
  }
  if (codeRead?.kind !== "local" || outcome.local?.receipt === undefined) return { kind: "read", startingPoint: null };
  if (codeRead.orderedRead !== null) {
    return creditOrderedRead(git, outcome, codeRead.baseTipSha, codeRead.orderedRead, standing);
  }
  if (outcome.effectiveCoverage === "incremental") return creditExactCorrection(outcome, codeRead.baseTipSha, standing);
  if (outcome.effectiveCoverage !== "complete") return { kind: "read", startingPoint: null };
  await git.beforeMergeBase?.();
  const result = await deriveLocalReadStartingPoint({ ...git, admittedHeadSha: headSha, observedBaseTipSha: codeRead.baseTipSha,
    read: { kind: "code-complete", comparison: null, input: buildLocalCompleteReviewInput(outcome.target.diffBaseSha, headSha) } });
  if (result.kind === "credited") return { kind: "read", startingPoint: result.startingPoint, outcome,
    observedMergeBase: { baseTipSha: codeRead.baseTipSha, headSha } };
  return result.reason === "admission-unavailable"
    ? { kind: "unavailable", detail: result.detail }
    : { kind: "read", startingPoint: null };
}

async function creditOrderedRead(git: LocalGit, outcome: ReviewOutcome, observedBaseTipSha: string,
  ordered: OrderedLocalRead, standing: StartingPointResult): Promise<StartingPointResult> {
  const { startingPoint, input } = ordered;
  const { headSha } = outcome.target;
  const difference = orderedReviewDifference(input);
  const [startingHeadSha, currentHeadSha] = difference.commits;
  if (startingHeadSha !== startingPoint.headSha || currentHeadSha !== headSha) {
    return { kind: "read", startingPoint: null };
  }
  const comparison = { trees: difference.trees, conflictedPaths: difference.conflictedPaths, startingHeadSha, currentHeadSha };
  const read: LocalReadConclusion = "wholeChange" in input
    ? { kind: "code-complete", comparison, input }
    : { kind: "code-difference", comparison, input };
  if (outcome.effectiveCoverage !== ("wholeChange" in input ? "complete" : "incremental")
    || (outcome.effectiveCoverage === "incremental" && !correctionFollows(outcome, standing))) {
    return { kind: "read", startingPoint: null };
  }
  await git.beforeMergeBase?.();
  const result = await deriveLocalReadStartingPoint({ ...git, admittedHeadSha: headSha, observedBaseTipSha, read });
  if (result.kind === "credited" && result.startingPoint.diffBaseSha === outcome.target.diffBaseSha) {
    return { kind: "read", startingPoint: result.startingPoint, outcome, observedMergeBase: { baseTipSha: observedBaseTipSha, headSha } };
  }
  return result.kind === "not-credited" && result.reason === "admission-unavailable"
    ? { kind: "unavailable", detail: result.detail }
    : { kind: "read", startingPoint: null };
}

function creditExactCorrection(outcome: ReviewOutcome, baseTipSha: string, standing: StartingPointResult): StartingPointResult {
  const { diffBaseSha, headSha } = outcome.target;
  // with the same ancestor as the observed tip, the two landing trees are exactly the two range endpoints
  if (standing.kind === "read" && standing.startingPoint !== null && correctionFollows(outcome, standing)
    && baseTipSha === diffBaseSha && baseTipSha === standing.startingPoint.diffBaseSha) {
    return { kind: "read", startingPoint: { diffBaseSha, headSha }, outcome };
  }
  return { kind: "read", startingPoint: null };
}

function correctionFollows(outcome: ReviewOutcome, standing: StartingPointResult): boolean {
  if (standing.kind !== "read" || standing.startingPoint === null) return false;
  const scope = outcome.correctionScope;
  const predecessor = standing.outcome;
  const basis = predecessor.effectiveCoverage === "complete" ? predecessor.target.headSha : predecessor.correctionScope?.basisHeadSha;
  return scope !== undefined && basis !== undefined && scope.basisHeadSha === basis
    && scope.predecessorProducerId === predecessor.attemptId && scope.predecessorHeadSha === standing.startingPoint.headSha
    && scope.headSha === outcome.target.headSha && predecessor.target.repositoryId === outcome.target.repositoryId;
}
