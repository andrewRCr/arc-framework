/** the confirmation an archive needs before it ships a work unit whose record shows no merge */
import type { Store } from "../../store/contract.js";
import { sameReference, type OwnerIdentity } from "../../store/identity.js";
import { readLifecycleView } from "../../store/lifecycle-view.js";
import { readWorkUnit } from "../../store/lifecycle-write.js";
import type { Remedy } from "../../store/refusal.js";
import { dependentsOf } from "../dependents.js";

/**
 * describe the archive of a work unit that has no recorded landing commit.
 * returns null when a merge is recorded, when the archive already ran, and when the archive would refuse the work unit
 * anyway, so its own refusal is the one reported.
 */
export async function unlandedArchive(store: Store, cwd: string,
  target: { name: string; owner?: OwnerIdentity }): Promise<{ reason: string; remedy: Remedy } | null> {
  const read = await readWorkUnit(store, target.name, target.owner);
  if (read.status === "refused" || read.result.links?.landingCommit !== undefined) return null;
  const view = await readLifecycleView(cwd, store);
  if (view.status === "refused") return null;
  const { reference } = read.result, { entries } = view.result;
  const subject = entries.find(entry => sameReference(entry.reference, reference));
  if (subject?.location !== "active" || (subject.phase !== "Active" && subject.phase !== "Integrating")) return null;
  const dependents = await dependentsOf(store, entries.filter(entry => entry.location !== "completed"), reference.owner);
  const released = dependents.map(entry => `\`${entry.reference.owner.name}\``).join(", ");
  return {
    reason: `No merge is recorded for \`${reference.owner.name}\`. Archiving it marks it shipped`
      + (released === "" ? "." : ` and releases the design units that depend on it: ${released}.`),
    remedy: { text: "If it has merged, or ships without a pull request, repeat the command with --yes. Otherwise merge it first." },
  };
}
