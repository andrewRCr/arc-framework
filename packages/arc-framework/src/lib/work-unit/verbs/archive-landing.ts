/** the confirmation an archive needs before it ships a work unit whose record shows no merge */
import type { Store } from "../../store/contract.js";
import type { OwnerIdentity } from "../../store/identity.js";
import { requireCompleteInventory } from "../../store/lifecycle-storage.js";
import { readLifecycleView } from "../../store/lifecycle-view.js";
import { readLifecycleMetaFields, readWorkUnit } from "../../store/lifecycle-write.js";
import type { Remedy, StoreRefusal } from "../../store/refusal.js";
import { dependentsOf } from "../dependents.js";

/** why an archive stops before it writes, with the store's refusal when a read failed */
export interface ArchiveHold { reason: string; refusal?: StoreRefusal; remedy?: Remedy }

/**
 * hold the archive of a work unit in progress whose record has no landing commit.
 * returns null when a merge is recorded, when the archive already ran, and when the work unit has not started, which the
 * archive itself refuses. a read that fails also holds it, since the archive reads again and could then go through.
 */
export async function unlandedArchive(store: Store, cwd: string, target: { name: string; owner?: OwnerIdentity }): Promise<ArchiveHold | null> {
  const read = await readWorkUnit(store, target.name, target.owner);
  if (read.status === "refused") return { reason: read.refusal.condition, refusal: read.refusal };
  const { reference, placement, links } = read.result;
  if (placement?.kind !== "active" || links?.landingCommit !== undefined) return null;
  const fields = readLifecycleMetaFields(read.result);
  if (fields.status === "refused") return { reason: fields.refusal.condition, refusal: fields.refusal };
  if (fields.result.state !== "Active" && fields.result.state !== "Integrating") return null;
  const released = await releasedNames(store, cwd, reference.owner);
  if (released.status === "unread") return released.hold;
  return {
    reason: `No merge is recorded for \`${reference.owner.name}\`. Archiving it marks it shipped`
      + (released.names.length === 0 ? "." : ` and releases the design units that depend on it: ${released.names.join(", ")}.`),
    remedy: { text: "If it has merged, or ships without a pull request, repeat the command with --yes. Otherwise merge it first." },
  };
}

async function releasedNames(store: Store, cwd: string, owner: OwnerIdentity): Promise<
  { status: "read"; names: string[] } | { status: "unread"; hold: ArchiveHold }> {
  const view = await readLifecycleView(cwd, store);
  if (view.status === "refused") return { status: "unread", hold: { reason: view.refusal.condition, refusal: view.refusal } };
  try {
    requireCompleteInventory(store, view.result.listing);
    const live = view.result.entries.filter(entry => entry.location !== "completed");
    const dependents = await dependentsOf(store, live, owner);
    return { status: "read", names: dependents.map(entry => `\`${entry.reference.owner.name}\``) };
  } catch (error) { return { status: "unread", hold: { reason: error instanceof Error ? error.message : String(error) } }; }
}
