/** queue selection as it will stand after one exact Errand closes */
import type { StoreRecord } from "../store/read.js";
import { conflictReasons } from "./conflicts.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { rowsInList } from "./listing.js";
import { readPrimaryList } from "./lists.js";
import { selectQueueExecutionOffer, type QueueExecutionOffer } from "./offer.js";
import type { QueueReference } from "./queue-ranks.js";
import { readQueueWithApprovals, type QueueWithApprovals } from "./queue-grants.js";
import { leavingReceipt } from "./receipts.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** offer and reports for the closing Errand, including the queued entries it finished */
export interface CloseQueueOffer extends QueueExecutionOffer { finished: QueueReference[] }

type ClosingErrand = { primary: StoreRecord | null } | { partial: string; removed?: QueueReference };

/** check the full close's queue before any cleanup, then select against the Errand's prospective end */
export async function resolveCloseQueueOffer(context: InboxContext, parentCheckoutPath: string | null,
  primary: StoreRecord | null): Promise<InboxOutcome<CloseQueueOffer>> {
  const queued = await readQueueWithApprovals(context);
  return queued.status === "refused" ? queued
    : { status: "ok", result: await selectCloseQueueOffer(queued.result, context, parentCheckoutPath, { primary }) };
}

/** select without the closing Errand or the queue members it actually finished */
export async function selectCloseQueueOffer({ queue, approvalOf }: QueueWithApprovals, context: InboxContext, parentCheckoutPath: string | null,
  closing: ClosingErrand): Promise<CloseQueueOffer> {
  const owner = "primary" in closing ? closing.primary?.reference.owner : undefined;
  const uid = owner?.type === "work-item" ? owner.uid : undefined;
  const readings = shareEntryReadings(context, "partial" in closing ? { partial: closing.partial, captureSettled: true }
    : uid === undefined ? undefined : { uid });
  const finished = "partial" in closing ? queue.members.filter(member => member.id === closing.removed?.id && member.inbox === closing.removed.inbox)
    : closing.primary === null || queue.members.length === 0 ? [] : await finishedInDescription(queue.members, closing.primary, readings, context);
  const done = new Set(finished.map(({ id }) => id));
  const offer = await selectQueueExecutionOffer({ queue: { ...queue, members: queue.members.filter(({ id }) => !done.has(id)) }, approvalOf },
    context, parentCheckoutPath, readings);
  return { ...offer, finished: finished.map(({ inbox, id }) => ({ inbox, id })) };
}

async function finishedInDescription(members: readonly QueueReference[], primary: StoreRecord, readings: EntryReadings,
  context: InboxContext): Promise<QueueReference[]> {
  const description = await readPrimaryList(primary.reference.owner.name, primary, context);
  if (description.status === "refused") return [];
  const rows = rowsInList(description.result);
  if (rows.status === "refused" || rows.result.length === 0) return [];
  const ids = new Set(rows.result.map(({ id }) => id));
  const conflicts = await readings.conflicts(description.result.saved);
  const owner = primary.reference.owner;
  const destination = owner.type === "work-item" ? owner.uid ?? owner.name : owner.name;
  const finished: QueueReference[] = [];
  for (const member of members) {
    if (ids.has(member.id) && conflictReasons(conflicts, member.id).length === 0
      && await leftForDescription(member, destination, readings)) finished.push(member);
  }
  return finished;
}

async function leftForDescription({ inbox, id }: QueueReference, destination: string, readings: EntryReadings): Promise<boolean> {
  const ids = await readings.entryIds(inbox);
  if (ids.status === "refused" || ids.result.has(id)) return false;
  const source = await readings.list(inbox), receipts = await readings.receipts();
  if (source.status === "refused" || receipts.status === "refused") return false;
  return leavingReceipt(receipts.result, id, source.result)?.destination.list === destination;
}
