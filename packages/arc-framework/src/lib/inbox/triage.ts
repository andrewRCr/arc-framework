/** arc inbox personal --triage: what a triage of the personal inbox plans from, gathered in one read. it states facts only. */
import { z } from "zod";
import { SlugSchema } from "../kernel/index.js";
import type { MalformedListEntry } from "../store/kinds/entry-list.js";
import { inboxListStep } from "../store/pre-flip-steps.js";
import { RemedySchema } from "../store/refusal.js";
import { readInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { NamedUnitSchema, readNamedUnits } from "./named-units.js";
import { describeHome, EntryHomeSchema, openWorkLookup } from "./open-work-lookup.js";
import { describeRemoval, PastRemovalSchema } from "./past-removals.js";
import { QueueConflictSchema } from "./queue-conflicts.js";
import { listErrandQueue, QueueMemberSchema, type QueueMember } from "./queue.js";
import { leavingReceipt, readRoutingReceipts } from "./receipts.js";
import { failure, withProvenance } from "./refusals.js";
import { divideInbox, MalformedEntrySchema, ReadableEntrySchema, SetApartReasonSchema, type DividedInbox, type SetApartReads } from "./set-apart.js";
import { InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxRefusal, type InboxRow, type InboxWarning } from "./types.js";

const DAY_MS = 86_400_000;

/** why an entry is left out of a triage: a reason that sets it apart in any inbox, or its place in its person's queue */
const TriageReasonSchema = z.discriminatedUnion("kind", [...SetApartReasonSchema.options, z.strictObject({ kind: z.literal("queued") })]);
const reasons = z.array(TriageReasonSchema).min(1);
/** a queue member. `gone` is there when its inbox does not list its entry: the move that took it out, if a receipt records
 * one, and each recorded removal from that inbox. with neither, nothing says what became of it. */
const TriageMemberSchema = QueueMemberSchema.extend({ gone: z.strictObject({
  moved: z.strictObject({ home: EntryHomeSchema, at: z.iso.datetime({ offset: true }) }).optional(), removals: z.array(PastRemovalSchema) }).optional() });
/** the queue as `arc errand queue` lists or refuses it. while it is refused, no entry is known to be queued. */
const TriageQueueSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("listed"), version: z.string().min(1).nullable(), members: z.array(TriageMemberSchema), conflicts: z.array(QueueConflictSchema) }),
  z.strictObject({ state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema, foundVersion: z.string().min(1).optional(),
    conflicts: z.array(QueueConflictSchema).optional() }),
]);
/** the triage read, or why it could not be made */
export const InboxTriageResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("inbox-triage"), state: z.literal("read"), list: z.literal("personal"),
    /** each entry nobody has decided about, with its recorded removals from either inbox since `removalsSince` */
    undecided: z.array(ReadableEntrySchema.extend({ pastRemovals: z.array(PastRemovalSchema) })),
    setApart: z.array(z.union([ReadableEntrySchema.extend({ reasons }), MalformedEntrySchema.extend({ reasons })])),
    queue: TriageQueueSchema, removalsSince: z.iso.datetime(),
    /** each name that a well-formed entry gives as its target, queued entries and those set apart included */
    units: z.array(NamedUnitSchema),
    /** what could not be read, so that nothing here speaks for it */
    warnings: z.array(InboxWarningSchema).optional() }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("inbox-triage"), state: z.literal("refused"), code: z.string(), reason: z.string(),
    remedy: RemedySchema, provenance: z.unknown().optional() }),
]);
/** the registered triage result */
export type InboxTriageResult = z.infer<typeof InboxTriageResultSchema>;
type TriageRead = Extract<InboxTriageResult, { state: "read" }>;
type PastRemoval = z.infer<typeof PastRemovalSchema>;

/** an inbox with its rows and the entries its grammar refuses */
interface InboxEntries { list: ResolvedEntryList; rows: InboxRow[]; malformed: MalformedListEntry[] }
/** the search for past removals, made once for everything the triage shows */
interface RemovalSearch { removals: PastRemoval[]; since: Date; warnings: InboxWarning[] }

/** read everything a triage of the personal inbox plans from. each record is read once, and no finished work or checkout.
 * @param input - the project's review period, two of which the search for past removals covers
 * @param context - store, identity, clock and worktree
 */
export async function readInboxTriage({ reviewAfterDays }: { reviewAfterDays: number }, context: InboxContext): Promise<InboxTriageResult> {
  if (!context.store.capabilities.stateOffBranch) return refuseTriage(failure("unsupported", "arc inbox personal --triage requires stateOffBranch capability.", inboxListStep("personal")).refusal);
  if (!SlugSchema.safeParse(context.identity).success) return refuseTriage(failure("identity-missing", "A valid ARC identity is required to read a personal inbox.", "Configure your ARC identity, then retry.").refusal);
  const [inbox, queue, receipts, partial, found] = await Promise.all([readEntries("personal", context), listErrandQueue(context), readRoutingReceipts(context),
    readInFlight(context), searchRemovals(reviewAfterDays, context)]);
  if (inbox.status === "refused") return refuseTriage(inbox.refusal);
  if (receipts.status === "refused") return refuseTriage(receipts.refusal);
  if (found.status === "refused") return refuseTriage(found.refusal);
  const reads: SetApartReads = { receipts: receipts.result, partial, work: openWorkLookup(context, partial) };
  const divided = await divideInbox(inbox.result, inbox.result.list, reads, context);
  if (divided.status === "refused") return refuseTriage(divided.refusal);
  const described = await describeQueue(queue, { personal: inbox.result, removals: found.result.removals, reads }, context);
  if (described.status === "refused") return refuseTriage(described.refusal);
  const named = await readNamedUnits(inbox.result.rows, reads.work);
  if (named.status === "refused") return refuseTriage(named.refusal);
  const warnings = [...unreadPartial(partial), ...found.result.warnings, ...named.result.warnings];
  return { schemaVersion: 1, mode: "inbox-triage", state: "read", list: "personal",
    ...withQueued(divided.result, described.result, found.result.removals), queue: described.result,
    removalsSince: found.result.since.toISOString(), units: named.result.units, ...(warnings.length === 0 ? {} : { warnings }) };
}

