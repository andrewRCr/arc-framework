/** Resolve `arc archive`'s operand once to the exact work-unit generation it names. */
import { z } from "zod";
import type { Store } from "../lib/store/contract.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import type { Remedy, StoreRefusal } from "../lib/store/refusal.js";
import { readWorkUnit } from "../lib/store/lifecycle-write.js";
import { readWorkItemByUid } from "../lib/store/work-item-uid.js";

/** The selected generation, with the typed slug when one named it, or the refusal to report. */
export type ArchiveOperandSelection = { status: "selected"; target: { name: string; owner: OwnerIdentity; operand?: string } }
  | { status: "refused"; condition: string; remedy: Remedy; refusal?: StoreRefusal };

/**
 * Select the work unit an operand names, once, so the archive reads that exact generation. A UID selects its generation
 * whichever unit now holds its slug; only work-unit metadata is listed, so a cohort or an Errand sharing the UID leaves
 * the selection exact. A slug, current or former, keeps its typed form for admission.
 */
export async function selectArchiveOperand(store: Store, operand: string): Promise<ArchiveOperandSelection> {
  const uid = z.uuid().safeParse(operand);
  if (uid.success) return selectArchiveUid(store, uid.data.toLowerCase());
  const read = await readWorkUnit(store, operand);
  if (read.status === "refused") return { status: "refused", condition: read.refusal.condition, remedy: read.refusal.remedy, refusal: read.refusal };
  const { owner } = read.result.reference;
  return { status: "selected", target: { name: owner.name, owner, operand } };
}

async function selectArchiveUid(store: Store, uid: string): Promise<ArchiveOperandSelection> {
  const selected = await readWorkItemByUid(store, uid, ["work-item/meta"]);
  if (selected.status === "incomplete") return { status: "refused", condition: selected.condition, remedy: selected.remedy };
  if (selected.status === "refused") {
    return { status: "refused", condition: selected.refusal.condition, remedy: selected.refusal.remedy, refusal: selected.refusal };
  }
  if (selected.result === null) {
    return { status: "refused", condition: `UID ${uid} does not select a design unit.`,
      remedy: { text: `Pull store state or check UID ${uid}, then retry.` } };
  }
  const { owner } = selected.result.reference;
  return { status: "selected", target: { name: owner.name, owner } };
}
