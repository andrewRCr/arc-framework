/** survivor homes are derived from complete receipt history and live destination admission */
import { acceptsEntries } from "./admission.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import { readRoutingReceipts, latestReceiptFrom, listCoordinate, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** finds the list that a receipt names, or null when a retired work item had it, which takes nothing more. one that reads only
 * open work also gives null for a list whose work item has ended. */
export type HomeReader = (selector: string) => Promise<InboxOutcome<ResolvedEntryList | null>>;

/** find a receipt's home among open and finished work alike
 * @param context - store and current person
 */
export function anyHome(context: InboxContext): HomeReader {
  return async selector => {
    const home = await resolveEntryList(selector, context);
    return home.status === "refused" && home.refusal.code === "destination-refused" ? { status: "ok", result: null } : home;
  };
}

/** follow an entry's latest receipt out of a list that shows it again, to a home that still accepts work
 * @param receipts - complete receipt reading
 * @param entryId - the entry's identity in the list
 * @param list - the list that shows it
 * @param readHome - finds the list the receipt names
 * @returns where the receipt says it went, with that list; null when it says nothing, or when that home has ended; or a
 * refusal to read the home. for another person's inbox the list is the reader's own, which stands in for its state alone.
 */
export async function homeLeftFor(receipts: readonly RoutingReceipt[], entryId: string, list: ResolvedEntryList,
  readHome: HomeReader): Promise<InboxOutcome<{ coordinate: RoutingCoordinate; home: ResolvedEntryList } | null>> {
  const here = listCoordinate(list), receipt = latestReceiptFrom(receipts, entryId, here);
  if (receipt === null || !sameRoutingList(receipt.source, here) || sameRoutingList(receipt.destination, here)) return { status: "ok", result: null };
  const home = await readHome(receipt.destination.list);
  if (home.status === "refused") return home;
  return { status: "ok", result: home.result === null || acceptsEntries(home.result).status === "refused" ? null : { coordinate: receipt.destination, home: home.result } };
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
    const left = await homeLeftFor(receipts.result, row.id, list, anyHome(context));
    if (left.status === "refused") return left;
    marked.push(left.result === null ? row : { ...row, survivor: { home: left.result.coordinate } });
  }
  return { status: "ok", result: marked };
}
