/** queue cleanup for an entry an Errand has taken, with the approval that counted only while the entry was queued */
import { planEntryGrantRemovals, planEntryGrantWithdrawal, type EntryGrantRecords } from "../store/kinds/autonomy/index.js";
import type { CallerProvenance } from "../store/links.js";
import type { BatchInput, Mutation } from "../store/write.js";
import { runDecision } from "./decision.js";
import { readQueueConflicts } from "./queue-conflicts.js";
import type { QueueReference } from "./queue-ranks.js";
import { readQueueAndGrant } from "./queue-grants.js";
import { renderQueueSet, type QueueState } from "./queue-storage.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** plan removal of only this member and settle its readable conflicts */
export async function dropStartedQueueMember(queue: QueueState, entry: QueueReference, context: InboxContext): Promise<Mutation[]> {
  const keep = queue.members.filter(({ id, inbox }) => id !== entry.id || inbox !== entry.inbox);
  if (keep.length === queue.members.length) return [];
  const settled = new Set((await readQueueConflicts(queue.saved, context))
    .flatMap(conflict => "entry" in conflict && conflict.entry === entry.id ? [conflict.id] : []));
  const resolves = (queue.saved?.conflicts ?? []).filter(({ key }) => typeof key === "string" && settled.has(key));
  const { content } = renderQueueSet(queue, keep, new Map());
  return [{ action: "put", reference: queue.reference, expected: queue.saved?.version ?? null, content,
    ...(resolves.length === 0 ? {} : { resolves }) }];
}

const PARTIAL_OPEN: CallerProvenance = { verb: "errand-open", lifecycleAction: "open" };

/** remove a partial Errand's member from the queue as it stands after open, and the approval its entry has, which no later
 * start is to use
 * @returns whether the entry had an approval
 */
export async function dropPartialErrandQueueMember(entry: QueueReference, context: InboxContext): Promise<InboxOutcome<{ approved: boolean }>> {
  const settled = await runDecision({
    entries: [], whenLeft: "write-nothing",
    read: async () => {
      const read = await readQueueAndGrant(entry.id, context);
      return read.status === "refused" ? read : { status: "ok", result: { records: read.result, observed: [read.result.queue, ...read.result.grant === null ? [] : [read.result.grant]] } };
    },
    judge: () => ({ status: "ok", result: null }),
    plan: async (_, { queue, grant }) => {
      const drop = await dropStartedQueueMember(queue, entry, context), { writes, provenance } = grant === null ? { writes: drop, provenance: PARTIAL_OPEN } : takeBack(drop, grant);
      return { status: "ok", result: { result: { approved: grant !== null, provenance }, writes } };
    },
  }, { store: context.store, provenance: ({ provenance }) => provenance });
  return settled.status === "refused" ? settled : { status: "ok", result: { approved: settled.result.written?.result.approved ?? false } };
}

/** add the end of an approval to the drop of its member. with no member to drop, it goes as a person takes one back */
function takeBack([drop]: readonly Mutation[], grant: EntryGrantRecords): Pick<BatchInput, "writes" | "provenance"> {
  if (drop === undefined) return planEntryGrantWithdrawal([grant], PARTIAL_OPEN);
  const { writes, unresolved } = planEntryGrantRemovals([grant]);
  return { writes: [unresolved.length === 0 ? drop : { ...drop, resolves: [...drop.resolves ?? [], ...unresolved] }, ...writes], provenance: PARTIAL_OPEN };
}
