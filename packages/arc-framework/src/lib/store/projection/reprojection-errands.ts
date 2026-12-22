/** Move bound flat Errand descriptions through the ordinary guarded re-lay once per projection. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isLegacyCompletedErrandPath, resolveArcPath } from "../../layout/index.js";
import { recordReferences, sameReference, type RecordReference } from "../identity.js";
import { readArchivedOwners } from "./archived-owners.js";
import { completedErrandAddress, legacyCompletedErrandPath } from "./errand-layout.js";
import { commitProjectionIndex } from "./index-file.js";
import {
  loadProjectionGroups, partitionedProjectionEntries, projectionIndexBacking, ProjectionPartitionMismatch,
} from "./index-memory.js";
import type { ProjectionIndex } from "./index-schema.js";
import { applyProjectionRefresh, type ProjectionRefreshInput } from "./refresh.js";

/** Keep the migration receipt outside the index so older CLIs can still read the index. */
const MIGRATION_RECEIPT = "completed-errands-by-close-v1";

/** Use the old index for authority and the archived primary for the new path. */
export async function reprojectCompletedErrands(input: ProjectionRefreshInput): Promise<ProjectionIndex> {
  const { root, index } = input;
  if (!root.writable(".arc/completed/")) return index;
  const before = completedPartitionIdentity(index);
  if (before === "[]") return index;
  const receipt = join(root.location.stateDir, MIGRATION_RECEIPT);
  if (await migrationAcknowledged(receipt, before)) return index;
  if (!mayHoldFlatDescription(index)) {
    await acknowledgeMigration(input, index, receipt);
    return index;
  }

  const archived = await readArchivedOwners(input.source, "work-item/record", input.version);
  if (archived.kind === "refused") {
    root.context.report?.({ path: ".arc/completed", copy: null, mark: archived.mark });
    return index;
  }
  const paths = new Map<string, RecordReference>(), removals = new Set<string>();
  try {
    for (const primary of archived.records) {
      const address = completedErrandAddress(primary);
      if (address === null) continue;
      const previous = legacyCompletedErrandPath(address);
      const reference = recordReferences["work-item/description"](primary.reference.owner);
      const entry = index.entries[previous];
      if (entry?.kind !== "record" || !sameReference(entry.reference, reference)) continue;
      paths.set(resolveArcPath(address), reference);
      removals.add(previous);
    }
  } catch (error) {
    if (error instanceof ProjectionPartitionMismatch) {
      root.context.report?.({ path: ".arc/completed", copy: null, mark: {
        reason: error.message, remedy: { text: "Restore the projection partition before retrying. Keep any corrections at the old paths." },
      } });
      return index;
    }
    throw error;
  }
  if (paths.size === 0) {
    await acknowledgeMigration(input, index, receipt);
    return index;
  }
  const applied = await applyProjectionRefresh(
    { ...input, publication: "caller" }, { paths, removals, unresolved: false }, { advanceState: false });
  const published = await commitProjectionIndex({ location: root.location, checkout: root.checkout,
    index: applied.index, checkpoint: root.context.checkpoint });
  if (applied.complete) await acknowledgeMigration(input, published, receipt);
  return published;
}

/**
 * whether any completed partition may still hold a flat description. listing the archive costs more with every unit
 * that ends, and each archive change brings the check back, so the checkout's own index decides whether to list.
 */
function mayHoldFlatDescription(index: ProjectionIndex): boolean {
  const backing = projectionIndexBacking(index);
  if (backing === undefined) return true;
  // a separate view, since the entries a later pass enumerates are those of the partitions loaded in its own
  const view = { ...index, entries: partitionedProjectionEntries({ ...backing, loaded: new Map(backing.loaded) }) };
  try {
    loadProjectionGroups(view, Object.keys(backing.groups).filter(group => group.startsWith(".arc/completed/")));
  } catch (error) {
    // the move itself reports a partition it cannot read
    if (error instanceof ProjectionPartitionMismatch) return true;
    throw error;
  }
  return Object.keys(view.entries).some(path => isLegacyCompletedErrandPath(path));
}

/** A later archive change or rebuild invalidates the receipt only when its completed partitions change. */
function completedPartitionIdentity(index: ProjectionIndex): string | undefined {
  const backing = projectionIndexBacking(index);
  if (backing === undefined) return undefined;
  return JSON.stringify(Object.keys(backing.groups).filter(group => group.startsWith(".arc/completed/")).sort()
    .map(group => [group, backing.groups[group]?.name]));
}

async function migrationAcknowledged(receipt: string, identity: string | undefined): Promise<boolean> {
  return identity !== undefined && identity === await readFile(receipt, "utf8").catch(() => null);
}

async function acknowledgeMigration(input: ProjectionRefreshInput, index: ProjectionIndex, receipt: string): Promise<void> {
  const identity = completedPartitionIdentity(index);
  if (identity === undefined) return;
  await input.root.context.checkpoint?.();
  // A failed or interrupted cache write leaves the migration eligible for another check.
  await writeFile(receipt, identity).catch(() => undefined);
}
