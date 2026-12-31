/** the review read as a person reads it: the entries to ask about, under the reason for their place in the order, and what it reports beside them */
import type { ProjectReviewResult, ReviewEntry, ReviewGroup } from "../lib/inbox/project-review.js";
import type { EntryStatus } from "../lib/inbox/readiness.js";
import type { ReviewReports } from "../lib/inbox/review-reports.js";
import { localCalendarDate } from "../lib/local-calendar-date.js";
import { entryLines, wrap } from "./inbox-entry-text.js";
import { describeRemoval } from "./inbox-text.js";

const HEADINGS: readonly (readonly [ReviewGroup, string, string])[] = [
  ["long-overdue", "More than 30 days overdue, or without a date", "oldest first"], ["own", "Due, and captured by you", "oldest first"],
  ["others", "Due, and not captured by you", "oldest first"], ["not-due", "Not due yet", "closest to their review first"]];
const STATUSES: Readonly<Record<EntryStatus, string>> = { ready: "ready", waiting: "waiting", "needs-decision": "needs a decision", "needs-look": "needs a look" };

/** lay out the whole review
 * @param result - the read
 * @returns the text, which says so when nothing is due
 */
export function projectReviewText({ entries, size, setApart, reports }: Extract<ProjectReviewResult, { state: "read" }>): string {
  const due = entries.filter(entry => entry.due).length, early = entries.length - due;
  const sections = [
    [`Project inbox review: ${due === 0 ? "nothing is due" : `${due} due`}${early === 0 ? "" : `, ${early} not due yet`}.`,
      ...(early === 0 ? [] : wrap(`The list holds ${size.bytes} of the ${size.maxBytes} bytes it can. That is past half, so entries not due yet follow the due ones.`, ""))],
    ...HEADINGS.map(([group, heading, order]) => {
      const members = entries.filter(entry => entry.group === group);
      return members.length === 0 ? [] : [`${heading}: ${members.length}, ${order}`, ...members.flatMap(reviewedLines)];
    }),
    ...reportSections(reports),
    setApart.length === 0 ? ["Set apart: none"] : [...wrap(`Set apart: ${setApart.length}. No answer about one can be carried out until its reason is settled.`, ""), ...setApart.flatMap(entry => entryLines(entry, "  "))],
  ];
  return `${sections.filter(lines => lines.length > 0).map(lines => lines.join("\n")).join("\n\n")}\n`;
}

function reviewedLines(entry: ReviewEntry): string[] {
  const { pastRemovals, status, fields } = entry, capturer = fields["Captured by"];
  return [...entryLines(entry, "  ", [STATUSES[status], ...(capturer === undefined ? [] : [`captured by ${capturer}`])]),
    ...pastRemovals.flatMap(removal => wrap(`Removed before: ${describeRemoval(removal)}`, "      "))];
}

/** the reports, each with a line of its own even when it counts nothing. a warning says why one is not known. */
function reportSections({ since, movement, declinedByOthers, waitingOnUnstarted }: ReviewReports): string[][] {
  const from = dayOf(since);
  return [
    wrap(`Movement: ${movement === null ? "not known" : describeMovement(movement)}`, ""),
    declinedByOthers === null ? ["Declined by others: not known"] : [`Entries you captured that others declined since ${from}: ${declinedByOthers.length === 0 ? "none" : declinedByOthers.length}`,
      ...declinedByOthers.flatMap(removal => [...wrap(`${removal.id} ${removal.title}`, "  ", "    "), ...wrap(describeRemoval(removal), "    ")])],
    [`Entries on design units that nobody has started: ${waitingOnUnstarted === null ? "not known" : describeWaiting(waitingOnUnstarted)}`],
  ];
}

function describeMovement({ arrived, left, comparedWith }: NonNullable<ReviewReports["movement"]>): string {
  if (comparedWith === null) return "none, because the project inbox was never saved";
  const day = dayOf(comparedWith.savedAt);
  return `${arrived} arrived and ${left} left, compared with the list ${comparedWith.version === "first" ? `as first saved on ${day}, since it is not 30 days old` : `of 30 days ago, saved on ${day}`}`;
}

function describeWaiting({ count, oldestAgeDays }: NonNullable<ReviewReports["waitingOnUnstarted"]>): string {
  return count === 0 ? "none" : `${count}, the oldest ${oldestAgeDays === null ? "without a date" : `${oldestAgeDays} ${oldestAgeDays === 1 ? "day" : "days"} old`}`;
}

function dayOf(instant: string): string { return localCalendarDate(new Date(instant)); }
