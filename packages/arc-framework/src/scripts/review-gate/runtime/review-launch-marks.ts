/** derive the author's marks from the launched history and the live comparison */
import { isDeepStrictEqual } from "node:util";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import type { Store } from "../../../lib/store/contract.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import type { StoredReviewFact } from "../core/ports.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import type { ReviewFixRoundApproval } from "../../../lib/store/kinds/review/launch/schema.js";
import { stopEndsCriteriaRead, stopNamesEveryFix } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { readAcceptedStopComparison } from "./accepted-stop-policy.js";
import { listAdversarialPasses } from "./adversarial-record-command.js";
import { resolveReviewLaunchInvocation, type ReviewInvocationInput } from "./invocation.js";
import { criteriaStandSince, isCriteriaWalkLaunch, walkedUnchanged, type SingletonLaunch } from "./review-launch-amendment.js";
import { readReviewLaunchHead, readReviewLaunchSource } from "./review-launch-source.js";
import { compareStandingReviewEvidence } from "./standing-review-comparison.js";

type SingletonBasis = Extract<ReviewLaunchBasis, { kind: "singleton" }>;
type MarkInvocation = Pick<ReviewInvocationInput, "cwd" | "exec"> & { store: Store };
type MarkedHead = Pick<ReviewTarget, "repositoryId" | "headSha" | "baseRef">;

function pendingMarks(launch: SingletonLaunch): boolean {
  return launch.criteriaMarking === "re-mark-after-read" || launch.criteriaMarking === "re-mark-required";
}

function witnessedMarks(launch: SingletonLaunch): boolean {
  return !pendingMarks(launch) && launch.criteriaMarking !== "accepted-unconfirmed";
}

/** the launches since the last witnessed marks that still await their re-marking */
function awaitingMarks(launches: readonly SingletonLaunch[]): SingletonLaunch[] {
  const lastMarked = launches.filter(witnessedMarks).at(-1);
  return launches.slice(lastMarked === undefined ? 0 : launches.indexOf(lastMarked) + 1).filter(pendingMarks);
}

/** the launches whose marks still stand: each criterion it marked unchanged in the artifacts as they are now */
async function markLaunches(store: Store, basis: SingletonBasis, repositoryId: string): Promise<StoredReviewFact<SingletonLaunch>[]> {
  const launches = (await listLiveReviewLaunches(store, basis.owner)).flatMap(record => {
    const { value } = record;
    return value.repositoryId === repositoryId && "criteria" in value && value.criteria.length > 0 ? [{ ...record, value }] : [];
  });
  const stands = criteriaStandSince(store, basis.owner, basis.artifacts);
  const standing = await Promise.all(launches.map(record => stands(record.value)));
  return launches.filter((_, index) => standing[index]);
}

/** find the latest marks bound to these artifact versions */
export async function readPriorLaunchMarks(store: Store, basis: SingletonBasis,
  repositoryId: string): Promise<SingletonLaunch | undefined> {
  return (await markLaunches(store, basis, repositoryId)).map(record => record.value).filter(witnessedMarks).at(-1);
}

/** recover a launch still awaiting re-marking without opening another review */
export async function readMarkingToResume(input: MarkInvocation, basis: SingletonBasis, target: ReviewTarget):
Promise<StoredReviewFact<SingletonLaunch> | undefined> {
  const latest = (await markLaunches(input.store, basis, target.repositoryId)).at(-1);
  if (latest === undefined || !pendingMarks(latest.value) || await hasAcceptedFixMarks(input, basis, target)) return undefined;
  if (latest.value.binding.singleton.headSha === target.headSha) return latest;
  if (latest.value.codeRead === undefined) return undefined;
  const { comparison, credited } = await compareLaunchMarks(input, basis, target);
  return comparison.kind === "carries" && credited !== undefined
    && reviewOutcomeLaunchRequestId(credited) === latest.value.codeRead.requestId ? latest : undefined;
}

/** test whether the last credited code read carries to the sized head */
export async function compareLaunchMarks(input: MarkInvocation, basis: SingletonBasis, target: MarkedHead) {
  const { owner } = basis;
  return compareStandingReviewEvidence({ ...input, owner, repositoryId: target.repositoryId,
    outcomes: createReviewOutcomePort(input.store, owner), currentHeadSha: target.headSha,
    treatmentContext: workUnitPathTreatmentContext(owner.name),
    readBaseTip: () => readLocalReviewBaseTip({ ...input, baseRef: target.baseRef }) });
}

