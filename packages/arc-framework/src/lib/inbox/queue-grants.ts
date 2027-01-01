/** a person's queue with the grants they gave for its entries, read together */
import { SlugSchema } from "../kernel/schema/slug.js";
import { OwnerIdentitySchema, recordReferences } from "../store/identity.js";
import { ENTRY_GRANT_KINDS, findEntryGrants, type EntryGrantRecords } from "../store/kinds/autonomy/index.js";
import type { ListingOutcome } from "../store/read.js";
import type { StoreResult } from "../store/refusal.js";
import { queueRecordOf, readQueueRecord, type QueueRecord, type QueueState } from "./queue-storage.js";
import { withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** read the queue and the person's grants in one listing, which takes no more Git processes than the queue alone. the listing
 * leaves out a record it can't decode, so where it reports one the queue is read by itself, and gives what it always gave */
export async function readQueueWithGrants(context: InboxContext): Promise<{ read: InboxOutcome<QueueRecord>; listed: StoreResult<ListingOutcome> | null }> {
  const owner = OwnerIdentitySchema.safeParse({ type: "person", name: context.identity });
  if (!owner.success) return { read: await readQueueRecord(context), listed: null };
  const listed = await context.store.list({ family: "personal", kinds: ["personal/errand-queue", ...ENTRY_GRANT_KINDS], owner: owner.data });
  const whole = listed.status === "ok" && (listed.result.status === "absent" || (listed.result.status === "complete" && listed.result.diagnostics.length === 0));
  if (!whole) return { read: await readQueueRecord(context), listed };
  const saved = (listed.result.status === "complete" ? listed.result.records : []).find(({ reference }) => reference.kind === "personal/errand-queue") ?? null;
  return { listed, read: { status: "ok", result: queueRecordOf(recordReferences["personal/errand-queue"](owner.data), saved) } };
}

/** read the queue with what the person's records hold of a grant for one entry, or null where they hold nothing */
export async function readQueueAndGrant(entry: string, context: InboxContext): Promise<InboxOutcome<{ queue: QueueState; grant: EntryGrantRecords | null }>> {
  const { read, listed } = await readQueueWithGrants(context);
  if (read.status === "refused") return read;
  const { members, ...record } = read.result;
  if (members.status === "refused") return members;
  const queue = { ...record, members: members.result };
  if (listed === null) return { status: "ok", result: { queue, grant: null } };
  const found = listed.status === "refused" ? listed : await findEntryGrants(context.store, SlugSchema.parse(context.identity), listed.result, other => other === entry);
  return found.status === "refused" ? { status: "refused", refusal: withProvenance(found.refusal) } : { status: "ok", result: { queue, grant: found.result[0] ?? null } };
}
