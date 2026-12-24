/** the project inbox as a person reads it: what there is, what needs them, what is ready, and what cannot start */
import type { ProjectEntry, ProjectInboxFilter, ProjectInboxResult } from "../lib/inbox/project-inbox.js";
import { describeWaitValues, type EntryStatus } from "../lib/inbox/readiness.js";
import type { SetApartReason } from "../lib/inbox/set-apart.js";
import { displayWidth, padToDisplayWidth } from "../lib/markdown/display-width.js";
import { describeSetApart } from "./inbox-text.js";

/** the columns every line keeps to, unless one word is longer */
const WIDTH = 100;
/** ARC's own kinds, in the order the view gives them */
const KINDS = ["Fix", "Improve", "Find out", "Decide"];
const OTHER_KIND = "Other kind", NO_KIND = "No kind", NO_AREA = "No area", UNLISTED = "Not on the list";

type JudgedEntry = Extract<ProjectEntry, { status: EntryStatus }>;
type ApartEntry = Extract<ProjectEntry, { setApart: SetApartReason[] }>;
interface Group { readonly label: string; readonly entries: readonly ProjectEntry[] }

/** lay out the whole view
 * @param result - the listing, narrowed already
 * @param options - the project's list of areas, empty when it keeps none, and the labels the listing was narrowed by
 * @returns the text, empty when every entry is malformed, since those are named elsewhere
 */
export function projectInboxText({ entries, malformed }: Extract<ProjectInboxResult, { state: "listed" }>,
  { areas, area, kind }: ProjectInboxFilter & { areas: readonly string[] }): string {
  const filter = [...(kind === undefined ? [] : [`kind ${kind}`]), ...(area === undefined ? [] : [`area ${area}`])];
  if (entries.length === 0) {
    if (filter.length > 0) return `No entry in the project inbox has ${filter.join(" and ")}. Both labels are matched exactly, capitals included.\n`;
    return malformed === undefined ? "No inbox entries.\n" : "";
  }
  const judged = entries.filter((entry): entry is JudgedEntry => "status" in entry), apart = entries.filter((entry): entry is ApartEntry => "setApart" in entry);
  const withStatus = (status: EntryStatus): JudgedEntry[] => judged.filter(entry => entry.status === status);
  const decisions = withStatus("needs-decision"), due = judged.filter(entry => entry.due).sort(oldestFirst);
  const sections = [
    [...wrap(`Project inbox${filter.map(label => `, ${label}`).join("")}: ${summarize(judged, apart.length)}`, ""),
      ...(due.length === 0 ? [] : [`${due.length} due for review.`])],
    countLines(entries, areas),
    section(`Needs a decision: ${decisions.length}`, decisions.flatMap(entry => entryLines(entry, "  "))),
    section(`Due for review: ${due.length}, oldest first. Each is shown in full under its status.`, due.map(dueLine)),
    ...([["Ready", "ready"], ["Waiting", "waiting"], ["Needs a look", "needs-look"]] as const).map(([heading, status]) => groupedSection(heading, withStatus(status), areas)),
    section(`Set apart: ${apart.length}. None of these can start until its reason is settled.`, apart.flatMap(entry => entryLines(entry, "  "))),
  ];
  return `${sections.filter(lines => lines.length > 0).map(lines => lines.join("\n")).join("\n\n")}\n`;
}

function summarize(judged: readonly JudgedEntry[], apart: number): string {
  const count = (status: EntryStatus): number => judged.filter(entry => entry.status === status).length;
  const total = judged.length + apart, look = count("needs-look"), decide = count("needs-decision");
  const parts = [[count("ready"), "ready"], [count("waiting"), "waiting"], [look, look === 1 ? "needs a look" : "need a look"],
    [decide, decide === 1 ? "needs a decision" : "need a decision"], [apart, "set apart"]] as const;
  return `${total} ${total === 1 ? "entry" : "entries"}. ${parts.filter(([number]) => number > 0).map(([number, words]) => `${number} ${words}`).join(", ")}.`;
}

function section(heading: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : [heading, ...lines];
}

function groupedSection(heading: string, entries: readonly JudgedEntry[], areas: readonly string[]): string[] {
  return section(`${heading}: ${entries.length}`, groupEntries(entries, areas).flatMap(({ label, entries: members }) => [
    ...wrap(`${heading}, ${label}: ${members.length}`, "  "), ...members.flatMap(entry => entryLines(entry, "    "))]));
}

/** with a list of areas, one group for each. without one, one for each kind and each area that entries of that kind carry. */
function groupEntries(entries: readonly ProjectEntry[], areas: readonly string[]): Group[] {
  if (areas.length > 0) return groupByArea(entries, areas);
  return kindsIn(entries, ({ fields }) => fields.Kind ?? NO_KIND).flatMap(({ label, entries: members }) => groupByArea(members, areas)
    .map(group => ({ ...group, label: group.label === NO_AREA ? label : `${label}, ${group.label}` })));
}

