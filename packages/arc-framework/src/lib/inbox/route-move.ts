/** the move form of arc route: what it reads, whether its entry may leave, and the write that moves it */
import { acceptsEntries, destinationSection, mayRemoveEntry } from "./admission.js";
import { prepareSurvivorCarry } from "./carry.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision } from "./decision.js";
import { leaveInFlight, readInFlight, unreadInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { changedEntry, entryQueued, type EntryName, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { prepareEntryMove, type PreparedEntryMove } from "./mover.js";
import { findNamedEntry } from "./named-entry.js";
import { readQueueState, type QueueState } from "./queue-storage.js";
import { latestRoutingReceipt, listCoordinate, sameRoutingList, type RoutingCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRow, InboxWarning } from "./types.js";

/** one entry to move: where it is, the version its mover saw, and where it goes */
export interface MoveRequest extends EntryName { expectedVersion: string; to: string; section?: string }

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
  let compared: string | undefined;
  return {
    entries: [request], whenLeft: "write-nothing",
    read: () => readMoveRecords(request, context),
    async judge(entry, records) {
      const judged = await judgeMove(entry, records, context);
      const copy = judged.status === "ok" && judged.result.kind === "move" ? judged.result.copy : null;
      if (copy === null) return judged;
      // the copy that an edit replaces must still be the one it was first read against when the write goes again
      compared ??= copy.version;
      return copy.version === compared ? judged : changedEntry({ list: entry.to, id: copy.id }, copy.version);
    },
    async plan([move], records) {
      if (move === undefined) throw new Error("a move is planned only for an entry that passed");
      const { source, destination } = records;
      if (move.kind === "already-home") return { status: "ok", result: { writes: [],
        result: { state: "already-home", entryId: move.entry.id, destination: listCoordinate(destination, move.entry.section) } } };
      const input = { source, destination, entry: move.entry, section: move.section };
      const prepared = move.copy === null ? await prepareEntryMove(input, context) : await prepareSurvivorCarry(input, move.copy, context);
      if (prepared.status === "refused") return prepared;
      const unread = unreadInFlight(records.partial);
      return { status: "ok", result: { writes: prepared.result.writes, result: { state: "routed", plan: prepared.result, warnings: unread === null ? [] : [unread] } } };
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
  const { section, copy } = place.result;
  const found = await findNamedEntry(request, source, context);
  if (found.status === "refused") {
    if (copy === null || (found.refusal.code !== "entry-gone" && found.refusal.code !== "entry-held")) return found;
    const done = await movedThere(request.id, records, context);
    if (done.status === "refused") return done;
    return done.result ? { status: "ok", result: { kind: "already-home", entry: copy } } : found;
  }
  const entry = found.result, stays = mayLeave(request, entry, records, context.identity);
  if (stays !== null) return stays;
  if (copy === null || sameRoutingList(listCoordinate(source), listCoordinate(destination))) return { status: "ok", result: { kind: "move", entry, section, copy: null } };
  const returned = await movedThere(entry.id, records, context);
  if (returned.status === "refused") return returned;
  return returned.result ? { status: "ok", result: { kind: "move", entry, section, copy } } : idClash(entry, copy.title, destination.selector);
}

/** whether the destination takes the entry now, in which section, and what it already holds under the entry's ID */
async function judgeDestination(request: MoveRequest, destination: ResolvedEntryList, context: InboxContext): Promise<InboxOutcome<{ section: string; copy: InboxRow | null }>> {
  const admission = acceptsEntries(destination);
  if (admission.status === "refused") return admission;
  const section = destinationSection(destination, request.section);
  if (section.status === "refused") return section;
  const there = rowsInList(destination);
  if (there.status === "refused") return there;
  const conflict = await entryConflictRefusal(destination, request.id, context);
  return conflict ?? { status: "ok", result: { section: section.result, copy: there.result.find(({ id }) => id === request.id) ?? null } };
}

/** why the entry may not leave its list, or null when it may */
function mayLeave(request: MoveRequest, entry: InboxRow, { source, queue, partial }: MoveRecords, identity: string): LeftVerdict | null {
  const removal = mayRemoveEntry(source, identity);
  if (removal.status === "refused") return removal;
  const inFlight = leaveInFlight(request, { row: entry, inbox: source.inbox }, partial);
  if (inFlight !== null) return inFlight;
  return queue?.members.some(member => member.inbox === "personal" && member.id === entry.id) ? entryQueued(request) : null;
}

/** whether the entry's latest receipt in its source says that it left for this destination */
async function movedThere(id: string, { source, destination }: MoveRecords, context: InboxContext): Promise<InboxOutcome<boolean>> {
  const from = listCoordinate(source), latest = await latestRoutingReceipt(id, from, context);
  if (latest.status === "refused") return latest;
  return { status: "ok", result: latest.result !== null && sameRoutingList(latest.result.source, from)
    && sameRoutingList(latest.result.destination, listCoordinate(destination)) };
}

/** refuse an entry whose ID another entry already has at its destination
 * @param entry - the entry that was to join the list
 * @param held - the title of the one already there
 * @param destination - the list's selector
 */
export function idClash(entry: { id: string; title: string }, held: string, destination: string): ReturnType<typeof failure> {
  return failure("id-clash", `Entry ${entry.id} (${entry.title}) clashes with ${held} in ${destination}.`, "Insert a copy without _Id:_ to stamp a fresh identity, then remove the source at its listed version.");
}
