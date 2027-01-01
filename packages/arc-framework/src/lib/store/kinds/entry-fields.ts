/** Shared readers and canonical writers for managed Markdown entry fields. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { isSlugSafe } from "../../kernel/schema/slug.js";
import { ENTRY_ID_FIELD, entryContentEnd, managedFieldLine, maskComments, type ListEntry } from "../concurrency/entries.js";
export { drawId as drawEntryId } from "../concurrency/stamp.js";

/** the fields of every list whose entries stand in sections, including compatibility-only disposition. a line is read as
 * one of these unless its reader is given the fields that another list admits. */
export const SECTION_LIST_FIELDS = ["Id", "Created", "Remind", "Hold", "WU_Target", "Shapes", "Kind", "Area", "Waits on", "Captured by", "Reviewed", "Cites", "Disposition", "Inbox", "Rank"] as const;
/** the fields that only an outcome list admits, which are text in every other list */
const OUTCOME_LIST_FIELDS = ["Why here", "Work", "By", "Done when", "Order confirmed"] as const;
/** every field owned by the shared entry grammar */
export const ENTRY_FIELDS = [...SECTION_LIST_FIELDS, ...OUTCOME_LIST_FIELDS] as const;
/** A field owned by the shared entry grammar. */
export type EntryField = (typeof ENTRY_FIELDS)[number];
/** What each managed field's value must be, as refusals and entry templates state it. */
export const ENTRY_FIELD_GRAMMAR: Readonly<Record<EntryField, string>> = {
  Id: "eight lowercase hexadecimal digits, which arc route stamps on a new entry",
  Created: "a date as YYYY-MM-DD, which arc route stamps",
  Remind: "`true`, or leave the field out",
  Hold: "no value, because it is retired: leave the field out",
  WU_Target: "a design-unit slug, the slug followed by (planned) or (provisional), or TBD",
  Shapes: "one line naming the decision or section the entry shapes",
  Kind: "one line without backticks saying what sort of work it is: Fix, Improve, Find out or Decide",
  Area: "one line without backticks naming the part of the project it concerns",
  "Waits on": "one line naming what the entry waits for, with each name ARC can check in backticks",
  "Captured by": "one line without backticks: the ARC identity that captured the entry",
  Reviewed: "one line without backticks: the date a person last answered about the entry, as YYYY-MM-DD",
  Cites: "the cited entry's Id: eight lowercase hexadecimal digits",
  Disposition: "a non-empty value",
  Inbox: "personal or project",
  Rank: "a non-empty value",
  "Why here": "one paragraph saying why the item stands where it does",
  Work: "the names of design units, each in backticks, separated by commas",
  By: "a calendar date as YYYY-MM-DD, in backticks",
  "Done when": "one paragraph saying what shows that the outcome is reached",
  "Order confirmed": "a calendar date as YYYY-MM-DD, or unconfirmed, in backticks",
};
/** Personal captures retain these fields when moved into an Errand description. */
export const PERSONAL_FIELDS = ["Created", "Remind", "Hold", "WU_Target", "Shapes", "Kind", "Area", "Waits on", "Captured by", "Reviewed"] as const;
/** The capture gates' exact top-level target spellings; the managed field reads with or without a backticked value. */
export const TARGET_LINE = /^- (?:`WU_Target:\s*([^`]+)`|_WU_Target:_\s*(?:`([^`]+)`|([^`\s].*))|WU_Target:\s*(.+))/u;
const CalendarDateSchema = z.iso.date();
const TARGET_VALUE = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+\((?:planned|provisional)\))?\s*$/u;

/** Read the managed spelling from the first line outside comments that holds the field and its value alone.
 * @param raw - Raw entry block.
 * @param field - Literal field label.
 * @returns The backticked value, when present.
 */
export function managedFieldValue(raw: string, field: string): string | undefined {
  return managedFieldLine(field).exec(maskComments(raw))?.[1];
}
/** Read a field, admitting the capture grammar's legacy prose spellings. Several waits read as one, in line order.
 * @param raw - Entry body.
 * @param field - Field label.
 * @returns Its value if present.
 */
export function readEntryField(raw: string, field: string): string | undefined {
  if (field === "Shapes") return readShapes(raw);
  if (field === "Waits on") return readProseFields(raw, field).filter(wait => wait !== "").join("; ") || undefined;
  if (isOutcomeListField(field)) return outcomeListValue(field, fieldLines(raw, [field]).map(({ written }) => written));
  if (field === "WU_Target") {
    for (const line of raw.split("\n")) {
      const value = targetLineValue(line);
      if (value !== undefined) return value;
    }
  }
  return managedFieldValue(raw, field);
}

function targetLineValue(line: string): string | undefined {
  const match = TARGET_LINE.exec(line.trimEnd());
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? match?.[4])?.trim();
}

/** an indented line that goes on with the bullet above it, rather than starting a list, quote, heading or code block */
const WRAPPED_LINE = /^[ \t]+(?!(?:[-*+]|1[.)]|#{1,6})[ \t]|>|`{3}|~{3})\S/u;
/** the fields whose value is prose, which an editor or a formatter may wrap */
const PROSE_FIELD_LINE = /^- _(?:Shapes|Waits on|Routed from):_/u;

/** the line of a field that only an outcome list admits. whatever follows its label is its value, so that one which does not
 * fit can be refused, and it wraps as prose does. */
const OUTCOME_LIST_LINE = new RegExp(`^- _(${OUTCOME_LIST_FIELDS.join("|")}):_`, "u");

/** the line that names the list an entry last left */
const ROUTED_FROM_LINE = /^- _Routed from:_/u;

/** the label a line opens with, with or without its bullet, whatever follows it */
const FIELD_LABEL = /^(?:-[ \t]+)?_(.+?):_/u;

/** a wait with nothing on its line, nor on one it wraps onto */
const EMPTY_WAIT = /^- _Waits on:_\s*$/u;

/** Find a wait line that says nothing, which its reader takes for no wait at all.
 * @param raw - Entry body.
 * @returns Whether the entry has one, above or below any other wait.
 */
export function hasEmptyWait(raw: string): boolean {
  const lines = maskComments(raw).split("\n");
  return lines.some((line, index) => EMPTY_WAIT.test(line) && EMPTY_WAIT.test(fieldItem(lines, index).text));
}

/** one field as an entry's text holds it: where its lines start and end, and what follows its label there, on one line and
 * empty when nothing does */
export interface FieldLines { readonly field: string; readonly written: string; readonly start: number; readonly end: number }

/** find every field of a text, each with the lines it wraps onto
 * @param visible - the text, its comments out of the way
 * @param admitted - the fields that its list admits
 * @returns each field line in the text's order, a field that several lines hold once for each
 */
export function fieldLines(visible: string, admitted: readonly string[]): FieldLines[] {
  const lines = visible.split("\n"), found: FieldLines[] = [];
  let start = 0;
  for (let index = 0; index < lines.length;) {
    const { text, lineCount } = fieldItem(lines, index, admitted), field = fieldOnLine(text, admitted);
    const end = start + lines.slice(index, index + lineCount).join("\n").length;
    if (field !== undefined) found.push({ field, written: text.replace(FIELD_LABEL, "").trim(), start, end });
    start = end + 1;
    index += lineCount;
  }
  return found;
}

/** the value of a field that only an outcome list admits. several `Work` lines read as one, as several waits do; of any
 * other field the first line that says something counts. a date without its backticks is no value. */
function outcomeListValue(field: string, written: readonly string[]): string | undefined {
  const values = written.filter(value => value !== "");
  if (field === "Work") return values.join(", ") || undefined;
  return field === "By" || field === "Order confirmed" ? /^`([^`]*)`$/u.exec(values[0] ?? "")?.[1] : values[0];
}

/** read the design units that a `Work` value names
 * @param value - the field's value, each name in backticks
 * @returns the names in order, or undefined when the value is anything else than names separated by commas
 */
export function readWorkNames(value: string): string[] | undefined {
  const names = value.split(",").map(name => /^`(.*)`$/u.exec(name.trim())?.[1]);
  return names.every(name => name !== undefined && isSlugSafe(name)) ? names : undefined;
}

/** join a prose field with the lines it wraps onto, and any other field with a value alone on the next line */
function fieldItem(lines: readonly string[], index: number, admitted: readonly string[] = SECTION_LIST_FIELDS): { text: string; lineCount: number } {
  const first = lines[index] ?? "", wraps = PROSE_FIELD_LINE.test(first) || admitted.includes(OUTCOME_LIST_LINE.exec(first)?.[1] ?? "");
  if (!wraps) return backtickedItem(first, lines[index + 1]);
  const rest = lines.slice(index + 1);
  const end = rest.findIndex(line => !WRAPPED_LINE.test(line));
  const wrapped = end < 0 ? rest : rest.slice(0, end);
  return { text: [first.trimEnd(), ...wrapped.map(line => line.trim())].join(" "), lineCount: wrapped.length + 1 };
}

function backtickedItem(first: string, next: string | undefined): { text: string; lineCount: number } {
  const label = FIELD_LABEL.exec(first)?.[1], both = `${first}\n${next}`;
  // a value that itself runs onto the next line is refused, so it is never taken for one that starts there
  const match = label === undefined || next === undefined ? null : managedFieldLine(label, "[^`\\r\\n]*").exec(both);
  return match?.index === 0 && match[0].includes("\n") ? { text: both, lineCount: 2 } : { text: first, lineCount: 1 };
}

