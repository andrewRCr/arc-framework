/** Bind immutable decisions to one invocation's work item. */
import type { Store } from "../../../contract.js";
import { recordReferences, type OwnerIdentity } from "../../../identity.js";
import type { ReviewDecisionPort } from "../../../../../scripts/review-gate/core/ports.js";
import { createReviewFactAccess } from "../fact-access.js";
import { ReviewFactVersionConflictError } from "../errors.js";
import { isLiveReviewVehicle, readLiveReviewVehicle, reviewLineageIsLive, type LiveReviewVehicle } from "../live-vehicle.js";
import { ReviewDecisionSchema, type ReviewDecision } from "./schema.js";
import { reviewDecisionKey } from "./key.js";

/** Open typed decision access on the supplied backend. */
export function createReviewDecisionPort(store: Store, owner: OwnerIdentity): ReviewDecisionPort {
  const access = createReviewFactAccess(store, (key) => recordReferences["review/decision"](owner, key),
    ReviewDecisionSchema, reviewDecisionKey);
  return { read: access.read, list: access.list, prepareCreate: (value) => access.prepare(value, null),
    async create(value) {
      try { return await access.write(value, null); }
      catch (error) {
        if (!(error instanceof ReviewFactVersionConflictError)) throw error;
        // A key is its decision less the recording time, so a concurrent writer of this key recorded this decision.
        const stored = await access.read(reviewDecisionKey(value));
        if (stored === null) throw error;
        return stored;
      }
    } };
}


/** select a decision by the vehicle recorded by its own kind */
export function reviewDecisionIsLive(current: LiveReviewVehicle | undefined, decision: ReviewDecision): boolean {
  const { choice, subject } = decision;
  if (choice.kind === "held-additional-pass") return isLiveReviewVehicle(current, choice.vehicle);
  if (choice.kind === "accepted-stop") return isLiveReviewVehicle(current, choice.offer.vehicle);
  return reviewLineageIsLive(current, subject.lineage);
}

/** bind live decisions while keeping exact history available through the stored decision port */
export function createLiveReviewDecisionPort(store: Store, owner: OwnerIdentity): ReviewDecisionPort {
  const port = createReviewDecisionPort(store, owner);
  return { ...port,
    async read(key) {
      const record = await port.read(key);
      if (record === null) return null;
      return reviewDecisionIsLive(await readLiveReviewVehicle(store, owner), record.value) ? record : null;
    },
    async list() {
      const listing = await port.list();
      if (listing.status !== "complete" || listing.records.length === 0) return listing;
      const vehicle = await readLiveReviewVehicle(store, owner);
      return { ...listing, records: listing.records.filter(({ value }) => reviewDecisionIsLive(vehicle, value)) };
    },
  };
}
