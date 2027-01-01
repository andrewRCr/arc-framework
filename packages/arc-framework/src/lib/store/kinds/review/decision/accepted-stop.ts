/** recover accepted stops and their exact stored fix witnesses */
import { applyAcceptedStopFix } from "../../../../git/accepted-stop-starting-point.js";
import type { GitExec } from "../../../../git/exec.js";
import type { ReviewStartingPoint } from "../../../../git/review-comparison.js";
import { readAncestry } from "../../../../work-unit/git-decomposition-object-readers.js";
import type { Store } from "../../../contract.js";
import { sameOwner, type OwnerIdentity } from "../../../identity.js";
import type { StoredReviewFact } from "../../../../../scripts/review-gate/core/ports.js";
import { reviewFactListingError } from "../fact-access.js";
import { isLiveReviewVehicle, readLiveReviewVehicle } from "../live-vehicle.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../launch/access.js";
import type { ReviewFixRoundApproval, ReviewLaunch } from "../launch/schema.js";
import { reviewOutcomeLaunchRequestId } from "../launch/request-id.js";
import { createReviewResponsePort } from "../evidence-root-selection/responses.js";
import type { ReviewEvidence } from "../evidence/schema.js";
import { createReviewDecisionPort } from "./access.js";
import { reviewDecisionKey } from "./key.js";
import type { ReviewDecision } from "./schema.js";
import { acceptedStopDisclosure, AcceptedReviewRiskSchema, type AcceptedReviewRisk } from "./accepted-stop-schema.js";

export type AcceptedStopChoice = Extract<ReviewDecision["choice"], { kind: "accepted-stop" }>;
type Choice = AcceptedStopChoice;
type Stop = ReviewDecision & { choice: Choice };
type OwnerContext = { store: Store; owner: OwnerIdentity; repositoryId: string };
type StopContext = OwnerContext & { cwd: string; exec: GitExec };
type CodeFix = Extract<Choice["offer"]["fixes"][number], { kind: "code" }>;

/** disclose the accepted risk from the exact Owner decision */
export function projectAcceptedReviewRisk(value: Stop): AcceptedReviewRisk {
  const { offer, covers, reason, unconfirmedCriteria } = value.choice;
  return AcceptedReviewRiskSchema.parse({ outcome: "accepted-risk", decisionKey: reviewDecisionKey(value),
    acceptedPassCount: offer.passCount, covers, reason, fixes: offer.fixes, withdrawals: offer.withdrawals,
    unaskedFixes: offer.unaskedFixes,
    ...(offer.vehicle === "singleton" && offer.fixes.length > 0 ? { criteriaMarks: "accepted-unconfirmed" } : {}),
    unconfirmedCriteria, ...acceptedStopDisclosure });
}

function isAcceptedStop(record: StoredReviewFact<ReviewDecision>): record is StoredReviewFact<Stop> {
  return record.value.choice.kind === "accepted-stop";
}

