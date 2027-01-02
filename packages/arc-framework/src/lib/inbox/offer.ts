/** queue offers are read-only selections with separate left-out and conflict reports */
import { z } from "zod";
import type { ErrandOffer } from "./offer-reference.js";
import { readQueueWithApprovals, type QueueWithApprovals } from "./queue-grants.js";
import type { ResolvedEntryList } from "./lists.js";
import { rowsInList } from "./listing.js";
import { latestReceiptFrom, listCoordinate } from "./receipts.js";
import { findCameBack, leaveCameBack } from "./came-back.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { errandHome } from "./errand-home.js";
import { conflictReasons } from "./conflicts.js";
import { leaveInFlight } from "./in-flight-check.js";
import { describeWaitValues, readReadiness, type EntryReadiness } from "./readiness.js";
import { holdsApproval } from "../store/kinds/autonomy/index.js";
import type { StoreRecord } from "../store/read.js";
import type { QueueReference } from "./queue-ranks.js";
import type { InboxContext, InboxOutcome, InboxRefusal } from "./types.js";
/** one queue member which cannot currently start */
export const QueueOfferProblemSchema = z.strictObject({ inbox: z.enum(["personal", "project"]), id: z.string(), reason: z.string(), remedy: z.strictObject({ text: z.string() }) });
/** a typed queue problem shared by startup and close contracts */
export type QueueOfferProblem = z.infer<typeof QueueOfferProblemSchema>;
/** selected entry and every member rejected before it */
export interface QueueExecutionOffer {
  nextOffer: (ErrandOffer & { version: string }) | null;
  leftOut: QueueOfferProblem[];
  skipped: QueueOfferProblem[];
}
/** find the first member eligible for an execution offer without changing queue state
 * @param context - store, identity, clock and the worktree whose clone may hold an entry in flight
 * @param parentCheckoutPath - warm parent checkout for a continuation
 * @returns first offer and individual reports, or unreadable queue evidence
 */
export async function resolveQueueExecutionOffer(context: InboxContext, parentCheckoutPath: string | null = null): Promise<InboxOutcome<QueueExecutionOffer>> {
  const queued = await readQueueWithApprovals(context);
  if (queued.status === "refused") return queued;
  return { status: "ok", result: await selectQueueExecutionOffer(queued.result, context, parentCheckoutPath) };
}

/** select an offer from the validated queue using the current inbox entries. it stops at the first ready member, and what
 * the members before it have in common is read once. it says whether that member has an approval and judges nothing about it,
 * since a start goes by what its own checkout finds then. */
export async function selectQueueExecutionOffer({ queue, approvalOf }: QueueWithApprovals, context: InboxContext, parentCheckoutPath: string | null,
  readings = shareEntryReadings(context)): Promise<QueueExecutionOffer> {
  const result: QueueExecutionOffer = { nextOffer: null, leftOut: [], skipped: [] };
  for (const member of queue.members) {
    const inspected = await inspectMember(member, queue.saved, readings, context);
    if (inspected.kind === "ready") {
      result.nextOffer = { kind: "errand", key: `${member.inbox}:${member.id}`, version: inspected.version, parentCheckoutPath };
      // an approval that can't be looked up is not offered as one. the person is asked, and the open says what is wrong
      const found = await approvalOf(member.id);
      if (found.status === "ok" && holdsApproval(found.result, context.identity)) result.nextOffer.approved = true;
      break;
    }
    result[inspected.kind === "skipped" ? "skipped" : "leftOut"].push({ inbox: member.inbox, id: member.id, reason: inspected.reason,
      remedy: { text: inspected.remedy ?? "Repair or reorder this member with arc errand queue set." } });
  }
  return result;
}

type PassedOver = { kind: "skipped" | "left-out"; reason: string; remedy?: string };
/** a member that can be offered, or why it is passed over */
export type MemberInspection = { kind: "ready"; version: string } | PassedOver;

/** judge one queue member as an offer does, whatever its place in the queue
 * @param member - the member
 * @param queue - the queue's record, for the conflicts about the member
 * @param readings - the caller's readings, shared by every member it asks about
 * @param context - the person whose queue it is
 */
