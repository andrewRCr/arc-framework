/** publish launch facts with the exact versions used by the command */
import type { Store } from "../../../contract.js";
import type { StoreRecord } from "../../../read.js";
import { recordReferences, RecordVersionSchema, type OwnerIdentity } from "../../../identity.js";
import { observeRecords } from "../../../record-observations.js";
import { unwrapReviewRecordResult } from "../access-shared.js";
import { createReviewFactAccess, reviewFactListingError } from "../fact-access.js";
import type { StoredReviewFact } from "../../../../../scripts/review-gate/core/ports.js";
import { ReviewLaunchSchema, type ReviewLaunch } from "./schema.js";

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
