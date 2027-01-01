/** resolve the Owner's additional complete pass for a change */
import type { Store } from "../../../contract.js";
import { sameOwner, type OwnerIdentity } from "../../../identity.js";
import type { ReviewDecisionPort, StoredReviewFact } from "../../../../../scripts/review-gate/core/ports.js";
import { reviewFactListingError } from "../fact-access.js";
import { createReviewDecisionPort } from "./access.js";
import type { ReviewDecision } from "./schema.js";
import { reviewDecisionKey } from "./key.js";
import { isLiveReviewVehicle, readLiveReviewVehicle } from "../live-vehicle.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../launch/access.js";
import type { ReviewLaunch } from "../launch/schema.js";
import { reviewOutcomeLaunchRequestId } from "../launch/request-id.js";
import { createReviewOutcomePort } from "../outcome/access.js";
import { reviewOutcomeKey } from "../outcome/key.js";
import type { ReviewOutcome } from "../outcome/schema.js";

export type HeldPassChoice = Extract<ReviewDecision["choice"], { kind: "held-additional-pass" }>;
type HeldPass = ReviewDecision & { choice: HeldPassChoice };
type Change = { owner: OwnerIdentity; repositoryId: string };
type StoredChange = Change & { store: Store };

function isHeldPass(record: StoredReviewFact<ReviewDecision>): record is StoredReviewFact<HeldPass> {
  return record.value.choice.kind === "held-additional-pass";
}

/** read the held pass if it has no confirmed conclusion in the selected owner's history */
export async function readHeldAdditionalPass(input: StoredChange,
  decisions: ReviewDecisionPort = createReviewDecisionPort(input.store, input.owner)): Promise<StoredReviewFact<HeldPass> | undefined> {
  return (await readHeldPassState(input, decisions)).outstanding;
}

/** locate the latest choice and the one that still requires a pass, if any */
export async function readHeldPassState(input: StoredChange, decisions: ReviewDecisionPort) {
  const listing = await decisions.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const holds = listing.records.filter(isHeldPass).filter(({ value: { choice } }) =>
    choice.repositoryId === input.repositoryId && sameOwner(choice.owner, input.owner));
  const current = holds.length === 0 ? undefined : await readLiveReviewVehicle(input.store, input.owner);
  const latest = holds.filter(({ value }) => isLiveReviewVehicle(current, value.choice.vehicle))
    .sort((a, b) => b.value.choice.generation - a.value.choice.generation)[0];
  if (latest === undefined) return {};
  const records = listing.records.map(({ value }) => value);
  if (hasNamedStop(latest.value.choice, latest.reference.key, records)) return { latest };
  const launches = (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value);
  const requests = heldPassRequests(latest.value.choice, reviewDecisionKey(latest.value), launches);
  if (requests.size === 0) return { latest, outstanding: latest };
  const outcomes = await createReviewOutcomePort(input.store, input.owner).list();
  if (outcomes.status !== "complete") throw reviewFactListingError(outcomes);
  const concluded = outcomes.records.some(({ value }) => launchedPassConclusion(latest.value.choice, requests, value, records, true));
  return { latest, outstanding: concluded ? undefined : latest };
}

/**
 * whether an approval follows the cancelled read of the pass still held, and so replaces that pass on its own terms.
 *
 * every read the pass launched must have ended, since a result still to come would answer only the pass it was launched for
 */
export function followsCancelledRead(basis: HeldPassChoice["basis"], held: { key: string; choice: HeldPassChoice },
  records: { launches: readonly ReviewLaunch[]; outcomes: readonly ReviewOutcome[]; decisions: readonly ReviewDecision[] }): boolean {
  if (basis.kind !== "producer") return false;
  const requests = heldPassRequests(held.choice, held.key, records.launches);
  const ended = new Map(records.outcomes.map(outcome => [reviewOutcomeLaunchRequestId(outcome), outcome] as const));
  const named = [...requests.keys()].find(id => ended.get(id)?.attemptId === basis.producerId);
  return named !== undefined && [...requests.keys()].every(id => ended.has(id)) && ended.get(named)?.local?.receipt === undefined
    && records.decisions.some(({ choice }) => choice.kind === "local-dispatch-cancelled" && choice.requestId === named);
}

/** identify a stop whose exact terms discharge this hold */
export function hasNamedStop(choice: HeldPassChoice, key: unknown, decisions: readonly ReviewDecision[]): boolean {
  return decisions.some(({ choice: stop }) => stop.kind === "accepted-stop" && stop.offer.heldPass === key
    && stop.offer.repositoryId === choice.repositoryId && stop.offer.vehicle === choice.vehicle && sameOwner(stop.offer.owner, choice.owner));
}

/** index the code launches that can witness review for this held pass or its earlier producer */
export function heldPassRequests(choice: HeldPassChoice, key: string | undefined, launches: readonly ReviewLaunch[]) {
  const active = reviewLaunchRequestIds(launches);
  return new Map(launches.flatMap(({ repositoryId, codeRead, binding }) => repositoryId !== choice.repositoryId
    || !isLiveReviewVehicle(choice.vehicle, binding.kind) || codeRead === undefined || !active.has(codeRead.requestId)
    || (key !== undefined && codeRead.heldPass !== key) ? [] : [[codeRead.requestId, {
      kind: codeRead.kind, headSha: binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha,
    }] as const]));
}

/**
 * check a stored ending against its exact launched request and durable confirmation.
 *
 * only a whole read concludes the held pass. The look a choice follows may be any concluded one, and a hosted completion
 * refused as a starting point is a concluded look whose ask can take the pass.
 */
export function launchedPassConclusion(choice: HeldPassChoice, requests: ReturnType<typeof heldPassRequests>,
  outcome: ReviewOutcome, decisions: readonly ReviewDecision[], completeOnly: boolean): boolean {
  const id = reviewOutcomeLaunchRequestId(outcome);
  const request = id === null ? undefined : requests.get(id);
  if (request === undefined || request.headSha !== outcome.target.headSha || outcome.target.repositoryId !== choice.repositoryId
    || outcome.lane !== "standard" || outcome.lineage.kind === "delivery-member"
    || (outcome.outcome !== "clean" && outcome.outcome !== "findings")) return false;
  if (completeOnly && (outcome.requestedCoverage !== "complete" || outcome.effectiveCoverage !== "complete")) return false;
  if (request.kind === "hosted") {
    const completion = outcome.hosted?.sealedResult?.completion?.kind;
    return completion === "starting-point" || (!completeOnly && completion === "refused-completion");
  }
  const outcomeKey = reviewOutcomeKey(outcome);
  return outcome.local?.receipt !== undefined && decisions.some(({ choice: confirmation }) =>
    confirmation.kind === "local-result-confirmed" && confirmation.outcomeKey === outcomeKey && confirmation.requestId === id);
}
