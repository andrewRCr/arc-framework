/** what an answer about entries rests on: the inboxes, the receipts, the clone's partial Errand, open work and the records
 * behind it. each part is read at most once for everything a caller shows, and only when an entry needs it. */
import { z } from "zod";
import { localCalendarDate } from "../local-calendar-date.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { indexLifecycleRecords, type LifecycleEntry } from "../store/lifecycle-index.js";
import type { OpenWorkItem } from "../store/open-work.js";
import type { StoreRecord } from "../store/read.js";
import type { Remedy, StoreResult } from "../store/refusal.js";
import { readRecordConflicts, type RecordConflict } from "./conflicts.js";
import { leaveInFlight, readInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { rowsInList } from "./listing.js";
import { readPrimaryList, resolveEntryList, type ResolvedEntryList } from "./lists.js";
import type { ReceiptReader } from "./named-entry.js";
import { readOpenWorkInClone, type OpenWorkInClone } from "./open-work.js";
import { readRoutingReceipts, type RoutingCoordinate } from "./receipts.js";
import { withProvenance } from "./refusals.js";
import type { HomeReader } from "./survivors.js";
import type { InboxContext, InboxOutcome } from "./types.js";

type Inbox = "personal" | "project";

/** an open Errand that a caller treats as ended: a stored one by its UID, or this clone's partial one, which has only a name */
export type EndedErrand = { readonly uid: string } | { readonly partial: string; readonly captureSettled?: true };

/** a caller's reader of open work. nothing it reads belongs to finished work or to a checkout. */
export interface OpenWorkReader {
  /** all open work, the clone's partial Errand included, without an Errand treated as ended */
  readonly openWork: () => Promise<InboxOutcome<OpenWorkInClone>>;
  /** an open item's primary record */
  readonly record: (item: OpenWorkItem) => Promise<StoreResult<StoreRecord>>;
}

/** the readings that one caller shares between all the entries it looks at */
export interface EntryReadings extends OpenWorkReader {
  /** the date on the local calendar */
  readonly today: string;
  /** an inbox as the store holds it */
  readonly list: (inbox: Inbox) => Promise<InboxOutcome<ResolvedEntryList>>;
  /** the IDs in an inbox, with those of its malformed entries, and without the entry of a partial Errand treated as ended */
  readonly entryIds: (inbox: Inbox) => Promise<InboxOutcome<ReadonlySet<string>>>;
  readonly receipts: ReceiptReader;
  /** the open conflicts of an inbox or a queue, those that cannot be read included; none for a record that is not there */
  readonly conflicts: (saved: StoreRecord | null) => Promise<readonly RecordConflict[]>;
  /** the clone's open partial Errand; none when it is treated as ended */
  readonly partial: () => Promise<PartialErrandRead>;
  /** the list a receipt names, null when its work item is not open; it reads no finished work */
  readonly home: HomeReader;
}

/** prepare the readings for one listing, offer or write
 * @param context - store, identity, clock and worktree
 * @param ended - an open Errand to leave out, as when its close asks what stands once it has ended
 * @returns readers that each read on their first call and give the same answer afterwards
 */
export function shareEntryReadings(context: InboxContext, ended?: EndedErrand): EntryReadings {
  const marker = once(() => readInFlight(context)), closing = ended !== undefined && "partial" in ended ? ended.partial : null;
  const predictPartialRemoval = ended !== undefined && "partial" in ended && !ended.captureSettled;
  const partial = once(async (): Promise<PartialErrandRead> => {
    const read = await marker();
    return read.kind === "open" && read.errand === closing ? { kind: "none" } : read;
  });
  const openWork = once(async (): Promise<InboxOutcome<OpenWorkInClone>> => {
    const read = await readOpenWorkInClone({ store: context.store, partial: partial() });
    return read.status === "refused" ? { status: "refused", refusal: withProvenance(read.refusal) } : { status: "ok", result: withoutErrand(read.result, ended) };
  });
  const records = new Map<string, Promise<StoreResult<StoreRecord>>>();
  function record({ uid, reference }: OpenWorkItem): Promise<StoreResult<StoreRecord>> {
    const read = records.get(uid) ?? context.store.read({ reference });
    records.set(uid, read);
    return read;
  }
  const list = perKey((inbox: Inbox) => resolveEntryList(inbox, context)), itemLists: ItemLists = new Map();
  const home = perKey((selector: string): ReturnType<HomeReader> => selector === "personal" || selector === "project" ? list(selector)
    : readOpenHome(selector, { openWork, record, itemLists }, context));
  const entryIds = perKey(async (inbox: Inbox) => {
    const source = await list(inbox), held = predictPartialRemoval ? await marker() : null;
    return source.status === "refused" ? source : idsIn(source.result, inbox, held?.kind === "open" && held.errand === closing ? held : null);
  });
  return { today: localCalendarDate(context.now()), list, entryIds, receipts: once(() => readRoutingReceipts(context)),
    conflicts: perKey(saved => readRecordConflicts(saved, context)), partial, openWork, record, home };
}

function once<T>(read: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined;
  return () => result ??= read();
}

function perKey<Key, T>(read: (key: Key) => Promise<T>): (key: Key) => Promise<T> {
  const results = new Map<Key, Promise<T>>();
  return key => {
    const result = results.get(key) ?? read(key);
    results.set(key, result);
    return result;
  };
}

function withoutErrand({ items, unread }: OpenWorkInClone, ended: EndedErrand | undefined): OpenWorkInClone {
  if (ended === undefined || !("uid" in ended)) return { items, unread };
  return { items: items.filter(item => item.type !== "errand" || item.uid !== ended.uid),
    unread: unread.filter(item => item.family === "partial-errand" || item.uid !== ended.uid) };
}

/** a malformed entry is in its inbox too, though no listing gives it as a row */
function idsIn(list: ResolvedEntryList, inbox: Inbox, ended: PartialErrandRead | null): InboxOutcome<ReadonlySet<string>> {
  const malformed: NonNullable<Parameters<typeof rowsInList>[1]> = [], rows = rowsInList(list, malformed);
  if (rows.status === "refused") return rows;
  const stays = rows.result.filter(row => ended === null || leaveInFlight({ list: inbox, id: row.id }, { row, inbox }, ended) === null);
  return { status: "ok", result: new Set([...stays, ...malformed].flatMap(({ id }) => id ?? [])) };
}

/** find the stored item that a receipt's list selects among the open ones: by its UID, then by its name, then by one it had */
function findOpenItem({ items }: OpenWorkInClone, selector: string): OpenWorkItem | null {
  const stored = items.flatMap(item => item.type === "partial-errand" ? [] : [item]);
  return stored.find(({ uid }) => uid === selector) ?? stored.find(({ name }) => name === selector)
    ?? stored.find(({ formerNames }) => formerNames.some(name => name === selector)) ?? null;
}

/** the list of each open work item that was read, by the item's UID */
type ItemLists = Map<string, ReturnType<typeof readPrimaryList>>;

/** find a work item among the open ones and read its list by the reference found there. receipts can name one item by its
 * UID and by each name it had, so its list is kept by the UID. */
async function readOpenHome(selector: string, { openWork, record, itemLists }: OpenWorkReader & { itemLists: ItemLists }, context: InboxContext): ReturnType<HomeReader> {
  const open = await openWork();
  if (open.status === "refused") return open;
  const found = findOpenItem(open.result, selector);
  if (found === null) {
    // an unread item gives no name, so any of them may be the one that a name selects
    const named = !z.uuid().safeParse(selector).success;
    const lost = open.result.unread.flatMap(unread => unread.family !== "partial-errand" && (named || unread.uid === selector) ? [unread] : [])[0];
    return lost === undefined ? { status: "ok", result: null } : { status: "refused", refusal: withProvenance(lost.refusal) };
  }
  const primary = await record(found);
  if (primary.status === "refused") return { status: "refused", refusal: withProvenance(primary.refusal) };
  const reading = itemLists.get(found.uid) ?? readPrimaryList(selector, primary.result, context);
  itemLists.set(found.uid, reading);
  const read = await reading;
  return read.status === "refused" ? read : { status: "ok", result: { ...read.result, selector } };
}

/** where a receipt says an entry went. a design unit or an Errand also has whether it is still open, and its name and type
 * now while it is; `unknown` means its record cannot be read. */
export const EntryHomeSchema = RoutingListSchema.extend({ state: z.enum(["open", "ended", "unknown"]).optional(),
  name: z.string().min(1).optional(), type: z.enum(["work-unit", "errand"]).optional() });
/** one such place */
export type EntryHome = z.infer<typeof EntryHomeSchema>;

/** describe the place a receipt names, reading open work only when it is a design unit or an Errand. unlike a reading's
 * `home`, it opens no list, and an item that cannot be read refuses nothing.
 * @param coordinate - the receipt's destination
 * @param reader - the caller's reader of open work
 * @returns the place, with the open item when it is one
 */
export async function describeHome(coordinate: RoutingCoordinate, { openWork }: Pick<OpenWorkReader, "openWork">): Promise<InboxOutcome<{ home: EntryHome; item: OpenWorkItem | null }>> {
  const { list } = coordinate;
  if (list === "personal" || list === "project") return { status: "ok", result: { home: coordinate, item: null } };
  const work = await openWork();
  if (work.status === "refused") return work;
  const item = findOpenItem(work.result, list);
  if (item !== null && item.type !== "cohort") {
    const { name, type } = item;
    return { status: "ok", result: { item, home: { ...coordinate, state: "open", name, type } } };
  }
  // a receipt names a stored item by its UID, which an item that cannot be read still has
  const unread = work.result.unread.some(open => open.family !== "partial-errand" && open.uid === list);
  return { status: "ok", result: { item: null, home: { ...coordinate, state: unread ? "unknown" : "ended" } } };
}

/** a design unit's lifecycle, or why its record does not give one */
export type OpenUnitRead = { readonly status: "read"; readonly unit: LifecycleEntry } | { readonly status: "unread"; readonly reason: string; readonly remedy: Remedy };

/** read an open design unit's lifecycle from its own record
 * @param item - the design unit, from the open work
 * @param reader - the caller's reader of open work
 */
export async function readOpenUnit(item: OpenWorkItem, { record }: Pick<OpenWorkReader, "record">): Promise<OpenUnitRead> {
  const read = await record(item);
  if (read.status === "refused") return { status: "unread", reason: read.refusal.condition, remedy: read.refusal.remedy };
  const index = indexLifecycleRecords([read.result]);
  if (index.status === "complete") {
    const [unit] = index.index.entries(), [defect] = index.diagnostics;
    if (unit !== undefined) return { status: "read", unit };
    if (defect !== undefined) return { status: "unread", reason: defect.condition, remedy: defect.remedy };
  }
  throw new Error(`The record of ${item.name} gives neither a lifecycle nor a defect`);
}
