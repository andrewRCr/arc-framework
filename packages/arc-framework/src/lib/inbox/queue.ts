/** the person's Errand queue: its listing, and the request and result of a set that replaces it whole */
import { z } from "zod";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { RemedySchema } from "../store/refusal.js";
import { errandQueueStep } from "../store/pre-flip-steps.js";
import type { LeftEntry } from "./decision.js";
import { QueueConflictSchema, readQueueConflicts } from "./queue-conflicts.js";
import { readQueueRecord } from "./queue-storage.js";
import { replaceQueue, REBUILD_QUEUE, type JoiningReference } from "./queue-set.js";
import { failure } from "./refusals.js";
import { InboxWarningSchema, type InboxContext, type InboxRefusal } from "./types.js";
/** one queue reference; identity is unique throughout the queue regardless of inbox */
export const QueueReferenceSchema = z.strictObject({ inbox: z.enum(["personal", "project"]), id: z.string().regex(/^[0-9a-f]{8}$/u) });
/** versioned JSON input to the whole-queue setter. its `expectedVersion` is the version of the listing the members came
 * from: its `version`, a malformed listing's `foundVersion`, or `null` when the listing found no queue. a member that
 * joins gives its entry's version, as its inbox lists it, as its own `expectedVersion`; one already there needs none.
 * `settles` names, by the listing's `id`, every conflict open on the queue, which the set then ends. */
export const ErrandQueueSetRequestSchema = z.strictObject({ schemaVersion: z.literal(1),
  members: z.array(QueueReferenceSchema.extend({ expectedVersion: z.string().min(1).optional() })),
  expectedVersion: z.string().min(1).nullable(), settles: z.array(z.string().min(1)).optional() });
/** a displayed queue reference and its rank key */
export const QueueMemberSchema = QueueReferenceSchema.extend({ title: z.string(), rank: z.string().min(1) });
/** why one entry that was to join cannot, with the version, the new home or the Errand found */
export const QueueLeftSchema = QueueReferenceSchema.extend({ code: z.string(), reason: z.string(), remedy: RemedySchema,
  foundVersion: z.string().min(1).optional(), home: RoutingListSchema.optional(), errand: z.string().optional() });
/** queue listing and setter share one complete result schema */
export const ErrandQueueResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("errand-queue"), state: z.literal("listed"), members: z.array(QueueMemberSchema),
    version: z.string().min(1).nullable(), conflicts: z.array(QueueConflictSchema) }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("errand-queue"), state: z.literal("set"), members: z.array(QueueMemberSchema),
    version: z.string().min(1), warnings: z.array(InboxWarningSchema).optional() }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("errand-queue"), state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema,
    foundVersion: z.string().min(1).optional(), left: z.array(QueueLeftSchema).optional(), conflicts: z.array(QueueConflictSchema).optional() }),
]);
/** one displayed list-qualified queue member */
export type QueueMember = z.infer<typeof QueueMemberSchema>;
/** public queue result */
export type ErrandQueueResult = z.infer<typeof ErrandQueueResultSchema>;
/** replace the queue whole, as it was listed and with each entry that joins as it was seen, retaining every rank that
 * can stay in place
 * @param request - versioned members request
 * @param context - person's store, identity, clock and worktree
 * @returns what was written, or a refusal that changed nothing
 */
export async function setErrandQueue(request: unknown, context: InboxContext): Promise<ErrandQueueResult> {
  if (!context.store.capabilities.stateOffBranch) return unavailable("set");
  const parsed = ErrandQueueSetRequestSchema.safeParse(request);
  if (!parsed.success) return refused({ code: "invalid-input", condition: parsed.error.message, remedy: REBUILD_QUEUE });
  const duplicate = duplicateMember(parsed.data.members);
  if (duplicate !== null) return refused(duplicate);
  const settled = await replaceQueue(parsed.data, context);
  if (settled.status === "refused") return refused(settled.refusal);
  const { left, set } = settled.result;
  if (set === null) return refuseLeft(left);
  return { schemaVersion: 1, mode: "errand-queue", state: "set", members: set.members.map(publicMember), version: set.version,
    ...(set.warnings.length === 0 ? {} : { warnings: set.warnings }) };
}
/** list the queue in rank order, with every open conflict, without changing its document
 * @param context - identity-bound store
 * @returns complete queue or refusal; a damaged queue's refusal lists its conflicts too, for the repair to name
 */
export async function listErrandQueue(context: InboxContext): Promise<ErrandQueueResult> {
  if (!context.store.capabilities.stateOffBranch) return unavailable("read");
  const read = await readQueueRecord(context);
  if (read.status === "refused") return refused(read.refusal);
  const { members, saved } = read.result, conflicts = await readQueueConflicts(saved, context);
  if (members.status === "refused") return refused({ ...members.refusal, ...(conflicts.length === 0 ? {} : { conflicts }) });
  return { schemaVersion: 1, mode: "errand-queue", state: "listed", members: members.result.map(publicMember), version: saved?.version ?? null, conflicts };
}

/** name every entry that cannot join. a queue is one order, so one of them stops the whole set. */
function refuseLeft(entries: readonly LeftEntry<JoiningReference>[]): ErrandQueueResult {
  const left = entries.map(({ entry: { inbox, id }, refusal }) => ({ inbox, id, code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...(refusal.foundVersion === undefined ? {} : { foundVersion: refusal.foundVersion }), ...(refusal.home === undefined ? {} : { home: refusal.home }),
    ...(refusal.errand === undefined ? {} : { errand: refusal.errand }) }));
  return { schemaVersion: 1, mode: "errand-queue", state: "refused", code: "entries-refused",
    reason: `The queue is unchanged, because ${left.length === 1 ? "an entry" : `${left.length} entries`} cannot join it. ${left.map(({ reason }) => reason).join(" ")}`,
    remedy: { text: "Follow the remedy that `left` gives for each of them, or leave it out, then set the queue again." }, left };
}

function duplicateMember(members: readonly { inbox: string; id: string }[]): InboxRefusal | null {
  const seen = new Map<string, string>();
  for (const member of members) {
    const previous = seen.get(member.id);
    if (previous !== undefined) return failure("id-clash", `Queue references ${previous}:${member.id} and ${member.inbox}:${member.id} share one ID.`, `Choose only one of ${previous}:${member.id} and ${member.inbox}:${member.id}; queue members merge by ID.`).refusal;
    seen.set(member.id, member.inbox);
  }
  return null;
}
function unavailable(operation: "read" | "set"): ErrandQueueResult { return refused({ code: "unsupported", condition: "The queue requires stateOffBranch capability.", remedy: { text: errandQueueStep(operation) } }); }
function refused(refusal: InboxRefusal): ErrandQueueResult {
  return { schemaVersion: 1, mode: "errand-queue", state: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...(refusal.foundVersion === undefined ? {} : { foundVersion: refusal.foundVersion }), ...(refusal.conflicts === undefined ? {} : { conflicts: refusal.conflicts }) };
}

function publicMember(member: QueueMember): QueueMember { return { id: member.id, inbox: member.inbox, title: member.title, rank: member.rank }; }
