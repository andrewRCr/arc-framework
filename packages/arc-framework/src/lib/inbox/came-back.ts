/** an entry that an edit made elsewhere brought back to a list it had moved out of, and what may still be done with it */
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { mayReplaceEntry } from "./admission.js";
import { entryHeld, entryMoved, type EntryCarry, type EntryName, type EntryPlace, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import { findEntryPlace, type ReceiptReader } from "./named-entry.js";
import { readRoutingReceipts } from "./receipts.js";
import { homeLeftFor } from "./survivors.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** where an entry that came back had gone, the open Errand when that place is one, and how its edit is carried to the
 * copy there, or null when the caller can see no copy there */
export interface CameBack { place: EntryPlace; held: { slug: string; owner: string | null } | null; carry: EntryCarry | null }

/** decide whether an entry came back: its latest receipt here says it left, for a place that still takes entries. it
 * looks no further than that one receipt, because the next step can lie in another person's inbox.
 * @param entry - the entry as its list shows it
 * @param list - that list
 * @param context - receipt and list reader, and the current person
 * @param receiptsOf - the request's own reading of the receipts, where it has one
 * @returns where it had gone, null for an ordinary entry, or a refusal to read the receipts or that place
 */
export async function findCameBack(entry: InboxRow, list: ResolvedEntryList, context: InboxContext,
  receiptsOf: ReceiptReader = () => readRoutingReceipts(context)): Promise<InboxOutcome<CameBack | null>> {
  const receipts = await receiptsOf();
  if (receipts.status === "refused") return receipts;
  const left = await homeLeftFor(receipts.result, entry.id, list, context);
  if (left.status === "refused") return left;
  if (left.result === null) return { status: "ok", result: null };
  const { coordinate, home } = left.result;
  const { place, held } = await findEntryPlace(coordinate, context, home);
  if (place.selector === null) return { status: "ok", result: { place, held, carry: null } };
  const rows = rowsInList(home);
  if (rows.status === "refused") return rows;
  const copy = rows.result.find(({ id }) => id === entry.id);
  return { status: "ok", result: { place, held, carry: copy === undefined ? null : { to: place.selector,
    ...(ENTRY_CONFIGS[home.kind].sections.length > 1 ? { section: copy.section } : {}),
    ...(mayReplaceEntry(home, context.identity) ? { homeVersion: copy.version } : {}) } } };
}

/** leave an entry that came back: its edit can only be carried to the copy where it went, or kept as a new entry
 * @param entry - the entry as the request names it, at its version there
 * @param back - what `findCameBack` found
 * @returns `entry-held` when an open Errand is where it went, and otherwise `entry-moved`
 */
export function leaveCameBack(entry: EntryName & { version: string }, { place, held, carry }: CameBack): LeftVerdict {
  return held === null ? entryMoved(entry, place, carry) : entryHeld(entry, held, { version: entry.version, carry });
}

/** judge an entry that a command is to start, link, queue or edit where it is: one that came back to an inbox is left.
 * no listing marks an entry on a work item's list, so there it passes.
 * @param entry - the entry as the request names it
 * @param row - the entry as its list shows it
 * @param list - that list
 * @param context - receipt and list reader, and the current person
 * @param receipts - the request's own reading of the receipts, where it has one
 */
export async function judgeCameBack(entry: EntryName, row: InboxRow, list: ResolvedEntryList, context: InboxContext,
  receipts?: ReceiptReader): Promise<EntryVerdict<InboxRow>> {
  if (list.inbox === null) return { status: "ok", result: row };
  const back = await findCameBack(row, list, context, receipts);
  if (back.status === "refused") return back;
  return back.result === null ? { status: "ok", result: row } : leaveCameBack({ ...entry, version: row.version }, back.result);
}