/** the areas in the project's own order, or by name when it keeps no list, and then what has none on it */
function groupByArea(entries: readonly ProjectEntry[], areas: readonly string[]): Group[] {
  const carried = [...new Set(entries.flatMap(({ fields }) => fields.Area ?? []))];
  const known = areas.length > 0 ? areas : carried.sort((one, other) => one.localeCompare(other));
  const labelOf = ({ fields: { Area } }: ProjectEntry): string => Area === undefined ? NO_AREA : known.includes(Area) ? Area : UNLISTED;
  return groupsOf(entries, [...known, UNLISTED, NO_AREA], labelOf);
}

/** ARC's kinds first, then any other, then the entries without one */
function kindsIn(entries: readonly ProjectEntry[], labelOf: (entry: ProjectEntry) => string): Group[] {
  const others = [...new Set(entries.map(labelOf))].filter(label => !KINDS.includes(label) && label !== NO_KIND).sort((one, other) => one.localeCompare(other));
  return groupsOf(entries, [...KINDS, ...others, NO_KIND], labelOf);
}

function groupsOf(entries: readonly ProjectEntry[], labels: readonly string[], labelOf: (entry: ProjectEntry) => string): Group[] {
  return labels.map(label => ({ label, entries: entries.filter(entry => labelOf(entry) === label) })).filter(group => group.entries.length > 0);
}

/** a row for each area and a column for each kind, every cell with its count and the age of its oldest entry */
function countLines(entries: readonly ProjectEntry[], areas: readonly string[]): string[] {
  const columns = [...kindsIn(entries, columnOf), { label: "All", entries }], rows = [...groupByArea(entries, areas), { label: "All", entries }];
  const cells = rows.map(row => columns.map(column => countCell(row.entries.filter(entry => column.entries.includes(entry)))));
  const widths = columns.map(({ label }, index) => Math.max(...[label, ...cells.map(row => row[index] ?? "")].map(displayWidth)) + 2);
  // the counts always fit, so a long area gives way to them
  const space = WIDTH - 2 - widths.reduce((sum, width) => sum + width, 0), labels = rows.map(({ label }) => cut(label, space));
  const first = Math.max(...labels.map(displayWidth));
  const line = (label: string, values: readonly string[]): string => `  ${padToDisplayWidth(label, first)}${values.map((value, index) => value.padStart(widths[index] ?? 0)).join("")}`;
  return ["Entries by area and kind, with the age of the oldest in days", line("", columns.map(({ label }) => label)), ...labels.map((label, index) => line(label, cells[index] ?? []))];
}

function columnOf({ fields: { Kind } }: ProjectEntry): string { return Kind === undefined ? NO_KIND : KINDS.includes(Kind) ? Kind : OTHER_KIND; }

function countCell(entries: readonly ProjectEntry[]): string {
  if (entries.length === 0) return "-";
  const ages = entries.flatMap(({ ageDays }) => ageDays ?? []);
  return `${entries.length} (${ages.length === 0 ? "no date" : `${Math.max(...ages)}d`})`;
}

/** an entry with everything a person needs to choose it: its labels, then its title and what it says of itself */
function entryLines(entry: ProjectEntry, indent: string): string[] {
  const { id, version, fields, title, opening, wait } = entry, under = `${indent}    `;
  const labels = [fields.Kind ?? NO_KIND, ...(fields.Area === undefined ? [] : [fields.Area]), describeAge(entry), ...(entry.due && "status" in entry ? ["due for review"] : [])];
  return [...wrap(`[ ] ${id} ${version}  ${labels.join(", ")}`, indent, under), ...wrap(title, under), ...(opening === null ? [] : wrap(opening, under)),
    ...(wait === null ? [] : wrap(describeWait(entry, wait), under)),
    ...("setApart" in entry ? wrap(`Set apart: ${entry.setApart.map(describeSetApart).join("; ")}`, under) : [])];
}

function describeWait(entry: ProjectEntry, { line, values }: NonNullable<ProjectEntry["wait"]>): string {
  const found = values.length === 0 ? "nothing here is in backticks, so nothing can be checked" : describeWaitValues(values);
  return `${"status" in entry && entry.status === "ready" ? "Its wait looks over" : "Waits on"}: ${line} (${found})`;
}

function describeAge({ ageDays }: ProjectEntry): string {
  return ageDays === null ? "no date" : `${ageDays} ${ageDays === 1 ? "day" : "days"}`;
}

/** one line that finds the entry in the sections below it */
function dueLine(entry: ProjectEntry): string {
  return cut(`  [ ] ${entry.id}  ${describeAge(entry).padStart(9)}  ${entry.title}`, WIDTH);
}

function oldestFirst(one: ProjectEntry, other: ProjectEntry): number {
  // an entry that nothing dates is due at once
  return (other.ageDays ?? Number.MAX_SAFE_INTEGER) - (one.ageDays ?? Number.MAX_SAFE_INTEGER);
}

/** break a line between words. a word longer than the line stays whole, so that it can be copied. */
function wrap(text: string, indent: string, hanging = indent): string[] {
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

function cut(text: string, width: number): string {
  if (displayWidth(text) <= width) return text;
  const kept: string[] = [];
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    if (displayWidth(`${kept.join("")}${segment}`) >= width) break;
    kept.push(segment);
  }
  return `${kept.join("").trimEnd()}\u2026`;
}
