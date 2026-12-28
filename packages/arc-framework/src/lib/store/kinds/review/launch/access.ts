/** publish launch facts with the exact versions used by the command */
import type { Store } from "../../../contract.js";
import type { StoreRecord } from "../../../read.js";
import { recordReferences, RecordVersionSchema, type OwnerIdentity } from "../../../identity.js";
import { observeRecords } from "../../../record-observations.js";
import { unwrapReviewRecordResult } from "../access-shared.js";
import { createReviewFactAccess, reviewFactListingError } from "../fact-access.js";
import type { StoredReviewFact } from "../../../../../scripts/review-gate/core/ports.js";
import { reviewOutcomeLaunchRequestId } from "./request-id.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import { reviewOutcomeSpentCompletePass } from "../outcome/counts.js";
import { ReviewLaunchSchema, type ReviewLaunch } from "./schema.js";
import { isLiveReviewVehicle, readLiveReviewVehicle } from "../live-vehicle.js";

function launchAccess(store: Store, owner: OwnerIdentity) {
  return createReviewFactAccess(store, id => recordReferences["review/launch"](owner, id),
    ReviewLaunchSchema, value => value.id);
}

/** read one exact launch under its owning generation */
export async function readReviewLaunch(store: Store, owner: OwnerIdentity, id: string): Promise<StoredReviewFact<ReviewLaunch> | null> {
  const record = await launchAccess(store, owner).read(id);
  if (record !== null && record.value.id !== id) throw new Error("Restore the launch to its exact record key, then retry.");
  return record;
}

/** list the complete launch history of the selected owner */
export async function listReviewLaunches(store: Store, owner: OwnerIdentity): Promise<readonly StoredReviewFact<ReviewLaunch>[]> {
  const listing = await launchAccess(store, owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  if (listing.records.some(record => record.reference.key !== record.value.id)) {
    throw new Error("Restore the launches to their exact record keys, then retry.");
  }
  return [...listing.records].sort((left, right) => Date.parse(left.value.recordedAt) - Date.parse(right.value.recordedAt)
    || left.value.id.localeCompare(right.value.id));
}

/** list launches bound to the owner's current review vehicle */
export async function listLiveReviewLaunches(store: Store, owner: OwnerIdentity): Promise<readonly StoredReviewFact<ReviewLaunch>[]> {
  const history = await listReviewLaunches(store, owner);
  if (history.length === 0) return history;
  const current = await readLiveReviewVehicle(store, owner);
  return history.filter(({ value }) => isLiveReviewVehicle(current, value.binding.kind));
}

/** list the live vehicle's launches in the selected repository */
export async function listRepositoryReviewLaunches(store: Store, owner: OwnerIdentity, repositoryId: string): Promise<ReviewLaunch[]> {
  return (await listLiveReviewLaunches(store, owner)).map(({ value }) => value)
    .filter(launch => launch.repositoryId === repositoryId);
}

/** publish a new launch atomically with the versions inspected for it */
export async function createReviewLaunch(store: Store, owner: OwnerIdentity, value: ReviewLaunch,
  observed: readonly StoreRecord[]): Promise<StoredReviewFact<ReviewLaunch>> {
  const launch = ReviewLaunchSchema.parse(value);
  const reference = recordReferences["review/launch"](owner, launch.id);
  const codeHead = launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha;
  const result = unwrapReviewRecordResult(store, await store.batch({
    writes: [{ action: "put", reference, expected: null, content: JSON.stringify(launch) }],
    observations: observeRecords(observed), provenance: { verb: "review-launch", lifecycleAction: "create", codeHead },
  }));
  return { reference, version: RecordVersionSchema.parse(result.writes[0]?.version), value: launch };
}

/** keep the launches whose intents have not been replaced */
export function activeReviewLaunches(launches: readonly ReviewLaunch[]): ReviewLaunch[] {
  const superseded = new Set(launches.map(launch => launch.supersedes));
  return launches.filter(launch => !superseded.has(launch.id));
}

/** return the admitted request IDs of current intents in an owner's complete launch history */
export function reviewLaunchRequestIds(launches: readonly ReviewLaunch[]): ReadonlySet<string> {
  return new Set(activeReviewLaunches(launches).flatMap(launch => launch.codeRead === undefined ? [] : [launch.codeRead.requestId]));
}

/** count launched standard producers through the selected producer's own logical pass */
export function countLaunchedProducerPasses(launches: readonly ReviewLaunch[], outcomes: readonly ReviewOutcome[],
  producerId?: string) {
  const requests = reviewLaunchRequestIds(launches);
  const order = new Map(launches.flatMap(launch => launch.codeRead === undefined ? []
    : [[launch.codeRead.requestId, Date.parse(launch.recordedAt)] as const]));
  const ordered = outcomes.flatMap(outcome => {
    const requestId = reviewOutcomeLaunchRequestId(outcome);
    if (outcome.lane !== "standard" || (outcome.outcome !== "clean" && outcome.outcome !== "findings")
      || requestId === null || !requests.has(requestId)) return [];
    return [{ outcome, recordedAt: order.get(requestId) ?? 0 }];
  }).sort((left, right) => left.recordedAt - right.recordedAt || left.outcome.logicalPass - right.outcome.logicalPass)
    .map(({ outcome }) => outcome);
  const producer = producerId === undefined ? ordered.at(-1) : ordered.find(outcome => outcome.attemptId === producerId);
  if (producer === undefined) return undefined;
  const throughProducer = ordered.slice(0, ordered.indexOf(producer) + 1);
  const complete = throughProducer.filter(outcome => outcome.effectiveCoverage === "complete");
  const standing = throughProducer.filter(outcome => outcome.hosted?.sealedResult?.completion?.kind !== "refused-completion").at(-1);
  const refusedAfter = standing === undefined || standing === producer ? undefined : {
    producerId: standing.attemptId,
    completedPasses: new Set(throughProducer.slice(0, throughProducer.indexOf(standing) + 1).map(outcome => outcome.logicalPass)).size,
  };
  const spentPasses = new Set<number>();
  const looks = throughProducer.map(outcome => {
    const spent = reviewOutcomeSpentCompletePass(outcome);
    if (spent) spentPasses.add(outcome.logicalPass);
    return { producerId: outcome.attemptId, ...(spent ? { completePassOrdinal: spentPasses.size } : {}) };
  });
  return { terminal: producer.logicalPass, completedPasses: new Set(throughProducer.map(outcome => outcome.logicalPass)).size,
    completePasses: spentPasses.size, lastComplete: complete.at(-1)?.logicalPass, refusedAfter, looks };
}
