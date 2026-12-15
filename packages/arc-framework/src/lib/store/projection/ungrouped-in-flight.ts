/** Other checkouts' work items as builds before the grouping by kind laid them, directly under `in-flight/`. */
import { posix } from "node:path";
import { inFlightItemOfGroup, projectInFlightGroup } from "../../layout/index.js";
import type { RefusedMark } from "./index-schema.js";
import { withheldProjectionMark } from "./materialization-file.js";

const IN_FLIGHT = `${posix.dirname(projectInFlightGroup("errand"))}/`;

/**
 * Refuse a file still in a work item's folder from before the grouping, with the remedy for a file the projection has
 * no trustworthy basis for. Such a path is never read as a grouped one, so its content cannot reach another work item.
 * @returns The refusal, or `null` for any other path.
 */
export function ungroupedInFlightMark(path: string): RefusedMark | null {
  if (!path.startsWith(IN_FLIGHT)) return null;
  const [folder, ...rest] = path.slice(IN_FLIGHT.length).split("/");
  if (folder === undefined || rest.length === 0 || inFlightItemOfGroup(folder) !== null) return null;
  const reason = `${path} lies where in-flight work items were laid before they were grouped by kind, so it is not saved from there.`;
  // no destination is named: the copy laid in the group may be hidden, may carry a change saved elsewhere, or may
  // belong to a later work item that took the slug, so only the person can tell where an edit belongs
  return { reason, remedy: withheldProjectionMark(path).remedy };
}