function readProseField(raw: string, field: "Shapes" | "Routed from"): string | undefined { return readProseFields(raw, field)[0]; }

/** read a prose field from every line that starts it, since an entry edited by hand can hold several */
function readProseFields(raw: string, field: "Shapes" | "Waits on" | "Routed from"): string[] {
  const lines = raw.split("\n"), label = `- _${field}:_`;
  return lines.flatMap((line, index) => line.startsWith(label) ? [fieldItem(lines, index).text.slice(label.length).trim()] : []);
}

/** read the list and section an entry last left, whole when it wraps
 * @param raw - entry body
 * @returns the routing prose, if present
 */
export function readRoutedFrom(raw: string): string | undefined { return readProseField(maskComments(raw), "Routed from"); }

function readShapes(raw: string): string | undefined {
  const value = readProseField(raw, "Shapes");
  if (!value || /^`+$/u.test(value)) return undefined;
  const fence = /^`+/u.exec(value)?.[0];
  if (fence === undefined || !value.endsWith(fence)) return value;
  const body = value.slice(fence.length, -fence.length);
  if (body.includes(fence)) return value;
  if (fence.length === 1) return body;
  return body.startsWith(" ") && body.endsWith(" ") ? body.slice(1, -1) : value;
}
/** Return the slug named by a top-level target line, excluding TBD and prose.
 * @param line - One unindented capture line.
 * @returns A valid target slug or undefined.
 */
export function targetNamedByLine(line: string): string | undefined {
  return TARGET_VALUE.exec(targetLineValue(line) ?? "")?.[1];
}

/** one target that an entry gives: the design unit's name, and the text that gives it, on one line */
export interface NamedTarget { readonly name: string; readonly line: string }
/** find every target in a text: each capture spelling on its own line, and each managed field, whose value may stand on
 * the next line. an older entry can give several.
 * @param visible - an entry or a whole list, its comments out of the way
 * @returns each target in the text's order. a line without a bullet is among them when the field's reader takes it.
 */
export function readNamedTargets(visible: string): NamedTarget[] {
  const found = new Map<number, { value: string; text: string }>();
  let start = 0;
  for (const text of visible.split("\n")) {
    const value = targetLineValue(text);
    if (value !== undefined) found.set(start, { value, text });
    start += text.length + 1;
  }
  for (const { index, 0: text, 1: value = "" } of visible.matchAll(new RegExp(managedFieldLine("WU_Target"), "gu"))) {
    if (!found.has(index)) found.set(index, { value, text });
  }
  return [...found].sort(([one], [other]) => one - other).flatMap(([, { value, text }]) => {
    const name = TARGET_VALUE.exec(value)?.[1];
    return name === undefined ? [] : [{ name, line: text.trimEnd().replace(/\s*[\r\n]\s*/gu, " ") }];
  });
}
/** Extract an inbox heading's human title, with its optional checkbox.
 * @param line - Entry heading.
 * @returns Its bold title or null.
 */
export function matchInboxEntryTitle(line: string): string | null {
  return /^###\s+(?:`?\[[ xX]\]`?\s+)?\*\*(.+?)\*\*/u.exec(line)?.[1]?.trim() ?? null;
}
/** Read the full italic removal trigger, ending at its closing delimiter.
 * @param raw - Field-header entry.
 * @returns Trigger text, including a terminal period if present.
 */
export function readRemovalTrigger(raw: string): string | undefined {
  const legacy = /(?<![^\n])\s*[_*]Remove when:[_*]\s*([^\n]+)/u.exec(raw)?.[1];
  if (legacy !== undefined) return legacy.trim();
  return /(?<![^\n])\s*([_*])Remove when:\s*([\s\S]*?)\1(?=\s*(?:\n|$))/u.exec(raw)?.[2]?.trim();
}
/** Format the required trigger in the canonical underscore spelling.
 * @param trigger - Removal condition.
 * @returns An italic trigger line.
 */
export function writeRemovalTrigger(trigger: string): string { return `_Remove when: ${trigger.replace(/\.$/u, "")}._`; }
/** Write supplied fields in a leading group, retaining all other prose and fields.
 * @param raw - Heading entry bytes, excluding surrounding document comments.
 * @param fields - Fields to replace or remove (undefined).
 * @returns Entry with canonical managed bullets before its prose.
 */
export function writeEntryFields(raw: string, changes: Readonly<Record<string, string | undefined>>): string {
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const initial = entryFieldHeader(raw);
  const fields = { ...writtenFields(maskComments(raw)), ...changes };
  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined && !validEntryFieldValue(field, value)) throw new Error(invalidEntryFieldValue(field, value));
  }
  // an empty wait has no value to write, so its line stays with the text until the wait itself changes
  const isWritten = (text: string): boolean => fieldOnLine(text) !== undefined && (Object.hasOwn(changes, "Waits on") || !EMPTY_WAIT.test(text));
  const kept = attachTrailingEntryComments(initial.header, withoutFields(initial.body, isWritten), newline);
  const body = kept.body.split("\n");
  while (body[0]?.trim() === "") body.shift();
  const bodyText = body.join("\n");
  const openComment = bodyText.lastIndexOf("<!--") > bodyText.lastIndexOf("-->");
  while (!openComment && body.at(-1)?.trim() === "") body.pop();
  const disposition = fields.Disposition === undefined ? [] : [`- _Disposition:_ \`${fields.Disposition}\``];
  const managed = Object.entries(fields).filter(([field, value]) => field !== "Disposition" && value !== undefined)
    .sort(([a], [b]) => Number(a === "Id") - Number(b === "Id"))
    .map(([field, value]) => fieldBullet(field, value));
  // Markdown wants a blank line between a heading and a list, and between two lists
  const groups = [disposition, managed].filter((group) => group.length > 0).flatMap((group) => ["", ...group]);
  return [kept.header, ...groups].join(newline) + (body.length ? `${newline}${newline}${body.join("\n")}` : "");
}