/** find the holding stop that accepts the marks unconfirmed through its fixes, and names every fix a launch is made for */
export async function hasAcceptedFixMarks(input: MarkInvocation, basis: SingletonBasis, target: MarkedHead,
  answers?: ReviewLaunchRequest["postPublicationFixes"], approval?: ReviewFixRoundApproval): Promise<boolean> {
  const choice = (await readMarkingStop(input, basis, target))?.stop.value.choice;
  return choice !== undefined && choice.offer.fixes.length > 0 && stopNamesEveryFix(choice, answers, approval);
}

/** find the holding stop that already ended the criteria read a launch for these fixes would ask for */
export async function hasDeclinedCriteriaRead(input: MarkInvocation, basis: SingletonBasis, target: MarkedHead,
  answers: ReviewLaunchRequest["postPublicationFixes"], approval?: ReviewFixRoundApproval): Promise<boolean> {
  if (answers === undefined) return false;
  const stop = await readMarkingStop(input, basis, target);
  if (stop === undefined || !stopEndsCriteriaRead(stop.stop.value.choice, answers, approval)) return false;
  // a read that a changed design or criterion owes as well stays owed
  const walks = (await listLiveReviewLaunches(input.store, basis.owner)).map(record => record.value).filter(isCriteriaWalkLaunch)
    .filter(launch => launch.repositoryId === target.repositoryId);
  return walkedUnchanged(input.store, basis.owner, basis.artifacts, walks);
}

async function readMarkingStop(input: MarkInvocation, basis: SingletonBasis, target: MarkedHead) {
  const stop = await readAcceptedStopComparison({ ...input, owner: basis.owner, repositoryId: target.repositoryId,
    headSha: target.headSha, baseRef: target.baseRef });
  return stop?.acceptedStop.kind === "holds" ? stop : undefined;
}

/**
 * what a fix head that no code read follows asks of the author's marks.
 *
 * they are `kept` where the comparison carries or an accepted stop leaves them, `awaited` where they still wait for
 * the re-marking an earlier launch ordered, and `made-again` where the fix changed what they were made on.
 */
export type FixHeadMarks = "kept" | "awaited" | "made-again";

/** read what the marks need at a recorded fix's head, by the rules its next launch applies */
export async function readFixHeadMarks(options: ReviewInvocationInput, headSha: string): Promise<FixHeadMarks> {
  const input = resolveReviewLaunchInvocation(options);
  const { branch } = await readReviewLaunchHead(input);
  const { basis } = await readReviewLaunchSource(input, branch);
  if (basis.kind !== "singleton") return "made-again";
  const [repositoryId, { settings }] = await Promise.all([input.projectId(), readConfigSettings(input.cwd)]);
  const target = { repositoryId, headSha, baseRef: settings["branch.base"] };
  if (await hasAcceptedFixMarks(input, basis, target)) return "kept";
  const launches = (await markLaunches(input.store, basis, repositoryId)).map(record => record.value);
  if (launches.length === 0 || (await compareLaunchMarks(input, basis, target)).comparison.kind !== "carries") return "made-again";
  return awaitingMarks(launches).length > 0 ? "awaited" : "kept";
}

function markingRefusal(condition: string, text: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition, { text });
}

function requireMovedFirstWalk(launches: readonly SingletonLaunch[], basis: SingletonBasis, target: ReviewTarget,
  previous: ReviewLaunchRequest["previousSizing"]): void {
  if (previous === undefined || previous.headSha === target.headSha || previous.repositoryId !== target.repositoryId
    || !isDeepStrictEqual(previous.basis, basis) || launches.some(launch => launch.codeRead !== undefined
      || launch.criteriaRead !== undefined)) {
    throw markingRefusal("There is no unfinished re-marking or earlier sizing for the first walk at this head.",
      "Resume the recorded read or skip, or supply the stale walk's sizedAt as previousSizing and the current sizedAt before the first look.");
  }
}

