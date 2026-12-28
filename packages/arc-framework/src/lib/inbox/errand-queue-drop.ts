/** queue cleanup for an entry an Errand has taken */
import type { Mutation } from "../store/write.js";
import { runDecision } from "./decision.js";
import { readQueueConflicts } from "./queue-conflicts.js";
import type { QueueReference } from "./queue-ranks.js";
import { readQueueState, renderQueueSet, type QueueState } from "./queue-storage.js";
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

/** remove a partial Errand's member from the queue as it stands after open */
export async function dropPartialErrandQueueMember(entry: QueueReference, context: InboxContext): Promise<InboxOutcome<void>> {
  const settled = await runDecision({
    entries: [], whenLeft: "write-nothing",
    read: async () => {
      const queue = await readQueueState(context);
      return queue.status === "refused" ? queue : { status: "ok", result: { records: queue.result, observed: [queue.result] } };
    },
    judge: () => ({ status: "ok", result: null }),
    plan: async (_, queue) => ({ status: "ok", result: { result: undefined, writes: await dropStartedQueueMember(queue, entry, context) } }),
  }, { store: context.store, provenance: () => ({ verb: "errand-open", lifecycleAction: "open" }) });
  return settled.status === "refused" ? settled : { status: "ok", result: undefined };
}
