/** inbox-scoped write-once provenance and latest-home selection across both receipt refs */
import { randomUUID } from "node:crypto";
import { parseRoutingReceipt, writeRoutingReceipt, type RoutingReceipt } from "../store/kinds/routing-receipt.js";
import { OwnerIdentitySchema, recordReferences } from "../store/identity.js";
import type { StoreRecord } from "../store/read.js";
import type { Mutation } from "../store/write.js";
import { failure, withProvenance, type NamedList, type ResolvedEntryList } from "./lists.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** the semantic list coordinate recorded at a move's time */
export type RoutingCoordinate = RoutingReceipt["destination"];
/** a receipt with the record that holds it, whose version its deletion names */
export interface SavedReceipt { receipt: RoutingReceipt; saved: StoreRecord }
/** derive a stable work-item generation or identity-qualified inbox coordinate
 * @param list - exact resolved list
 * @param section - entry's source or destination section
 * @returns receipt coordinate independent of projection paths
 */
export function listCoordinate(list: NamedList, section?: string): RoutingCoordinate {
  const owner = list.primary?.reference.owner ?? list.reference.owner;
  const workItem = owner.type === "work-item" ? owner.uid ?? owner.name : list.selector;
  return { list: list.inbox ?? workItem,
    ...(section === undefined ? {} : { section }), ...(list.inbox === "personal" ? { identity: list.reference.owner.name } : {}) };
}
/** list equality ignores section: IDs are unique throughout one list
 * @param a - first coordinate
 * @param b - second coordinate
 * @returns whether both name the same identity-scoped or project list
 */
export function sameRoutingList(a: RoutingCoordinate | null, b: RoutingCoordinate): boolean {
  return a !== null && a.list === b.list && (a.list !== "personal" || a.identity === b.identity);
}
/** read both receipt kinds at one store snapshot, refusing incomplete evidence
 * @param context - store and current person
 * @returns every validated receipt the reader may inspect, with its record
 */
export async function readSavedReceipts(context: InboxContext): Promise<InboxOutcome<SavedReceipt[]>> {
  const version = await context.store.version();
  if (version.status === "refused") return { status: "refused", refusal: withProvenance(version.refusal) };
  const receipts: SavedReceipt[] = [];
  const person = OwnerIdentitySchema.parse({ type: "person", name: context.identity });
  for (const input of [{ family: "personal" as const, kind: "personal/routing-receipt" as const, owner: person },
    { family: "project-inbox" as const, kind: "project-inbox/routing-receipt" as const }]) {
    const listed = await context.store.list({ ...input, asOf: version.result });
    if (listed.status === "refused") return { status: "refused", refusal: withProvenance(listed.refusal) };
    const value = listed.result;
    if (value.status === "absent") continue;
    if (value.status === "unreadable") return failure("observation-incomplete", value.condition, value.remedy.text, value);
    if (value.missed || value.diagnostics.length) return failure("observation-incomplete", "Routing receipts could not all be read.", "Repair the receipt diagnostics before moving this entry.", value);
    for (const saved of value.records) {
      const parsed = parseRoutingReceipt(saved.content);
      if (!parsed.success) return failure("record-malformed", parsed.error, "Repair the malformed routing receipt, then retry.");
      receipts.push({ receipt: parsed.data, saved });
    }
  }
  return { status: "ok", result: receipts };
}
/** read every receipt as `readSavedReceipts` does, for a caller that only looks entries up in them */
export async function readRoutingReceipts(context: InboxContext): Promise<InboxOutcome<RoutingReceipt[]>> {
  const read = await readSavedReceipts(context);
  return read.status === "refused" ? read : { status: "ok", result: read.result.map(({ receipt }) => receipt) };
}
/** select only receipts relevant to this ID in this list, then compare actual instants
 * @param receipts - complete receipt reading
 * @param entryId - list-local identity
 * @param list - list being read or named
 * @returns latest relevant move or null
 */
export function latestReceiptFrom(receipts: readonly RoutingReceipt[], entryId: string, list: RoutingCoordinate): RoutingReceipt | null {
  return receipts.filter((receipt) => receipt.entryId === entryId && (sameRoutingList(receipt.source, list) || sameRoutingList(receipt.destination, list)))
    .reduce<RoutingReceipt | null>((latest, receipt) => latest === null || Date.parse(receipt.time) > Date.parse(latest.time) ? receipt : latest, null);
}
/** find the move that took an entry out of a list
 * @param receipts - complete receipt reading
 * @param entryId - the entry's identity in that list
 * @param list - the list
 * @returns its latest receipt there when that one names another place, or null when no receipt says that it left
 */
export function leavingReceipt(receipts: readonly RoutingReceipt[], entryId: string, list: ResolvedEntryList): RoutingReceipt | null {
  const here = listCoordinate(list), latest = latestReceiptFrom(receipts, entryId, here);
  return latest !== null && sameRoutingList(latest.source, here) && !sameRoutingList(latest.destination, here) ? latest : null;
}
/** read one entry's latest receipt across the person's and project inbox refs
 * @param entryId - list-local identity
 * @param list - list being inspected
 * @param context - store and identity
 * @returns latest relevant move or a completeness refusal
 */
export async function latestRoutingReceipt(entryId: string, list: RoutingCoordinate, context: InboxContext): Promise<InboxOutcome<RoutingReceipt | null>> {
  const read = await readRoutingReceipts(context);
  return read.status === "refused" ? read : { status: "ok", result: latestReceiptFrom(read.result, entryId, list) };
}
/** compose receipts beside the entry mutations, one for each inbox ref touched
 * @param lists - exact source and destination list
 * @param receipt - full provenance shared by both refs
 * @param context - fresh-key provider
 * @returns create-only receipt mutations for the mover's atomic batch
 */
export function routingReceiptMutations(lists: readonly ResolvedEntryList[], receipt: RoutingReceipt, context: InboxContext): Mutation[] {
  const unique = new Map(lists.filter(list => list.inbox !== null).map((list) => [`${list.inbox}:${list.reference.owner.name}`, list]));
  const key = (context.key ?? randomUUID)();
  return [...unique.values()].map((list) => ({ action: "put", expected: null,
    reference: list.inbox === "personal" ? recordReferences["personal/routing-receipt"](list.reference.owner, key)
      : recordReferences["project-inbox/routing-receipt"](list.reference.owner, key), content: writeRoutingReceipt(receipt) }));
}
