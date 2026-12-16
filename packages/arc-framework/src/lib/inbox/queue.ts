/** Whole-request Errand queue ordering over list-qualified entry references. */
import { z } from "zod";
import { RemedySchema } from "../store/refusal.js";
import { readQueueState, renderQueueSet } from "./queue-storage.js";
import { resolveEntryList } from "./lists.js";
import { rowsInList } from "./listing.js";
import { failure } from "./refusals.js";
import type { InboxRefusal, InboxOutcome } from "./types.js";
import type { InboxContext } from "./types.js";
import { errandQueueStep } from "../store/pre-flip-steps.js";
/** One queue reference; identity is unique throughout the queue regardless of inbox. */
export const QueueReferenceSchema = z.strictObject({ inbox: z.enum(["personal", "project"]), id: z.string().regex(/^[0-9a-f]{8}$/u) });
/** Versioned JSON input to the whole-queue setter. `expectedVersion` is the version of the listing the members came
 * from: its `version`, a malformed listing's `foundVersion`, or `null` when the listing found no queue. */
export const ErrandQueueSetRequestSchema = z.strictObject({ schemaVersion: z.literal(1), members: z.array(QueueReferenceSchema),
  expectedVersion: z.string().min(1).nullable() });
/** A displayed queue reference and its rank key. */
export const QueueMemberSchema = QueueReferenceSchema.extend({ title: z.string(), rank: z.string().min(1) });
/** Queue listing and setter share one complete result schema. */
export const ErrandQueueResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("errand-queue"), state: z.enum(["listed", "set"]), members: z.array(QueueMemberSchema),
    version: z.string().min(1).nullable() }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("errand-queue"), state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema,
    foundVersion: z.string().min(1).optional() }),
]);
/** One displayed list-qualified queue member. */
export type QueueMember = z.infer<typeof QueueMemberSchema>;
/** Public queue result. */
export type ErrandQueueResult = z.infer<typeof ErrandQueueResultSchema>;
/** Replace the queue whole, retaining every rank that can stay in place.
 * @param request - Versioned members request.
 * @param context - Person's store, identity and clock.
 * @returns Set result or refusal without a partial queue write.
 */
export async function setErrandQueue(request: unknown, context: InboxContext): Promise<ErrandQueueResult> {
  if (!context.store.capabilities.stateOffBranch) return unavailable("set");
  const parsed = ErrandQueueSetRequestSchema.safeParse(request);
  if (!parsed.success) return refused({ code: "invalid-input", condition: parsed.error.message, remedy: { text: "Read the queue with `arc errand queue --json`, rebuild the members from that listing, and supply schemaVersion: 1, the whole members array, each with inbox and id, and that listing's `version` as `expectedVersion` (`null` when it listed no queue).",
    argv: ["arc", "errand", "queue", "--json"] } });
  const duplicate = duplicateMember(parsed.data.members);
  if (duplicate !== null) return refused(duplicate);
  const state = await readQueueState(context, "replace");
  if (state.status === "refused") return refused(state.refusal);
  const stale = staleExpectation(parsed.data.expectedVersion, state.result.saved?.version ?? null);
  if (stale !== null) return refused(stale);
  const titles = await referenceTitles(context);
  if (titles.status === "refused") return refused(titles.refusal);
  const rendered = renderQueueSet(state.result, parsed.data.members, titles.result);
  if (rendered.hidden !== undefined) return refused(failure("record-malformed", rendered.hidden.condition, rendered.hidden.remedy).refusal);
  const written = await context.store.write({ action: "put", reference: state.result.reference, content: rendered.content,
    ...(state.result.saved?.conflicts.length ? { resolves: state.result.saved.conflicts } : {}),
    expected: state.result.saved?.version ?? null, provenance: { verb: "errand-queue-set", lifecycleAction: "set" } });
  // A write the store finds stale means another session wrote after this set's read; the store's generic retry would
  // reapply these members to that newer queue, so the caller rebuilds them from a fresh listing instead.
  if (written.status === "refused") return refused(written.refusal.code === "version-conflict" ? staleWrite() : written.refusal);
  if (written.result.conflicts.length > 0) return refused(concurrentSet());
  // Report what is stored with its version, so a caller's next guarded set starts from the queue as it is.
  const stored = await readQueueState(context);
  if (stored.status === "refused") return refused(stored.refusal);
  return { schemaVersion: 1, mode: "errand-queue", state: "set", members: stored.result.members.map(publicMember),
    version: stored.result.saved?.version ?? null };
}
/** List the queue in rank order without changing its document.
 * @param context - Identity-bound store.
 * @returns Complete queue or refusal.
 */
export async function listErrandQueue(context: InboxContext): Promise<ErrandQueueResult> {
  if (!context.store.capabilities.stateOffBranch) return unavailable("read");
  const state = await readQueueState(context);
  return state.status === "refused" ? refused(state.refusal) : { schemaVersion: 1, mode: "errand-queue", state: "listed",
    members: state.result.members.map(publicMember), version: state.result.saved?.version ?? null };
}

async function referenceTitles(context: InboxContext): Promise<InboxOutcome<Map<string, string>>> {
  const titles = new Map<string, string>();
  for (const selector of ["personal", "project"]) {
    const list = await resolveEntryList(selector, context);
    if (list.status === "refused") return list;
    const rows = rowsInList(list.result);
    if (rows.status === "refused") return rows;
    for (const row of rows.result) titles.set(`${selector}:${row.id}`, row.title);
  }
  return { status: "ok", result: titles };
}

/** A set that raced another session's is kept only as a conflict beside that session's members, so it did not take effect. */
function concurrentSet(): InboxRefusal {
  return { code: "queue-changed",
    condition: "Another session set the queue at the same time; part of this set may have been published beside the conflict it recorded, so the queue may match neither request.",
    remedy: { text: "Read the queue again with `arc errand queue --json`, check what it now holds, rebuild the members from that listing, and set them with its `version` as `expectedVersion`; that set settles the conflict.",
      argv: ["arc", "errand", "queue", "--json"] } };
}

const REBUILD = { text: "Read the queue again with `arc errand queue --json`, rebuild the members from that listing, and set them with its `version` as `expectedVersion`.",
  argv: ["arc", "errand", "queue", "--json"] };

/** Refuse a replacement built from a listing another writer has since superseded, so its members are not silently lost. */
function staleExpectation(expected: string | null, current: string | null): InboxRefusal | null {
  if (expected === current) return null;
  return { code: "queue-changed",
    condition: `The queue changed after the listing at version ${expected ?? "none"} was read; it is now at version ${current ?? "none"}.`,
    remedy: REBUILD };
}

/** Refuse a set whose write found the queue changed after its read, without the store's retry-with-current-versions advice. */
function staleWrite(): InboxRefusal {
  return { code: "queue-changed", condition: "Another session wrote the queue after this set read it, so the set did not take effect.", remedy: REBUILD };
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
    ...(refusal.foundVersion === undefined ? {} : { foundVersion: refusal.foundVersion }) };
}

function publicMember(member: QueueMember): QueueMember { return { id: member.id, inbox: member.inbox, title: member.title, rank: member.rank }; }
