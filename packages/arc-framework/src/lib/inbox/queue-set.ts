/** replace a person's queue whole: only as it was listed, and only with entries that are still as they were seen. an entry's
 * approval counts only while it is queued, so the same write takes back the grant of every entry that is there no longer */
import { SlugSchema } from "../kernel/schema/slug.js";
import { OwnerIdentitySchema, recordReferences } from "../store/identity.js";
import { ENTRY_GRANT_KINDS, entryGrantReference, findEntryGrants, planEntryGrantRemovals, type EntryGrantRecords } from "../store/kinds/autonomy/index.js";
import type { ListingOutcome } from "../store/read.js";
import type { Remedy, StoreResult } from "../store/refusal.js";
import { judgeCameBack } from "./came-back.js";
import { listRecords, runDecision, type InboxDecision, type LeftEntry, type ReadRecord } from "./decision.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { leaveInFlight, unreadInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import type { EntryVerdict, LeftVerdict } from "./left-entry.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { findNamedEntry } from "./named-entry.js";
import { readQueueConflicts, type QueueConflict } from "./queue-conflicts.js";
import type { QueueReference } from "./queue-ranks.js";
import { parseQueueMembers, readQueueRecord, renderQueueSet, type QueueRecord, type QueueState, type StoredQueueMember } from "./queue-storage.js";
import { failure, withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRefusal, InboxWarning } from "./types.js";

/** a member as a set names it, with the version its entry was seen at, which only one that joins needs */
export interface JoiningReference extends QueueReference { expectedVersion?: string | undefined }
/** the whole queue in its new order, the version it was listed at, null when there was none, and the conflicts it settles */
export interface QueueReplacement { members: readonly JoiningReference[]; expectedVersion: string | null; settles?: readonly string[] | undefined }

/** every record a set is decided from; only the inboxes that members join from are read, and only the grants it takes back */
interface QueueSetRecords extends Pick<EntryReadings, "receipts" | "home"> {
  queue: QueueState; inboxes: ReadonlyMap<string, ResolvedEntryList>; partial: PartialErrandRead; withdrawn: readonly EntryGrantRecords[];
}
/** a member that may be written, with its entry's title when it joins */
interface JudgedMember { reference: QueueReference; title: string | null }
interface PlannedQueue { members: StoredQueueMember[]; warnings: InboxWarning[] }
type QueueDecision = InboxDecision<JoiningReference, QueueSetRecords, JudgedMember, PlannedQueue>;

/** how to rebuild a set from the queue and the inboxes as they are now */
export const REBUILD_QUEUE: Remedy = { argv: ["arc", "errand", "queue", "--json"],
  text: "Read the queue again with `arc errand queue --json`, rebuild the members from that listing, and set them with its `version` as `expectedVersion` (`null` when it listed no queue). "
    + "Give each member that joins its entry's `version`, as `arc inbox <personal|project> --json` lists it, as the member's `expectedVersion`. "
    + "If the listing shows `conflicts`, compare the two versions of each, and once the members are as they should be, name every conflict's `id` in `settles`." };

/** replace the queue, going again only while no more than an inbox around an entry that joins has changed
 * @param request - the new order, and the version it was built from
 * @param context - the person's store, identity, clock and worktree
 * @returns the queue as it was written, null when an entry that was to join was left; or why nothing was judged
 */
export async function replaceQueue(request: QueueReplacement, context: InboxContext): Promise<InboxOutcome<{
  left: readonly LeftEntry<JoiningReference>[]; set: PlannedQueue & { version: string } | null }>> {
  const decision: QueueDecision = {
    entries: request.members, whenLeft: "write-nothing",
    read: () => readSetRecords(request, context),
    judge: (member, records) => judgeMember(member, records, context),
    plan: (members, records) => ({ status: "ok", result: planSet(members, records, request.settles ?? []) }),
  };
  const settled = await runDecision(decision, { store: context.store, provenance: () => ({ verb: "errand-queue-set", lifecycleAction: "set" }) });
  if (settled.status === "refused") return changedQueueAtWrite(settled.refusal) ?? settled;
  const { left, written } = settled.result;
  if (written === null) return { status: "ok", result: { left, set: null } };
  const version = written.batch?.writes[0]?.version;
  if (version === undefined) throw new Error("a queue set writes its queue");
  return { status: "ok", result: { left, set: { ...written.result, version } } };
}

