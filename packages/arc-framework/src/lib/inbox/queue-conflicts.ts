/** the open conflicts beside a person's queue: what each is about, and the two versions it keeps */
import { z } from "zod";
import type { ConflictRecord } from "../store/conflict.js";
import type { StoreRecord } from "../store/read.js";
import { RemedySchema } from "../store/refusal.js";
import { parseConflict } from "./conflicts.js";
import { parseQueueMembers } from "./queue-storage.js";
import type { InboxContext } from "./types.js";

const id = z.string().min(1), text = z.strictObject({ text: z.string().nullable() });
const member = z.strictObject({ inbox: z.enum(["personal", "project"]), title: z.string(), rank: z.string().min(1) });
/** one open conflict, named by its record's key. `current` is the version the queue shows and `incoming` the other: as a
 * member when it is about one entry, and otherwise as text, null where that side had no queue at all. one that cannot be
 * read gives the reason and its remedy instead. */
export const QueueConflictSchema = z.union([
  z.strictObject({ id, entry: z.string().regex(/^[0-9a-f]{8}$/u), current: z.union([member, text]), incoming: z.union([member, text]) }),
  z.strictObject({ id, current: text, incoming: text }),
  z.strictObject({ id, reason: z.string(), remedy: RemedySchema }),
]);
/** one open conflict of the queue */
export type QueueConflict = z.infer<typeof QueueConflictSchema>;

/** read every open conflict of a queue
 * @param queue - the queue's record as it was read, or null when there is none
 * @param context - the person's store
 * @returns each conflict, those that cannot be read included
 */
export async function readQueueConflicts(queue: StoreRecord | null, context: InboxContext): Promise<QueueConflict[]> {
  const conflicts: QueueConflict[] = [];
  for (const reference of queue?.conflicts ?? []) {
    // every conflict record's key is a string; the reference type also admits a review pass's
    if (typeof reference.key !== "string") continue;
    const key = reference.key, read = await context.store.read({ reference });
    if (read.status === "refused") {
      // one that is gone was settled since the queue was read
      if (read.refusal.code !== "not-found") conflicts.push({ id: key, reason: read.refusal.condition, remedy: read.refusal.remedy });
      continue;
    }
    const conflict = parseConflict(read.result);
    conflicts.push(conflict === null ? { id: key, reason: "The conflict record is malformed.", remedy: { text: "Repair the conflict record, then retry." } }
      : describeConflict(key, conflict));
  }
  return conflicts;
}

function describeConflict(key: string, { location, current, incoming }: ConflictRecord): QueueConflict {
  return location.kind === "entry" ? { id: key, entry: location.id, current: memberOf(textOf(current)), incoming: memberOf(textOf(incoming)) }
    : { id: key, current: { text: textOf(current) }, incoming: { text: textOf(incoming) } };
}

function textOf(side: ConflictRecord["current"]): string | null { return "content" in side ? side.content : side.value?.content ?? null; }

/** a side whose member cannot be read is still shown, as its text */
function memberOf(content: string | null): z.infer<typeof member> | z.infer<typeof text> {
  const parsed = parseQueueMembers(`## Queue\n\n${content ?? ""}\n`), only = parsed.status === "ok" && parsed.result.length === 1 ? parsed.result[0] : undefined;
  return only === undefined ? { text: content } : { inbox: only.inbox, title: only.title, rank: only.rank };
}
