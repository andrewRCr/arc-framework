/** queue offers are read-only selections with separate left-out and conflict reports */
import { z } from "zod";
import { readQueueState, type QueueState } from "./queue-storage.js";
import { resolveEntryList } from "./lists.js";
import { rowsInList } from "./listing.js";
import { listCoordinate } from "./receipts.js";
import { findCameBack, leaveCameBack } from "./came-back.js";
import { openErrandHolding } from "./errand-home.js";
import { entryConflictReason } from "./conflicts.js";
import type { StoreRecord } from "../store/read.js";
import type { QueueReference } from "./queue-ranks.js";
import type { InboxContext, InboxOutcome } from "./types.js";
/** one queue member which cannot currently start */
export const QueueOfferProblemSchema = z.strictObject({ inbox: z.enum(["personal", "project"]), id: z.string(), reason: z.string(), remedy: z.strictObject({ text: z.string() }) });
/** a typed queue problem shared by startup and close contracts */
export type QueueOfferProblem = z.infer<typeof QueueOfferProblemSchema>;
/** selected entry and every member rejected before it */
export interface QueueExecutionOffer {
  nextOffer: { kind: "errand"; key: string; parentCheckoutPath: string | null } | null;
  leftOut: QueueOfferProblem[];
  skipped: QueueOfferProblem[];
}
/** find the first member eligible for an execution offer without changing queue state
 * @param context - store and identity
 * @param parentCheckoutPath - warm parent checkout for a continuation
 * @returns first offer and individual reports, or unreadable queue evidence
 */
export async function resolveQueueExecutionOffer(context: InboxContext, parentCheckoutPath: string | null = null): Promise<InboxOutcome<QueueExecutionOffer>> {
  const queue = await readQueueState(context);
  if (queue.status === "refused") return queue;
  return { status: "ok", result: await selectQueueExecutionOffer(queue.result, context, parentCheckoutPath) };
}

/** select an offer from the validated queue using the current inbox entries */
export async function selectQueueExecutionOffer(queue: QueueState, context: InboxContext, parentCheckoutPath: string | null): Promise<QueueExecutionOffer> {
  const result: QueueExecutionOffer = { nextOffer: null, leftOut: [], skipped: [] };
  for (const member of queue.members) {
    const inspected = await inspectMember(member, queue.saved, context);
    if (inspected.kind === "ready") {
      result.nextOffer = { kind: "errand", key: `${member.inbox}:${member.id}`, parentCheckoutPath };
      break;
    }
    result[inspected.kind === "skipped" ? "skipped" : "leftOut"].push({ inbox: member.inbox, id: member.id, reason: inspected.reason,
      remedy: { text: inspected.remedy ?? "Repair or reorder this member with arc errand queue set." } });
  }
  return result;
}

type MemberInspection = { kind: "ready" } | { kind: "skipped" | "left-out"; reason: string; remedy?: string };
async function inspectMember(member: QueueReference, queue: StoreRecord | null, context: InboxContext): Promise<MemberInspection> {
  const queueConflict = await entryConflictReason(queue, member.id, context);
  if (queueConflict !== null) return { kind: "skipped", reason: queueConflict, remedy: "Read the queue with `arc errand queue --json`, which lists its `conflicts`. Repair any that cannot be read, "
    + "then set the queue with `arc errand queue set`, naming every conflict's `id` in `settles`." };
  const source = await resolveEntryList(member.inbox, context);
  if (source.status === "refused") return { kind: "left-out", reason: source.refusal.condition };
  const conflict = await entryConflictReason(source.result.saved, member.id, context);
  if (conflict !== null) return { kind: "skipped", reason: conflict };
  const rows = rowsInList(source.result);
  if (rows.status === "refused") return { kind: "left-out", reason: rows.refusal.condition, remedy: rows.refusal.remedy.text };
  const home = await openErrandHolding(member.id, listCoordinate(source.result), context);
  if (home.status === "refused") return { kind: "left-out", reason: home.refusal.condition };
  const row = rows.result.find((entry) => entry.id === member.id), { held } = home.result;
  const holder = held === null ? null : `Open Errand ${held.slug} holds this entry; resume it in its checkout.`;
  if (row === undefined) return holder !== null ? { kind: "left-out", reason: holder } : { kind: "left-out", reason: "The queued entry is gone from its inbox; inspect arc inbox before starting it." };
  const back = await findCameBack(row, source.result, context);
  if (back.status === "refused") return { kind: "left-out", reason: back.refusal.condition, remedy: back.refusal.remedy.text };
  if (back.result === null) return holder === null ? { kind: "ready" } : { kind: "left-out", reason: holder };
  const { refusal } = leaveCameBack({ list: member.inbox, id: row.id, version: row.version }, back.result);
  // a queued personal entry does not move, so it leaves the queue before its edit is carried
  return { kind: "left-out", reason: holder ?? `The queued entry survived a move to ${back.result.place.coordinate.list}.`,
    remedy: `Take this member off the queue first, with \`arc errand queue set\`. ${refusal.remedy.text}` };
}