async function readSetRecords({ members, expectedVersion, settles = [] }: QueueReplacement, context: InboxContext): ReturnType<QueueDecision["read"]> {
  const { read, listed } = await readQueueWithGrants(context);
  if (read.status === "refused") return read;
  const current = read.result.saved?.version ?? null;
  if (current !== expectedVersion) return queueChanged(`The queue changed after the listing at version ${expectedVersion ?? "none"} was read; it is now at version ${current ?? "none"}.`);
  const unsettled = await judgeSettled(read.result, settles, context);
  if (unsettled !== null) return unsettled;
  // none of a damaged queue's members can be read as already there, so in its repair every one joins
  const queue: QueueState = { ...read.result, members: read.result.members.status === "ok" ? read.result.members.result : [] };
  const withdrawn = await findWithdrawn(queue, members, listed, context);
  if (withdrawn.status === "refused") return withdrawn;
  const joining = members.filter(member => !isMember(queue, member)), inboxes = new Map<string, ResolvedEntryList>();
  for (const inbox of new Set(joining.map(member => member.inbox))) {
    const list = await resolveEntryList(inbox, context);
    if (list.status === "refused") return list;
    inboxes.set(inbox, list.result);
  }
  const readings = shareEntryReadings(context), { receipts, home } = readings;
  const partial: PartialErrandRead = joining.length === 0 ? { kind: "none" } : await readings.partial();
  return { status: "ok", result: { records: { queue, inboxes, partial, receipts, home, withdrawn: withdrawn.result.found },
    observed: [queue, ...[...inboxes.values()].flatMap(listRecords), ...withdrawn.result.observed] } };
}

/** read the queue and the person's grants in one listing, which takes no more Git processes than the queue alone. the listing
 * leaves out a record it can't decode, so where it reports one the queue is read by itself, and gives what it always gave */
async function readQueueWithGrants(context: InboxContext): Promise<{ read: InboxOutcome<QueueRecord>; listed: StoreResult<ListingOutcome> | null }> {
  const owner = OwnerIdentitySchema.safeParse({ type: "person", name: context.identity });
  if (!owner.success) return { read: await readQueueRecord(context), listed: null };
  const listed = await context.store.list({ family: "personal", kinds: ["personal/errand-queue", ...ENTRY_GRANT_KINDS], owner: owner.data });
  const whole = listed.status === "ok" && (listed.result.status === "absent" || (listed.result.status === "complete" && listed.result.diagnostics.length === 0));
  if (!whole) return { read: await readQueueRecord(context), listed };
  const saved = (listed.result.status === "complete" ? listed.result.records : []).find(({ reference }) => reference.kind === "personal/errand-queue") ?? null;
  return { listed, read: { status: "ok", result: { reference: recordReferences["personal/errand-queue"](owner.data), saved,
    members: saved === null ? { status: "ok", result: [] } : parseQueueMembers(saved.content) } } };
}

/** find each grant whose entry is not in the queue both before the set and after it. an entry that joins is among them: a grant
 * it still has was given before it left the queue, however it left */
async function findWithdrawn(queue: QueueState, members: readonly QueueReference[], listed: StoreResult<ListingOutcome> | null,
  { store, identity }: InboxContext): Promise<InboxOutcome<{ found: EntryGrantRecords[]; observed: ReadRecord[] }>> {
  if (listed === null) return { status: "ok", result: { found: [], observed: [] } };
  if (listed.status === "refused") return { status: "refused", refusal: withProvenance(listed.refusal) };
  const giver = SlugSchema.parse(identity), after = new Set(members.map(({ id }) => id)), stays = new Set(queue.members.flatMap(({ id }) => after.has(id) ? [id] : []));
  const read = await findEntryGrants(store, giver, listed.result, entry => !stays.has(entry));
  if (read.status === "refused") return { status: "refused", refusal: withProvenance(read.refusal) };
  // a grant given for a dropped entry after this read has to go too, so the write holds to there being none
  const ungranted = queue.members.filter(({ id }) => !stays.has(id) && !read.result.some(({ entry }) => entry === id));
  return { status: "ok", result: { found: read.result, observed: [...read.result, ...ungranted.map(({ id }) => ({ reference: entryGrantReference(giver, id), saved: null }))] } };
}

/** a set settles every open conflict, so it names each one, and each it names is still open and can be read */
async function judgeSettled({ saved }: QueueRecord, settles: readonly string[], context: InboxContext): Promise<{ status: "refused"; refusal: InboxRefusal } | null> {
  const gone = settles.filter(id => !(saved?.conflicts ?? []).some(({ key }) => key === id));
  if (gone.length > 0) return queueChanged(`The queue is not as it was listed: conflict ${gone.join(", ")} is no longer open.`);
  const standing = (await readQueueConflicts(saved, context)).filter(conflict => "reason" in conflict || !settles.includes(conflict.id));
  return standing.length === 0 ? null : { status: "refused", refusal: { ...describeStanding(standing), conflicts: standing } };
}

