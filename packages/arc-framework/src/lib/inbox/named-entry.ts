/** find the entry a request names, as its decider saw it, or say why it cannot be acted on */
import { entryConflictRefusal } from "./conflicts.js";
import { errandHome, type EntryErrandHome } from "./errand-home.js";
import { changedEntry, entryGone, entryHeld, type EntryName, type EntryPlace, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import { isDirection, resolveEntryList, type NamedList, type ResolvedEntryList } from "./lists.js";
import { latestReceiptFrom, listCoordinate, readRoutingReceipts, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import type { HomeReader } from "./survivors.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** reads every receipt the current person may see; a request that names several entries shares one reading between them */
export type ReceiptReader = () => Promise<InboxOutcome<RoutingReceipt[]>>;

/** judge a named entry against its list alone; what else may hold it back is for each command to add
 * @param entry - the entry as the request names it, at the version its decider saw
 * @param list - its list, as this attempt read it
 * @param context - reader for the entry's conflicts and, once it is gone, its receipts
 * @param receipts - the request's own reading of the receipts, where it has one
 * @param home - the request's own reader of open work, where it has one, which finds no list for work that has ended
 * @returns the entry's row, or why it is left: in conflict, held by an open Errand, gone, or changed
 */
export async function findNamedEntry(entry: EntryName & { expectedVersion?: string }, list: NamedList,
  context: InboxContext, receipts: ReceiptReader = () => readRoutingReceipts(context), home?: HomeReader): Promise<EntryVerdict<InboxRow>> {
  const conflict = await entryConflictRefusal(list, entry.id, context);
  if (conflict !== null) return conflict;
  const rows = rowsInList(list);
  if (rows.status === "refused") return rows;
  const row = rows.result.find(({ id }) => id === entry.id);
  if (row === undefined) return missingEntry(entry, list, context, receipts, home);
  return entry.expectedVersion === undefined || row.version === entry.expectedVersion ? { status: "ok", result: row } : changedEntry(entry, row.version);
}

async function missingEntry(entry: EntryName, list: NamedList, context: InboxContext, receipts: ReceiptReader, home?: HomeReader): Promise<LeftVerdict> {
  // nothing routes an item out of a direction document, so no receipt can say where it went
  if (isDirection(list)) return entryGone(entry, null);
  const from = listCoordinate(list), read = await receipts();
  if (read.status === "refused") return read;
  const latest = latestReceiptFrom(read.result, entry.id, from);
  // a receipt that brought the entry here says nothing about where it went next
  if (latest === null || !sameRoutingList(latest.source, from) || sameRoutingList(latest.destination, from)) return entryGone(entry, null);
  const { place, held } = await findEntryPlace(latest.destination, context, await home?.(latest.destination.list));
  return held === null ? entryGone(entry, place) : entryHeld(entry, held);
}

/** describe a list that a receipt names, by its present name where it still has one
 * @param coordinate - the receipt's destination
 * @param context - reader and current person
 * @param read - what the caller's own reading of the list gave: null for work that has ended, whose name is then not
 * looked for, since that would read all finished work
 * @returns the place, and the open Errand when it is one's description
 */
export async function findEntryPlace(coordinate: RoutingCoordinate, context: InboxContext, read?: InboxOutcome<ResolvedEntryList | null>): Promise<{ place: EntryPlace; held: EntryErrandHome["held"] }> {
  if (coordinate.list === "project") return { place: { coordinate, label: "the project inbox", selector: "project" }, held: null };
  if (coordinate.list === "personal") return { held: null, place: coordinate.identity === context.identity
    ? { coordinate, label: "your personal inbox", selector: "personal" }
    : { coordinate, label: `the personal inbox of ${coordinate.identity ?? "another person"}`, selector: null } };
  const home = read ?? await resolveEntryList(coordinate.list, context);
  // the receipt still names a home that has ended or cannot be read, and listing it gives the reason
  if (home.status === "refused" || home.result === null) {
    return { place: { coordinate, label: coordinate.list, selector: coordinate.list, ...(home.status === "ok" ? { ended: true } : {}) }, held: null };
  }
  const { primary } = home.result;
  // a name can be reserved for an inbox or taken again, so only the receipt's own coordinate selects the same list
  return { place: { coordinate, label: primary?.reference.owner.name ?? coordinate.list, selector: coordinate.list,
    ...(primary?.placement?.kind === "completed" ? { ended: true } : {}) }, held: errandHome(home.result).held };
}
