/** Plan a complete refresh after the saved source window becomes unavailable, preserving incomplete inventories. */
import { join } from "node:path";
import { sameReference, type OwnerIdentity } from "../identity.js";
import type { StoreRecord } from "../read.js";
import { retainUncertainProjectionPaths } from "./placement-evidence.js";
import { desiredProjectionPaths } from "./desired-paths.js";
import { loadProjectionGroups } from "./index-memory.js";
import type { ProjectionIndex } from "./index-schema.js";
import { readProjectionInventory } from "./inventory.js";
import { isArchivedPath } from "./paths.js";
import { gateRead } from "./read-gate.js";
import { isOwnerPrimary, type ProjectionRefreshPlan, type ProjectionRefreshPlanInput } from "./refresh-plan.js";
import { holdsOpenConflicts, isSettled } from "./settled-in-place.js";

/**
 * Visit every persisted partition and remove an old path only under complete current listing evidence. An archived file is
 * visited only where a replay would visit it, or where it is missing. A visit takes in an edit made without `arc edit`, or
 * leaves it pending for the next command to take in, so a file no stored change reaches is left alone.
 */
export async function planProjectionRebuild(input: Omit<ProjectionRefreshPlanInput, "changes">): Promise<ProjectionRefreshPlan> {
  const { root, index } = input;
  loadProjectionGroups(index, "all");
  const inventory = await readProjectionInventory(input.source, root.identity, input.version);
  for (const mark of inventory.diagnostics) root.context.report?.({ path: root.checkout, copy: null, mark });
  const desired = await desiredProjectionPaths(root, inventory);
  const paths = new Map([...desired.files].map(([path, record]) => [path, record.reference]));
  const removals = new Set<string>();
  for (const [path, entry] of Object.entries(index.entries)) {
    if (entry.kind !== "record" || !inventory.complete(entry.reference)) continue;
    const wanted = paths.get(path);
    if (wanted !== undefined && sameReference(wanted, entry.reference)) continue;
    removals.add(path);
  }
  retainUncertainProjectionPaths(index, desired, { paths, removals });
  const unchanged = unchangedOwners(index, inventory.records);
  for (const [path, record] of desired.files) {
    if (isArchivedPath(path) && unchanged.has(ownerKey(record.reference.owner)) && isLaidFrom(index.entries[path], record)
      && await holdsFile(root.checkout, path)) paths.delete(path);
  }
  return { paths, removals, unresolved: inventory.diagnostics.length > 0 || desired.unresolved, rebuild: true };
}

/** The owners whose primary is still the version the index laid: a changed one lays its owner's files again. */
function unchangedOwners(index: ProjectionIndex, records: readonly StoreRecord[]): ReadonlySet<string> {
  const laid = new Map(Object.values(index.entries).flatMap(entry => entry.kind === "record" && isOwnerPrimary(entry.reference)
    ? [[ownerKey(entry.reference.owner), entry.base.version] as const] : []));
  return new Set(records.filter(record => isOwnerPrimary(record.reference)).flatMap(({ reference, version }) =>
    laid.get(ownerKey(reference.owner)) === version ? [ownerKey(reference.owner)] : []));
}

function ownerKey(owner: OwnerIdentity): string {
  return JSON.stringify([owner.type, owner.type === "person" ? owner.name : owner.uid ?? owner.name]);
}

/** Whether a settled, unopened entry was laid from this version of its record and these open conflicts. */
function isLaidFrom(entry: ProjectionIndex["entries"][string] | undefined, record: StoreRecord): boolean {
  return entry?.kind === "record" && entry.opened !== true && isSettled(entry) && sameReference(entry.reference, record.reference)
    && entry.base.version === record.version && holdsOpenConflicts(entry, record);
}

/** Whether the path holds a file, edited or not, rather than nothing, an emptied Markdown file, or something else. */
async function holdsFile(checkout: string, path: string): Promise<boolean> {
  const gate = await gateRead({ path: join(checkout, path), markdown: path.endsWith(".md") });
  return gate.kind === "read" || gate.kind === "pending";
}
