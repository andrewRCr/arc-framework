/** the move form of arc route: what it reads, whether its entry may leave, and the write that moves it */
import { localCalendarDate } from "../local-calendar-date.js";
import { acceptsEntries, destinationSection, mayRemoveEntry } from "./admission.js";
import { findCameBack, leaveCameBack, type CameBack } from "./came-back.js";
import { prepareSurvivorCarry } from "./carry.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision } from "./decision.js";
import { hasEntryOptions, keepsEntryOptions, type EntryOptions } from "./entry-options.js";
import { leaveInFlight, readInFlight, unreadInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { changedEntry, entryGone, entryQueued, type EntryName, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { readBackMove } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { prepareEntryMove, type PreparedEntryMove } from "./mover.js";
import { findEntryPlace, findNamedEntry } from "./named-entry.js";
import { prepareReceiptRemovals } from "./old-receipts.js";
import { readQueueState, type QueueState } from "./queue-storage.js";
import { latestRoutingReceipt, listCoordinate, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRow, InboxWarning } from "./types.js";

/** one entry to move: where it is, the version its mover saw, and where it goes */
export interface MoveRequest extends EntryName { expectedVersion: string; to: string; section?: string;
  /** the version of the copy at its new home that a late edit replaces, which its mover compared it with */
  homeVersion?: string;
  /** labels, an opening and a decision, as `readEntryOptions` gave them */
  options: EntryOptions }

/** every record a move is decided from. the queue is read only for a personal entry, which it alone can hold back. */
interface MoveRecords { source: ResolvedEntryList; destination: ResolvedEntryList; queue: QueueState | null; partial: PartialErrandRead }

/** an entry that may move, with the copy already at its new home when an edit brought it back from there; or one that an
 * earlier run of the same request moved */
type JudgedMove = { kind: "move"; entry: InboxRow; section: string; copy: InboxRow | null } | { kind: "already-home"; entry: InboxRow };

/** what a move did, or found already done */
export type RoutedMove = { state: "routed"; plan: PreparedEntryMove; warnings: InboxWarning[] }
  | { state: "already-home"; entryId: string; destination: RoutingCoordinate };

/** what a move reads, judges and plans, for the runner
 * @param request - the entry and its destination
 * @param context - store, identity, clock and worktree
 */
export function moveDecision(request: MoveRequest, context: InboxContext): InboxDecision<MoveRequest, MoveRecords, JudgedMove, RoutedMove> {
  return {
    entries: [request], whenLeft: "write-nothing",
    read: () => readMoveRecords(request, context),
    judge: (entry, records) => judgeMove(entry, records, context),
    async plan([move], records) {
      if (move === undefined) throw new Error("a move is planned only for an entry that passed");
      const { source, destination } = records;
      if (move.kind === "already-home") return { status: "ok", result: { writes: [],
        result: { state: "already-home", entryId: move.entry.id, destination: listCoordinate(destination, move.entry.section) } } };
      const now = context.now(), dated = { ...context, now: () => now };
      const input = { source, destination, entry: move.entry, section: move.section, options: request.options };
      const prepared = move.copy === null ? await prepareEntryMove(input, dated) : await prepareSurvivorCarry(input, move.copy, dated);
      if (prepared.status === "refused") return prepared;
      const unfit = readBackMove(input, prepared.result, localCalendarDate(now));
      if (unfit !== null) return unfit;
      const { writes, receipts } = prepared.result, old = await prepareReceiptRemovals(writes, receipts, dated), unread = unreadInFlight(records.partial);
      return { status: "ok", result: { writes: [...writes, ...old],
        result: { state: "routed", plan: prepared.result, warnings: unread === null ? [] : [unread] } } };
    },
  };
}

async function readMoveRecords(request: MoveRequest, context: InboxContext): ReturnType<InboxDecision<MoveRequest, MoveRecords, JudgedMove, RoutedMove>["read"]> {
  const destination = await resolveEntryList(request.to, context);
  if (destination.status === "refused") return destination;
  const source = await resolveEntryList(request.list, context);
  if (source.status === "refused") return source;
  const queue = source.result.inbox === "personal" ? await readQueueState(context) : null;
  if (queue?.status === "refused") return queue;
  const records: MoveRecords = { source: source.result, destination: destination.result, queue: queue?.result ?? null, partial: await readInFlight(context) };
  return { status: "ok", result: { records,
    observed: [...listRecords(records.source), ...listRecords(records.destination), ...(records.queue === null ? [] : [records.queue])] } };
}

async function judgeMove(request: MoveRequest, records: MoveRecords, context: InboxContext): Promise<EntryVerdict<JudgedMove>> {
  const { source, destination } = records;
  const place = await judgeDestination(request, destination, context);
  if (place.status === "refused") return place;
  const { section, there } = place.result, copy = there.find(({ id }) => id === request.id) ?? null;
  const found = await findNamedEntry(request, source, context);
  if (found.status === "refused") return copy === null ? found : judgeRepeat(request, { found, copy, there }, records, context);
  const entry = found.result, stays = mayLeave(request, entry, records, context.identity);
  if (stays !== null) return stays;
  const back = await findCameBack(entry, source, context);
  if (back.status === "refused") return back;
  if (back.result !== null && copy !== null && sameRoutingList(back.result.place.coordinate, listCoordinate(destination))) {
    return refuseCarry(request, entry, copy, back.result) ?? { status: "ok", result: { kind: "move", entry, section, copy } };
  }
  // no listing marks an entry on a work item's list, so from there one that came back moves as any other
  if (back.result !== null && source.inbox !== null) return leaveCameBack({ ...request, version: entry.version }, back.result);
  if (request.homeVersion !== undefined) return failure("invalid-input", `The move replaces no copy of ${request.list}:${entry.id} in ${request.to}, so --home-version names nothing.`, "Leave out --home-version.");
  const joins = copy !== null && !sameRoutingList(listCoordinate(source), listCoordinate(destination));
  return joins ? idClash(entry, copy.title, destination.selector) : { status: "ok", result: { kind: "move", entry, section, copy: null } };
}

/** an entry that is gone from its source may be at its destination because an earlier run of this request moved it. it is
 * done only when the entry there, or one that joined it with an edit, has all that this request asks for. */
async function judgeRepeat(request: MoveRequest, { found, copy, there }: { found: LeftVerdict; copy: InboxRow; there: readonly InboxRow[] },
  { source, destination }: MoveRecords, context: InboxContext): Promise<EntryVerdict<JudgedMove>> {
  if (found.refusal.code !== "entry-gone" && found.refusal.code !== "entry-held") return found;
  const from = listCoordinate(source), latest = await latestRoutingReceipt(copy.id, from, context);
  if (latest.status === "refused") return latest;
  if (latest.result === null || !sameRoutingList(latest.result.source, from) || !sameRoutingList(latest.result.destination, listCoordinate(destination))) return found;
  const movedOn = localCalendarDate(new Date(latest.result.time));
  const done = [copy, ...there.filter(({ fields }) => fields.Cites === copy.id)]
    .find(row => (request.section === undefined || row.section === request.section) && hasEntryOptions(row.raw, request.options, movedOn));
  if (done !== undefined) return { status: "ok", result: { kind: "already-home", entry: done } };
  return entryGone(request, (await findEntryPlace(latest.result.destination, context, destination)).place);
}

/** why an edit may not be carried to the copy at its destination: the mover has not compared that copy, or it has changed */
function refuseCarry(request: MoveRequest, entry: InboxRow, copy: InboxRow, back: CameBack): LeftVerdict | null {
  if (request.homeVersion === undefined) return back.carry?.homeVersion === undefined ? null : leaveCameBack({ ...request, version: entry.version }, back);
  return request.homeVersion === copy.version ? null : changedEntry({ list: request.to, id: copy.id }, copy.version, "--home-version");
}

/** whether the destination takes the entry now, with what is asked for, in which section, and what it holds already */
async function judgeDestination(request: MoveRequest, destination: ResolvedEntryList, context: InboxContext): Promise<InboxOutcome<{ section: string; there: InboxRow[] }>> {
  const admission = acceptsEntries(destination);
  if (admission.status === "refused") return admission;
  const section = destinationSection(destination, request.section);
  if (section.status === "refused") return section;
  const kept = keepsEntryOptions(request.options, destination);
  if (kept.status === "refused") return kept;
  const there = rowsInList(destination);
  if (there.status === "refused") return there;
  const conflict = await entryConflictRefusal(destination, request.id, context);
  return conflict ?? { status: "ok", result: { section: section.result, there: there.result } };
}

/** why the entry may not leave its list, or null when it may */
function mayLeave(request: MoveRequest, entry: InboxRow, { source, queue, partial }: MoveRecords, identity: string): LeftVerdict | null {
  const removal = mayRemoveEntry(source, identity);
  if (removal.status === "refused") return removal;
  const inFlight = leaveInFlight(request, { row: entry, inbox: source.inbox }, partial);
  if (inFlight !== null) return inFlight;
  return queue?.members.some(member => member.inbox === "personal" && member.id === entry.id) ? entryQueued(request) : null;
}

/** refuse an entry whose ID another entry already has at its destination
 * @param entry - the entry that was to join the list
 * @param held - the title of the one already there
 * @param destination - the list's selector
 */
export function idClash(entry: { id: string; title: string }, held: string, destination: string): ReturnType<typeof failure> {
  return failure("id-clash", `Entry ${entry.id} (${entry.title}) clashes with ${held} in ${destination}.`, "Add its text as a new entry, which gets an ID of its own, on standard input to `arc route --to <destination>`, then remove the source at its listed version.");
}
