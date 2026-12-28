/** assess the change's accepted stop before policy reduces it */
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { cancelledLocalOutcome } from "../../../lib/store/kinds/review/decision/local-cancellation.js";
import { projectAcceptedReviewRisk, readAcceptedStop, readAcceptedStopPair } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { compareAcceptedStopToHead } from "../../../lib/git/accepted-stop-starting-point.js";
import type { ReviewComparisonOptions, ReviewComparisonVerdict, ReviewStartingPoint } from "../../../lib/git/review-comparison.js";
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import { canonicalDigest } from "../../../lib/kernel/index.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { readLatestReviewStartingPointEvidence } from "../../../lib/store/kinds/review/launch/starting-point.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { RepositoryDeliveryMemberLookup } from "../hosts/local/delivery-member-lookup.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import { LocalTargetDerivationError, readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { NativeOwnerAcceptedReviewTerminusSchema, type NativeOwnerAcceptedReviewTerminus } from "../policy/review-terminus.js";
import type { ReviewPolicyCommandRequest } from "../policy/review-policy-driver.js";
import type { ReviewClosure } from "../review-closure-schema.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import type { RoutedReviewObligation } from "../status.js";
import { describeAcceptedReviewRisk } from "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";

type StopInput = Pick<ReviewInvocationInput, "cwd" | "exec"> & {
  store: Store; owner: OwnerIdentity; repositoryId: string; headSha?: string; baseTipSha?: string; baseRef?: string;
  readObservedBaseTip?: () => Promise<string>;
} & Pick<ReviewComparisonOptions, "rawExec">;
type StopRecord = NonNullable<Awaited<ReturnType<typeof readAcceptedStop>>>;
type StopComparison = {
  stop: StopRecord;
  currentHeadSha: string;
  acceptedStop: NonNullable<ReviewClosure["acceptedStop"]>;
  comparison: ReviewComparisonVerdict;
  startingPoint?: ReviewStartingPoint;
  credited?: ReviewOutcome;
};

/** assess the owner's latest stop against what would land at the current head */
export async function readAcceptedStopComparison(input: StopInput): Promise<StopComparison | undefined> {
  const stop = await readAcceptedStop(input);
  if (stop === undefined) return undefined;
  const { offer } = stop.value.choice;
  const baseRef = input.baseRef ?? (await readConfigSettings(input.cwd)).settings["branch.base"].trim();
  const current = await readReviewLaunchHead(input);
  if (current.branch !== offer.branch
    || (input.headSha !== undefined && input.headSha !== current.headSha)
    || baseRef !== offer.baseRef) return undefined;
  const evidence = { ...input, outcomes: createReviewOutcomePort(input.store, input.owner) };
  const later = await readLatestReviewStartingPointEvidence(evidence, stop);
  if (later.kind === "unavailable") return blockedStop(stop, current.headSha, later.detail, "Restore the reviewed commits and retry.");
  if (later.startingPoint !== null) return undefined;
  return compareAcceptedStop(input, stop, current.headSha, evidence);
}

