/** why an entry in an inbox is set apart: nobody can decide about it or start it until something else is settled */
import { z } from "zod";
import type { MalformedListEntry } from "../store/kinds/entry-list.js";
import type { RoutingReceipt } from "../store/kinds/routing-receipt.js";
import { conflictReasons, type RecordConflict } from "./conflicts.js";
import { describeHome, EntryHomeSchema, readOpenUnit, type EntryHome, type EntryReadings, type OpenWorkReader } from "./entry-readings.js";
import { errandInFlight } from "./in-flight-check.js";
import type { PartialErrandRead } from "./in-flight-entry.js";
import type { ResolvedEntryList } from "./lists.js";
import { leavingReceipt } from "./receipts.js";
import { InboxRowSchema, type InboxOutcome, type InboxRow, type InboxWarning } from "./types.js";

/** one reason: a partial Errand open in this clone works on the entry, an edit made after it moved brought it back, it has
 * an open conflict, or its list's grammar refuses it */
export const SetApartReasonSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("in-flight"), errand: z.string().min(1) }),
  z.strictObject({ kind: z.literal("survivor"), home: EntryHomeSchema }),
  z.strictObject({ kind: z.literal("conflict"), reason: z.string().min(1) }),
  z.strictObject({ kind: z.literal("malformed"), reason: z.string().min(1) }),
]);
/** one such reason */
export type SetApartReason = z.infer<typeof SetApartReasonSchema>;

/** an entry as an inbox's own reads show it: a listed row, without the mark that a reason replaces */
export const ReadableEntrySchema = InboxRowSchema.omit({ survivor: true });
/** an entry its list's grammar refuses, which has no version, and an ID only when that much could be read */
export const MalformedEntrySchema = z.strictObject({ id: InboxRowSchema.shape.id.optional(), section: z.string(), title: z.string(), raw: z.string() });

/** an entry with every reason it is set apart */
export type SetApartEntry = (z.infer<typeof ReadableEntrySchema> | z.infer<typeof MalformedEntrySchema>) & { reasons: SetApartReason[] };
/** an inbox's entries, each in one of the two groups, in the order the list has them, malformed ones last */
export interface DividedInbox { open: InboxRow[]; apart: SetApartEntry[] }

/** what the caller has read already, for every inbox it asks about, and its readers of the rest */
export interface SetApartReads { receipts: readonly RoutingReceipt[]; partial: PartialErrandRead; work: OpenWorkReader; conflicts: EntryReadings["conflicts"] }

/** divide an inbox into the entries that are open to a decision and those set apart, giving every reason that applies
 * @param entries - the inbox's rows, and the entries its grammar refuses
 * @param list - that inbox
 * @param reads - the receipts, the clone's partial Errand, the reader of the inbox's conflicts, and that of open work,
 *   which is asked only when a receipt says that an entry had gone to a design unit or an Errand
 * @returns the two groups, or a refusal to read the open work
 */
export async function divideInbox({ rows, malformed }: { rows: readonly InboxRow[]; malformed: readonly MalformedListEntry[] },
  list: ResolvedEntryList, reads: SetApartReads): Promise<InboxOutcome<DividedInbox>> {
  const conflicts = await reads.conflicts(list.saved), divided: DividedInbox = { open: [], apart: [] };
  for (const row of rows) {
    const home = await homeOfSurvivor(row, list, reads);
    if (home.status === "refused") return home;
    const errand = errandInFlight(row, list.inbox, reads.partial);
    const reasons: SetApartReason[] = [
      ...(errand === null ? [] : [{ kind: "in-flight" as const, errand }]),
      ...(home.result === null ? [] : [{ kind: "survivor" as const, home: home.result }]),
      ...conflictReasons(conflicts, row.id).map(reason => ({ kind: "conflict" as const, reason })),
    ];
    if (reasons.length === 0) divided.open.push(row);
    else divided.apart.push({ ...row, reasons });
  }
  divided.apart.push(...malformed.map(({ id, section, title, bytes, reason }) => ({ ...(id === undefined ? {} : { id }), section, title, raw: bytes,
    reasons: [...id === undefined ? [] : reasonsById(id, list, reads.partial, conflicts), { kind: "malformed" as const, reason }] })));
  return { status: "ok", result: divided };
}

/** what is known of a malformed entry by its ID alone: the partial Errand that recorded that ID, and its conflicts */
function reasonsById(id: string, { inbox }: ResolvedEntryList, partial: PartialErrandRead, conflicts: readonly RecordConflict[]): SetApartReason[] {
  const held = partial.kind === "open" && partial.entry?.kind === "id" && partial.entry.list === inbox && partial.entry.id === id;
  return [...(held ? [{ kind: "in-flight" as const, errand: partial.errand }] : []), ...conflictReasons(conflicts, id).map(reason => ({ kind: "conflict" as const, reason }))];
}

/** warn that no entry could be set apart as in flight, because the clone's partial Errand could not be looked for
 * @param partial - the reading that a listing's entries were divided by
 * @returns one warning, or none when the reading was complete
 */
export function warnOfUnreadPartial(partial: PartialErrandRead): InboxWarning[] {
  return partial.kind !== "unreadable" ? [] : [{ code: "partial-errand-unread",
    reason: `${partial.reason}. A partial Errand open in this clone may hold one of these entries.` }];
}

/** the place an entry that is listed again had gone to, while that place takes entries or cannot say that it does not */
async function homeOfSurvivor({ id }: InboxRow, list: ResolvedEntryList, { receipts, work }: SetApartReads): Promise<InboxOutcome<EntryHome | null>> {
  const receipt = leavingReceipt(receipts, id, list);
  if (receipt === null) return { status: "ok", result: null };
  const described = await describeHome(receipt.destination, work);
  if (described.status === "refused") return described;
  const { home, item } = described.result;
  if (home.state === "ended") return { status: "ok", result: null };
  const read = item?.type === "work-unit" ? await readOpenUnit(item, work) : null;
  const closed = read?.status === "read" && ["Integrating", "Shipped"].includes(read.unit.phase);
  return { status: "ok", result: closed ? null : home };
}