function describeStanding(standing: readonly QueueConflict[]): Pick<InboxRefusal, "code" | "condition" | "remedy"> {
  const unread = standing.flatMap(conflict => "reason" in conflict ? [conflict] : []), unnamed = standing.filter(conflict => !("reason" in conflict));
  return { code: "queue-conflicted",
    condition: [...unnamed.length === 0 ? [] : [`The queue has open conflicts that the set does not name: ${unnamed.map(({ id }) => id).join(", ")}.`],
      ...unread.map(({ id, reason }) => `Conflict ${id} cannot be read: ${reason}`)].join(" "),
    remedy: unread.length === 0 ? REBUILD_QUEUE
      : { ...REBUILD_QUEUE, text: `First repair each conflict that cannot be read. ${unread.map(({ id, remedy }) => `${id}: ${remedy.text}`).join(" ")} ${REBUILD_QUEUE.text}` } };
}

function isMember({ members }: QueueState, { inbox, id }: QueueReference): boolean {
  return members.some(member => member.id === id && member.inbox === inbox);
}

/** a member already there stays as it is, whatever has become of its entry; one that joins needs its entry as it was seen */
async function judgeMember({ inbox, id, expectedVersion }: JoiningReference, { queue, inboxes, partial, receipts, home }: QueueSetRecords,
  context: InboxContext): Promise<EntryVerdict<JudgedMember>> {
  const reference = { inbox, id }, list = inboxes.get(inbox);
  if (isMember(queue, reference) || list === undefined) return { status: "ok", result: { reference, title: null } };
  if (expectedVersion === undefined) return failure("invalid-input", `Entry ${inbox}:${id} joins the queue without the version it was seen at.`,
    `List it with \`arc inbox ${inbox} --json\`, and give its \`version\` as the member's \`expectedVersion\`.`);
  const entry = { list: inbox, id, expectedVersion }, found = await findNamedEntry(entry, list, context, receipts, home);
  if (found.status === "refused") return forQueue(found);
  const inFlight = leaveInFlight(entry, { row: found.result, inbox }, partial);
  if (inFlight !== null) return inFlight;
  const settled = await judgeCameBack(entry, found.result, list, context, receipts, home);
  return settled.status === "refused" ? settled : { status: "ok", result: { reference, title: settled.result.title } };
}

/** an entry that went to a work item cannot be queued from there, so its remedy is not to name it at its new home */
function forQueue(verdict: LeftVerdict): LeftVerdict {
  const { code, home } = verdict.refusal;
  if (code !== "entry-gone" || home === undefined || home.list === "personal" || home.list === "project") return verdict;
  return { status: "refused", refusal: { ...verdict.refusal,
    remedy: { text: `Leave it out of the queue, which takes only entries in an inbox. \`arc inbox ${home.list}\` shows the list it went to.` } } };
}

function planSet(judged: readonly JudgedMember[], { queue, partial, withdrawn }: QueueSetRecords, settles: readonly string[]) {
  const grants = planEntryGrantRemovals(withdrawn), resolves = [...(queue.saved?.conflicts ?? []).filter(({ key }) => settles.some(id => id === key)), ...grants.unresolved];
  const titles = new Map(judged.flatMap(({ reference: { inbox, id }, title }) => title === null ? [] : [[`${inbox}:${id}`, title] as const]));
  const { content, members } = renderQueueSet(queue, judged.map(({ reference }) => reference), titles), unread = unreadInFlight(partial);
  return { result: { members, warnings: unread === null ? [] : [unread] }, writes: [{ action: "put" as const, reference: queue.reference, content,
    expected: queue.saved?.version ?? null, ...(resolves.length === 0 ? {} : { resolves }) }, ...grants.writes] };
}

function queueChanged(condition: string): { status: "refused"; refusal: InboxRefusal } {
  return { status: "refused", refusal: { code: "queue-changed", condition, remedy: REBUILD_QUEUE } };
}

/** the last attempt has no reading after it, so its write alone shows that the queue was what changed */
function changedQueueAtWrite({ code, provenance }: InboxRefusal): ReturnType<typeof queueChanged> | null {
  if (code !== "version-conflict" || provenance === undefined || !("code" in provenance) || provenance.code !== "version-conflict") return null;
  return provenance.records.some(({ kind }) => kind === "personal/errand-queue")
    ? queueChanged("Another session wrote the queue after this set read it, so the set did not take effect.") : null;
}
