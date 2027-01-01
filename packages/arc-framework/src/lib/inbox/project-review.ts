/** arc inbox project --review: the project entries to ask a person about, in the order to take them. it states facts only. */
import { z } from "zod";
import { PROJECTED_RECORD_MAX_BYTES } from "../store/limits.js";
import { RemedySchema } from "../store/refusal.js";
import { shareEntryReadings, type EntryReadings } from "./entry-readings.js";
import { findListingObstacle, namedMalformedEntry } from "./listing.js";
import { inspectMember } from "./offer.js";
import { PastRemovalSchema, searchRecentRemovals } from "./past-removals.js";
import { entryDate } from "./pending.js";
import { ApartEntrySchema, judgeProjectInbox, OpenEntrySchema, ProjectInboxResultSchema, type OpenEntry } from "./project-inbox.js";
import { readQueueState, type QueueState } from "./queue-storage.js";
import { readReviewReports, ReviewReportsSchema } from "./review-reports.js";
import { InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxRefusal, type InboxWarning } from "./types.js";

/** how many days past its date an entry comes before the reader's own, whoever captured it */
const LONG_OVERDUE_DAYS = 30;

/** an entry's place in a review: overdue by more than 30 days or without any date, due and captured by the reader, due and
 * captured by someone else or by nobody known, or not due yet. a review takes them in this order. */
export const ReviewGroupSchema = z.enum(["long-overdue", "own", "others", "not-due"]);
/** one such place */
export type ReviewGroup = z.infer<typeof ReviewGroupSchema>;
/** an entry to ask about, as the view judges it, with its recorded removals from either inbox since `removalsSince` */
export const ReviewEntrySchema = OpenEntrySchema.extend({ group: ReviewGroupSchema, pastRemovals: z.array(PastRemovalSchema) });
/** one such entry */
export type ReviewEntry = z.infer<typeof ReviewEntrySchema>;

const bytes = z.number().int().nonnegative();
/** the review read, or why it could not be made */
export const ProjectReviewResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("inbox-review"), state: z.literal("read"), list: z.literal("project"),
    /** every entry to ask about, in the order to take them. those not due yet are there only while the list is past half its cap. */
    entries: z.array(ReviewEntrySchema),
    removalsSince: z.iso.datetime(),
    /** the entries the view sets apart, due or not, each with why. no answer about one can be carried out until that is settled. */
    setApart: z.array(ApartEntrySchema),
    reports: ReviewReportsSchema,
    /** the list as stored, and the most that one list can hold */
    size: z.strictObject({ bytes, maxBytes: bytes }),
    /** the entries its grammar refuses, which nobody can be asked about until they are repaired */
    malformed: ProjectInboxResultSchema.options[0].shape.malformed,
    /** what could not be read, so that nothing here speaks for it */
    warnings: z.array(InboxWarningSchema).optional() }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("inbox-review"), state: z.literal("refused"), code: z.string(), reason: z.string(),
    remedy: RemedySchema, provenance: z.unknown().optional() }),
]);
/** the registered review result */
export type ProjectReviewResult = z.infer<typeof ProjectReviewResultSchema>;

/** read what a review of the project inbox asks about and reports. each record is read once, and no finished work or checkout.
 * @param input - the project's review period, two of which the search for past removals covers
 * @param context - store, identity, clock and worktree
 */
export async function readProjectReview({ reviewAfterDays }: { reviewAfterDays: number }, context: InboxContext): Promise<ProjectReviewResult> {
  const obstacle = findListingObstacle({ list: "project" }, context);
  if (obstacle !== null) return refuseReview(obstacle);
  const readings = shareEntryReadings(context);
  const [judged, queue, found] = await Promise.all([judgeProjectInbox({ reviewAfterDays }, readings), readQueueState(context), searchRecentRemovals({ reviewAfterDays }, context)]);
  if (judged.status === "refused") return refuseReview(judged.refusal);
  if (found.status === "refused") return refuseReview(found.refusal);
  const { list, entries, malformed } = judged.result, size = { bytes: Buffer.byteLength(list.saved?.content ?? ""), maxBytes: PROJECTED_RECORD_MAX_BYTES };
  const open = entries.flatMap(entry => "status" in entry && (entry.due || size.bytes * 2 > size.maxBytes) ? [entry] : []);
  const [asked, made] = await Promise.all([leaveOutOffered(open, queue, readings, context), readReviewReports({ project: judged.result, work: readings }, context)]);
  const warnings = [...judged.result.warnings, ...found.result.warnings, ...asked.warnings, ...made.warnings];
  return { schemaVersion: 1, mode: "inbox-review", state: "read", list: "project",
    entries: inReviewOrder(asked.entries, { reviewAfterDays, reader: context.identity })
      .map(entry => ({ ...entry, pastRemovals: found.result.removals.filter(({ id }) => id === entry.id) })),
    removalsSince: found.result.since.toISOString(), setApart: entries.flatMap(entry => "setApart" in entry ? [entry] : []), reports: made.reports, size,
    ...(malformed.length === 0 ? {} : { malformed: malformed.map(namedMalformedEntry) }), ...(warnings.length === 0 ? {} : { warnings }) };
}

/** render a review read that could not be made
 * @param refusal - what stopped it
 */
export function refuseReview(refusal: InboxRefusal): ProjectReviewResult {
  return { schemaVersion: 1, mode: "inbox-review", state: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy,
    ...(refusal.provenance === undefined ? {} : { provenance: refusal.provenance }) };
}

/** leave out each entry that the reader has chosen: one in their queue that an offer would not pass over. a queue that cannot
 * be read offers nothing, so every entry stays. */
async function leaveOutOffered(entries: readonly OpenEntry[], queue: InboxOutcome<QueueState>, readings: EntryReadings, context: InboxContext): Promise<{ entries: OpenEntry[]; warnings: InboxWarning[] }> {
  if (entries.length === 0) return { entries: [], warnings: [] };
  if (queue.status === "refused") return { entries: [...entries], warnings: [{ code: "queue-unread",
    reason: `Your Errand queue cannot be read, so an entry here may be one you have queued. ${queue.refusal.condition} ${queue.refusal.remedy.text}` }] };
  const { members, saved } = queue.result, asked: OpenEntry[] = [];
  for (const entry of entries) {
    const member = members.find(({ inbox, id }) => inbox === "project" && id === entry.id);
    if (member === undefined || (await inspectMember(member, saved, readings, context)).kind !== "ready") asked.push(entry);
  }
  return { entries: asked, warnings: [] };
}

/** put entries in the order of their groups, each oldest first, and in the list's own order where that is equal */
function inReviewOrder(entries: readonly OpenEntry[], person: { reviewAfterDays: number; reader: string }): (OpenEntry & { group: ReviewGroup })[] {
  // no date sorts before every date: nothing shows that anyone was ever asked, and time will never move the entry forward
  const dated = entries.map(entry => ({ ...entry, group: groupOf(entry, person) })), dateOf = ({ fields }: OpenEntry): string => entryDate(fields) ?? "";
  return ReviewGroupSchema.options.flatMap(group => dated.filter(entry => entry.group === group)
    .sort((one, other) => dateOf(one) < dateOf(other) ? -1 : dateOf(one) > dateOf(other) ? 1 : 0));
}

function groupOf({ due, ageDays, fields }: OpenEntry, { reviewAfterDays, reader }: { reviewAfterDays: number; reader: string }): ReviewGroup {
  if (!due) return "not-due";
  if (ageDays === null || ageDays - reviewAfterDays > LONG_OVERDUE_DAYS) return "long-overdue";
  return fields["Captured by"] === reader ? "own" : "others";
}
