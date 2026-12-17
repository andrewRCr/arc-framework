/** Shared readers and canonical writers for managed Markdown entry fields. */
import { createHash } from "node:crypto";
import {
  backtickedFieldValue, entryContentEnd, entryFieldSpans, fieldSpanValue, htmlComments, maskOpaque, targetLineValue,
  type EntryFieldSpan, type EntryListConfig, type HtmlComment,
} from "../concurrency/entries.js";
import { insertOutsideComment } from "../concurrency/stamp.js";
export { drawId as drawEntryId } from "../concurrency/stamp.js";

/** Fields owned by the shared entry grammar, including compatibility-only disposition. */
export const ENTRY_FIELDS = ["Id", "Created", "Remind", "Hold", "WU_Target", "Shapes", "Cites", "Disposition", "Inbox", "Rank"] as const;
/** A field owned by the shared entry grammar. */
export type EntryField = (typeof ENTRY_FIELDS)[number];
/** What each managed field's value must be, as refusals and entry templates state it. */
export const ENTRY_FIELD_GRAMMAR: Readonly<Record<EntryField, string>> = {
  Id: "eight lowercase hexadecimal digits, which arc route stamps on a new entry",
  Created: "a date as YYYY-MM-DD, which arc route stamps",
  Remind: "`true`, or leave the field out",
  Hold: "`true`, or leave the field out",
  WU_Target: "a design-unit slug, the slug followed by (planned) or (provisional), or TBD",
  Shapes: "one line naming the decision or section the entry shapes",
  Cites: "the cited entry's Id: eight lowercase hexadecimal digits",
  Disposition: "a non-empty value",
  Inbox: "personal or project",
  Rank: "a non-empty value",
};
/** Personal captures retain these fields when moved into an Errand description. */
export const PERSONAL_FIELDS = ["Created", "Remind", "Hold", "WU_Target", "Shapes"] as const;
const TARGET_VALUE = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+\((?:planned|provisional)\))?\s*$/u;

/** read the managed spelling: a field whose backticked value is all it holds
 * @param raw - heading entry text
 * @param field - literal field label
 * @returns the backticked value, when present
 */
export function managedFieldValue(raw: string, field: string): string | undefined {
  for (const span of entryFieldSpans(raw)) {
    const value = span.field === field ? backtickedFieldValue(span) : undefined;
    if (value !== undefined) return value;
  }
  return undefined;
}
/** read a field, admitting the capture grammar's legacy spellings
 * @param raw - entry text
 * @param field - field label
 * @param shape - the entry's list shape
 * @returns its value if present
 */
export function readEntryField(raw: string, field: string, shape: EntryListConfig["shape"] = "heading"): string | undefined {
  return fieldValue(entryFieldSpans(raw, shape), field);
}
/** read the first value a field holds among an entry's fields
 * @param spans - the entry's fields, in order
 * @param field - field label
 * @returns its value if present
 */
export function fieldValue(spans: readonly EntryFieldSpan[], field: string): string | undefined {
  for (const span of spans) {
    const value = span.field === field ? fieldSpanValue(span) : undefined;
    if (value !== undefined) return value;
  }
  return undefined;
}
/** Return the slug named by a top-level target line, excluding TBD and prose.
 * @param line - One unindented capture line.
 * @returns A valid target slug or undefined.
 */
export function targetNamedByLine(line: string): string | undefined {
  return TARGET_VALUE.exec(targetLineValue(line) ?? "")?.[1];
}
/** name every slug an entry's target fields name, as the store reads each field
 * @param raw - heading entry text
 * @returns the named slugs in document order, excluding TBD and prose
 */
export function targetsNamedByEntry(raw: string): string[] {
  return entryFieldSpans(raw).flatMap((span) => {
    const slug = targetNamedByField(span);
    return slug === undefined ? [] : [slug];
  });
}
/** name the slug one target field names, as the store reads the field
 * @param span - one of an entry's fields
 * @returns the slug, or undefined for another field, TBD or prose
 */
export function targetNamedByField(span: EntryFieldSpan): string | undefined {
  return span.field === "WU_Target" ? TARGET_VALUE.exec(fieldSpanValue(span) ?? "")?.[1] : undefined;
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
  const legacy = /^\s*[_*]Remove when:[_*]\s*(.+)$/mu.exec(raw)?.[1];
  if (legacy !== undefined) return legacy.trim();
  return /^\s*([_*])Remove when:\s*([\s\S]*?)\1(?=\s*(?:\r?\n|$))/mu.exec(raw)?.[2]?.trim();
}
/** Format the required trigger in the canonical underscore spelling.
 * @param trigger - Removal condition.
 * @returns An italic trigger line.
 */
