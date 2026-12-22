/** the confirmation an archive needs before it ships a work unit whose record shows no merge */
import type { ParsedMetaRecord } from "../../active/meta-schema.js";
import type { Store } from "../../store/contract.js";
import type { LifecycleEntry } from "../../store/lifecycle-index.js";
import type { StoreRecord } from "../../store/read.js";
import type { Remedy } from "../../store/refusal.js";
import { dependentsOf } from "../dependents.js";

/**
 * hold the archive of a work unit in progress whose record has no landing commit.
 * decides from the record the archive is about to write and the inventory it read, so a unit that changes afterwards
 * is refused by the write itself. a failed lookup of its dependents holds it too. returns null when a merge is recorded,
 * and when the work unit has not started, which the archive refuses on its own.
 */
export async function unlandedArchive(store: Store, primary: StoreRecord, state: ParsedMetaRecord["state"],
  entries: readonly LifecycleEntry[]): Promise<{ reason: string; remedy?: Remedy } | null> {
  if (primary.placement?.kind !== "active" || primary.links?.landingCommit !== undefined) return null;
  if (state !== "Active" && state !== "Integrating") return null;
  const { owner } = primary.reference;
  let released: string;
  try {
    const dependents = await dependentsOf(store, entries.filter(entry => entry.location !== "completed"), owner);
    released = dependents.map(entry => `\`${entry.reference.owner.name}\``).join(", ");
  } catch (error) { return { reason: error instanceof Error ? error.message : String(error) }; }
  return {
    reason: `No merge is recorded for \`${owner.name}\`. Archiving it marks it shipped`
      + (released === "" ? "." : ` and releases the design units that depend on it: ${released}.`),
    remedy: { text: "If it has merged, or ships without a pull request, repeat the command with --yes. Otherwise merge it first." },
  };
}
