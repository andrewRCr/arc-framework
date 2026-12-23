/** survivor homes are derived from complete receipt history and live destination admission */
import { acceptsEntries } from "./admission.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import { readRoutingReceipts, latestReceiptFrom, listCoordinate, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** follow an entry's latest receipt out of a list that shows it again, to a home that still accepts work
 * @param receipts - complete receipt reading
 * @param entryId - the entry's identity in the list
 * @param list - the list that shows it
 * @param context - store reader
 * @returns where the receipt says it went, with that list; null when it says nothing, or when that home has ended; or a
 * refusal to read the home. for another person's inbox the list is the reader's own, which stands in for its state alone.
 */
export async function homeLeftFor(receipts: readonly RoutingReceipt[], entryId: string, list: ResolvedEntryList,
  context: InboxContext): Promise<InboxOutcome<{ coordinate: RoutingCoordinate; home: ResolvedEntryList } | null>> {
  const here = listCoordinate(list), receipt = latestReceiptFrom(receipts, entryId, here);
  if (receipt === null || !sameRoutingList(receipt.source, here) || sameRoutingList(receipt.destination, here)) return { status: "ok", result: null };
  const home = await resolveEntryList(receipt.destination.list, context);
  if (home.status === "refused") return home.refusal.code === "destination-refused" ? { status: "ok", result: null } : home;
  return { status: "ok", result: acceptsEntries(home.result).status === "refused" ? null : { coordinate: receipt.destination, home: home.result } };
}

/** mark only rows whose latest move left this inbox for a home still accepting work
 * @param rows - current entries, including edits that survived an observed removal
 * @param list - inbox being listed
 * @param context - complete store reader
 * @returns derived rows or a receipt/home observation refusal
 */
export async function markSurvivors(rows: InboxRow[], list: ResolvedEntryList, context: InboxContext): Promise<InboxOutcome<InboxRow[]>> {
  if (list.inbox === null || rows.length === 0) return { status: "ok", result: rows };
  const receipts = await readRoutingReceipts(context);
  if (receipts.status === "refused") return receipts;
  const marked: InboxRow[] = [];
  for (const row of rows) {
    const left = await homeLeftFor(receipts.result, row.id, list, context);
    if (left.status === "refused") return left;
    marked.push(left.result === null ? row : { ...row, survivor: { home: left.result.coordinate } });
  }
  return { status: "ok", result: marked };
}
