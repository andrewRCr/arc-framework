/** what every command that changes an entry where it is reads and checks first, and how it writes the list back */
import { SlugSchema } from "../kernel/index.js";
import { sameReference } from "../store/identity.js";
import { readEntryList, type ParsedListEntry } from "../store/kinds/entry-list.js";
import type { Mutation } from "../store/write.js";
import { judgeCameBack } from "./came-back.js";
import { listRecords, type ReadRecord } from "./decision.js";
import { leaveForOwner, readListEditRights, type ListEditRights } from "./edit-rights.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { replaceEntries } from "./entry-text.js";
import { leaveInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import type { EntryName, EntryVerdict, LeftVerdict } from "./left-entry.js";
import { readBackLists, type WrittenEntry } from "./list-readback.js";
import { isDirection, type NamedList, type ResolvedEntryList } from "./lists.js";
import { findNamedEntry } from "./named-entry.js";
import { listsRead, readNamedLists, refuseRepeatedEntry, type NamedLists } from "./named-lists.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** an entry to change where it is, at the version its decider saw */
export interface EntryInPlace extends EntryName { expectedVersion: string }

/** every record the change is decided from, and the clone's open partial Errand */
export interface InPlaceRecords<List extends NamedList = ResolvedEntryList> extends Pick<EntryReadings, "receipts" | "home"> { lists: NamedLists<List>; rights: (list: NamedList) => Promise<InboxOutcome<ListEditRights>>;
  partial: PartialErrandRead }

/** read the lists a request names, and refuse it when it names one entry twice. a list that cannot be read is no refusal
 * here: it leaves only its own entries.
 * @param entries - the entries as the request names them
 * @param context - store, identity and worktree
 * @param resolve - reads one list by its name, a direction document only for a command that takes one
 */
export async function readInPlace<List extends NamedList>(entries: readonly EntryInPlace[], context: InboxContext,
  resolve: (selector: string, context: InboxContext) => Promise<InboxOutcome<List>>): Promise<InboxOutcome<{ records: InPlaceRecords<List>; observed: ReadRecord[] }>> {
  const identity = SlugSchema.safeParse(context.identity);
  if (!identity.success) return failure("identity-missing", "Changing an entry requires a valid ARC identity.", "Configure your ARC identity, then retry.");
  const lists = await readNamedLists(entries.map(({ list }) => list), context, resolve);
  const repeated = refuseRepeatedEntry(entries, lists);
  if (repeated !== null) return repeated;
  const rights = new Map<string, Promise<InboxOutcome<ListEditRights>>>();
  const { receipts, home, partial } = shareEntryReadings(context);
  return { status: "ok", result: { observed: listsRead(lists).flatMap(listRecords), records: { lists, receipts, home, partial: await partial(),
    rights(list) {
      const known = rights.get(list.selector) ?? readListEditRights(list, identity.data, context);
      rights.set(list.selector, known);
      return known;
    } } } };
}

/** judge an entry that is to change where it is: as its decider saw it, on a list the caller may edit, in no partial
 * Errand's hands, and not back from a place it had moved to. one that waits in an Errand queue may change, since the queue
 * names it by its ID alone. an item of a direction document is in no Errand's hands and never moves to another list.
 * @param entry - the entry as the request names it
 * @param records - what `readInPlace` read
 * @param context - store and identity
 * @returns the entry with its list, or why it is left
 */
export async function judgeInPlace<List extends NamedList>(entry: EntryInPlace, records: InPlaceRecords<List>, context: InboxContext): Promise<EntryVerdict<{ row: InboxRow; list: List }>> {
  const read = records.lists.get(entry.list);
  if (read === undefined) throw new Error(`${entry.list} was not read with the request that names it`);
  if (read.status === "refused") return read;
  const list = read.result, named: NamedList = list, found = await findNamedEntry(entry, list, context, records.receipts, records.home);
  if (found.status === "refused") return found;
  const row = found.result, rights = await records.rights(list);
  if (rights.status === "refused") return rights;
  if (rights.result.kind === "protected") return leaveForOwner({ ...entry, version: row.version }, list, rights.result.owner, context.identity);
  if (isDirection(named)) return { status: "ok", result: { row, list } };
  const inFlight = leaveInFlight(entry, { row, inbox: list.inbox }, records.partial);
  if (inFlight !== null) return inFlight;
  const settled = await judgeCameBack(entry, row, named, context, records.receipts, records.home);
  return settled.status === "refused" ? settled : { status: "ok", result: { row, list } };
}

/** what takes one entry's place in its list: its bytes, and each entry they hold, in order */
export interface EntryRewrite<Entry> { entry: Entry; id: string; list: ResolvedEntryList; raw: string; written: readonly WrittenEntry[] }

/** the lists' writes, the entries each rewrite puts in its list as they will be listed, and the entries left out */
export interface InPlaceWrites<Entry> { writes: Mutation[]; landed: Map<Entry, ParsedListEntry[]>; left: { entry: Entry; refusal: LeftVerdict["refusal"] }[] }

/** write every rewritten list, each once, leaving out a rewrite that its list would not read back as asked
 * @param rewrites - what is to take each entry's place
 * @returns one write for each list that changes, and what becomes of each rewrite
 */
export function writeInPlace<Entry>(rewrites: readonly EntryRewrite<Entry>[]): InPlaceWrites<Entry> {
  const { writes, landed, left }: InPlaceWrites<Entry> = { writes: [], landed: new Map(), left: [] };
  const lists = rewrites.map(({ list }) => list).filter((list, index, all) => all.findIndex(({ reference }) => sameReference(reference, list.reference)) === index);
  for (const list of lists) {
    let own = rewrites.filter(rewrite => sameReference(rewrite.list.reference, list.reference));
    while (own.length > 0) {
      const write = rewriteList(list, own);
      const unfit = readBackLists([write], [{ list, written: own.flatMap(({ written }) => written), removed: [] }]);
      if (unfit === null) {
        const read = readEntryList(write.content, list.kind), entries = read.success ? read.data.entries : [];
        for (const { entry, written } of own) landed.set(entry, written.flatMap(({ id }) => entries.filter(row => row.id === id)));
        writes.push(write);
        break;
      }
      const holds = ({ written }: EntryRewrite<Entry>): boolean => written.some(({ id }) => id === unfit.id);
      left.push(...own.filter(holds).map(({ entry }) => ({ entry, refusal: unfit.verdict.refusal })));
      own = own.filter(rewrite => !holds(rewrite));
    }
  }
  return { writes, landed, left };
}

function rewriteList<Entry>({ reference, saved, kind }: ResolvedEntryList, rewrites: readonly EntryRewrite<Entry>[]): Extract<Mutation, { action: "put" }> {
  return { action: "put", reference, expected: saved?.version ?? null,
    content: replaceEntries(saved?.content ?? "", kind, new Map(rewrites.map(({ id, raw }) => [id, raw]))) };
}
