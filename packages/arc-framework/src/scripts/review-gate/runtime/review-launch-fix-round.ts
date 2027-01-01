/**
 * carry a fix round into the next launch, which writes the round's answers once.
 *
 * the round names its criteria fixes and the Owner's answers for a published singleton's fixes; the launch derives its
 * criteria fix read and witness and its post-publication answers from them. A launch that already holds the approval's answers
 * at this head is the same launch, replayed; one anywhere else, or an accepted stop that holds them, ended the round.
 *
 * @module
 */
import { isDeepStrictEqual } from "node:util";
import type { GitExec } from "../../../lib/git/exec.js";
import { isGitProcessError } from "../../../lib/git/process-error.js";
import { sameOwner } from "../../../lib/store/identity.js";
import { readAcceptedStop } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { createReviewEvidencePort } from "../../../lib/store/kinds/review/evidence/access.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import type { ReviewFixRoundApproval, ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import type { StoredReviewFact } from "../core/ports.js";
import { fixRoundApproval, parseReviewFixRound, type ReviewFixRound } from "../core/review-fix-round.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { AcceptedStopOffer } from "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";

type LaunchInput = ReviewInvocationInput & ReviewInvocationContext;
type Carried = { request: ReviewLaunchRequest; approval?: ReviewFixRoundApproval; recorded?: StoredReviewFact<ReviewLaunch> };
type RoundLaunch = { target: ReviewTarget; answers: ReviewLaunchRequest["postPublicationFixes"]; requestId?: string };

function refused(condition: string, text: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition, { text });
}

function launchHead(launch: ReviewLaunch): string {
  return launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha;
}

async function holds(exec: GitExec, cwd: string, ancestor: string, descendant: string): Promise<boolean> {
  if (ancestor === descendant) return true;
  try {
    await exec("git", ["merge-base", "--is-ancestor", ancestor, descendant], { cwd, objectAccess: "local-only" });
    return true;
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return false;
    throw error;
  }
}

/** a code round's answers belong to its recorded fix, so the launch must stand at a head that holds it */
async function requirePerformedFix(input: LaunchInput, round: ReviewFixRound, owner: ReviewLaunchBasis["owner"],
  target: ReviewTarget): Promise<void> {
  if (round.code === undefined) return;
  const { dispositionSetId } = round.code;
  const evidence = await createReviewEvidencePort(input.store, owner).read(dispositionSetId);
  const produced = evidence?.value.performance?.producedHeadSha;
  if (produced === undefined) {
    throw refused(`The fix round's approved set ${dispositionSetId} has no recorded verified fix.`,
      "Submit the verified fix with arc review respond and the same fixRound, then retry the launch.");
  }
  if (!await holds(input.exec, input.cwd, produced, target.headSha)) {
    throw refused(`Head ${target.headSha} does not hold the round's verified fix at ${produced}.`,
      "Launch at the fix head or a head that descends from it.");
  }
}

function derivedAnswers(request: ReviewLaunchRequest, round: ReviewFixRound): ReviewLaunchRequest["postPublicationFixes"] {
  const answers = [...request.postPublicationFixes ?? [], ...round.answers ?? []];
  const repeated = answers.find((answer, index) => answers.findIndex(other => other.fixId === answer.fixId) !== index);
  if (repeated !== undefined) {
    throw refused(`Fix ${repeated.fixId} is answered both by the fix round and by postPublicationFixes.`,
      "Leave its answers to the fix round, which carries the Owner's reply, and retry the launch.");
  }
  return answers.length === 0 ? undefined : answers;
}

function namesRound(launch: ReviewLaunch, answers: ReviewLaunchRequest["postPublicationFixes"],
  approval: ReviewFixRoundApproval | undefined): boolean {
  if (!("postPublicationFixes" in launch)) return false;
  return launch.fixRoundApproval === undefined || approval === undefined
    ? isDeepStrictEqual(launch.postPublicationFixes, answers)
    : isDeepStrictEqual(launch.fixRoundApproval, approval);
}

function offerNamesRound(offer: AcceptedStopOffer, round: ReviewFixRound): boolean {
  const { code, criteria } = round;
  return sameOwner(round.owner, offer.owner) && round.repositoryId === offer.repositoryId
    && (code === undefined || offer.fixes.some(fix => fix.kind === "code" && fix.dispositionSetId === code.dispositionSetId))
    && (criteria === undefined || offer.fixes.some(fix => fix.kind === "criteria" && fix.pass === criteria.pass
      && criteria.findingIds.every(id => fix.findingIds.includes(id))));
}

/**
 * the launch the round's answers were already written by, or an end the round already reached.
 *
 * the launch holding the answers is the round's own while it is the owner's latest and stands at this head, so a
 * restart after its write replays it; once a later launch or another head follows, the round has ended.
 */