async function readStopDecisions(input: OwnerContext) {
  const listing = await createReviewDecisionPort(input.store, input.owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const stops = listing.records.filter(isAcceptedStop).filter(({ value: { choice: { offer } } }) =>
    offer.repositoryId === input.repositoryId && sameOwner(offer.owner, input.owner));
  const current = stops.length === 0 ? undefined : await readLiveReviewVehicle(input.store, input.owner);
  return {
    stops: stops.filter(({ value }) => isLiveReviewVehicle(current, value.choice.offer.vehicle)),
    withdrawn: new Set(listing.records.flatMap(({ value }) =>
      value.choice.kind === "withdrawal" ? [value.choice.decisionKey] : [])),
  };
}

/** find the owner's hosted launches whose pre-admission or ambiguous state a recorded stop supersedes */
export async function readStoppedHostedLaunches(input: OwnerContext, launches: readonly ReviewLaunch[]): Promise<ReadonlySet<string>> {
  return readStoppedReviewLaunches(input, launches.filter(launch => launch.codeRead?.kind === "hosted"));
}

/** find the code launch intents superseded by a stop at their head */
export async function readStoppedReviewLaunches(input: OwnerContext, launches: readonly ReviewLaunch[]): Promise<ReadonlySet<string>> {
  if (!launches.some(launch => launch.codeRead !== undefined)) return new Set();
  const { stops } = await readStopDecisions(input);
  return new Set(launches.filter(launch => {
    const { binding, codeRead } = launch;
    if (launch.repositoryId !== input.repositoryId || codeRead === undefined) return false;
    const head = codeRead.kind === "hosted" ? codeRead.admission.headSha
      : binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha;
    return stops.some(({ value }) =>
      isLiveReviewVehicle(value.choice.offer.vehicle, binding.kind) && value.choice.offer.pair.headSha === head
      && Date.parse(launch.recordedAt) <= Date.parse(value.decidedAt ?? ""));
  }).map(launch => launch.id));
}

type FixAnswers = readonly { fixId: string }[];

/**
 * whether the stop names each of these fixes, through its finding or as one no finding asked for. two approvals can share
 * a finding's label, so where the launch records its approval the stop must name that one
 */
export function stopNamesEveryFix({ offer }: Choice, answers: FixAnswers = [], approval?: ReviewFixRoundApproval): boolean {
  const named = offer.fixes.filter(fix => approval === undefined || (fix.kind === "code"
    ? fix.dispositionSetId === approval.codeDispositionSetId : fix.pass === approval.criteria?.pass));
  const ids = new Set([...named.flatMap(fix => fix.findingIds), ...offer.unaskedFixes ?? []]);
  return answers.every(({ fixId }) => ids.has(fixId));
}

/** whether the stop ends a criteria read asked for over these fixes, naming each of them and one no finding asked for */
export function stopEndsCriteriaRead(choice: Choice, answers: FixAnswers = [], approval?: ReviewFixRoundApproval): boolean {
  return answers.some(({ fixId }) => choice.offer.unaskedFixes?.includes(fixId) === true) && stopNamesEveryFix(choice, answers, approval);
}

/** of the launches a stop may end the criteria read of, those a later stop ended by naming their fixes */
export async function readStoppedCriteriaReads(input: OwnerContext, launches: readonly ReviewLaunch[]): Promise<ReadonlySet<string>> {
  if (launches.length === 0) return new Set();
  const { stops, withdrawn } = await readStopDecisions(input);
  const standing = stops.filter(({ value }) => !withdrawn.has(reviewDecisionKey(value)));
  return new Set(launches.filter(launch => "postPublicationFixes" in launch
    && standing.some(({ value }) => stopEndsCriteriaRead(value.choice, launch.postPublicationFixes, launch.fixRoundApproval)
      && Date.parse(launch.recordedAt) <= Date.parse(value.decidedAt ?? ""))).map(launch => launch.id));
}

/** take the latest unwithdrawn stop for this repository and owner generation */
export async function readAcceptedStop(input: OwnerContext): Promise<StoredReviewFact<Stop> | undefined> {
  const { stops, withdrawn } = await readStopDecisions(input);
  const newest = stops.sort((a, b) => Date.parse(b.value.decidedAt ?? "") - Date.parse(a.value.decidedAt ?? "")
    || reviewDecisionKey(b.value).localeCompare(reviewDecisionKey(a.value)))[0];
  return newest === undefined || withdrawn.has(reviewDecisionKey(newest.value)) ? undefined : newest;
}

/** read the exact decisions that withdrew fix authority for this owner, across later review decisions */
export async function readStopsWithFixWithdrawals(input: OwnerContext): Promise<Choice[]> {
  const { stops, withdrawn } = await readStopDecisions(input);
  return stops.filter(({ value }) => value.choice.offer.withdrawals.length > 0 && !withdrawn.has(reviewDecisionKey(value)))
    .map(({ value }) => value.choice);
}

/** identify withdrawn criteria fixes on the exact criteria pass */
export function withdrawnCriteriaFixes(stops: readonly Choice[], pass: number): ReadonlySet<string> {
  return new Set(stops.flatMap(({ offer }) => offer.withdrawals.flatMap(term =>
    term.kind === "criteria" && term.pass === pass ? term.findingIds : [])));
}

function criteriaHeads(choice: Choice, launches: readonly ReviewLaunch[]): string[] {
  return launches.flatMap(launch => {
    if (launch.binding.kind !== "singleton" || !("criteriaFixWitness" in launch)) return [];
    const witness = launch.criteriaFixWitness;
    const approved = choice.offer.fixes.filter(fix => fix.kind === "criteria" && fix.pass === witness?.pass)
      .flatMap(fix => fix.findingIds);
    return witness !== undefined && witness.findingIds.every(id => approved.includes(id)) ? [launch.binding.singleton.headSha] : [];
  });
}

function codeFindingsMatch(fixes: readonly CodeFix[], ids: readonly string[], dispositionSetId: string): boolean {
  const selected = new Set(fixes.filter(fix => fix.dispositionSetId === dispositionSetId).flatMap(fix => fix.findingIds));
  return selected.size === ids.length && ids.every(id => selected.has(id));
}

/** check that the stop covers or withdraws the exact approved code response */
export function stopNamesCodeFixSet(choice: Choice | undefined, terms: "fixes" | "withdrawals", dispositionSetId: string,
  findingIds: readonly string[]): boolean {
  return choice !== undefined && findingIds.length > 0
    && codeFindingsMatch(choice.offer[terms].filter(fix => fix.kind === "code"), findingIds, dispositionSetId);
}

async function codeFixHeads(input: OwnerContext, choice: Choice, launches: readonly ReviewLaunch[]): Promise<string[]> {
  const fixes = choice.offer.fixes.filter(fix => fix.kind === "code");
  if (fixes.length === 0) return [];
  const { evidence, outcomes } = await createReviewResponsePort(input.store, input.owner).list();
  const requests = reviewLaunchRequestIds(launches);
  const producers = new Set(outcomes.filter(({ value }) => value.lane === "standard" && value.lineage.kind !== "delivery-member"
    && value.target.repositoryId === input.repositoryId && requests.has(reviewOutcomeLaunchRequestId(value) ?? ""))
    .map(({ value }) => value.attemptId));
  return evidence.flatMap(({ value }) => {
    const { dispositionSet } = value;
    if (!producers.has(dispositionSet.producerId)) return [];
    const ids = dispositionSet.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
    if (!codeFindingsMatch(fixes, ids, dispositionSet.dispositionSetId)) return [];
    const head = performedCodeFixHead(value, choice.offer.vehicle);
    return head === undefined ? [] : [head];
  });
}

function performedCodeFixHead({ performance, binding }: ReviewEvidence, vehicle: Choice["offer"]["vehicle"]) {
  if (binding?.kind === vehicle) return performance?.fixResponse?.newTarget.headSha;
  if (vehicle === "singleton" && binding?.kind === "candidate" && performance?.candidateResponseId !== undefined) {
    return performance.producedHeadSha;
  }
  return undefined;
}

/** advance the original pair through performed fixes from their stored response or launch */
export async function readAcceptedStopPair(input: StopContext, choice: Choice,
  launches?: readonly ReviewLaunch[]): Promise<ReviewStartingPoint> {
  if (choice.offer.fixes.length === 0) return choice.pair;
  const ownLaunches = (launches ?? (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value))
    .filter(launch => launch.repositoryId === input.repositoryId && isLiveReviewVehicle(choice.offer.vehicle, launch.binding.kind));
  const heads = [...new Set([...criteriaHeads(choice, ownLaunches), ...await codeFixHeads(input, choice, ownLaunches)])];
  const exec: GitExec = (command, args, controls) => input.exec(command, args, { ...controls, cwd: input.cwd });
  let head = choice.pair.headSha;
  for (const candidate of heads) {
    if (await readAncestry(exec, head, candidate) === "ancestor") head = candidate;
  }
  return applyAcceptedStopFix(choice.pair, head);
}
