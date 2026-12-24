/** what an answer about entries rests on, each part read at most once for everything a caller shows, and only when an entry
 * needs it */
import { z } from "zod";
import { localCalendarDate } from "../local-calendar-date.js";
import type { StoreResult } from "../store/refusal.js";
import { leaveInFlight, readInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { rowsInList } from "./listing.js";
import { readPrimaryList, resolveEntryList, type ResolvedEntryList } from "./lists.js";
import type { ReceiptReader } from "./named-entry.js";
import { readOpenWorkInClone, type OpenWorkInClone } from "./open-work.js";
import { readRoutingReceipts } from "./receipts.js";
import { withProvenance } from "./refusals.js";
import type { HomeReader } from "./survivors.js";
import type { InboxContext, InboxOutcome } from "./types.js";

type Inbox = "personal" | "project";

/** an open Errand that a caller treats as ended: a stored one by its UID, or this clone's partial one, which has only a name */
export type EndedErrand = { readonly uid: string } | { readonly partial: string };

/** the readings that one caller shares between all the entries it looks at */
export interface EntryReadings {
  /** the date on the local calendar */
  readonly today: string;
  /** an inbox as the store holds it */
  readonly list: (inbox: Inbox) => Promise<InboxOutcome<ResolvedEntryList>>;
  /** the IDs in an inbox, with those of its malformed entries, and without the entry of a partial Errand treated as ended */
  readonly entryIds: (inbox: Inbox) => Promise<InboxOutcome<ReadonlySet<string>>>;
  readonly receipts: ReceiptReader;
  /** the clone's open partial Errand; none when it is treated as ended */
  readonly partial: () => Promise<PartialErrandRead>;
  /** all open work, without an Errand treated as ended */
  readonly openWork: () => Promise<StoreResult<OpenWorkInClone>>;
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
  const partial = once(async (): Promise<PartialErrandRead> => {
    const read = await marker();
    return read.kind === "open" && read.errand === closing ? { kind: "none" } : read;
  });
  const openWork = once(async () => withoutErrand(await readOpenWorkInClone({ store: context.store, partial: partial() }), ended));
  const list = perKey((inbox: Inbox) => resolveEntryList(inbox, context));
  const home = perKey((selector: string): ReturnType<HomeReader> => selector === "personal" || selector === "project" ? list(selector)
    : readOpenHome(selector, openWork, context));
  const entryIds = perKey(async (inbox: Inbox) => {
    const source = await list(inbox), held = closing === null ? null : await marker();
    return source.status === "refused" ? source : idsIn(source.result, inbox, held?.kind === "open" && held.errand === closing ? held : null);
  });
  return { today: localCalendarDate(context.now()), list, entryIds, receipts: once(() => readRoutingReceipts(context)), partial, openWork, home };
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

function withoutErrand(read: StoreResult<OpenWorkInClone>, ended: EndedErrand | undefined): StoreResult<OpenWorkInClone> {
  if (ended === undefined || !("uid" in ended) || read.status === "refused") return read;
  const { items, unread } = read.result;
  return { status: "ok", result: { items: items.filter(item => item.type !== "errand" || item.uid !== ended.uid),
    unread: unread.filter(item => item.family === "partial-errand" || item.uid !== ended.uid) } };
}

/** a malformed entry is in its inbox too, though no listing gives it as a row */
function idsIn(list: ResolvedEntryList, inbox: Inbox, ended: PartialErrandRead | null): InboxOutcome<ReadonlySet<string>> {
  const malformed: NonNullable<Parameters<typeof rowsInList>[1]> = [], rows = rowsInList(list, malformed);
  if (rows.status === "refused") return rows;
  const stays = rows.result.filter(row => ended === null || leaveInFlight({ list: inbox, id: row.id }, { row, inbox }, ended) === null);
  return { status: "ok", result: new Set([...stays, ...malformed].flatMap(({ id }) => id ?? [])) };
}

/** find a work item among the open ones and read its list by the reference found there */
async function readOpenHome(selector: string, openWork: EntryReadings["openWork"], context: InboxContext): ReturnType<HomeReader> {
  const open = await openWork();
  if (open.status === "refused") return { status: "refused", refusal: withProvenance(open.refusal) };
  const items = open.result.items.flatMap(item => item.type === "partial-errand" ? [] : [item]);
  const item = items.find(({ uid }) => uid === selector) ?? items.find(({ name }) => name === selector)
    ?? items.find(({ formerNames }) => formerNames.some(name => name === selector));
  if (item === undefined) {
    // an unread item gives no name, so any of them may be the one that a name selects
    const named = !z.uuid().safeParse(selector).success;
    const lost = open.result.unread.flatMap(unread => unread.family !== "partial-errand" && (named || unread.uid === selector) ? [unread] : [])[0];
    return lost === undefined ? { status: "ok", result: null } : { status: "refused", refusal: withProvenance(lost.refusal) };
  }
  const primary = await context.store.read({ reference: item.reference });
  return primary.status === "refused" ? { status: "refused", refusal: withProvenance(primary.refusal) } : readPrimaryList(selector, primary.result, context);
}
