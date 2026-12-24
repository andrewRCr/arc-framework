/** what a review reports beside the entries it asks about: how the project inbox moved, what others declined, and what waits elsewhere */
import { z } from "zod";
import { readEntryList, type MalformedListEntry } from "../store/kinds/entry-list.js";
import type { OpenWorkItem } from "../store/open-work.js";
import type { SavedVersion } from "../store/past-version.js";
import type { RemovalRecord } from "../store/removal-record.js";
import { deriveState } from "../work-unit/lifecycle-resolver.js";
import { readOpenUnit, type OpenWorkReader } from "./entry-readings.js";
import { rowsInList } from "./listing.js";
import { readPrimaryList, type ResolvedEntryList } from "./lists.js";
import { describeRemoval, PastRemovalSchema } from "./past-removals.js";
import { inboundPendingFigures, setAsidePending } from "./pending.js";
import { failure, withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome, InboxRefusal, InboxRow, InboxWarning } from "./types.js";

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const count = z.number().int().nonnegative();

/** how many entries the project inbox holds now and did not then, and the reverse. one that came and went in between counts in neither. */
const MovementSchema = z.strictObject({ arrived: count, left: count,
  /** the version compared with. `first` is the list's first one, because it has none as old as the period; null, a list never saved. */
  comparedWith: z.strictObject({ version: z.enum(["period-start", "first"]), savedAt: z.iso.datetime() }).nullable() });
/** the entries on the lists of design units that nobody has started, and the day the oldest one's age counts from */
const WaitingSchema = z.strictObject({ count, oldestDate: z.iso.date().nullable(), oldestAgeDays: count.nullable() });

/** three of the reports that come with a review. one that could not be made is null, and a warning says why. */
export const ReviewReportsSchema = z.strictObject({
  /** the start of the period that the first two cover */
  since: z.iso.datetime(),
  movement: MovementSchema.nullable(),
  /** entries the reader captured that someone else declined in the project inbox or in an open design unit's list, newest first */
  declinedByOthers: z.array(PastRemovalSchema).nullable(),
  waitingOnUnstarted: WaitingSchema.nullable(),
});
/** those reports */
export type ReviewReports = z.infer<typeof ReviewReportsSchema>;

/** what the caller has read already: the project inbox, with the entries its grammar refuses, and its reader of open work */
export interface ReviewReportReads {
  readonly project: { readonly list: ResolvedEntryList; readonly rows: readonly InboxRow[]; readonly malformed: readonly MalformedListEntry[] };
  readonly work: OpenWorkReader;
}
type Report<T> = InboxOutcome<{ report: T; warnings: InboxWarning[] }>;

/** make the reports. nothing here refuses, since a review can go on without any of them.
 * @param reads - the readings that the review made for its own entries
 * @param context - store, identity and clock
 * @returns the reports, and a warning for each part that could not be read
 */
export async function readReviewReports({ project, work }: ReviewReportReads, context: InboxContext): Promise<{ reports: ReviewReports; warnings: InboxWarning[] }> {
  const since = new Date(context.now().getTime() - PERIOD_MS), warnings: InboxWarning[] = [];
  const settle = <T>(name: string, made: Report<T>): T | null => {
    if (made.status === "ok") { warnings.push(...made.result.warnings); return made.result.report; }
    warnings.push(unread("report-unread", `The report on ${name} could not be made.`, made.refusal));
    return null;
  };
  const [movement, declined, waiting] = await Promise.all([countMovement(project, since, context), findDeclined(work, since, context), countWaiting(work, context)]);
  return { reports: { since: since.toISOString(), movement: settle("movement in the project inbox", movement),
    declinedByOthers: settle("entries that others declined", declined), waitingOnUnstarted: settle("entries that wait on unstarted design units", waiting) }, warnings };
}

async function countMovement({ list, rows, malformed }: ReviewReportReads["project"], since: Date, { store }: InboxContext): Promise<Report<ReviewReports["movement"]>> {
  if (!store.pastVersion) throw new Error("The store does not implement pastVersion");
  const past = await store.pastVersion({ reference: list.reference, savedBy: since });
  if (past.status === "refused") return { status: "refused", refusal: withProvenance(past.refusal) };
  if (past.result.state === "never-saved") return { status: "ok", result: { report: { arrived: 0, left: 0, comparedWith: null }, warnings: [] } };
  const [version, saved] = past.result.state === "saved" ? ["period-start" as const, past.result.version] : ["first" as const, past.result.first];
  const then = idsSaved(saved);
  if (then.status === "refused") return then;
  const now = idsOf([...rows, ...malformed]);
  return { status: "ok", result: { warnings: [], report: { arrived: [...now].filter(id => !then.result.has(id)).length,
    left: [...then.result].filter(id => !now.has(id)).length, comparedWith: { version, savedAt: saved.savedAt.toISOString() } } } };
}

