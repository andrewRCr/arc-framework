/** an entry that an edit made elsewhere brought back to a list it had moved out of, and what may still be done with it */
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { mayReplaceEntry } from "./admission.js";
import { entryHeld, entryMoved, type EntryCarry, type EntryName, type EntryPlace, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import { findEntryPlace, type ReceiptReader } from "./named-entry.js";
import { readRoutingReceipts } from "./receipts.js";
import { anyHome, homeLeftFor, type HomeReader } from "./survivors.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** where an entry that came back had gone, the open Errand when that place is one, and how its edit is carried to the
 * copy there, or null when the caller can see no copy there. for another person's inbox `home` is the caller's own, which
 * stands in for its state alone. */
export interface CameBack { place: EntryPlace; home: ResolvedEntryList; held: { slug: string; owner: string | null } | null; carry: EntryCarry | null }

/** decide whether an entry came back: its latest receipt here says it left, for a place that still takes entries. it
 * looks no further than that one receipt, because the next step can lie in another person's inbox.
 * @param entry - the entry as its list shows it
 * @param list - that list
 * @param context - receipt and list reader, and the current person
 * @param receiptsOf - the request's own reading of the receipts, where it has one
 * @param readHome - finds the place a receipt names; by default among finished work too
 * @returns where it had gone, null for an ordinary entry, or a refusal to read the receipts or that place
 */
export async function findCameBack(entry: InboxRow, list: ResolvedEntryList, context: InboxContext,
  receiptsOf: ReceiptReader = () => readRoutingReceipts(context), readHome: HomeReader = anyHome(context)): Promise<InboxOutcome<CameBack | null>> {
  const receipts = await receiptsOf();
  if (receipts.status === "refused") return receipts;
  const left = await homeLeftFor(receipts.result, entry.id, list, readHome);
  if (left.status === "refused") return left;
  if (left.result === null) return { status: "ok", result: null };
  const { coordinate, home } = left.result;
  const { place, held } = await findEntryPlace(coordinate, context, { status: "ok", result: home });
  if (place.selector === null) return { status: "ok", result: { place, home, held, carry: null } };
  const rows = rowsInList(home);
  if (rows.status === "refused") return rows;
  return { status: "ok", result: { place, home, held, carry: carryTo({ place, home }, rows.result.find(({ id }) => id === entry.id), context.identity) } };
}

/** how an entry that came back is carried to the copy where it had gone
 * @param back - that place and its list
 * @param copy - the copy there, if there is one
 * @param identity - who carries it
 * @returns null when no copy is there that the caller can see
 */
export function carryTo({ place, home }: Pick<CameBack, "place" | "home">, copy: Pick<InboxRow, "section" | "version"> | undefined, identity: string): EntryCarry | null {
  if (copy === undefined || place.selector === null) return null;
  return { to: place.selector, ...(ENTRY_CONFIGS[home.kind].sections.length > 1 ? { section: copy.section } : {}),
    ...(mayReplaceEntry(home, identity) ? { homeVersion: copy.version } : {}) };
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
  receipts?: ReceiptReader, home?: HomeReader): Promise<EntryVerdict<InboxRow>> {
  if (list.inbox === null) return { status: "ok", result: row };
  const back = await findCameBack(row, list, context, receipts, home);
  if (back.status === "refused") return back;
  return back.result === null ? { status: "ok", result: row } : leaveCameBack({ ...entry, version: row.version }, back.result);
}
