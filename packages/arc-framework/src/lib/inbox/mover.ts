/** one shared write-set composer for routing, Errand adoption, return, and survivor carry */
import { sameReference } from "../store/identity.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { applyEntryOptions, type EntryOptions } from "./entry-options.js";
import { entryForDestination } from "./entry-text.js";
import { rewriteList } from "./list-draft.js";
import { listCoordinate, readSavedReceipts, routingReceiptMutations, sameRoutingList, type SavedReceipt } from "./receipts.js";
import type { Mutation } from "../store/write.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import type { ResolvedEntryList } from "./lists.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import type { RoutingCoordinate } from "./receipts.js";
import { entryConflictRefusal } from "./conflicts.js";
import { recordPut } from "../store/lifecycle-write.js";
import { failure } from "./refusals.js";

/** a move's exact source basis and selected destination section */
export interface EntryMoveInput {
  source: ResolvedEntryList | null;
  destination: ResolvedEntryList;
  entry: Pick<InboxRow, "id" | "raw" | "section">;
  section: string;
  /** retain a missing creation date when returning an existing entry */
  preserveCreated?: boolean;
  /** labels, an opening and a decision to write on the entry as it lands */
  options?: EntryOptions;
}
/** companion writes join the caller's primary operation in one atomic batch. `raw` is the entry as the destination will hold it.
 * `receipts` are every receipt as it was read, for `prepareReceiptRemovals`; an added entry reads none. */
export interface PreparedEntryMove { writes: Mutation[]; entryId: string; raw: string; destination: RoutingCoordinate; receipts: readonly SavedReceipt[] }
/** an entry as its destination will hold it. `carried` says how an edit that came back joined the copy there. */
export interface LandedEntry { id: string; raw: string; carried?: "replaced" | "cited" }
/** compose a move, or the adding of a new entry, without performing any write
 * @param input - resolved records at their observed versions
 * @param context - complete receipt reader, clock and fresh receipt keys
 * @returns atomic write plan or a receipt-authority refusal. an added entry leaves no receipt, since it came from no
 * list. the plan leaves out the primary records that a list's owner and state were read from, so its caller observes
 * them or guards them with `guardPrimaries`
 */
export async function prepareEntryMove(input: EntryMoveInput, context: InboxContext): Promise<InboxOutcome<PreparedEntryMove>> {
  const { source, destination, entry } = input;
  for (const list of [source, destination]) {
    const conflict = await entryConflictRefusal(list, entry.id, context);
    if (conflict !== null) return conflict;
  }
  const now = context.now();
  const receipts = source === null ? { status: "ok" as const, result: [] } : await readSavedReceipts(context);
  if (receipts.status === "refused") return receipts;
  const raw = movedEntry(input, context.identity, now);
  const same = source !== null && sameReference(source.reference, destination.reference), leaves = new Set([entry.id]);
  const writes = [rewriteList(destination, { ...(same ? { removed: leaves } : {}), added: [{ section: input.section, raw }] })];
  if (source !== null && !same && source.saved !== null) writes.push(rewriteList(source, { removed: leaves }));
  if (source !== null) {
    const receipt = moveReceipt({ ...input, source }, receipts.result.map(({ receipt }) => receipt), now);
    writes.push(...routingReceiptMutations([source, destination], receipt, context));
  }
  return { status: "ok", result: { writes, entryId: entry.id, raw, destination: listCoordinate(destination, input.section), receipts: receipts.result } };
}

/** say where an entry moves, dated after every earlier receipt that either of its lists has for it
 * @param input - the move
 * @param earlier - every receipt so far
 * @param now - when it moves
 */
export function moveReceipt({ source, destination, entry, section }: EntryMoveInput & { source: ResolvedEntryList }, earlier: readonly RoutingReceipt[], now: Date): RoutingReceipt {
  const origin = listCoordinate(source, entry.section), home = listCoordinate(destination, section);
  const time = earlier.filter(receipt => receipt.entryId === entry.id && [receipt.source, receipt.destination].some(coordinate =>
    sameRoutingList(coordinate, home) || sameRoutingList(coordinate, origin)))
    .reduce((latest, receipt) => Math.max(latest, Date.parse(receipt.time) + 1), now.getTime());
  return { entryId: entry.id, source: origin, destination: home, time: new Date(time).toISOString() };
}

/** write an entry as it stands once it is moved or added
 * @param input - source, destination and entry
 * @param identity - who is moving or adding it
 * @param now - when they do
 * @returns the entry with its destination's fields, dated and attributed where it was not, or always when it is added
 */
export function movedEntry(input: EntryMoveInput, identity: string, now: Date): string {
  const { source, destination, entry, options } = input, date = localCalendarDate(now);
  const landed = entryForDestination(entry.raw, destination.kind, { id: entry.id, date: input.preserveCreated ? undefined : date, capturer: capturerOf(source, destination, identity) },
    source === null ? null : listCoordinate(source, entry.section));
  return options === undefined ? landed : applyEntryOptions(landed, options, date);
}

// an entry in a personal inbox is that person's own, and one from any other list may be anyone's
function capturerOf(source: ResolvedEntryList | null, destination: ResolvedEntryList, identity: string): string | undefined {
  if (destination.inbox === "personal") return undefined;
  if (source === null) return identity;
  return source.inbox === "personal" ? source.reference.owner.name : undefined;
}

/** bind a plan to the primary records its lists were read with, by writing each back as it is, for a batch that carries no
 * observations
 * @param writes - the move's writes, to which the guards are added
 * @param lists - the move's source and destination
 * @returns the writes, or a refusal when they hold another version of a primary record
 */
export function guardPrimaries(writes: Mutation[], lists: readonly (ResolvedEntryList | null)[]): InboxOutcome<Mutation[]> {
  for (const primary of lists.map(list => list?.primary)) {
    if (primary == null) continue;
    const guard = writes.find(write => sameReference(write.reference, primary.reference));
    if (guard !== undefined && guard.expected !== primary.version) return failure("version-conflict", "The work-item primary changed during entry preparation; no writes were applied.", "Read its current entries and lifecycle, then retry the move.");
    if (guard === undefined) writes.push(recordPut(primary));
  }
  return { status: "ok", result: writes };
}