function idsSaved({ content, savedAt }: SavedVersion): InboxOutcome<ReadonlySet<string>> {
  if (content === null) return { status: "ok", result: new Set() };
  const read = readEntryList(content, "project-inbox/inbox");
  return read.success ? { status: "ok", result: idsOf([...read.data.entries, ...read.data.malformed]) }
    : failure("record-malformed", `The project inbox as saved at ${savedAt.toISOString()} cannot be read: ${read.error}`,
      "Review without this report. It returns once a version that can be read is as old as the period.");
}

/** an entry with no readable ID cannot be compared, so it counts in neither number */
function idsOf(entries: readonly { readonly id?: string | undefined }[]): ReadonlySet<string> {
  return new Set(entries.flatMap(({ id }) => id ?? []));
}

async function findDeclined(work: OpenWorkReader, since: Date, { store, identity }: InboxContext): Promise<Report<ReviewReports["declinedByOthers"]>> {
  if (!store.pastRemovals) throw new Error("The store does not implement pastRemovals");
  const [open, found] = await Promise.all([work.openWork(), store.pastRemovals({ lists: "live", since })]);
  if (open.status === "refused") return open;
  if (found.status === "refused") return { status: "refused", refusal: withProvenance(found.refusal) };
  // an item whose metadata cannot be read is still open
  const uids = new Set([...open.result.items, ...open.result.unread].flatMap(item => "uid" in item ? [item.uid] : []));
  const inOpenList = ({ list: { kind, owner } }: RemovalRecord): boolean => kind === "project-inbox/inbox"
    || kind === "work-item/inbound" && owner.type !== "person" && owner.uid !== undefined && uids.has(owner.uid);
  const declined = found.result.removals.filter(({ removal }) => removal.kind === "declined" && removal.capturedBy === identity
    && removal.removedBy !== identity && inOpenList(removal));
  return { status: "ok", result: { report: declined.map(describeRemoval),
    warnings: found.result.unread.map(part => unread("removals-unread", "Some declined entries may be missing.", part)) } };
}

async function countWaiting(work: OpenWorkReader, context: InboxContext): Promise<Report<ReviewReports["waitingOnUnstarted"]>> {
  const open = await work.openWork();
  if (open.status === "refused") return open;
  const entries: { fields: Readonly<Record<string, string>> }[] = [];
  const warnings = open.result.unread.flatMap(item => item.family !== "work-item" ? []
    : [unread("open-work-unread", `Entries that wait on open item ${item.uid} are not counted.`, item.refusal)]);
  for (const item of open.result.items) {
    if (item.type !== "work-unit") continue;
    const waiting = await entriesWaitingOn(item, work, context);
    if (waiting.status === "ok") entries.push(...waiting.result);
    else warnings.push(unread("open-work-unread", `Entries that wait on design unit ${item.name} are not counted.`, waiting.refusal));
  }
  return { status: "ok", result: { report: inboundPendingFigures(entries, context.now()), warnings } };
}

/** the entries on a design unit's list while its own record says that nobody has started it. one its grammar refuses waits too. */
async function entriesWaitingOn(item: OpenWorkItem, work: OpenWorkReader, context: InboxContext): Promise<InboxOutcome<{ fields: Readonly<Record<string, string>> }[]>> {
  const read = await readOpenUnit(item, work);
  if (read.status === "unread") return failure("record-malformed", read.reason, read.remedy.text);
  if (!["provisional", "planned"].includes(deriveState(read.unit))) return { status: "ok", result: [] };
  const record = await work.record(item);
  if (record.status === "refused") return { status: "refused", refusal: withProvenance(record.refusal) };
  const list = await readPrimaryList(item.name, record.result, context);
  if (list.status === "refused") return list;
  const malformed: MalformedListEntry[] = [], rows = rowsInList(list.result, malformed);
  return rows.status === "refused" ? rows : { status: "ok", result: [...rows.result, ...malformed.map(setAsidePending)] };
}

function unread(code: string, lost: string, { condition, remedy }: Pick<InboxRefusal, "condition" | "remedy">): InboxWarning {
  return { code, reason: `${lost} ${condition} ${remedy.text}` };
}
