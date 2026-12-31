/** ended design units whose history a clone does not hold, named from the archive and the registry's lineage */
import { OwnerIdentitySchema, StoredUidSchema, type OwnerIdentity } from "../identity.js";
import type { UnitWithoutHistory, UnreadRemovals } from "../past-removals.js";
import { archiveOwnerTrees, isArchiveMetadataPath, isArchiveRef, latestArchivedFolders } from "./archive-read.js";
import { readBatchObjects, readRefTrees } from "./batch-read.js";
import type { RefBackendContext } from "./context.js";
import { archiveStateFromCapture, captureArchivedFolders } from "./ended-owners.js";
import { readLineageOwners } from "./lineage-resolution.js";

interface EndedUnits { readonly units: readonly UnitWithoutHistory[]; readonly unread: readonly UnreadRemovals[] }

/**
 * name every design unit that ended, by completion, abandonment or a cut, and left no history here
 *
 * an Errand is left out, since it has no list that a removal is recorded from.
 * @param context - a bound context
 * @param tips - every captured ref, histories included
 * @returns the units by name, and each archive or registry part that cannot show which units ended
 */
export async function readUnitsWithoutHistory(context: RefBackendContext, tips: ReadonlyMap<string, string>): Promise<EndedUnits> {
  const held = (uid: string): boolean => tips.has(`refs/arc/work/${uid}`) || tips.has(`refs/arc/history/work/${uid}`);
  const archived = await readArchivedUnits(context, new Map([...tips].filter(([ref]) => isArchiveRef(ref))), held);
  const lineage = await readLineageOwners(context, tips);
  const retired = lineage.status === "ok" ? lineage.result.flatMap(unitOf).filter(({ uid }) => !held(uid)) : [];
  const units = new Map([...retired, ...archived.units].map(unit => [unit.uid, unit]));
  return { units: [...units.values()].sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0),
    unread: [...archived.unread, ...lineage.status === "refused"
      ? [{ at: "refs/arc/project/registry", condition: lineage.refusal.condition, remedy: lineage.refusal.remedy }] : []] };
}

/** read the metadata of the folders whose history is absent, and no other */
async function readArchivedUnits(context: RefBackendContext, quarters: ReadonlyMap<string, string>, held: (uid: string) => boolean): Promise<EndedUnits> {
  const trees = await readRefTrees(context, quarters);
  const uids = new Set([...trees.values()].flat().flatMap(({ path }) => {
    const uid = isArchiveMetadataPath(path) ? StoredUidSchema.safeParse(path.slice(path.indexOf("/metadata-") + "/metadata-".length, -".json".length)) : undefined;
    return uid?.success && !held(uid.data) ? [uid.data] : [];
  }));
  const owners = [...uids].map(uid => OwnerIdentitySchema.parse({ type: "work-item", name: "unresolved", uid }));
  const metadata = [...archiveOwnerTrees(trees, owners).values()].flat().filter(({ path }) => isArchiveMetadataPath(path));
  const objects = await readBatchObjects(context, [...new Set(metadata.map(({ oid }) => oid))]);
  const { folders, diagnostics } = captureArchivedFolders(archiveStateFromCapture(quarters, trees, objects), "work-item", owners);
  return { units: latestArchivedFolders(folders).filter(folder => folder.metadata.primary?.role === "work-item/meta").flatMap(({ owner }) => unitOf(owner)),
    unread: diagnostics.map(({ key, condition, remedy }) => ({ at: key, condition, remedy })) };
}

function unitOf(owner: OwnerIdentity): UnitWithoutHistory[] {
  return owner.type !== "person" && owner.uid !== undefined ? [{ name: owner.name, uid: owner.uid }] : [];
}
