/** deletes the routing receipts that nothing needs any more, so that they never pile up with a project's age */
import { parseEntryList } from "../store/kinds/entry-list.js";
import { parseRoutingReceipt, type RoutingReceipt } from "../store/kinds/routing-receipt.js";
import type { Mutation } from "../store/write.js";
import { openCommentAt } from "./entry-text.js";
import { resolveEntryList } from "./lists.js";
import { sameRoutingList, type SavedReceipt } from "./receipts.js";
import type { InboxContext } from "./types.js";

/** how long every receipt stays, whatever became of its entry */
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;

const INBOXES = { personal: { list: "personal/inbox", receipts: "personal/routing-receipt" },
  project: { list: "project-inbox/inbox", receipts: "project-inbox/routing-receipt" } } as const;
type Inbox = keyof typeof INBOXES;

/** choose the receipts that a request's write deletes, judged by how things stand once it has landed. a receipt goes
 * when it is over 30 days old, its entry is in neither the project inbox nor the mover's own, and the entry's latest one
 * names no open Errand. it is looked for only beside the inboxes the write changes.
 * @param writes - every write of the request, its new receipts among them
 * @param receipts - every receipt, as the moves were prepared from them
 * @param context - reads the inbox that the write leaves alone, and the open work, once and only for an old receipt
 * @returns the deletions to add to the write; none when an inbox or some open work cannot be read, which stops no move.
 * they need no observations, which cost the store seconds for hundreds: a deletion is never merged over a change
 */
export async function prepareReceiptRemovals(writes: readonly Mutation[], receipts: readonly SavedReceipt[], context: InboxContext): Promise<Mutation[]> {
  const changed = (Object.keys(INBOXES) as Inbox[]).filter(inbox => writes.some(({ reference }) => reference.kind === INBOXES[inbox].list))
    .map((inbox): string => INBOXES[inbox].receipts);
  const before = context.now().getTime() - KEPT_MS;
  const old = receipts.filter(({ receipt, saved }) => Date.parse(receipt.time) < before && changed.includes(saved.reference.kind));
  const unlisted = await leaveOutListed(old, writes, context);
  const errands = unlisted.length === 0 ? null : await readOpenErrands(context);
  if (errands === null) return [];
  const written = newReceipts(writes), every = [...receipts.map(({ receipt }) => receipt), ...written];
  for (const uid of startedErrands(writes, written)) errands.add(uid);
  const held = new Set([...new Set(unlisted.map(({ receipt }) => receipt.entryId))].filter(id => errandHolds(id, every, errands)));
  return unlisted.filter(({ receipt }) => !held.has(receipt.entryId)).map(({ saved }) => ({ action: "remove", reference: saved.reference, expected: saved.version }));
}

/** drop the receipts of entries that either inbox lists, or all of them when an inbox does not say what it lists */
async function leaveOutListed(old: readonly SavedReceipt[], writes: readonly Mutation[], context: InboxContext): Promise<readonly SavedReceipt[]> {
  let left = old;
  for (const inbox of Object.keys(INBOXES) as Inbox[]) {
    if (left.length === 0) return left;
    const ids = await listedAfter(inbox, writes, context);
    if (ids === null) return [];
    left = left.filter(({ receipt }) => !ids.has(receipt.entryId));
  }
  return left;
}

/** the IDs an inbox lists once the writes have landed, or null when its text does not give them all */
async function listedAfter(inbox: Inbox, writes: readonly Mutation[], context: InboxContext): Promise<ReadonlySet<string | undefined> | null> {
  const kind = INBOXES[inbox].list, write = writes.find(({ reference }) => reference.kind === kind);
  const list = write === undefined ? await resolveEntryList(inbox, context) : null;
  if (list?.status === "refused") return null;
  const content = write?.action === "put" ? write.content : list?.result.saved?.content ?? "";
  const parsed = parseEntryList(content, kind);
  if (!parsed.success || openCommentAt(content) !== null) return null;
  return new Set(parsed.data.entries.map(({ id }) => id));
}

/** the UID and every name of each open Errand, or null when some open work cannot be read */
async function readOpenErrands({ store }: InboxContext): Promise<Set<string> | null> {
  const open = await store.openWork?.();
  if (open?.status !== "ok" || open.result.unread.length > 0) return null;
  return new Set(open.result.items.flatMap(({ type, uid, name, formerNames }) => type === "errand" ? [uid, name, ...formerNames] : []));
}

/** the Errands that the writes move an entry into, which may be the ones that open them */
function startedErrands(writes: readonly Mutation[], receipts: readonly RoutingReceipt[]): string[] {
  return writes.flatMap(({ reference: { kind, owner } }) => kind === "work-item/description" && owner.type === "work-item" ? [owner.uid ?? owner.name] : [])
    .filter(uid => receipts.some(({ destination }) => destination.list === uid));
}

function newReceipts(writes: readonly Mutation[]): RoutingReceipt[] {
  return writes.flatMap(write => {
    if (write.action !== "put" || !Object.values(INBOXES).some(({ receipts }) => receipts === write.reference.kind)) return [];
    const parsed = parseRoutingReceipt(write.content);
    return parsed.success ? [parsed.data] : [];
  });
}

/** whether a receipt took the entry into an open Errand and no later one took it out again. two entries in different lists
 * can share an ID, so the later one has to leave from that Errand: the other entry's own moves say nothing about this one. */
function errandHolds(entryId: string, receipts: readonly RoutingReceipt[], errands: ReadonlySet<string>): boolean {
  const own = receipts.filter(receipt => receipt.entryId === entryId);
  return own.some(({ destination, time }) => !["personal", "project"].includes(destination.list) && errands.has(destination.list)
    && !own.some(later => sameRoutingList(later.source, destination) && Date.parse(later.time) > Date.parse(time)));
}
