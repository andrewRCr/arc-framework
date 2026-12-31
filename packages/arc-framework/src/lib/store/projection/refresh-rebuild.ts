/** Plan a complete refresh after the saved source window becomes unavailable, preserving incomplete inventories. */
import { sameReference } from "../identity.js";
import type { StoreRecord } from "../read.js";
import { retainUncertainProjectionPaths } from "./placement-evidence.js";
import { desiredProjectionPaths } from "./desired-paths.js";
import { loadProjectionGroups } from "./index-memory.js";
import type { ProjectionIndex, RecordEntry } from "./index-schema.js";
import { readProjectionInventory } from "./inventory.js";
import { isArchivedPath } from "./paths.js";
import { markStoreRefusal } from "./refusal-mark.js";
import type { ProjectionRefreshPlan, ProjectionRefreshPlanInput } from "./refresh-plan.js";

/**
 * visit every persisted partition and remove an old path only under complete current listing evidence. An archived file
 * `arc edit` has not opened is visited only once its own record or open conflicts changed since it was laid, or an earlier
 * command left it pending; the rest have nothing to lay, so an edit made without `arc edit` stays there unread and
 * unreported. `arc sync` reports one, and restores such a file when it is missing.
 */
export async function planProjectionRebuild(input: Omit<ProjectionRefreshPlanInput, "changes">): Promise<ProjectionRefreshPlan> {
  const { root, index } = input;
  loadProjectionGroups(index, "all");
  // the command may have saved edits since its version was read; a listing of that version would lay the text before them
  const current = await input.source.version();
  if (current.status === "refused") {
    root.context.report?.({ path: root.checkout, copy: null, mark: markStoreRefusal(current.refusal) });
    return { paths: new Map(), removals: new Set(), unresolved: true, rebuild: true };
  }
  const inventory = await readProjectionInventory(input.source, root.identity, current.result, { documents: input.documents?.families(index) });
  for (const mark of inventory.diagnostics) root.context.report?.({ path: root.checkout, copy: null, mark });
  const desired = await desiredProjectionPaths(root, inventory, index.entries);
  const paths = new Map([...desired.files].map(([path, record]) => [path, record.reference]));
  const removals = new Set<string>();
  for (const [path, entry] of Object.entries(index.entries)) {
    if (entry.kind !== "record" || !inventory.complete(entry.reference)) continue;
    const wanted = paths.get(path);
    if (wanted !== undefined && sameReference(wanted, entry.reference)) continue;
    removals.add(path);
  }
  retainUncertainProjectionPaths(index, desired, { paths, removals });
  for (const [path, record] of desired.files) {
    if (isArchivedPath(path) && isCurrent(index.entries[path], record)) paths.delete(path);
  }
  return { paths, removals, unresolved: inventory.diagnostics.length > 0 || desired.unresolved, rebuild: true,
    source: inventory.source };
}

/** Whether an unopened entry holds this version of its record and these open conflicts, with nothing left to retry. */
function isCurrent(entry: ProjectionIndex["entries"][string] | undefined, record: StoreRecord): boolean {
  return entry?.kind === "record" && !entry.pending && holdsCurrentRecord(entry, record);
}

/** whether an unopened entry was laid from this version of its record and these open conflicts, pending or not */
export function holdsCurrentRecord(entry: RecordEntry, record: StoreRecord): boolean {
  return entry.opened !== true && sameReference(entry.reference, record.reference)
    && entry.base.version === record.version && holdsOpenConflicts(entry, record);
}

/** Whether the conflicts an entry records, drawn in its file or not, are exactly the record's open ones. */
function holdsOpenConflicts(entry: RecordEntry, record: StoreRecord): boolean {
  const held = [...entry.notices, ...entry.unshown, ...(entry.markers?.sets.flatMap(set => set.shows === "stored" ? [set.conflict] : []) ?? [])];
  return held.every(reference => record.conflicts.some(open => sameReference(open, reference)))
    && record.conflicts.every(open => held.some(reference => sameReference(open, reference)));
}
