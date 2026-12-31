/** the move form of arc route, for one entry or several: what it reads, whether each entry may leave, and the one write that
 * moves them */
import { decomposeReadCache } from "../decompose/read-cache.js";
import { SlugSchema } from "../kernel/index.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { sameReference } from "../store/identity.js";
import { acceptsEntries, destinationSection, mayRemoveEntry } from "./admission.js";
import { findCameBack, type CameBack } from "./came-back.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision, type LeftEntry } from "./decision.js";
import { leaveForOwner, readListEditRights } from "./edit-rights.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { refuseDirectionMove } from "./direction-refusals.js";
import { hasEntryOptions, keepsEntryOptions, readEntryOptions, type EntryOptions } from "./entry-options.js";
import { leaveInFlight, unreadInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { entryGone, entryQueued, type EntryPlace, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import type { DraftRow } from "./list-draft.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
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
  receipts: ReceiptReader; home: EntryReadings["home"]; savedReceipts: () => Promise<InboxOutcome<SavedReceipt[]>>; context: InboxContext }

/** a move that an earlier run of the same request made to `place`, on the day `movedOn`. it is left as `missing` says when
 * its destination no longer holds the entry. */
interface RepeatedMove { kind: "repeat"; request: MoveRequest; options: EntryOptions; destination: ResolvedEntryList; movedOn: string; missing: LeftVerdict; place: EntryPlace }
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

/** judge a repeat by what its destination holds: it is done only when the entry it put there has all that the request asks
 * for. entries that cite the moved one say that the latest move joined an edit to it, so then the entry is one of those. */
function settleRepeat({ request, options, destination, movedOn, missing, place }: RepeatedMove, there: readonly DraftRow[]): EntryVerdict<MovedEntry> {
  const edits = there.filter(({ fields }) => fields.Cites === request.id), candidates = edits.length > 0 ? edits : there.filter(({ id }) => id === request.id);
  if (candidates.length === 0) return missing;
  const [done, ...others] = candidates.filter(row => (request.section === undefined || row.section === request.section) && hasEntryOptions(row.raw, options, movedOn));
  if (done === undefined) return entryGone(request, place);
  if (others.length > 0) return leaveUnclear(request, place, [done, ...others]);
  return { status: "ok", result: { state: "already-home", entryId: done.id, version: done.version, destination: listCoordinate(destination, done.section) } };
}

/** leave a repeat that several edits of its entry fit, since nothing says which of them it put there */
function leaveUnclear(request: MoveRequest, place: EntryPlace, edits: readonly DraftRow[]): LeftVerdict {
  const { refusal } = entryGone(request, place);
  return { status: "refused", refusal: { ...refusal,
    condition: `${refusal.condition} Several edits of it that were added there fit this request, so it cannot be told which one is meant: ${edits.map(({ id }) => id).join(", ")}.`,
    remedy: { text: `Read them with \`arc inbox ${request.to}\`, then name the one you mean there at the version listed, or leave this entry out of the request.` } } };
}

/** read the lists the moves name, and refuse a request that names one entry twice. a list or a queue that cannot be read is
 * no refusal here: it leaves only its own entries. */
async function readMoveRecords(requests: readonly MoveRequest[], context: InboxContext): ReturnType<InboxDecision<MoveRequest, MoveRecords, JudgedMove, MovedEntries>["read"]> {
  const reading: InboxContext = { ...context, store: shareOpenWork(decomposeReadCache(context.store)) };
  const lists = await readNamedLists(requests.flatMap(({ list, to }) => [to, list]), reading, resolveEntryList);
  const repeated = refuseRepeatedEntry(requests, lists);
  if (repeated !== null) return repeated;
  const sources = requests.map(({ list }) => listNamed(lists, list));
  const queue = sources.some(source => source.status === "ok" && source.result.inbox === "personal") ? await readQueueState(reading) : null;
  let saved: Promise<InboxOutcome<SavedReceipt[]>> | undefined, receipts: ReturnType<ReceiptReader> | undefined;
  const savedReceipts = (): Promise<InboxOutcome<SavedReceipt[]>> => saved ??= readSavedReceipts(context);
  const { partial, home } = shareEntryReadings(reading);
  const records: MoveRecords = { lists, queue, partial: await partial(), home, context: reading, savedReceipts,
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
  const { lists, queue, receipts, home, context } = records;
  const options = refuseDirectionMove({ ...request, from: request.list }) ?? readEntryOptions(request.options);
  if (options.status === "refused") return options;
  const destination = listNamed(lists, request.to);
  if (destination.status === "refused") return destination;
  const source = listNamed(lists, request.list);
  if (source.status === "refused") return source;
  const held = source.result.inbox === "personal" ? queue : null;
  if (held?.status === "refused") return held;
  const place = await judgeDestination(request, options.result, destination.result, context);
  if (place.status === "refused") return place;
  const found = await findNamedEntry(request, source.result, context, receipts, home);
  if (found.status === "refused") return judgeRepeat({ request, options: options.result, source: source.result, destination: destination.result }, found, place.result.there, records);
  const entry = found.result, between = { source: source.result, destination: destination.result };
  const stays = await mayLeave(request, entry, between, { queue: held?.result ?? null, partial: records.partial, context });
  if (stays !== null) return stays;
  const back = await findCameBack(entry, source.result, context, receipts, home);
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
  const arrived = there.some(({ id, fields }) => id === request.id || fields.Cites === request.id);
  if (!arrived || (found.refusal.code !== "entry-gone" && found.refusal.code !== "entry-held")) return found;
  const read = await receipts();
  if (read.status === "refused") return read;
  const from = listCoordinate(source), latest = latestReceiptFrom(read.result, request.id, from);
  if (latest === null || !sameRoutingList(latest.source, from) || !sameRoutingList(latest.destination, listCoordinate(destination))) return found;
  const { place } = await findEntryPlace(latest.destination, context, { status: "ok", result: destination });
  const repeat: RepeatedMove = { kind: "repeat", request, options, destination, movedOn: localCalendarDate(new Date(latest.time)), missing: found, place };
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
async function mayLeave(request: MoveRequest, entry: InboxRow, { source, destination }: Pick<ReadyMove, "source" | "destination">,
  { queue, partial, context }: { queue: QueueState | null; partial: PartialErrandRead; context: InboxContext }): Promise<LeftVerdict | null> {
  const stays = sameReference(source.reference, destination.reference);
  const refused = stays ? await mayChange(request, entry, source, context) : mayRemoveEntry(source, context.identity);
  if (refused?.status === "refused") return refused;
  const inFlight = leaveInFlight(request, { row: entry, inbox: source.inbox }, partial);
  if (inFlight !== null) return inFlight;
  return queue?.members.some(member => member.inbox === "personal" && member.id === entry.id) ? entryQueued(request) : null;
}

/** why the entry may not change where it is, or null when it may. a move within one list only changes its entry, so it
 * needs the right that an edit there needs. */
async function mayChange(request: MoveRequest, { version }: InboxRow, list: ResolvedEntryList, context: InboxContext): Promise<LeftVerdict | null> {
  const rights = await readListEditRights(list, SlugSchema.parse(context.identity), context);
  if (rights.status === "refused") return rights;
  return rights.result.kind === "editable" ? null : leaveForOwner({ ...request, version }, list, rights.result.owner, context.identity);
}