async function compareAcceptedStop(input: StopInput, stop: StopRecord, currentHeadSha: string,
  evidence: Parameters<typeof readLatestReviewStartingPointEvidence>[0]): Promise<StopComparison> {
  const { offer } = stop.value.choice;
  const decisionKey = reviewDecisionKey(stop.value);
  const observedTip = input.baseTipSha ?? await (input.readObservedBaseTip?.()
    ?? readLocalReviewBaseTip({ ...input, baseRef: offer.baseRef })).catch((error: unknown) => {
      if (error instanceof LocalTargetDerivationError && error.reason === "unavailable-base-tip") return undefined;
      throw error;
    });
  if (observedTip === undefined) return blockedStop(stop, currentHeadSha, "The live base tip is unavailable.", "Fetch the base branch and retry.");
  const startingPoint = await readAcceptedStopPair(input, stop.value.choice);
  const earlier = await readLatestReviewStartingPointEvidence(evidence);
  const credited = earlier.kind === "read" && earlier.startingPoint !== null ? earlier.outcome : undefined;
  const assessment = await compareAcceptedStopToHead({ ...input, startingPoint, currentHeadSha,
    baseTipSha: observedTip, hasConcludedRead: credited !== undefined,
    treatmentContext: offer.vehicle === "singleton" ? workUnitPathTreatmentContext(input.owner.name) : {} });
  const facts = { stop, currentHeadSha, startingPoint, credited };
  if (assessment.kind === "holds") return { ...facts, acceptedStop: { kind: "holds", decisionKey, risk: projectAcceptedReviewRisk(stop.value) },
    comparison: { kind: "carries" } };
  if (assessment.kind === "blocked") return { ...facts, acceptedStop: { kind: "blocked", decisionKey }, comparison: assessment.comparison };
  if (assessment.next === "new-starting-point") return { ...facts, acceptedStop: { kind: "lost", decisionKey },
    comparison: { kind: "could-not-run", reason: "starting-point-lost", detail: assessment.detail,
      recovery: { kind: "new-starting-point", remedy: assessment.remedy } } };
  if (earlier.kind === "unavailable") return blockedStop(stop, currentHeadSha, earlier.detail, "Restore the reviewed commits and retry.");
  const { comparison, next } = assessment;
  const differenceKey = canonicalDigest({ domain: "arc.review.stop-difference/v1",
    decisionKey, trees: comparison.trees, conflictedPaths: comparison.conflictedPaths });
  return { ...facts, acceptedStop: { kind: "ended", decisionKey, differenceKey, next }, comparison };
}

function blockedStop(stop: StopRecord, currentHeadSha: string, detail: string, remedy: string): StopComparison {
  return { stop, currentHeadSha, acceptedStop: { kind: "blocked", decisionKey: reviewDecisionKey(stop.value) },
    comparison: { kind: "could-not-run", reason: "git-failure", detail, recovery: { kind: "retry", remedy } } };
}

/** project the driver authority for a standing stop */
export async function readStandingAcceptedStop(input: StopInput): Promise<NativeOwnerAcceptedReviewTerminus | undefined> {
  const standing = await readAcceptedStopComparison(input);
  if (standing?.acceptedStop.kind !== "holds") return undefined;
  const { value } = standing.stop;
  return NativeOwnerAcceptedReviewTerminusSchema.parse({ schemaVersion: 2, semanticsVersion: "review-terminus/v2",
    kind: "owner-accepted", lane: "standard", decisionKey: reviewDecisionKey(value),
    owner: value.choice.offer.owner, acceptedBy: value.decidedBy, completedPasses: value.choice.offer.passCount });
}