function fieldBullet(field: string, value: string | undefined): string {
  if (["Waits on", "Why here", "Work", "Done when"].includes(field)) return `- _${field}:_ ${value}`;
  if (field !== "Shapes" || value === undefined || !value.includes("`")) return `- _${field}:_ \`${value}\``;
  const longest = Math.max(...[...value.matchAll(/`+/gu)].map(match => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `- _${field}:_ ${fence} ${value} ${fence}`;
}

function attachTrailingEntryComments(header: string, body: string, newline: string): { header: string; body: string } {
  const commentAt = entryContentEnd(body);
  if (commentAt === body.length) return { header, body };
  return { header: `${header}${newline}${body.slice(commentAt).trimEnd()}`, body: body.slice(0, commentAt) };
}

/** split an entry at the end of its heading, with any comment that runs on from the heading kept in the header, which
 * goes without its line end */
function entryFieldHeader(raw: string): { header: string; body: string } {
  const firstBreak = raw.indexOf("\n"), bodyAt = firstBreak < 0 ? raw.length : firstBreak + 1;
  const heading = raw.slice(0, firstBreak < 0 ? raw.length : firstBreak).replace(/\r$/u, "");
  const comments = [...raw.matchAll(/<!--[\s\S]*?(?:-->|$)/gu)];
  const spanning = comments.find(comment => comment.index < heading.length
    && (comment.index + comment[0].length > heading.length || !comment[0].endsWith("-->")));
  if (spanning === undefined) return { header: heading, body: raw.slice(bodyAt) };
  let end = bodyAt;
  for (const comment of comments) {
    if (comment.index >= end) break;
    if (!comment[0].endsWith("-->")) return { header: heading.slice(0, spanning.index), body: raw.slice(spanning.index) };
    const nextBreak = raw.indexOf("\n", comment.index + comment[0].length);
    end = nextBreak < 0 ? raw.length : nextBreak + 1;
  }
  return { header: raw.slice(0, end).replace(/\r?\n$/u, ""), body: raw.slice(end) };
}

/** Change only the fields named, leaving every other line of the entry as it is written.
 * @param raw - Entry with a managed identity.
 * @param changes - Values to write, each over the field's first line or else before the identity, or undefined to drop one.
 * @param admitted - the fields that an outcome list admits on its items, when the entry is one of them
 * @returns The entry with those fields' lines changed.
 */
export function changeEntryFields(raw: string, changes: Readonly<Record<string, string | undefined>>, admitted?: readonly string[]): string {
  const missing = new Map<string, string>();
  for (const [field, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (!validEntryFieldValue(field, value)) throw new Error(invalidEntryFieldValue(field, value));
    missing.set(field, fieldBullet(field, value));
  }
  const changed = (text: string): string | undefined => {
    const field = fieldOnLine(text, admitted);
    return field !== undefined && Object.hasOwn(changes, field) ? field : undefined;
  };
  const { body } = entryFieldHeader(raw);
  const fields = withoutFields(body, text => changed(text) !== undefined, text => {
    const field = changed(text) ?? "", line = missing.get(field);
    missing.delete(field);
    return line;
  }, admitted);
  // dropping the last line leaves the line end before it, which is no part of an entry
  const rewritten = `${raw.slice(0, raw.length - body.length)}${fields}`.replace(/[\r\n]+$/u, "");
  if (missing.size === 0) return rewritten;
  const identity = ENTRY_ID_FIELD.exec(maskComments(rewritten));
  if (identity === null) throw new Error("A field is added only to an entry with an identity");
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  return rewritten.slice(0, identity.index) + [...missing.values()].map(line => line + newline).join("") + rewritten.slice(identity.index);
}

/** Split an entry into its heading with its fields, and its text.
 * @param raw - Heading entry bytes.
 * @param admitted - the fields that an outcome list admits on its items, when the entry is one of them, where no line names
 *   a list it left
 * @returns The heading, every field and the list it came from, each line as it is written, and everything else without the
 *   blank lines around it. A field written further down counts as one of the fields.
 */
export function splitEntryText(raw: string, admitted?: readonly string[]): { head: string; text: string } {
  const { body } = entryFieldHeader(raw), lines = body.split("\n"), visible = maskComments(body).split("\n");
  const head: string[] = [], text: string[] = [];
  let between: string[] = [];
  for (let index = 0; index < lines.length;) {
    const { text: line, lineCount } = fieldItem(visible, index, admitted), source = lines.slice(index, index + lineCount);
    index += lineCount;
    // blank lines and comments belong to the fields only while another field follows them
    if (fieldOnLine(line, admitted) !== undefined || (admitted === undefined && ROUTED_FROM_LINE.test(line))) { head.push(...between, ...source); between = []; }
    else if (text.length === 0 && isBlank(line)) between.push(...source);
    else { text.push(...between, ...source); between = []; }
  }
  const rest = [...text, ...between].join("\n").replace(/^(?:[ \t]*\r?\n)+/u, "");
  return { head: `${raw.slice(0, raw.length - body.length)}${head.join("\n")}`.replace(/[\r\n]+$/u, ""), text: rest.trim() === "" ? "" : rest };
}

/** Put an entry's heading and fields together with a text, set apart by one blank line.
 * @param head - The heading and fields, from `splitEntryText`.
 * @param text - The text, or an empty string for none.
 * @returns The entry's bytes, with the head's line ends.
 */
export function joinEntryText(head: string, text: string): string {
  const newline = head.includes("\r\n") ? "\r\n" : "\n";
  return text === "" ? head : `${head}${newline}${newline}${text}`;
}

/** remove each field the predicate picks with the lines it wraps onto, leaving its comments in place, and write the line
 * that takes its place, if any, there */
function withoutFields(raw: string, omit: (text: string) => boolean, instead: (text: string) => string | undefined = () => undefined, admitted?: readonly string[]): string {
  const lines = raw.split("\n"), visible = maskComments(raw).split("\n");
  const kept: string[] = [];
  let removed = false;
  for (let index = 0; index < lines.length;) {
    const { text, lineCount } = fieldItem(visible, index, admitted);
    const source = lines.slice(index, index + lineCount);
    index += lineCount;
    if (omit(text)) {
      const stays = [lineOver(source, instead(text)), commentsIn(source.join("\n"))].filter(line => line !== undefined);
      if (stays.length === 0) removed = true;
      kept.push(...stays);
      continue;
    }
    // a line removed from between two blank lines would leave them doubled
    if (!(removed && isBlank(source[0]) && isBlank(kept.at(-1)))) kept.push(...source);
    removed = false;
  }
  return kept.join("\n");
}

function lineOver(source: readonly string[], line: string | undefined): string | undefined {
  return line !== undefined && source.at(-1)?.endsWith("\r") ? `${line}\r` : line;
}

/** find a comment that a text opens and never closes, which hides everything after it in its list
 * @param text - an entry's text, one value of it, or a whole list
 * @returns where the comment starts, or null when every comment is closed
 */
export function openCommentAt(text: string): number | null {
  const last = [...text.matchAll(/<!--[\s\S]*?(-->|$)/gu)].at(-1);
  return last === undefined || last[1] === "-->" ? null : last.index;
}

/** take the comments out of a text
 * @param text - one or more lines, of which a comment may run on past the end
 * @returns the comments on one line, with the text's own line end when it is a CRLF one, or undefined for none
 */
export function commentsIn(text: string): string | undefined {
  const comments = text.match(/<!--[\s\S]*?(?:-->|$)/gu)?.join(" ");
  return comments !== undefined && text.endsWith("\r") && !comments.endsWith("\r") ? `${comments}\r` : comments;
}

function isBlank(line: string | undefined): boolean { return line !== undefined && line.trim() === ""; }

function fieldOnLine(line: string, admitted: readonly string[] = SECTION_LIST_FIELDS): string | undefined {
  if (TARGET_LINE.test(line)) return admitted.includes("WU_Target") ? "WU_Target" : undefined;
  const field = FIELD_LABEL.exec(line)?.[1];
  if (field === undefined || !admitted.includes(field)) return undefined;
  if (isOutcomeListField(field)) return OUTCOME_LIST_LINE.test(line) ? field : undefined;
  return EMPTY_WAIT.test(line) || readEntryField(line, field) !== undefined ? field : undefined;
}

function isOutcomeListField(field: string): boolean { return (OUTCOME_LIST_FIELDS as readonly string[]).includes(field); }

/** every field on a line of its own, in line order, at the value its reader gives the entry */
function writtenFields(visible: string): Record<string, string | undefined> {
  const fields: Record<string, string | undefined> = {};
  const lines = visible.split("\n").slice(1);
  for (const index of lines.keys()) {
    const { text } = fieldItem(lines, index);
    const field = fieldOnLine(text);
    if (field !== undefined && fields[field] === undefined) fields[field] = readEntryField(visible, field) ?? readEntryField(text, field);
  }
  return fields;
}
/** Replace or remove the routing prose by label; only a move writes an origin.
 * @param raw - Entry with a managed identity.
 * @param origin - List and section left, or undefined to drop the line.
 * @returns Entry with its origin directly after the identity.
 */
export function writeRoutedFrom(raw: string, origin?: string): string {
  const rewritten = withoutFields(raw, (text) => ROUTED_FROM_LINE.test(text));
  if (origin === undefined) return rewritten;
  const identity = /(?<![^\n])- _Id:_[^\n]*(?:\n|$)/u.exec(maskComments(rewritten));
  if (identity === null) throw new Error("A routed entry must have an identity");
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const position = identity.index + identity[0].length;
  const originLine = `- _Routed from:_ ${origin}`;
  return identity[0].endsWith("\n")
    ? `${rewritten.slice(0, position)}${originLine}${newline}${rewritten.slice(position)}`
    : `${rewritten}${newline}${originLine}`;
}
/** digest exactly the identity-bearing section and bytes compared by entry merge. an item of an outcome list is its own text
 * wherever it stands, so its digest leaves the section out.
 * @param entry - Losslessly split entry.
 * @returns Version one, truncated SHA-256 digest.
 */
export function entryVersion(entry: Pick<ListEntry, "section" | "bytes" | "item">): string {
  return `v1:${createHash("sha256").update(entry.item === undefined ? entry.section : "").update("\0").update(entry.bytes).digest("hex").slice(0, 16)}`;
}

/** State a malformed field value with the grammar its field takes.
 * @param field - Field label.
 * @param value - Decoded value the grammar refuses.
 * @returns The refusal's condition.
 */
export function invalidEntryFieldValue(field: string, value: string): string {
  const grammar = (ENTRY_FIELD_GRAMMAR as Readonly<Record<string, string>>)[field];
  return `Invalid ${field} entry value: ${value}${grammar === undefined ? "" : ` — ${field} takes ${grammar}.`}`;
}
/** Validate the value shape owned by one managed field.
 * @param field - Field label.
 * @param value - Decoded value.
 * @returns Whether the shared grammar admits it.
 */
export function validEntryFieldValue(field: string, value: string): boolean {
  if (["Shapes", "Waits on", "Why here", "Done when"].includes(field)) return !/[\r\n]/u.test(value) && value.trim().length > 0;
  if (["Kind", "Area", "Captured by", "Reviewed"].includes(field)) return !/[`\r\n]/u.test(value) && value.trim().length > 0;
  if (["Id", "Cites"].includes(field)) return /^[0-9a-f]{8}$/u.test(value);
  if (field === "Created") return /^\d{4}-\d{2}-\d{2}$/u.test(value);
  if (["Hold", "Remind"].includes(field)) return value === "true";
  if (field === "WU_Target") return value === "TBD" || TARGET_VALUE.test(value);
  if (field === "Work") return readWorkNames(value) !== undefined;
  if (field === "By") return CalendarDateSchema.safeParse(value).success;
  if (field === "Order confirmed") return value === "unconfirmed" || CalendarDateSchema.safeParse(value).success;
  if (field === "Inbox") return value === "personal" || value === "project";
  return value.trim().length > 0;
}