export async function inspectMember(member: QueueReference, queue: StoreRecord | null, readings: EntryReadings, context: InboxContext): Promise<MemberInspection> {
  const queueConflict = conflictReason(await readings.conflicts(queue), member.id);
  if (queueConflict !== null) return { kind: "skipped", reason: queueConflict, remedy: "Read the queue with `arc errand queue --json`, which lists its `conflicts`. Repair any that cannot be read, "
    + "then set the queue with `arc errand queue set`, naming every conflict's `id` in `settles`." };
  const source = await readings.list(member.inbox);
  if (source.status === "refused") return { kind: "left-out", reason: source.refusal.condition };
  const conflict = conflictReason(await readings.conflicts(source.result.saved), member.id);
  if (conflict !== null) return { kind: "skipped", reason: conflict };
  const rows = rowsInList(source.result);
  if (rows.status === "refused") return leftOut(rows.refusal);
  const row = rows.result.find((entry) => entry.id === member.id), entry = { list: member.inbox, id: member.id };
  if (row === undefined) return inspectMissing(member, source.result, readings);
  const inFlight = leaveInFlight(entry, { row, inbox: member.inbox }, await readings.partial());
  if (inFlight !== null) return leftOut(inFlight.refusal);
  const back = await findCameBack(row, source.result, context, readings.receipts, readings.home);
  if (back.status === "refused") return unknownHome(back.refusal);
  if (back.result === null) return inspectReadiness(member, await readReadiness(row, readings), row.version);
  const { refusal } = leaveCameBack({ ...entry, version: row.version }, back.result), { held, place } = back.result;
  // a queued personal entry does not move, so it leaves the queue before its edit is carried
  return { kind: "left-out", reason: held === null ? `The queued entry survived a move to ${place.coordinate.list}.` : heldBy(held),
    remedy: `Take this member off the queue first, with \`arc errand queue set\`. ${refusal.remedy.text}` };
}

function conflictReason(conflicts: Awaited<ReturnType<EntryReadings["conflicts"]>>, id: string): string | null {
  return conflictReasons(conflicts, id).join(" ") || null;
}

function leftOut({ condition, remedy }: InboxRefusal): PassedOver { return { kind: "left-out", reason: condition, remedy: remedy.text }; }

/** a receipt or the open work that says whether an entry has a home elsewhere could not be read */
function unknownHome(refusal: InboxRefusal): PassedOver {
  return leftOut({ ...refusal, condition: `Whether this entry has moved to other open work could not be read. ${refusal.condition}` });
}

function heldBy({ slug }: { slug: string }): string { return `Open Errand ${slug} holds this entry; resume it in its checkout.`; }

/** an entry that is not in its inbox may be in the open Errand that its latest receipt names */
async function inspectMissing({ id }: QueueReference, list: ResolvedEntryList, { receipts, home }: EntryReadings): Promise<PassedOver> {
  const read = await receipts();
  if (read.status === "refused") return unknownHome(read.refusal);
  const place = latestReceiptFrom(read.result, id, listCoordinate(list))?.destination.list;
  const found = place === undefined || place === "personal" || place === "project" ? null : await home(place);
  if (found?.status === "refused") return unknownHome(found.refusal);
  const held = found === null || found.result === null ? null : errandHome(found.result).held;
  return { kind: "left-out", reason: held === null ? "The queued entry is gone from its inbox; inspect arc inbox before starting it." : heldBy(held) };
}

/** pass over an entry that is not ready, which a person may start by its name all the same */
function inspectReadiness({ inbox, id }: QueueReference, { status, wait }: EntryReadiness, version: string): MemberInspection {
  const start = `To start it all the same, name it with \`arc errand open <slug> --from-inbox ${inbox}:${id}\`.`, values = wait?.values ?? [];
  switch (status) {
    case "ready": return { kind: "ready", version };
    case "needs-decision": return { kind: "left-out", reason: "The entry needs a decision, because its kind is Decide.", remedy: `Decide it, then give it another kind or another home. ${start}` };
    case "waiting": return { kind: "left-out", reason: `The entry waits: ${describeWaitValues(values.filter(({ state }) => state === "open"))}.`, remedy: `It is offered once that is over. ${start}` };
    case "needs-look": return { kind: "left-out", remedy: `Check the wait, then correct or clear it with \`arc entry edit\`. ${start}`,
      reason: `Whether the entry's wait is over is not known: ${values.length === 0 ? `"${wait?.line ?? ""}" has nothing in backticks to check` : describeWaitValues(values.filter(({ state }) => state === "unknown"))}.` };
  }
}