async function latestLaunchedLocalFailure(input: { store: Store; owner: OwnerIdentity; repositoryId: string; headSha: string }) {
  const { store, owner, repositoryId, headSha } = input;
  const launches = (await listLiveReviewLaunches(store, owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === repositoryId);
  const requests = reviewLaunchRequestIds(launches);
  if (requests.size === 0) return undefined;
  const outcomes = await createReviewOutcomePort(store, owner).list();
  if (outcomes.status !== "complete") throw reviewFactListingError(outcomes);
  const latest = outcomes.records.map(record => record.value).filter(value => value.lane === "standard"
    && value.lineage.kind !== "delivery-member"
    && value.target.repositoryId === repositoryId && value.target.headSha === headSha
    && requests.has(reviewOutcomeLaunchRequestId(value) ?? ""))
    .sort((a, b) => b.logicalPass - a.logicalPass || b.retryGeneration - a.retryGeneration)[0];
  return latest?.local !== undefined && latest.outcome === "terminal-failure" ? latest : undefined;
}

/** recover the launched local failure which still owns review at this exact head */
export async function readAttestedLocalFailure(input: Parameters<typeof latestLaunchedLocalFailure>[0]): Promise<ReviewOutcome | undefined> {
  const latest = await latestLaunchedLocalFailure(input);
  if (latest === undefined || await cancelledLocalOutcome(createReviewDecisionPort(input.store, input.owner), latest)) return undefined;
  return latest;
}

/** corroborate a caller's source failure against the exact cancelled request at this head */
export async function readCancelledPolicyFailure(input: Omit<Parameters<typeof latestLaunchedLocalFailure>[0], "headSha">,
  request: Pick<ReviewPolicyCommandRequest, "lane" | "target" | "attempts">): Promise<string | undefined> {
  const attempt = request.attempts.at(-1);
  if (request.lane !== "standard" || attempt?.outcome !== "terminal-failure") return undefined;
  const latest = await latestLaunchedLocalFailure({ ...input, headSha: request.target.headSha });
  if (latest === undefined || latest.source.sourceId !== attempt.sourceId) return undefined;
  return await cancelledLocalOutcome(createReviewDecisionPort(input.store, input.owner), latest) ? attempt.sourceId : undefined;
}

/** route a failed run through the driver even when the caller omitted it from the attempt list */
export async function readAcceptedStopFailure(input: StopInput, request: ReviewPolicyCommandRequest) {
  if (request.standardReview.obligation === "exempt") return undefined;
  const stop = await readStandingAcceptedStop({ ...input, headSha: request.target.headSha });
  if (stop === undefined) return undefined;
  return readAttestedLocalFailure({ ...input, headSha: request.target.headSha });
}

/** name a standing stop in status while preserving an attested failure at the current head */
export async function projectAcceptedStopStatus(input: StopInput, stop: StopComparison | undefined): Promise<RoutedReviewObligation | undefined> {
  if (stop?.acceptedStop.kind !== "holds" || stop.acceptedStop.risk === undefined) return undefined;
  const { acceptedStop, comparison } = stop;
  const failed = await readAttestedLocalFailure({ ...input, headSha: stop.currentHeadSha });
  return failed === undefined ? { state: "settled", detail: describeAcceptedReviewRisk(stop.acceptedStop.risk), acceptedStop, comparison }
    : { state: "blocked", detail: "Resolve the failed local review before retrying status.", acceptedStop, comparison };
}

/** read the same delivery intent used to select the pre-publication vehicle */
export async function hasDeliveryReviewPlan(input: Pick<ReviewInvocationInput, "cwd" | "exec" | "store"> & {
  owner: OwnerIdentity; baseRef: string;
}): Promise<boolean> {
  if (input.owner.type !== "work-item") return false;
  const plan = await new RepositoryDeliveryMemberLookup({ ...input, readOnly: true }).resolveReservationRecords(
    input.owner.name, { status: "established", ref: `refs/heads/${input.baseRef}` });
  if (plan.status === "unavailable") throw new ReviewOwnerSelectionError(
    "invalid-input", "The delivery plan could not be resolved for this review.",
    { text: "Restore the work unit's delivery records and retry." });
  return plan.status !== "absent";
}

/** tell whether this native review vehicle takes authority from its launches */
export async function usesLaunchedReviewAuthority(input: ReviewInvocationInput, lineage: LaneSubjectLineage): Promise<boolean> {
  const { workItem: owner, store } = input;
  if (store?.capabilities.stateOffBranch !== true || owner?.type !== "work-item" || lineage.kind === "delivery-member") return false;
  const { settings } = await readConfigSettings(input.cwd);
  if (lineage.kind === "head-bound" && lineage.vehicleKind === "errand") return settings["branch.protection"] === "full";
  return !await hasDeliveryReviewPlan({ ...input, owner, baseRef: settings["branch.base"].trim() });
}

/** provide a fresh admission route when the named producer is only history */
export function olderReviewProducer(): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", "This older review is not named by a launch.",
    { text: "Start a fresh review. Run arc review changeset resolve with forLaunch set to true, then pass its sizedAt binding "
      + "in the launch input to arc review local prepare or arc review hosted request. Inspect the sizing request schema",
    argv: ["arc", "review", "changeset", "resolve", "--schema"] });
}
