/** exact queue-record reads and minimal byte-preserving whole-queue writes */
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../store/identity.js";
import { generateRankBetween } from "../store/concurrency/rank.js";
import { parseEntryList } from "../store/kinds/entry-list.js";
import { writeEntryFields } from "../store/kinds/entry-fields.js";
import { maskComments, rejoinEntryList, splitEntryList, type ListEntry, type OutsideEntry } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import type { StoreRecord } from "../store/read.js";
import { appendEntry, openCommentAt } from "./entry-text.js";
import { failure, withProvenance } from "./refusals.js";
import { queueRankAssignments, type QueueReference } from "./queue-ranks.js";
import type { InboxContext, InboxOutcome } from "./types.js";
import type { QueueMember } from "./queue.js";

/** a queue member's original raw bytes are reused unless its reference/rank changes */
export interface StoredQueueMember extends QueueMember { raw: string }
/** queue document and all exact mutation evidence */
export interface QueueState { reference: RecordReference; saved: StoreRecord | null; members: StoredQueueMember[] }
/** the queue's record at one version, whose members can be damaged while the record itself is readable */
export interface QueueRecord extends Omit<QueueState, "members"> { members: InboxOutcome<StoredQueueMember[]> }
/** read the person's own queue, keeping a damaged one's record so that a set can replace exactly what was read
 * @param context - store bound to the person whose queue is read
 * @returns the record with its members, or why those cannot be read; or a refusal to read the record at all
 */
export async function readQueueRecord(context: InboxContext): Promise<InboxOutcome<QueueRecord>> {
  const owner = OwnerIdentitySchema.safeParse({ type: "person", name: context.identity });
  if (!owner.success) return failure("identity-missing", "The queue requires an ARC identity.", "Configure your ARC identity, then retry.");
  const reference = recordReferences["personal/errand-queue"](owner.data);
  const read = await context.store.read({ reference });
  if (read.status === "refused") return read.refusal.code === "not-found" ? { status: "ok", result: queueRecordOf(reference, null) }
    : { status: "refused", refusal: withProvenance(read.refusal) };
  return { status: "ok", result: queueRecordOf(read.result.reference, read.result) };
}

/** read the members of a queue's record as the store gave it, with none for a queue that is not there */
export function queueRecordOf(reference: RecordReference, saved: StoreRecord | null): QueueRecord {
  const members = saved === null ? { status: "ok" as const, result: [] } : parseQueueMembers(saved.content);
  // a damaged queue reports the version it was read at, so a repair can name it
  return { reference, saved, members: members.status === "ok" || saved === null ? members : { status: "refused", refusal: { ...members.refusal, foundVersion: saved.version } } };
}
/** read and validate every member, including its list qualifier and fractional rank
 * @param context - store bound to the person whose queue is read
 * @returns complete rank-ordered queue or refusal
 */
export async function readQueueState(context: InboxContext): Promise<InboxOutcome<QueueState>> {
  const read = await readQueueRecord(context);
  if (read.status === "refused") return read;
  const { members, ...record } = read.result;
  return members.status === "refused" ? members : { status: "ok", result: { ...record, members: members.result } };
}

const REPAIR = "Read the queue with `arc errand queue --json`, then replace it with `arc errand queue set`, passing that refusal's `foundVersion` as `expectedVersion`. "
  + "No member of a damaged queue counts as already there, so give each one its entry's `version`, as `arc inbox <personal|project> --json` lists it, as the member's `expectedVersion`. "
  + "If the refusal lists `conflicts`, name in `settles` the `id` of each one that the queue's owner has settled. The set refuses while any other is open.";

/** read the members a queue's text holds, in rank order. a comment that is never closed hides whatever follows it, members
 * included, so a text that has one gives none.
 * @param content - the whole document
 * @returns every member, or the first defect with its repair
 */
