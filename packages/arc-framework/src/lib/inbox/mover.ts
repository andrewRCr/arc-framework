/** One shared write-set composer for routing, Errand adoption, return, and survivor carry. */
import { sameReference } from "../store/identity.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { appendEntry, hiddenAppend, withoutEntry, entryForDestination } from "./entry-text.js";
import { listCoordinate, readRoutingReceipts, routingReceiptMutations, sameRoutingList } from "./receipts.js";
import type { Mutation } from "../store/write.js";
import type { ResolvedEntryList } from "./lists.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import type { RoutingCoordinate } from "./receipts.js";
import { entryConflictRefusal } from "./conflicts.js";
import { recordPut } from "../store/lifecycle-write.js";
import { failure } from "./refusals.js";

/** A move's exact source basis and selected destination section. */
export interface EntryMoveInput {
  source: ResolvedEntryList | null;
  destination: ResolvedEntryList;
  entry: Pick<InboxRow, "id" | "raw" | "section">;
  section: string;
  preserveCreated?: boolean;
  /** the caller writes the destination's content itself, so the move's own append is not checked */
  composesDestination?: boolean;
}
/** Companion writes join the caller's primary operation in one atomic batch. */
export interface PreparedEntryMove { writes: Mutation[]; entryId: string; destination: RoutingCoordinate; carried?: "replaced" | "cited" }
/** Compose a move without performing any write.
 * @param input - Resolved records at their observed versions.
 * @param context - Complete receipt reader, clock and fresh receipt keys.
 * @returns Atomic write plan or a receipt-authority refusal.
 */
export async function prepareEntryMove(input: EntryMoveInput, context: InboxContext): Promise<InboxOutcome<PreparedEntryMove>> {
  const { source, destination, entry } = input;
  for (const list of [source, destination]) {
    const conflict = await entryConflictRefusal(list, entry.id, context);
    if (conflict !== null) return conflict;
  }
  const receipts = await readRoutingReceipts(context);
  if (receipts.status === "refused") return receipts;
  const now = context.now();
  const origin = source === null ? null : listCoordinate(source, entry.section);
  const home = listCoordinate(destination, input.section);
  const time = receipts.result.filter(receipt => receipt.entryId === entry.id && [receipt.source, receipt.destination].some(coordinate =>
    sameRoutingList(coordinate, home) || (origin !== null && sameRoutingList(coordinate, origin))))
    .reduce((latest, receipt) => Math.max(latest, Date.parse(receipt.time) + 1), now.getTime());
  const raw = entryForDestination(entry.raw, destination.kind, localCalendarDate(now), origin, input.preserveCreated);
  const sourceContent = source === null ? null : withoutEntry(source.saved?.content ?? "", source.kind, entry.id);
  const same = source !== null && sameReference(source.reference, destination.reference);
  const destinationContent = appendEntry(same ? sourceContent ?? "" : destination.saved?.content ?? "", input.section, raw);
  if (destinationContent === undefined && input.composesDestination !== true) {
    const hidden = hiddenAppend(entry.id, destination.selector);
    return failure("record-malformed", hidden.condition, hidden.remedy);
  }
  const writes: Mutation[] = [{ action: "put", reference: destination.reference, content: destinationContent ?? destination.saved?.content ?? "", expected: destination.saved?.version ?? null }];
  if (source !== null && !same && source.saved !== null) writes.push({ action: "put", reference: source.reference, content: sourceContent ?? "", expected: source.saved.version });
  const guarded = bindPrimaryAuthority(writes, [source, destination]);
  if (guarded.status === "refused") return guarded;
  writes.push(...routingReceiptMutations(source, destination, { entryId: entry.id, source: origin, destination: home, time: new Date(time).toISOString() }, context));
  return { status: "ok", result: { writes, entryId: entry.id, destination: home } };
}

function bindPrimaryAuthority(writes: Mutation[], lists: readonly (ResolvedEntryList | null)[]): InboxOutcome<Mutation[]> {
  for (const primary of lists.map(list => list?.primary)) {
    if (primary == null) continue;
    const guard = writes.find(write => sameReference(write.reference, primary.reference));
    if (guard !== undefined && guard.expected !== primary.version) return failure("version-conflict", "The work-item primary changed during entry preparation; no writes were applied.", "Read its current entries and lifecycle, then retry the move.");
    if (guard === undefined) writes.push(recordPut(primary));
  }
  return { status: "ok", result: writes };
}
