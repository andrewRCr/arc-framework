/** Resolve `arc archive`'s UID operand to the exact work-unit generation it names. */
import type { Store } from "../lib/store/contract.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import type { Remedy, StoreRefusal } from "../lib/store/refusal.js";
import { readWorkItemByUid } from "../lib/store/work-item-uid.js";

/** The selected generation, or the refusal to report. */
export type ArchiveUidSelection = { status: "selected"; name: string; owner: OwnerIdentity }
  | { status: "refused"; condition: string; remedy: Remedy; refusal?: StoreRefusal };

/**
 * Select the work unit a UID names, whichever unit now holds its slug. Only work-unit metadata is listed, so a cohort or
 * an Errand sharing the UID leaves the selection exact.
 */
export async function selectArchiveUid(store: Store, uid: string): Promise<ArchiveUidSelection> {
  const selected = await readWorkItemByUid(store, uid, ["work-item/meta"]);
  if (selected.status === "incomplete") return { status: "refused", condition: selected.condition, remedy: selected.remedy };
  if (selected.status === "refused") {
    return { status: "refused", condition: selected.refusal.condition, remedy: selected.refusal.remedy, refusal: selected.refusal };
  }
  if (selected.result === null) {
    return { status: "refused", condition: `UID ${uid} does not select a work unit.`, remedy: { text: `Pull store state or check UID ${uid}, then retry.` } };
  }
  const { owner } = selected.result.reference;
  return { status: "selected", name: owner.name, owner };
}
