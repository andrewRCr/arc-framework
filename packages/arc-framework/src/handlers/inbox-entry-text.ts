/** one project entry as a person reads it, on lines that keep to the width of a page */
import type { ProjectEntry } from "../lib/inbox/project-inbox.js";
import { describeWaitValues } from "../lib/inbox/readiness.js";
import { displayWidth } from "../lib/markdown/display-width.js";
import { describeSetApart } from "./inbox-text.js";

/** the columns every line keeps to, unless one word is longer */
export const WIDTH = 100;
/** what stands in for the kind of an entry that has none */
export const NO_KIND = "No kind";

/** lay out an entry with everything a person needs to decide about it: its labels, then its title and what it says of itself
 * @param entry - the entry as the view judges it
 * @param indent - what its first line starts with
 * @param marks - what the reader's own view says of it, put after its labels
 */
export function entryLines(entry: ProjectEntry, indent: string, marks: readonly string[] = []): string[] {
  const { id, version, fields, title, opening, wait } = entry, under = `${indent}    `;
  const labels = [fields.Kind ?? NO_KIND, ...(fields.Area === undefined ? [] : [fields.Area]), describeAge(entry), ...marks];
  return [...wrap(`[ ] ${id} ${version}  ${labels.join(", ")}`, indent, under), ...wrap(title, under), ...(opening === null ? [] : wrap(opening, under)),
    ...(wait === null ? [] : wrap(describeWait(entry, wait), under)),
    ...("setApart" in entry ? wrap(`Set apart: ${entry.setApart.map(describeSetApart).join("; ")}`, under) : [])];
}

function describeWait(entry: ProjectEntry, { line, values }: NonNullable<ProjectEntry["wait"]>): string {
  const found = values.length === 0 ? "nothing here is in backticks, so nothing can be checked" : describeWaitValues(values);
  return `${"status" in entry && entry.status === "ready" ? "Its wait looks over" : "Waits on"}: ${line} (${found})`;
}

/** say how many days old an entry is, or that nothing dates it */
export function describeAge({ ageDays }: ProjectEntry): string {
  return ageDays === null ? "no date" : `${ageDays} ${ageDays === 1 ? "day" : "days"}`;
}

/** break a line between words. a word longer than the line stays whole, so that it can be copied.
 * @param text - the words, with single spaces between them
 * @param indent - what the first line starts with
 * @param hanging - what each further line starts with
 */
export function wrap(text: string, indent: string, hanging = indent): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ")) {
    const longer = current === "" ? `${indent}${word}` : `${current} ${word}`;
    if (current === "" || displayWidth(longer) <= WIDTH) { current = longer; continue; }
    lines.push(current);
    current = `${hanging}${word}`;
  }
  return [...lines, current];
}
