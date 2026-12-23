/** find the entry a request names, as its decider saw it, or say why it cannot be acted on */
import { entryConflictRefusal } from "./conflicts.js";
import { errandHome, type EntryErrandHome } from "./errand-home.js";
import { changedEntry, entryGone, entryHeld, type EntryName, type EntryPlace, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { latestRoutingReceipt, listCoordinate, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import type { InboxContext, InboxRow } from "./types.js";

/** judge a named entry against its list alone; what else may hold it back is for each command to add
 * @param entry - the entry as the request names it, at the version its decider saw
 * @param list - its list, as this attempt read it
 * @param context - reader for the entry's conflicts and, once it is gone, its receipts
 * @returns the entry's row, or why it is left: in conflict, held by an open Errand, gone, or changed
 */
export async function findNamedEntry(entry: EntryName & { expectedVersion: string }, list: ResolvedEntryList,
  context: InboxContext): Promise<EntryVerdict<InboxRow>> {
  const conflict = await entryConflictRefusal(list, entry.id, context);
  if (conflict !== null) return conflict;
  const rows = rowsInList(list);
  if (rows.status === "refused") return rows;
  const row = rows.result.find(({ id }) => id === entry.id);
  if (row === undefined) return missingEntry(entry, list, context);
  return row.version === entry.expectedVersion ? { status: "ok", result: row } : changedEntry(entry, row.version);
}

async function missingEntry(entry: EntryName, list: ResolvedEntryList, context: InboxContext): Promise<LeftVerdict> {
  const from = listCoordinate(list);
  const latest = await latestRoutingReceipt(entry.id, from, context);
  if (latest.status === "refused") return latest;
  // a receipt that brought the entry here says nothing about where it went next
  if (latest.result === null || !sameRoutingList(latest.result.source, from) || sameRoutingList(latest.result.destination, from)) return entryGone(entry, null);
  const { place, held } = await findEntryPlace(latest.result.destination, context);
  return held === null ? entryGone(entry, place) : entryHeld(entry, held);
}

/** describe a list that a receipt names, by its present name where it still has one
 * @param coordinate - the receipt's destination
 * @param context - reader and current person
 * @param resolved - the list itself, when the caller has read it
 * @returns the place, and the open Errand when it is one's description
 */
export async function findEntryPlace(coordinate: RoutingCoordinate, context: InboxContext, resolved?: ResolvedEntryList): Promise<{ place: EntryPlace; held: EntryErrandHome["held"] }> {
  if (coordinate.list === "project") return { place: { coordinate, label: "the project inbox", selector: "project" }, held: null };
  if (coordinate.list === "personal") return { held: null, place: coordinate.identity === context.identity
    ? { coordinate, label: "your personal inbox", selector: "personal" }
    : { coordinate, label: `the personal inbox of ${coordinate.identity ?? "another person"}`, selector: null } };
  const home = resolved === undefined ? await resolveEntryList(coordinate.list, context) : { status: "ok" as const, result: resolved };
  // the receipt still names a home that has ended or cannot be read, and listing it gives the reason
  if (home.status === "refused") return { place: { coordinate, label: coordinate.list, selector: coordinate.list }, held: null };
  const { primary } = home.result;
  // a name can be reserved for an inbox or taken again, so only the receipt's own coordinate selects the same list
  return { place: { coordinate, label: primary?.reference.owner.name ?? coordinate.list, selector: coordinate.list,
    ...(primary?.placement?.kind === "completed" ? { ended: true } : {}) }, held: errandHome(home.result).held };
}
