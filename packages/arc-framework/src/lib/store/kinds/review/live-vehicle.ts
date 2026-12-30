/** resolve live review from the owner's primary role */
import type { LaneSubjectLineage } from "../../../../scripts/review-gate/core/lane-admission.js";
import type { Store } from "../../contract.js";
import { recordReferences, type OwnerIdentity, type RecordReference } from "../../identity.js";
import { readReviewRecord, unwrapReviewRecordResult } from "./access-shared.js";

export type LiveReviewVehicle = "singleton" | "errand";

/** read the current vehicle of the exact store owner */
export async function readLiveReviewVehicle(store: Store, owner: OwnerIdentity): Promise<LiveReviewVehicle | undefined> {
  if (owner.type !== "work-item") return undefined;
  const reference = recordReferences["work-item/meta"](owner);
  const primary = await readReviewRecord(store, reference)
    ?? await readReviewRecord(store, recordReferences["work-item/record"](owner));
  if (primary !== null) return primaryVehicle(primary.reference.kind);
  if (!store.capabilities.stateOffBranch || owner.uid === undefined) return undefined;
  // an exact continuation can still select an ended generation after its primary was removed
  const history = await store.history({ reference });
  if (history.status === "refused" && history.refusal.code === "not-found") return undefined;
  const retained = unwrapReviewRecordResult(store, history).find(entry => entry.content !== null);
  return primaryVehicle(retained?.reference.kind);
}

function primaryVehicle(kind: RecordReference["kind"] | undefined): LiveReviewVehicle | undefined {
  if (kind === "work-item/meta") return "singleton";
  if (kind === "work-item/record") return "errand";
}

/** test whether an explicitly bound fact belongs to the current vehicle */
export function isLiveReviewVehicle(current: LiveReviewVehicle | undefined, recorded: string): boolean {
  return current === recorded;
}

/** preserve other lineage families and apply the role cut to explicitly bound ordinary review */
export function reviewLineageIsLive(current: LiveReviewVehicle | undefined, lineage: LaneSubjectLineage): boolean {
  return lineage.kind !== "head-bound" || (lineage.vehicleKind !== "errand" && lineage.vehicleKind !== "singleton")
    || isLiveReviewVehicle(current, lineage.vehicleKind);
}
