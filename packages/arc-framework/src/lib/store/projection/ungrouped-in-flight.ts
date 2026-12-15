/** Other checkouts' work items as builds before the grouping by kind laid them, directly under `in-flight/`. */
import { posix } from "node:path";
import { inFlightItemOfGroup, projectInFlightGroup, type InFlightItem } from "../../layout/index.js";
import type { RecordReference } from "../identity.js";
import type { RefusedMark } from "./index-schema.js";

const IN_FLIGHT = `${posix.dirname(projectInFlightGroup("errand"))}/`;

/** Index entries as far as the refusal reads them: which record each holds. */
type HeldEntries = Readonly<Record<string, { readonly kind: string; readonly reference?: RecordReference }>>;

/**
 * Refuse a file still in a work item's folder from before the grouping, naming how to bring it where it belongs now.
 * Such a path is never read as a grouped one, so its content cannot reach another work item.
 * @param entries - The index entries that tell which kind of work item a folder holds and what is laid in its group.
 * @returns The refusal, or `null` for any other path.
 */
export function ungroupedInFlightMark(entries: HeldEntries, path: string): RefusedMark | null {
  if (!path.startsWith(IN_FLIGHT)) return null;
  const [folder, ...rest] = path.slice(IN_FLIGHT.length).split("/");
  if (folder === undefined || rest.length === 0 || inFlightItemOfGroup(folder) !== null) return null;
  const reason = `${path} lies where in-flight work items were laid before they were grouped by kind, so it is not saved from there.`;
  return { reason, remedy: { text: remedyFor(entries, path, folder, rest.join("/")) } };
}

function remedyFor(entries: HeldEntries, path: string, slug: string, key: string): string {
  const item = itemHolding(entries, slug);
  if (item === null) return `Move it to the work item's folder under \`${projectInFlightGroup("design-unit")}/\` or `
    + `\`${projectInFlightGroup("errand")}/\`, then run the command again.`;
  const destination = `${projectInFlightGroup(item)}/${slug}/${key}`;
  // a record the index holds is laid in its group by this same command, and moving over that copy would send the old
  // bytes against its newer base, undoing a change saved elsewhere
  if (entries[path]?.kind === "record" || entries[destination]?.kind === "record") return `Carry its edit into \`${destination}\`, `
    + "where the projection lays the current version with any change saved elsewhere, then delete it here and run the command again.";
  // an Errand takes a new file only through its own checkout, so a move would only be refused again
  if (item === "errand") return "A new file for an Errand is added from the Errand's own checkout: copy it there, then delete it here.";
  return `Move it to \`${destination}\`, then run the command again.`;
}

/** The kind of work item a folder holds, read only from its own records: an Errand's description or record, or a meta. */
function itemHolding(entries: HeldEntries, slug: string): InFlightItem | null {
  for (const entry of Object.values(entries)) {
    const reference = entry.kind === "record" ? entry.reference : undefined;
    if (reference?.owner.type !== "work-item" || reference.owner.name !== slug) continue;
    if (reference.kind === "work-item/record" || reference.kind === "work-item/description") return "errand";
    if (reference.kind === "work-item/meta") return "design-unit";
  }
  return null;
}