async function priorWrite(input: LaunchInput, owner: ReviewLaunchBasis["owner"], round: ReviewFixRound,
  launch: RoundLaunch): Promise<StoredReviewFact<ReviewLaunch> | undefined> {
  const { answers } = round;
  if (answers === undefined) return undefined;
  const live = input.reads?.live ?? input.store;
  const launches = await listReviewLaunches(live, owner);
  const approval = fixRoundApproval(round);
  const { target, requestId } = launch;
  const prior = launches.find(({ value }) => value.repositoryId === target.repositoryId && namesRound(value, answers, approval));
  const ended = "Launch without the fixRound; its answers are recorded once.";
  if (prior !== undefined) {
    const { value } = prior;
    if (launches.at(-1) === prior && launchHead(value) === target.headSha
      && (requestId === undefined || value.codeRead?.requestId === requestId)
      && "postPublicationFixes" in value && isDeepStrictEqual(value.postPublicationFixes, launch.answers)) return prior;
    throw refused(`The fix round has ended: launch ${value.id} recorded its answers at ${launchHead(value)}.`, ended);
  }
  const stop = await readAcceptedStop({ store: live, owner, repositoryId: target.repositoryId });
  const stopped = stop?.value.choice;
  // the stop may hold answers for fixes outside the round beside the round's own
  if (stop !== undefined && stopped !== undefined && offerNamesRound(stopped.offer, round)
    && answers.every(answer => stopped.postPublicationFixes?.some(held => isDeepStrictEqual(held, answer)) === true)) {
    throw refused(`The fix round has ended: the accepted stop at ${stop.value.subject.headSha} recorded its answers.`, ended);
  }
  return undefined;
}

/**
 * the launch request a fix round reaches, and the launch that already wrote its answers here.
 *
 * the round's criteria fixes name the bounded criteria read and the witness of those fixes; the answers join any the
 * caller gives for a fix the round does not carry.
 */
export async function carryFixRound(submitted: ReviewLaunchRequest, input: LaunchInput,
  basis: ReviewLaunchBasis, target: ReviewTarget, requestId?: string): Promise<Carried> {
  if (submitted.fixRound === undefined) return { request: submitted };
  const round = parseReviewFixRound(submitted.fixRound);
  if (!sameOwner(round.owner, basis.owner) || round.repositoryId !== target.repositoryId) {
    throw refused(`The fix round belongs to ${round.owner.name} in project ${round.repositoryId}, and this checkout's launch `
      + `belongs to ${basis.owner.name} in project ${target.repositoryId}.`, `Run the launch in ${round.owner.name}'s checkout.`);
  }
  await requirePerformedFix(input, round, basis.owner, target);
  const postPublicationFixes = derivedAnswers(submitted, round);
  const { criteria } = round;
  const request = { ...submitted,
    ...(postPublicationFixes === undefined ? {} : { postPublicationFixes }),
    ...(criteria === undefined ? {} : { criteriaFixesOf: criteria.pass, criteriaFixWitness: criteria }) };
  const recorded = await priorWrite(input, basis.owner, round, { target, answers: postPublicationFixes, requestId });
  return { request, approval: round.answers === undefined ? undefined : fixRoundApproval(round), recorded };
}

/**
 * the stop's answers where the round's fixes end at the stop and no launch follows them.
 *
 * the round must be this offer's: its owner, and fixes among those the offer names. Answers the Owner also gives by
 * hand must be the round's own, but for the fixes the offer names that no finding asked for, which join them.
 */
export function fixRoundStopAnswers(fixRound: string | undefined, offer: AcceptedStopOffer,
  given: ReviewLaunchRequest["postPublicationFixes"]): ReviewLaunchRequest["postPublicationFixes"] {
  if (fixRound === undefined) return given;
  const round = parseReviewFixRound(fixRound);
  if (!offerNamesRound(offer, round)) {
    throw refused("The fix round names fixes or an owner this stop's offer does not.",
      "Accept the offer the round's own release printed, with that round's fixRound.");
  }
  const unasked = given?.filter(({ fixId }) => offer.unaskedFixes?.includes(fixId)) ?? [];
  const byHand = given?.filter(answer => !unasked.includes(answer)) ?? [];
  if (byHand.length > 0 && !isDeepStrictEqual(byHand, round.answers)) {
    throw refused("The judgment's postPublicationFixes differ from the fix round's answers.",
      "Leave the answers to the fix round, which carries the Owner's reply, and retry the acceptance.");
  }
  const answers = [...round.answers ?? [], ...unasked];
  return answers.length === 0 ? undefined : answers;
}

/** a stop records the round's answers only where no launch already holds them */
export async function requireUnlaunchedAnswers(store: LaunchInput["store"], owner: ReviewLaunchBasis["owner"],
  answers: ReviewLaunchRequest["postPublicationFixes"], fixRound?: string): Promise<void> {
  if (answers === undefined) return;
  const approval = fixRound === undefined ? undefined : fixRoundApproval(parseReviewFixRound(fixRound));
  const prior = (await listReviewLaunches(store, owner)).find(({ value }) => namesRound(value, answers, approval));
  if (prior === undefined) return;
  throw refused(`The fix round has ended: launch ${prior.value.id} recorded its answers at ${launchHead(prior.value)}.`,
    "Accept the stop without the fixRound; its answers are recorded once.");
}