/** render a triage read that could not be made
 * @param refusal - what stopped it
 */
export function refuseTriage(refusal: InboxRefusal): InboxTriageResult {
  return { schemaVersion: 1, mode: "inbox-triage", state: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...(refusal.provenance === undefined ? {} : { provenance: refusal.provenance }) };
}

async function readEntries(inbox: "personal" | "project", context: InboxContext): Promise<InboxOutcome<InboxEntries>> {
  const list = await resolveEntryList(inbox, context);
  if (list.status === "refused") return list;
  const malformed: MalformedListEntry[] = [], rows = rowsInList(list.result, malformed);
  return rows.status === "refused" ? rows : { status: "ok", result: { list: list.result, rows: rows.result, malformed } };
}

async function searchRemovals(reviewAfterDays: number, { store, now }: InboxContext): Promise<InboxOutcome<RemovalSearch>> {
  if (!store.pastRemovals) throw new Error("The store does not implement pastRemovals");
  // a period longer than the calendar reaches covers everything
  const since = new Date(Math.max(0, now().getTime() - 2 * reviewAfterDays * DAY_MS));
  const found = await store.pastRemovals({ lists: "inboxes", since });
  if (found.status === "refused") return { status: "refused", refusal: withProvenance(found.refusal) };
  return { status: "ok", result: { since, removals: found.result.removals.map(describeRemoval),
    warnings: found.result.unread.map(({ condition, remedy }) => ({ code: "removals-unread", reason: `${condition} ${remedy.text}` })) } };
}

/** add what became of each member whose entry its inbox no longer lists. the project inbox is read only for a member of it. */
async function describeQueue(queue: Awaited<ReturnType<typeof listErrandQueue>>, { personal, removals, reads }: { personal: InboxEntries;
  removals: readonly PastRemoval[]; reads: SetApartReads }, context: InboxContext): Promise<InboxOutcome<TriageRead["queue"]>> {
  if (queue.state !== "listed") return { status: "ok", result: refusedQueue(queue) };
  const project = queue.members.some(({ inbox }) => inbox === "project") ? await readEntries("project", context) : null;
  if (project?.status === "refused") return project;
  const members: z.infer<typeof TriageMemberSchema>[] = [];
  for (const member of queue.members) {
    const inbox = member.inbox === "personal" ? personal : project?.result;
    if (inbox === undefined || [...inbox.rows, ...inbox.malformed].some(({ id }) => id === member.id)) { members.push(member); continue; }
    const moved = await findMove(member, inbox.list, reads);
    if (moved.status === "refused") return moved;
    members.push({ ...member, gone: { ...(moved.result === null ? {} : { moved: moved.result }),
      removals: removals.filter(({ id, from }) => id === member.id && from.list === member.inbox) } });
  }
  return { status: "ok", result: { state: "listed", version: queue.version, members, conflicts: queue.conflicts } };
}

function refusedQueue(queue: Awaited<ReturnType<typeof listErrandQueue>>): TriageRead["queue"] {
  if (queue.state !== "refused") throw new Error("A queue listing is listed or refused");
  const { code, reason, remedy, foundVersion, conflicts } = queue;
  return { state: "refused", code, reason, remedy, ...(foundVersion === undefined ? {} : { foundVersion }), ...(conflicts === undefined ? {} : { conflicts }) };
}

async function findMove({ id }: QueueMember, list: ResolvedEntryList, { receipts, work }: SetApartReads) {
  const receipt = leavingReceipt(receipts, id, list);
  if (receipt === null) return { status: "ok" as const, result: null };
  const described = await describeHome(receipt.destination, work);
  return described.status === "refused" ? described : { status: "ok" as const, result: { home: described.result.home, at: receipt.time } };
}

/** set the queued entries apart too, which only a triage does, and give the rest their past removals */
function withQueued({ open, apart }: DividedInbox, queue: TriageRead["queue"], removals: readonly PastRemoval[]): Pick<TriageRead, "undecided" | "setApart"> {
  const queued = new Set(queue.state === "listed" ? queue.members.flatMap(({ inbox, id }) => inbox === "personal" ? [id] : []) : []);
  const isQueued = ({ id }: { id?: string | undefined }): boolean => id !== undefined && queued.has(id), place = { kind: "queued" as const };
  return { undecided: open.filter(row => !isQueued(row)).map(row => ({ ...row, pastRemovals: removals.filter(({ id }) => id === row.id) })),
    setApart: [...open.filter(isQueued).map(row => ({ ...row, reasons: [place] })),
      ...apart.map(entry => isQueued(entry) ? { ...entry, reasons: [place, ...entry.reasons] } : entry)] };
}

function unreadPartial(partial: PartialErrandRead): InboxWarning[] {
  return partial.kind !== "unreadable" ? [] : [{ code: "partial-errand-unread",
    reason: `${partial.reason}. A partial Errand open in this clone may hold one of these entries.` }];
}