export function writeRemovalTrigger(trigger: string): string { return `_Remove when: ${trigger.replace(/\.$/u, "")}._`; }
/** write the given fields and leave every other byte where it is.
 * a written field replaces its whole span and a cleared one leaves with all its lines. a field the entry does not hold
 * yet joins the managed fields that open its body, before an identity that ends them, or else follows the heading; a
 * new disposition opens the body. a comment inside a replaced or removed span stays in its place.
 * @param raw - heading entry bytes, excluding surrounding document comments
 * @param changes - fields to write, or to remove (undefined)
 * @returns the entry with those fields written
 */
export function writeEntryFields(raw: string, changes: Readonly<Record<string, string | undefined>>): string {
  for (const [field, value] of Object.entries(changes)) {
    if (value !== undefined && !validEntryFieldValue(field, value)) throw new Error(invalidEntryFieldValue(field, value));
  }
  const bodyAt = raw.length - entryFieldHeader(raw).body.length;
  const spans = entryFieldSpans(raw).filter((span) => span.start >= bodyAt && Object.hasOwn(changes, span.field) && fieldSpanValue(span) !== undefined);
  const written = new Set<string>();
  // the first span holding a written field takes its value, and any later one leaves
  const rewritten = rewriteSpans(raw, spans, (span) => {
    const value = changes[span.field];
    if (value === undefined || written.has(span.field)) return undefined;
    written.add(span.field);
    return fieldBullet(span.field, value);
  });
  const added = Object.entries(changes).flatMap(([field, value]) => value === undefined || written.has(field) ? [] : [[field, value] as const])
    .sort(([a], [b]) => Number(a === "Id") - Number(b === "Id"));
  const fields = added.filter(([field]) => field !== "Disposition").map(([field, value]) => fieldBullet(field, value));
  const withFields = fields.length === 0 ? rewritten : insertLines(rewritten, newFieldsAt(rewritten), fields);
  const disposition = added.find(([field]) => field === "Disposition");
  if (disposition === undefined) return withFields;
  // a disposition stands apart from the heading and the body by blank lines
  const opening = withFields.length - entryFieldHeader(withFields).body.length;
  const blankAfter = maskOpaque(withFields).slice(opening, lineEnd(withFields, opening)).trim() === "";
  const newline = withFields.includes("\r\n") ? "\r\n" : "\n";
  return insertOutsideComment(withFields, opening, ["", fieldBullet("Disposition", disposition[1]), ...(blankAfter ? [] : [""])], newline);
}

// a replaced or removed span keeps the comments inside it, and a removal leaves no doubled blank line or blank end
function rewriteSpans(raw: string, spans: readonly EntryFieldSpan[], bulletFor: (span: EntryFieldSpan) => string | undefined): string {
  const comments = htmlComments(raw);
  let text = "";
  let at = 0;
  for (const span of spans) {
    const line = [bulletFor(span), spanComments(raw, span, comments)].filter((part) => part !== undefined && part !== "").join(" ");
    text += raw.slice(at, span.start);
    at = span.end;
    if (line !== "") text += line + (/\r?\n$/u.exec(raw.slice(span.start, span.end))?.[0] ?? "");
    else if (/(?:^|\n)[ \t]*\r?\n$/u.test(text)) at += /^[ \t]*\r?\n/u.exec(raw.slice(at))?.[0].length ?? 0;
  }
  text += raw.slice(at);
  return spans.length === 0 || htmlComments(text).some((comment) => !comment.closed) ? text : text.replace(/(?:\r?\n[ \t]*)+$/u, "");
}

function spanComments(raw: string, span: EntryFieldSpan, comments: readonly HtmlComment[]): string {
  return comments.filter((comment) => comment.start < span.end && comment.end > span.start)
    .map((comment) => raw.slice(Math.max(comment.start, span.start), Math.min(comment.end, span.end)).replace(/\r?\n$/u, "")).join(" ");
}

