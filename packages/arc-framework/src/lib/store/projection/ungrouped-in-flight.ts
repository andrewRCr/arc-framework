/** Other checkouts' work items as builds before the grouping by kind laid them, directly under `in-flight/`. */
import { posix } from "node:path";
import { inFlightItemOfGroup, projectInFlightGroup } from "../../layout/index.js";
import type { RecordReference } from "../identity.js";
import type { ProjectionIndex, RefusedMark } from "./index-schema.js";

const IN_FLIGHT = `${posix.dirname(projectInFlightGroup("errand"))}/`;

/** Index entries as far as the refusal reads them: which work item each holds. */
type HeldEntries = Readonly<Record<string, { readonly kind: string; readonly reference?: RecordReference }>>;

/**
 * Refuse a file still in a work item's folder from before the grouping, naming where it belongs now. Such a path is
 * never read as a grouped one, so its content cannot reach another work item.
 * @param entries - The index entries that tell which kind of work item a folder holds.
 * @returns The refusal, or `null` for any other path.
 */
export function ungroupedInFlightMark(entries: HeldEntries, path: string): RefusedMark | null {
  if (!path.startsWith(IN_FLIGHT)) return null;
  const [folder, ...rest] = path.slice(IN_FLIGHT.length).split("/");
  if (folder === undefined || rest.length === 0 || inFlightItemOfGroup(folder) !== null) return null;
  const group = groupHolding(entries, folder);
  const destination = group !== null ? `\`${group}/${folder}/${rest.join("/")}\``
    : `the work item's folder under \`${projectInFlightGroup("design-unit")}/\` or \`${projectInFlightGroup("errand")}/\``;
  return { reason: `${path} lies where in-flight work items were laid before they were grouped by kind, so it is not saved from there.`,
    remedy: { text: `Move it to ${destination}, then run the command again.` } };
}

/**
 * Whether an index laid before the grouping holds a work item named as a group is. Re-laying such a checkout in place
 * would read that work item's files as another's, so it is laid afresh instead. The record names the work item, since
 * files already moved into their groups lie under the same folder names.
 */
export function holdsGroupNamedWorkItem(index: ProjectionIndex): boolean {
  return index.projectedUnder.layoutInFlight === undefined && Object.entries(index.entries).some(([path, entry]) =>
    path.startsWith(IN_FLIGHT) && entry.kind === "record" && entry.reference.owner.type === "work-item"
    && inFlightItemOfGroup(entry.reference.owner.name) !== null);
}

/** The refusal that stops a command on such a checkout until it is laid afresh. */
export function groupNamedWorkItemMark(): RefusedMark {
  return { reason: "This checkout's projection was laid before in-flight work items were grouped by kind, and it holds a work "
    + "item named `design-units` or `errands`, whose files re-laying it in place would read as another work item's.",
  remedy: { text: "Run `arc save --rebuild-projection` to lay the projection afresh. It saves nothing first: it lays each record "
    + "in its grouped folder and reports each file left in an old folder as withheld, with how to carry its edit over." } };
}

/** The group a work item's folder belongs in, from the records the index holds for it: an Errand's description or record. */
function groupHolding(entries: HeldEntries, slug: string): string | null {
  let held = false;
  for (const entry of Object.values(entries)) {
    const reference = entry.kind === "record" ? entry.reference : undefined;
    if (reference?.owner.type !== "work-item" || reference.owner.name !== slug) continue;
    if (reference.kind === "work-item/record" || reference.kind === "work-item/description") return projectInFlightGroup("errand");
    held = true;
  }
  return held ? projectInFlightGroup("design-unit") : null;
}
