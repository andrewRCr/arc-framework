/** the review read as a person reads it: the entries to ask about, under the reason for their place in the order */
import type { ProjectReviewResult, ReviewEntry, ReviewGroup } from "../lib/inbox/project-review.js";
import type { EntryStatus } from "../lib/inbox/readiness.js";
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
export function projectReviewText({ entries, size }: Extract<ProjectReviewResult, { state: "read" }>): string {
  const due = entries.filter(entry => entry.due).length, early = entries.length - due;
  const sections = [
    [`Project inbox review: ${due === 0 ? "nothing is due" : `${due} due`}${early === 0 ? "" : `, ${early} not due yet`}.`,
      ...(early === 0 ? [] : wrap(`The list holds ${size.bytes} of the ${size.maxBytes} bytes it can. That is past half, so entries not due yet follow the due ones.`, ""))],
    ...HEADINGS.map(([group, heading, order]) => {
      const members = entries.filter(entry => entry.group === group);
      return members.length === 0 ? [] : [`${heading}: ${members.length}, ${order}`, ...members.flatMap(reviewedLines)];
    }),
  ];
  return `${sections.filter(lines => lines.length > 0).map(lines => lines.join("\n")).join("\n\n")}\n`;
}

function reviewedLines(entry: ReviewEntry): string[] {
  const { pastRemovals, status, fields } = entry, capturer = fields["Captured by"];
  return [...entryLines(entry, "  ", [STATUSES[status], ...(capturer === undefined ? [] : [`captured by ${capturer}`])]),
    ...pastRemovals.flatMap(removal => wrap(`Removed before: ${describeRemoval(removal)}`, "      "))];
}