// a disposition that opens the body leads the managed fields, and fields that open it after the heading's blank line
// still count as its first group
function newFieldsAt(raw: string): number {
  const visible = maskOpaque(raw);
  const spans = entryFieldSpans(raw).filter((span) => (ENTRY_FIELDS as readonly string[]).includes(span.field) && fieldSpanValue(span) !== undefined);
  const bodyAt = raw.length - entryFieldHeader(raw).body.length;
  let at = nextVisibleLine(visible, bodyAt);
  const disposition = spans.find((span) => span.field === "Disposition" && span.start === at);
  if (disposition !== undefined) at = nextVisibleLine(visible, disposition.end);
  let last: EntryFieldSpan | undefined;
  for (const span of spans) {
    if (span.start !== at) continue;
    last = span;
    at = span.end;
  }
  if (last === undefined && disposition === undefined) at = bodyAt;
  else if (last?.field === "Id") at = last.start;
  // an indented line straight after a field or the heading would continue the first new field
  else while (/^[ \t]+\S/u.test(visible.slice(at, lineEnd(visible, at)))) at = Math.min(raw.length, lineEnd(visible, at) + 1);
  // notes that would trail the new fields would leave the entry, so the fields follow them
  const contentEnd = entryContentEnd(raw);
  return contentEnd < raw.length && raw.slice(at, Math.max(at, contentEnd)).trim() === "" ? raw.length : at;
}

function nextVisibleLine(visible: string, from: number): number {
  let at = from;
  while (at < visible.length && visible.slice(at, lineEnd(visible, at)).trim() === "") at = lineEnd(visible, at) + 1;
  return Math.min(at, visible.length);
}

// a paragraph straight after a new field would read as its lazy continuation, so a blank line separates them
function insertLines(raw: string, at: number, lines: readonly string[]): string {
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const next = maskOpaque(raw).slice(at, lineEnd(raw, at)).trim();
  return insertOutsideComment(raw, at, next !== "" && !/^[-+*][ \t]/u.test(next) ? [...lines, ""] : lines, newline);
}

function lineEnd(text: string, from: number): number {
  const end = text.indexOf("\n", from);
  return end < 0 ? text.length : end;
}

function fieldBullet(field: string, value: string): string {
  if (field !== "Shapes" || !value.includes("`")) return `- _${field}:_ \`${value}\``;
  const longest = Math.max(...[...value.matchAll(/`+/gu)].map(match => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `- _${field}:_ ${fence} ${value} ${fence}`;
}

function entryFieldHeader(raw: string): { header: string; body: string } {
  const firstBreak = raw.indexOf("\n"), bodyAt = firstBreak < 0 ? raw.length : firstBreak + 1;
  const heading = raw.slice(0, firstBreak < 0 ? raw.length : firstBreak).replace(/\r$/u, "");
  const comments = htmlComments(raw);
  const spanning = comments.find(comment => comment.start < heading.length && (comment.end > heading.length || !comment.closed));
  if (spanning === undefined) return { header: heading, body: raw.slice(bodyAt) };
  let end = bodyAt;
  for (const comment of comments) {
    if (comment.start >= end) break;
    if (!comment.closed) return { header: heading.slice(0, spanning.start), body: raw.slice(spanning.start) };
    const nextBreak = raw.indexOf("\n", comment.end);
    end = nextBreak < 0 ? raw.length : nextBreak + 1;
  }
  return { header: raw.slice(0, end).replace(/\r?\n$/u, ""), body: raw.slice(end) };
}

/** replace or remove the routing prose by label; only a move writes an origin.
 * an old origin leaves with all its lines, and a new one follows the identity's field.
 * @param raw - entry with a managed identity
 * @param origin - list and section left, or undefined to drop the field
 * @returns entry with its origin directly after the identity
 */
export function writeRoutedFrom(raw: string, origin?: string): string {
  const rewritten = rewriteSpans(raw, entryFieldSpans(raw).filter((span) => span.field === "Routed from"), () => undefined);
  if (origin === undefined) return rewritten;
  const identity = entryFieldSpans(rewritten).find((span) => span.field === "Id" && backtickedFieldValue(span) !== undefined);
  if (identity === undefined) throw new Error("A routed entry must have an identity");
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  return insertOutsideComment(rewritten, identity.end, [`- _Routed from:_ ${origin}`], newline);
}
/** Digest exactly the identity-bearing section and bytes compared by entry merge.
 * @param entry - Losslessly split entry.
 * @returns Version one, truncated SHA-256 digest.
 */
export function entryVersion(entry: { section: string; bytes: string }): string {
  return `v1:${createHash("sha256").update(entry.section).update("\0").update(entry.bytes).digest("hex").slice(0, 16)}`;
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
  if (field === "Shapes") return !/[\r\n]/u.test(value) && value.trim().length > 0;
  if (["Id", "Cites"].includes(field)) return /^[0-9a-f]{8}$/u.test(value);
  if (field === "Created") return /^\d{4}-\d{2}-\d{2}$/u.test(value);
  if (["Hold", "Remind"].includes(field)) return value === "true";
  if (field === "WU_Target") return value === "TBD" || TARGET_VALUE.test(value);
  if (field === "Inbox") return value === "personal" || value === "project";
  return value.trim().length > 0;
}
