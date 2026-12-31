/** the refusal for an entry that is back in an inbox while an Errand's record still names it as its origin */
import type { LeftVerdict } from "./left-entry.js";
import { resolveWorkItemList } from "./lists.js";
import type { QueueReference } from "./queue-ranks.js";
import type { QueueState } from "./queue-storage.js";
import { listCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxRow } from "./types.js";

const TAKE_OFF_QUEUE = "Take it off the queue first: read the queue with `arc errand queue --json`, then set it without this entry with `arc errand queue set`. Then put";

/** refuse to resume an Errand for an entry that it does not hold, and give the move that puts the entry back
 * @param entry - the entry as its inbox lists it now, and that inbox
 * @param queue - the person's queue, since a queued entry has to come off it before it moves
 * @param command - the start or link to retry once the Errand holds the entry
 * @param slug - the Errand whose record names the entry
 */
export async function entryOutsideErrand({ inbox, row }: { inbox: QueueReference["inbox"]; row: InboxRow }, queue: QueueState,
  { command, slug }: { command: "open" | "link"; slug: string }, context: InboxContext): Promise<LeftVerdict> {
  const errand = await resolveWorkItemList(slug, context);
  if (errand.status === "refused") return errand;
  const key = `${inbox}:${row.id}`, queued = queue.members.some(member => member.inbox === inbox && member.id === row.id);
  // an Errand can share its name with an inbox, so the move names it as its receipts do
  const { list } = listCoordinate(errand.result);
  const refused = failure("entry-not-held", `Errand ${slug} records entry ${key} as its origin but does not hold it. The entry is back in its inbox.`,
    `${queued ? TAKE_OFF_QUEUE : "Put"} it back with \`arc route ${row.id} --from ${inbox} --expected-version ${row.version} --to ${list}\`, `
    + `then retry with \`arc errand ${command} ${slug} --from-inbox ${key}\`.`);
  return { status: "refused", refusal: { ...refused.refusal, foundVersion: row.version, errand: slug } };
}
