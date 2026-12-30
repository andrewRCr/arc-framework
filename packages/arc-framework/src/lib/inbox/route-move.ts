/** the move form of arc route, for one entry or several: what it reads, whether each entry may leave, and the one write that
 * moves them */
import { decomposeReadCache } from "../decompose/read-cache.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { sameReference } from "../store/identity.js";
import { acceptsEntries, destinationSection, mayRemoveEntry } from "./admission.js";
import { findCameBack, type CameBack } from "./came-back.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision, type LeftEntry } from "./decision.js";
import { hasEntryOptions, keepsEntryOptions, readEntryOptions, type EntryOptions } from "./entry-options.js";
import { leaveInFlight, readInFlight, unreadInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { entryGone, entryQueued, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import type { DraftRow } from "./list-draft.js";
import { rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import { findEntryPlace, findNamedEntry, type ReceiptReader } from "./named-entry.js";
import { listsRead, readNamedLists, refuseRepeatedEntry, type NamedLists } from "./named-lists.js";
import { prepareReceiptRemovals } from "./old-receipts.js";
import { shareOpenWork } from "./open-work.js";
import { readQueueState, type QueueState } from "./queue-storage.js";
import { latestReceiptFrom, listCoordinate, readSavedReceipts, sameRoutingList, type SavedReceipt } from "./receipts.js";
import { placeMoves, type MoveRequest, type PlacedEntry, type ReadyMove } from "./route-place.js";
import type { InboxContext, InboxOutcome, InboxRow, InboxWarning } from "./types.js";
import { warnOfWaits } from "./wait-warnings.js";

/** every record the moves are decided from, each read once for all of them. the queue is read only for a personal entry,
 * which it alone can hold back. */
interface MoveRecords { lists: NamedLists; queue: InboxOutcome<QueueState> | null; partial: PartialErrandRead;
  receipts: ReceiptReader; savedReceipts: () => Promise<InboxOutcome<SavedReceipt[]>>; context: InboxContext }

/** a move that an earlier run of the same request made, on the day `movedOn`. it is left as `missing` says when its
 * destination no longer holds the entry, and as `unlike` says when the entry there lacks something this request asks for. */
interface RepeatedMove { kind: "repeat"; request: MoveRequest; options: EntryOptions; destination: ResolvedEntryList; movedOn: string; missing: LeftVerdict; unlike: LeftVerdict }
/** an entry that may leave its list, or one that has left it already */
type JudgedMove = { kind: "ready"; move: ReadyMove } | RepeatedMove;

/** what became of an entry that was not left */
export type MovedEntry = PlacedEntry & { state: "routed" | "already-home" };
/** every entry that was not left, by the request that names it */
export interface MovedEntries { moved: ReadonlyMap<MoveRequest, MovedEntry>; warnings: InboxWarning[] }

/** what the moves of a request read, judge and plan, for the runner. one that cannot land leaves only its own entry.
 * @param requests - each entry once, in the order they are to move
 * @param context - store, identity, clock and worktree
 */
export function moveDecision(requests: readonly MoveRequest[], context: InboxContext): InboxDecision<MoveRequest, MoveRecords, JudgedMove, MovedEntries> {
  return {
    entries: requests, whenLeft: "write-the-rest",
    read: () => readMoveRecords(requests, context),
    judge: judgeMove,
    async plan(judged, records) {
      const moves = judged.flatMap(verdict => verdict.kind === "ready" ? [verdict.move] : []);
      const receipts = moves.length === 0 ? { status: "ok" as const, result: [] } : await records.savedReceipts();
      if (receipts.status === "refused") return receipts;
      const now = context.now(), dated = { ...records.context, now: () => now };
      const { writes, placed, left, rowsIn } = await placeMoves(moves, receipts.result.map(({ receipt }) => receipt), dated);
      const old = await prepareReceiptRemovals(writes, receipts.result, dated), unread = unreadInFlight(records.partial);
      const moved = new Map<MoveRequest, MovedEntry>([...placed].map(([{ request }, entry]) => [request, { ...entry, state: "routed" }]));
      const waits = await warnOfWaits([...placed].map(([{ request, options }, { entryId }]) => ({ list: request.to, id: entryId, line: options.waitsOn })), dated);
      const gone: LeftEntry<MoveRequest>[] = [];
      for (const repeat of judged) {
        if (repeat.kind === "ready") continue;
        // another move of the request may have taken the entry on, or changed it
        const settled = settleRepeat(repeat, rowsIn(repeat.destination));
        if (settled.status === "refused") gone.push({ entry: repeat.request, refusal: settled.refusal });
        else moved.set(repeat.request, settled.result);
      }
      return { status: "ok", result: { writes: [...writes, ...old], left: [...left.map(({ move, refusal }) => ({ entry: move.request, refusal })), ...gone],
        result: { moved, warnings: [...(writes.length === 0 || unread === null ? [] : [unread]), ...waits] } } };
    },
  };
}

/** judge a repeat by what its destination holds: it is done only when the entry there, or one that joined it with an edit,
 * has all that the request asks for */
function settleRepeat({ request, options, destination, movedOn, missing, unlike }: RepeatedMove, there: readonly DraftRow[]): EntryVerdict<MovedEntry> {
  const copy = there.find(({ id }) => id === request.id);
  if (copy === undefined) return missing;
  const done = [copy, ...there.filter(({ fields }) => fields.Cites === copy.id)]
    .find(row => (request.section === undefined || row.section === request.section) && hasEntryOptions(row.raw, options, movedOn));
  return done === undefined ? unlike : { status: "ok", result: { state: "already-home", entryId: done.id, version: done.version, destination: listCoordinate(destination, done.section) } };
}

/** read the lists the moves name, and refuse a request that names one entry twice. a list or a queue that cannot be read is
 * no refusal here: it leaves only its own entries. */
async function readMoveRecords(requests: readonly MoveRequest[], context: InboxContext): ReturnType<InboxDecision<MoveRequest, MoveRecords, JudgedMove, MovedEntries>["read"]> {
  const reading: InboxContext = { ...context, store: shareOpenWork(decomposeReadCache(context.store)) };
  const lists = await readNamedLists(requests.flatMap(({ list, to }) => [to, list]), reading);
  const repeated = refuseRepeatedEntry(requests, lists);
  if (repeated !== null) return repeated;
  const sources = requests.map(({ list }) => listNamed(lists, list));
  const queue = sources.some(source => source.status === "ok" && source.result.inbox === "personal") ? await readQueueState(reading) : null;
  let saved: Promise<InboxOutcome<SavedReceipt[]>> | undefined, receipts: ReturnType<ReceiptReader> | undefined;
  const savedReceipts = (): Promise<InboxOutcome<SavedReceipt[]>> => saved ??= readSavedReceipts(context);
  const records: MoveRecords = { lists, queue, partial: await readInFlight(context), context: reading, savedReceipts,
    receipts: () => receipts ??= savedReceipts().then(read => read.status === "refused" ? read : { status: "ok", result: read.result.map(({ receipt }) => receipt) }) };
  return { status: "ok", result: { records, observed: [...listsRead(lists).flatMap(listRecords), ...(queue?.status === "ok" ? [queue.result] : [])] } };
}

function listNamed(lists: NamedLists, selector: string): InboxOutcome<ResolvedEntryList> {
  const list = lists.get(selector);
  if (list === undefined) throw new Error(`${selector} was not read with the request that names it`);
  return list;
}

/** judge a move by the lists as they were read; how it fits with the request's other moves is for the plan to see */
async function judgeMove(request: MoveRequest, records: MoveRecords): Promise<EntryVerdict<JudgedMove>> {
  const { lists, queue, receipts, context } = records;
  const options = readEntryOptions(request.options);
  if (options.status === "refused") return options;
  const destination = listNamed(lists, request.to);
  if (destination.status === "refused") return destination;
  const source = listNamed(lists, request.list);
  if (source.status === "refused") return source;
  const held = source.result.inbox === "personal" ? queue : null;
  if (held?.status === "refused") return held;
  const place = await judgeDestination(request, options.result, destination.result, context);
  if (place.status === "refused") return place;
  const found = await findNamedEntry(request, source.result, context, receipts);
  if (found.status === "refused") return judgeRepeat({ request, options: options.result, source: source.result, destination: destination.result }, found, place.result.there, records);
  const entry = found.result, stays = mayLeave(request, entry, source.result, { queue: held?.result ?? null, partial: records.partial, identity: context.identity });
  if (stays !== null) return stays;
  const back = await findCameBack(entry, source.result, context, receipts);
  if (back.status === "refused") return back;
  const works = back.result === null ? null : leaveCopyInFlight(request, back.result, destination.result, place.result.there, records.partial);
  return works ?? { status: "ok", result: { kind: "ready",
    move: { request, source: source.result, destination: destination.result, entry, section: place.result.section, options: options.result, back: back.result } } };
}

/** why the copy that a late edit is to replace, at the version compared, may not be written now, or null when it may */
function leaveCopyInFlight({ to, id, homeVersion }: MoveRequest, back: CameBack, destination: ResolvedEntryList, there: readonly InboxRow[], partial: PartialErrandRead): LeftVerdict | null {
  const copy = sameReference(back.home.reference, destination.reference) ? there.find(row => row.id === id && row.version === homeVersion) : undefined;
  return copy === undefined ? null : leaveInFlight({ list: to, id }, { row: copy, inbox: destination.inbox }, partial);
}

/** an entry that is gone from its source may be at its destination because an earlier run of this request moved it */
async function judgeRepeat({ request, options, source, destination }: Pick<ReadyMove, "request" | "options" | "source" | "destination">, found: LeftVerdict,
  there: readonly InboxRow[], { receipts, context }: MoveRecords): Promise<EntryVerdict<JudgedMove>> {
  const copy = there.find(({ id }) => id === request.id);
  if (copy === undefined || (found.refusal.code !== "entry-gone" && found.refusal.code !== "entry-held")) return found;
  const read = await receipts();
  if (read.status === "refused") return read;
  const from = listCoordinate(source), latest = latestReceiptFrom(read.result, copy.id, from);
  if (latest === null || !sameRoutingList(latest.source, from) || !sameRoutingList(latest.destination, listCoordinate(destination))) return found;
  const repeat: RepeatedMove = { kind: "repeat", request, options, destination, movedOn: localCalendarDate(new Date(latest.time)),
    missing: found, unlike: entryGone(request, (await findEntryPlace(latest.destination, context, destination)).place) };
  const settled = settleRepeat(repeat, there);
  return settled.status === "refused" ? settled : { status: "ok", result: repeat };
}

/** whether the destination takes the entry now, with what is asked for, in which section, and what it holds already */
async function judgeDestination(request: MoveRequest, options: EntryOptions, destination: ResolvedEntryList, context: InboxContext): Promise<InboxOutcome<{ section: string; there: InboxRow[] }>> {
  const admission = acceptsEntries(destination);
  if (admission.status === "refused") return admission;
  const section = destinationSection(destination, request.section);
  if (section.status === "refused") return section;
  const kept = keepsEntryOptions(options, destination);
  if (kept.status === "refused") return kept;
  const there = rowsInList(destination);
  if (there.status === "refused") return there;
  const conflict = await entryConflictRefusal(destination, request.id, context);
  return conflict ?? { status: "ok", result: { section: section.result, there: there.result } };
}

/** why the entry may not leave its list, or null when it may */
function mayLeave(request: MoveRequest, entry: InboxRow, source: ResolvedEntryList,
  { queue, partial, identity }: { queue: QueueState | null; partial: PartialErrandRead; identity: string }): LeftVerdict | null {
  const removal = mayRemoveEntry(source, identity);
  if (removal.status === "refused") return removal;
  const inFlight = leaveInFlight(request, { row: entry, inbox: source.inbox }, partial);
  if (inFlight !== null) return inFlight;
  return queue?.members.some(member => member.inbox === "personal" && member.id === entry.id) ? entryQueued(request) : null;
}
