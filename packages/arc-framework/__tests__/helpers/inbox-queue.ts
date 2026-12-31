/** sets of a person's Errand queue as a careful caller makes them, and queues seeded without one */
import { listInbox } from "../../src/lib/inbox/listing.js";
import { renderQueueSet } from "../../src/lib/inbox/queue-storage.js";
import type { QueueReference } from "../../src/lib/inbox/queue-ranks.js";
import { listErrandQueue, setErrandQueue, type ErrandQueueResult } from "../../src/lib/inbox/queue.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { success, testProvenance } from "./store/suite-tools.js";

/** a member as a set request names it */
export interface RequestedMember extends QueueReference { expectedVersion?: string }

/** references to entries of the personal inbox */
export const personal = (...ids: string[]): QueueReference[] => ids.map(id => ({ inbox: "personal", id }));

/** the members with the version each entry has now, where its inbox lists it; a set ignores one it does not need */
export async function asSeen(context: InboxContext, members: readonly QueueReference[]): Promise<RequestedMember[]> {
  const versions = new Map<string, string>();
  for (const inbox of new Set(members.map(member => member.inbox))) {
    const listed = await listInbox({ list: inbox }, context);
    if (listed.state === "refused") throw new Error(`${listed.code}: ${listed.reason}`);
    for (const { id, version } of listed.entries) versions.set(`${inbox}:${id}`, version);
  }
  return members.map(({ inbox, id }) => {
    const expectedVersion = versions.get(`${inbox}:${id}`);
    return { inbox, id, ...(expectedVersion === undefined ? {} : { expectedVersion }) };
  });
}

/** the version of the queue as it is listed now */
export async function queueVersion(context: InboxContext): Promise<string | null> {
  const listed = await listErrandQueue(context);
  if (listed.state !== "listed") throw new Error("Expected the queue to be listed");
  return listed.version;
}

/** set the queue from fresh listings of it and of the inboxes, as every caller must */
export async function setQueue(context: InboxContext, members: readonly QueueReference[], request: Record<string, unknown> = {}): Promise<ErrandQueueResult> {
  return setErrandQueue({ schemaVersion: 1, members: await asSeen(context, members), expectedVersion: await queueVersion(context), ...request }, context);
}

/** put members in the queue whatever has become of their entries, as an entry that left after it was queued stands */
export async function seedQueue({ store, identity }: InboxContext, members: readonly QueueReference[]): Promise<StoreRecord> {
  const reference = recordReferences["personal/errand-queue"](OwnerIdentitySchema.parse({ type: "person", name: identity }));
  const saved = await store.read({ reference });
  const { content } = renderQueueSet({ reference, saved: null, members: [] }, members, new Map());
  success(await store.write({ action: "put", reference, content, expected: saved.status === "ok" ? saved.result.version : null, provenance: testProvenance }));
  return success(await store.read({ reference }));
}
