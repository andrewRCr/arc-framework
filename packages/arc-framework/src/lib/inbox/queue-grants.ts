/** a person's queue with the grants they gave for its entries, read together */
import { SlugSchema } from "../kernel/schema/slug.js";
import { OwnerIdentitySchema, recordReferences } from "../store/identity.js";
import { ENTRY_GRANT_KINDS, findEntryGrants, undecodedEntries, type EntryGrantRecords } from "../store/kinds/autonomy/index.js";
import type { ListingOutcome } from "../store/read.js";
import type { StoreResult } from "../store/refusal.js";
import { queueRecordOf, readQueueRecord, type QueueRecord, type QueueState } from "./queue-storage.js";
import { withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** read the queue and the person's grants in one listing, which takes no more Git processes than the queue alone. the listing
 * leaves out a record it can't decode, so where it reports one that is no grant the queue is read by itself, and gives what it
 * always gave */
export async function readQueueWithGrants(context: InboxContext): Promise<{ read: InboxOutcome<QueueRecord>; listed: StoreResult<ListingOutcome> | null }> {
  const owner = OwnerIdentitySchema.safeParse({ type: "person", name: context.identity });
  if (!owner.success) return { read: await readQueueRecord(context), listed: null };
  const listed = await context.store.list({ family: "personal", kinds: ["personal/errand-queue", ...ENTRY_GRANT_KINDS], owner: owner.data });
  const whole = listed.status === "ok" && (listed.result.status === "absent" || (listed.result.status === "complete"
    && listed.result.diagnostics.length === undecodedEntries(listed.result, SlugSchema.parse(context.identity)).length));
  if (!whole) return { read: await readQueueRecord(context), listed };
  const saved = (listed.result.status === "complete" ? listed.result.records : []).find(({ reference }) => reference.kind === "personal/errand-queue") ?? null;
  return { listed, read: { status: "ok", result: queueRecordOf(recordReferences["personal/errand-queue"](owner.data), saved) } };
}

/** a person's queue, and the way to find what their records hold of an approval for one entry, or null where they hold nothing */
export interface QueueWithApprovals { readonly queue: QueueState; readonly approvalOf: (entry: string) => Promise<InboxOutcome<EntryGrantRecords | null>> }

/** read the queue so that an approval of any one entry can be looked up in the same listing. only a grant that the listing could
 * not decode takes a read of its own, and only once it is asked for */
export async function readQueueWithApprovals(context: InboxContext): Promise<InboxOutcome<QueueWithApprovals>> {
  const { read, listed } = await readQueueWithGrants(context);
  if (read.status === "refused") return read;
  const { members, ...record } = read.result;
  if (members.status === "refused") return members;
  const asked = new Map<string, ReturnType<QueueWithApprovals["approvalOf"]>>();
  return { status: "ok", result: { queue: { ...record, members: members.result }, approvalOf: entry => {
    const found = asked.get(entry) ?? findApproval(entry, listed, context);
    asked.set(entry, found);
    return found;
  } } };
}

async function findApproval(entry: string, listed: StoreResult<ListingOutcome> | null, { store, identity }: InboxContext): Promise<InboxOutcome<EntryGrantRecords | null>> {
  if (listed === null) return { status: "ok", result: null };
  const found = listed.status === "refused" ? listed : await findEntryGrants(store, SlugSchema.parse(identity), listed.result, other => other === entry);
  return found.status === "refused" ? { status: "refused", refusal: withProvenance(found.refusal) } : { status: "ok", result: found.result[0] ?? null };
}

/** read the queue with what the person's records hold of a grant for one entry, or null where they hold nothing */
export async function readQueueAndGrant(entry: string, context: InboxContext): Promise<InboxOutcome<{ queue: QueueState; grant: EntryGrantRecords | null }>> {
  const read = await readQueueWithApprovals(context);
  if (read.status === "refused") return read;
  const grant = await read.result.approvalOf(entry);
  return grant.status === "refused" ? grant : { status: "ok", result: { queue: read.result.queue, grant: grant.result } };
}
