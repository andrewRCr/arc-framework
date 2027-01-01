/** the project inbox as `arc inbox project` shows it: each entry with whether it can start, or why it is set apart */
import { z } from "zod";
import type { MalformedListEntry } from "../store/kinds/entry-list.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { findListingObstacle, namedMalformedEntry, refuseInboxListing, rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import { openingSentence } from "./opening.js";
import { entryAgeDays, isDueForReview } from "./pending.js";
import { EntryStatusSchema, EntryWaitSchema, readReadiness } from "./readiness.js";
import { divideInbox, SetApartReasonSchema, warnOfUnreadPartial, type SetApartReason } from "./set-apart.js";
import { InboxResultSchema, InboxRowSchema, InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxRow, type InboxWarning } from "./types.js";

const JudgedRowSchema = InboxRowSchema.extend({
  /** what the entry waits for, with what each name on the line was found to be; null when it waits for nothing */
  wait: EntryWaitSchema.nullable(),
  /** whether nobody has answered about the entry for the project's review period, whatever its status */
  due: z.boolean(),
  /** whole days since a person last answered about the entry, or since its capture; null when it has neither date */
  ageDays: z.number().int().nonnegative().nullable(),
  /** the first sentence of its opening, null when it has none */
  opening: z.string().min(1).nullable() });
/** a listed row that a decision can be carried out on, with what the view says of it and whether it can start */
export const OpenEntrySchema = JudgedRowSchema.extend({ status: EntryStatusSchema });
/** one such entry */
export type OpenEntry = z.infer<typeof OpenEntrySchema>;
/** a listed row with what the view says of it and, in place of a status, every reason it is set apart */
export const ApartEntrySchema = JudgedRowSchema.extend({ setApart: z.array(SetApartReasonSchema).min(1) });
/** one such entry */
export type ApartEntry = z.infer<typeof ApartEntrySchema>;
/** an entry of the view, which is one or the other */
export const ProjectEntrySchema = z.union([OpenEntrySchema, ApartEntrySchema]);
/** one such entry */
export type ProjectEntry = z.infer<typeof ProjectEntrySchema>;

const [ListedSchema, RefusedSchema] = InboxResultSchema.options;
/** the project inbox, or why it could not be read. it holds what every listing does and, for each entry, what the view adds. */
export const ProjectInboxResultSchema = z.discriminatedUnion("state", [
  ListedSchema.omit({ target: true, pending: true, retriage: true }).extend({ state: z.literal("listed"), list: z.literal("project"),
    entries: z.array(ProjectEntrySchema),
    /** what could not be read, so that no entry here speaks for it */
    warnings: z.array(InboxWarningSchema).optional() }),
  RefusedSchema]);
/** the registered result of `arc inbox project` */
export type ProjectInboxResult = z.infer<typeof ProjectInboxResultSchema>;

/** labels that narrow the view to the entries carrying them, matched exactly */
export interface ProjectInboxFilter { readonly area?: string; readonly kind?: string }

/** read the project inbox and judge each entry. every record is read once, and open work only when an entry waits on a name
 * or an ID, or came back after a move to a design unit or an Errand.
 * @param input - the project's review period in days, and the labels to narrow the entries by. malformed entries are named
 *   either way, because their labels cannot be trusted.
 * @param context - store, identity, clock and worktree
 * @returns the entries in the list's own order, or a refusal to read the list, the receipts or a home they name
 */
export async function readProjectInbox({ reviewAfterDays, area, kind }: { reviewAfterDays: number } & ProjectInboxFilter, context: InboxContext): Promise<ProjectInboxResult> {
  const obstacle = findListingObstacle({ list: "project" }, context);
  if (obstacle !== null) return refuseInboxListing("project", obstacle);
  const judged = await judgeProjectInbox({ reviewAfterDays, area, kind }, shareEntryReadings(context));
  if (judged.status === "refused") return refuseInboxListing("project", judged.refusal);
  const { entries, malformed, warnings } = judged.result;
  return { schemaVersion: 1, mode: "inbox", state: "listed", list: "project", entries,
    ...(malformed.length === 0 ? {} : { malformed: malformed.map(namedMalformedEntry) }), ...(warnings.length === 0 ? {} : { warnings }) };
}

/** the project inbox as read, with the view's judgment of each entry it was narrowed to, and what could not be read */
export interface JudgedInbox { list: ResolvedEntryList; rows: InboxRow[]; malformed: MalformedListEntry[]; entries: ProjectEntry[]; warnings: InboxWarning[] }

/** judge the project inbox's entries through the caller's own readings, so that what it goes on to read of them is shared
 * @param input - as `readProjectInbox` takes it
 * @param readings - the caller's readings
 * @returns the inbox and its judged entries, or a refusal as `readProjectInbox` gives it
 */
export async function judgeProjectInbox({ reviewAfterDays, area, kind }: { reviewAfterDays: number } & ProjectInboxFilter, readings: EntryReadings): Promise<InboxOutcome<JudgedInbox>> {
  const list = await readings.list("project");
  if (list.status === "refused") return list;
  const malformed: MalformedListEntry[] = [], rows = rowsInList(list.result, malformed);
  if (rows.status === "refused") return rows;
  const chosen = rows.result.filter(({ fields }) => (area === undefined || fields.Area === area) && (kind === undefined || fields.Kind === kind));
  const judged = await judgeEntries(chosen, list.result, { readings, reviewAfterDays });
  return judged.status === "refused" ? judged : { status: "ok", result: { list: list.result, rows: rows.result, malformed, ...judged.result } };
}

async function judgeEntries(rows: readonly InboxRow[], list: ResolvedEntryList, { readings, reviewAfterDays }: { readings: EntryReadings; reviewAfterDays: number }): Promise<InboxOutcome<{ entries: ProjectEntry[]; warnings: InboxWarning[] }>> {
  if (rows.length === 0) return { status: "ok", result: { entries: [], warnings: [] } };
  const [receipts, partial] = await Promise.all([readings.receipts(), readings.partial()]);
  if (receipts.status === "refused") return receipts;
  // a malformed entry has no row to add to, so it is only named
  const divided = await divideInbox({ rows, malformed: [] }, list, { receipts: receipts.result, partial, work: readings, conflicts: readings.conflicts });
  if (divided.status === "refused") return divided;
  const reasons = new Map(divided.result.apart.map(entry => [entry.id, entry.reasons]));
  const entries = await Promise.all(rows.map(async (row): Promise<ProjectEntry> => {
    const { status, wait } = await readReadiness(row, readings), apart = reasons.get(row.id);
    const judged = { ...row, wait, due: isDueForReview(row.fields, { today: readings.today, reviewAfterDays }),
      ageDays: entryAgeDays(row.fields, readings.today), opening: openingSentence(row.raw) };
    return apart === undefined ? { ...judged, status } : { ...judged, ...survivorMark(apart), setApart: apart };
  }));
  return { status: "ok", result: { entries, warnings: warnOfUnreadPartial(partial) } };
}

/** the mark that every listing puts on an entry edited after it moved */
function survivorMark(reasons: readonly SetApartReason[]): Pick<InboxRow, "survivor"> {
  const home = reasons.flatMap(reason => reason.kind === "survivor" ? [reason.home] : [])[0];
  return home === undefined ? {} : { survivor: { home: RoutingListSchema.strip().parse(home) } };
}