async function requireCriteriaPasses(input: MarkInvocation, basis: SingletonBasis, pending: readonly SingletonLaunch[]): Promise<void> {
  const reads = new Map(pending.flatMap(launch => launch.criteriaRead === undefined ? [] : [[launch.criteriaRead.fixesOf, launch] as const]));
  if (reads.size === 0) return;
  const passes = await listAdversarialPasses(input.store, basis.owner, "criteria");
  const recorded = new Set(passes.flatMap(({ pass }) => "launchId" in pass ? [pass.launchId] : []));
  for (const launch of reads.values()) {
    if (!recorded.has(launch.id)) throw markingRefusal(`Record the criteria pass for launch ${launch.id} before re-marking.`,
      "Finish the bounded criteria read and record its result, then retry the marks-only launch.");
  }
}

/** whether the head moved past a launch with code review off, so no read stands between the change and its new marks */
async function movedWithReviewOff(input: MarkInvocation, latest: SingletonLaunch | undefined, target: ReviewTarget): Promise<boolean> {
  if (latest === undefined || latest.binding.singleton.headSha === target.headSha) return false;
  const { settings } = await readConfigSettings(input.cwd);
  return resolveConfiguredLanePolicy({ lane: "standard", settings }).sources.length === 0;
}

async function requireReviewForMarks(input: MarkInvocation, basis: SingletonBasis, target: ReviewTarget,
  pending: readonly SingletonLaunch[], latest: SingletonLaunch, unread: { codeStopped: boolean; reviewOff: boolean }): Promise<void> {
  const { codeStopped, reviewOff } = unread;
  const noReadAtHead = latest.criteriaMarking === "re-mark-required" && latest.binding.singleton.headSha === target.headSha;
  if (noReadAtHead && !codeStopped) return;
  await requireCriteriaPasses(input, basis, pending);
  if (codeStopped) return;
  const code = pending.filter(launch => launch.codeRead !== undefined).at(-1)?.codeRead;
  if (code === undefined && latest.owedCodeRead !== undefined && latest.criteriaRead === undefined) {
    throw markingRefusal("The code read is owed on the pull request.", "Conclude the hosted read before re-marking.");
  }
  if (code === undefined && latest.binding.singleton.headSha === target.headSha) return;
  const { comparison, credited } = await compareLaunchMarks(input, basis, target);
  if (code !== undefined && (credited === undefined || reviewOutcomeLaunchRequestId(credited) !== code.requestId)) {
    throw markingRefusal("The launched code read has no credited conclusion.",
      "Finish or retry the launched read, then resume the marks-only launch at the current head.");
  }
  if (latest.binding.singleton.headSha !== target.headSha && comparison.kind !== "carries" && !reviewOff) {
    throw markingRefusal("The new head has no carried review for this re-marking.",
      "Launch the read or record the skip against the current sized head, then retry the marks-only launch.");
  }
}

/** recover the missing witness from concluded reads or a recorded skip, with exact replay after a successful write */
export async function observeMarksWitness(input: MarkInvocation, basis: SingletonBasis, target: ReviewTarget, request: ReviewLaunchRequest):
Promise<{ latest?: SingletonLaunch; replay?: StoredReviewFact<SingletonLaunch> }> {
  const records = await markLaunches(input.store, basis, target.repositoryId);
  const launches = records.map(({ value }) => value);
  const pending = awaitingMarks(launches);
  const stop = await readMarkingStop(input, basis, target);
  if (stop !== undefined && stop.stop.value.choice.offer.fixes.length > 0) {
    throw markingRefusal("The Owner accepted the earlier marks unconfirmed with these fixes.",
      "Keep those marks and continue under the accepted stop.");
  }
  const latest = records.at(-1);
  if (latest?.value.criteriaMarking === "re-marked" && latest.value.binding.singleton.headSha === target.headSha) {
    return { latest: latest.value, replay: latest };
  }
  const pendingLaunch = pending.at(-1);
  const reviewOff = await movedWithReviewOff(input, latest?.value, target);
  const markedHead = latest?.value.binding.singleton.headSha;
  const stopLeavesMarksOwed = stop !== undefined && markedHead !== undefined
    && markedHead !== target.headSha && markedHead !== stop.stop.value.choice.pair.headSha;
  if (pendingLaunch !== undefined) {
    await requireReviewForMarks(input, basis, target, pending, pendingLaunch, { codeStopped: stop !== undefined, reviewOff });
  } else if (!reviewOff && !stopLeavesMarksOwed) requireMovedFirstWalk(launches, basis, target, request.previousSizing);
  return { latest: latest?.value };
}
