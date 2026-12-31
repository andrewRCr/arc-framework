/** the history of a direction document in text: under each version, what it changed, with the text before and after */
import type { DirectionDocument } from "../inbox/direction-name.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { isMachineId } from "../store/machine-id.js";
import type { ChangedItem, DirectionChange, DirectionHistoryResult, DirectionVersion, ItemPlace } from "./history-schema.js";
import { renderOrder } from "./render.js";

type Of<Kind extends DirectionChange["kind"]> = Extract<DirectionChange, { kind: Kind }>;
/** how much of a commit's ID is printed */
const COMMIT_DIGITS = 10;

/** lay out a history that was read, its versions in the order given. one without any version says what the order's other
 * displays say when nobody has written an order.
 * @param history - the history
 * @param document - whose order it is
 */
export function renderDirectionHistory({ versions }: Extract<DirectionHistoryResult, { state: "read" }>, document: DirectionDocument): string {
  return versions.length === 0 ? renderOrder({ kind: "absent" }, { document }) : versions.map(version => versionLines(version).join("\n")).join("\n\n");
}

function versionLines(version: DirectionVersion): string[] {
  const { date, author, commit } = version, head = `${localCalendarDate(new Date(date))} by ${makerOf(author)}, commit ${commit.slice(0, COMMIT_DIGITS)}`;
  if (version.kind === "unreadable") return [head, `  This version cannot be read as a direction document. ${version.reason}`];
  const past = version.pastUnreadable ? ["  The version before it cannot be read, so this is what changed since the last one that can be."] : [];
  return [head, ...past, ...version.changes.flatMap(change => changeLines(change).map((line, at) => `${at === 0 ? "  " : "    "}${line}`))];
}

/** name the person who made a version. a store records with them the machine that they worked on, which only the JSON shows. */
function makerOf(author: string): string {
  const at = author.lastIndexOf("@");
  return at > 0 && isMachineId(author.slice(at + 1)) ? author.slice(0, at) : author;
}

/** say what one change is in its first line, and below it the text that it is about */
function changeLines(change: DirectionChange): string[] {
  switch (change.kind) {
    case "added": return [`Added ${nameOf(change.item)} at ${placeOf(change.to)}`, ...quote(change.after)];
    case "removed": return [`Removed ${nameOf(change.item)} from ${placeOf(change.from)}`, ...change.removal === null ? [] : [`${change.removal.kind}: ${change.removal.reason}`], ...quote(change.before)];
    case "moved": return [`Moved ${nameOf(change.item)} from ${placeOf(change.from)} to ${placeOf(change.to)}`];
    case "title": return [`Renamed ${change.item.role} ${change.item.id}`, `was: ${change.before}`, `now: ${change.after}`];
    case "field": return fieldLines(change);
    case "text": return [`Changed the text of ${nameOf(change.item)}`, ...differing(change)];
    case "document": return ["Changed the document's own text", ...differing(change)];
  }
}

function nameOf({ role, id, title }: ChangedItem): string { return `${role} "${title}" (${id})`; }

/** say where an item stood: its number, its group, and the item before it there */
function placeOf({ number, group, outcome, follows }: ItemPlace): string {
  const under = group === "under-outcome" ? `under "${outcome?.title ?? ""}"` : group === "above-outcomes" ? "above every outcome" : group === "last-list" ? "in the last list" : "";
  if (follows !== null) return `${String(number)}, ${under === "" ? "" : `${under} `}after "${follows.title}"`;
  return `${String(number)}, first ${under === "" ? "among the outcomes" : under}`;
}

function fieldLines({ item, field, before, after }: Of<"field">): string[] {
  const act = before === null ? "Set" : after === null ? "Cleared" : "Changed";
  return [`${act} ${field} of ${nameOf(item)}`, ...before === null ? [] : [`was: ${before}`], ...after === null ? [] : [`now: ${after}`]];
}

function quote(text: string): string[] { return text.split(/\r?\n/u).map(line => `| ${line}`.trimEnd()); }

/** quote the lines of two texts between what they have in common at their start and at their end */
function differing({ before, after }: Pick<Of<"text"> | Of<"document">, "before" | "after">): string[] {
  const [old, next] = [before, after].map(text => text === "" ? [] : quote(text)) as [string[], string[]];
  let start = 0, end = 0;
  while (start < old.length && old[start] === next[start]) start += 1;
  while (end < Math.min(old.length, next.length) - start && old.at(-1 - end) === next.at(-1 - end)) end += 1;
  const side = (label: string, lines: string[]): string[] => lines.length === 0 ? [] : [label, ...lines];
  return [...side("was:", old.slice(start, old.length - end)), ...side("now:", next.slice(start, next.length - end))];
}
