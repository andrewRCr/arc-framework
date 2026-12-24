/** what one command asks of open work: every open item, read once and only when asked for, and the records behind them */
import { z } from "zod";
import { indexLifecycleRecords, type LifecycleEntry } from "../store/lifecycle-index.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import type { OpenWorkItem } from "../store/open-work.js";
import type { StoreRecord } from "../store/read.js";
import type { Remedy, StoreResult } from "../store/refusal.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { withPartialErrand, type OpenWorkInClone } from "./open-work.js";
import type { RoutingCoordinate } from "./receipts.js";
import { withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** one command's reader of open work. nothing it reads belongs to finished work or to a checkout. */
export interface OpenWorkLookup {
  /** every open item, the clone's partial Errand included; the first call reads them and the rest share the answer */
  all(): Promise<InboxOutcome<OpenWorkInClone>>;
  /** an open item's primary record, read once however often it is asked for */
  record(item: OpenWorkItem): Promise<StoreResult<StoreRecord>>;
}

/** open a reader of open work, which reads nothing until it is asked
 * @param context - the store to read
 * @param errand - the clone's partial Errand, as the command read it
 */
export function openWorkLookup({ store }: InboxContext, errand: PartialErrandRead): OpenWorkLookup {
  let all: Promise<InboxOutcome<OpenWorkInClone>> | undefined;
  const records = new Map<string, Promise<StoreResult<StoreRecord>>>();
  async function readAll(): Promise<InboxOutcome<OpenWorkInClone>> {
    if (!store.openWork) throw new Error("The store does not implement openWork");
    const stored = await store.openWork();
    return stored.status === "refused" ? { status: "refused", refusal: withProvenance(stored.refusal) }
      : { status: "ok", result: withPartialErrand(stored.result, errand) };
  }
  return {
    all: () => all ??= readAll(),
    record({ uid, reference }) {
      const read = records.get(uid) ?? store.read({ reference });
      records.set(uid, read);
      return read;
    },
  };
}

/** a design unit's lifecycle, or why its record does not give one */
export type OpenUnitRead = { readonly status: "read"; readonly unit: LifecycleEntry } | { readonly status: "unread"; readonly reason: string; readonly remedy: Remedy };

/** read an open design unit's lifecycle from its own record
 * @param item - the design unit, from the open work
 * @param lookup - the command's reader
 */
export async function readOpenUnit(item: OpenWorkItem, lookup: OpenWorkLookup): Promise<OpenUnitRead> {
  const record = await lookup.record(item);
  if (record.status === "refused") return { status: "unread", reason: record.refusal.condition, remedy: record.refusal.remedy };
  const index = indexLifecycleRecords([record.result]);
  if (index.status === "complete") {
    const [unit] = index.index.entries(), [defect] = index.diagnostics;
    if (unit !== undefined) return { status: "read", unit };
    if (defect !== undefined) return { status: "unread", reason: defect.condition, remedy: defect.remedy };
  }
  throw new Error(`The record of ${item.name} gives neither a lifecycle nor a defect`);
}

/** where a receipt says an entry went. a design unit or an Errand also has whether it is still open, and its name and type
 * now while it is; `unknown` means its record cannot be read. */
export const EntryHomeSchema = RoutingListSchema.extend({ state: z.enum(["open", "ended", "unknown"]).optional(),
  name: z.string().min(1).optional(), type: z.enum(["work-unit", "errand"]).optional() });
/** one such place */
export type EntryHome = z.infer<typeof EntryHomeSchema>;

/** describe the place a receipt names, reading open work only when it is a design unit or an Errand
 * @param coordinate - the receipt's destination
 * @param lookup - the command's reader
 * @returns the place, with the open item when it is one
 */
export async function describeHome(coordinate: RoutingCoordinate, lookup: OpenWorkLookup): Promise<InboxOutcome<{ home: EntryHome; item: OpenWorkItem | null }>> {
  const { list } = coordinate;
  if (list === "personal" || list === "project") return { status: "ok", result: { home: coordinate, item: null } };
  const work = await lookup.all();
  if (work.status === "refused") return work;
  const item = work.result.items.find((open): open is OpenWorkItem => open.type !== "partial-errand" && (open.uid === list || open.name === list));
  if (item !== undefined && item.type !== "cohort") return { status: "ok", result: { item, home: { ...coordinate, state: "open", name: item.name, type: item.type } } };
  // a receipt names a stored item by its UID, which an item that cannot be read still has
  const unread = work.result.unread.some(open => open.family !== "partial-errand" && open.uid === list);
  return { status: "ok", result: { item: null, home: { ...coordinate, state: unread ? "unknown" : "ended" } } };
}