export function parseQueueMembers(content: string): InboxOutcome<StoredQueueMember[]> {
  const open = openCommentAt(content);
  if (open !== null) return failure("record-malformed", `The queue opens a comment and never closes it, which hides what follows it: ${content.slice(open).split(/\r?\n/u)[0] ?? ""}`, REPAIR);
  const parsed = parseEntryList(content, "personal/errand-queue");
  if (!parsed.success) return failure("record-malformed", parsed.error, REPAIR);
  const members: StoredQueueMember[] = [];
  for (const entry of parsed.data.entries) {
    const { Inbox: inbox, Rank: rank } = entry.fields;
    if (entry.id === undefined || (inbox !== "personal" && inbox !== "project") || rank === undefined || !validRank(rank) || members.some((member) => member.id === entry.id)) {
      return failure("record-malformed", `Malformed or duplicate queue reference ${entry.title}.`, `${REPAIR} Give each member a unique ID qualified by personal or project.`);
    }
    members.push({ id: entry.id, inbox, title: entry.title, rank, raw: entry.bytes });
  }
  return { status: "ok", result: members.sort(compareQueueMembers) };
}

/** reassign minimal ranks and render the requested set while retaining unmodified entry bytes. a comment that the text
 * around the members never closes is closed at its end, so that it hides none of them.
 * @param state - existing queue at its observed record version
 * @param desired - requested whole-queue order
 * @param titles - titles to write, keyed by qualified inbox ID; a member without one keeps the title it has
 * @returns new document text and its rank-ordered member result
 */
export function renderQueueSet(state: QueueState, desired: readonly QueueReference[], titles: ReadonlyMap<string, string>): { content: string; members: StoredQueueMember[] } {
  const assignments = new Map(queueRankAssignments(state.members, desired).map((assignment) => [assignment.uid, assignment.rank]));
  const previous = new Map(state.members.map((member) => [member.id, member]));
  const members = desired.map((reference) => {
    const prior = previous.get(reference.id);
    const rank = assignments.get(reference.id) ?? prior?.rank;
    if (rank === undefined) throw new Error("Queue rank assignment omitted a new member");
    if (prior !== undefined && prior.inbox === reference.inbox && prior.rank === rank) return prior;
    const title = titles.get(`${reference.inbox}:${reference.id}`) ?? prior?.title ?? reference.id;
    const raw = writeEntryFields(queueHeading(prior?.raw, title), { Id: reference.id, Inbox: reference.inbox, Rank: rank });
    return { ...reference, rank, title, raw };
  });
  const byId = new Map(members.map((member) => [member.id, member]));
  const split = splitEntryList(state.saved?.content ?? "", ENTRY_CONFIGS["personal/errand-queue"]);
  let content = rejoinEntryList({ parts: split.parts.flatMap<ListEntry | OutsideEntry>((part) => {
    if (part.kind !== "entry") return [part];
    const selected = part.id === undefined || !previous.has(part.id) ? undefined : byId.get(part.id);
    return selected === undefined ? [] : [{ ...part, bytes: selected.raw }];
  }) });
  if (openCommentAt(content) !== null) content = `${content.trimEnd()} -->\n`;
  for (const member of members) if (!previous.has(member.id)) content = appendEntry(content, "Queue", member.raw);
  return { content, members: members.sort(compareQueueMembers) };
}

function queueHeading(raw: string | undefined, title: string): string {
  const heading = `### **${title}**`;
  if (raw === undefined) return heading;
  const end = (maskComments(raw).split("\n")[0] ?? "").trimEnd().length;
  const comments = raw.slice(0, end).match(/<!--[\s\S]*?-->/gu) ?? [];
  return `${heading}${comments.map(comment => ` ${comment}`).join("")}${raw.slice(end)}`;
}

function validRank(rank: string): boolean { try { generateRankBetween(rank, null); return true; } catch { return false; } }
function compareQueueMembers(a: QueueMember, b: QueueMember): number {
  return a.rank === b.rank ? a.id < b.id ? -1 : a.id === b.id ? 0 : 1 : a.rank < b.rank ? -1 : 1;
}
