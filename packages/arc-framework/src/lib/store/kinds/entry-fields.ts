/** Shared readers and canonical writers for managed Markdown entry fields. */
import { createHash } from "node:crypto";
import {
  backtickedFieldValue, entryContentEnd, entryFieldSpans, fieldSpanValue, htmlComments, maskOpaque, targetLineValue,
  type EntryFieldSpan, type EntryListConfig,
} from "../concurrency/entries.js";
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
    const slug = span.field === "WU_Target" ? TARGET_VALUE.exec(fieldSpanValue(span) ?? "")?.[1] : undefined;
    return slug === undefined ? [] : [slug];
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
  const legacy = /^\s*[_*]Remove when:[_*]\s*(.+)$/mu.exec(raw)?.[1];
  if (legacy !== undefined) return legacy.trim();
  return /^\s*([_*])Remove when:\s*([\s\S]*?)\1(?=\s*(?:\r?\n|$))/mu.exec(raw)?.[2]?.trim();
}
/** Format the required trigger in the canonical underscore spelling.
 * @param trigger - Removal condition.
 * @returns An italic trigger line.
 */
export function writeRemovalTrigger(trigger: string): string { return `_Remove when: ${trigger.replace(/\.$/u, "")}._`; }
/** write supplied fields in a leading group, retaining all other prose and fields.
 * each field leaves the body whole. a field the changes leave alone moves into the group with its whole item; a
 * written field keeps its nested content after its new line, and a cleared field's nested content joins the group's
 * last field, or stays under the field's bare label when no field remains.
 * @param raw - heading entry bytes, excluding surrounding document comments
 * @param changes - fields to replace or remove (undefined)
 * @returns entry with its managed fields before its prose
 */
export function writeEntryFields(raw: string, changes: Readonly<Record<string, string | undefined>>): string {
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const initial = entryFieldHeader(raw);
  const bodyAt = raw.length - initial.body.length;
  const spans = entryFieldSpans(raw).filter((span) => span.start >= bodyAt && isEntryField(span.field) && fieldSpanValue(span) !== undefined);
  const comments = commentRanges(raw);
  const existing = firstFields(raw, spans, comments);
  const fields: Record<string, string | undefined> = { ...Object.fromEntries([...existing].map(([field, held]) => [field, held.value])), ...changes };
  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined && !validEntryFieldValue(field, value)) throw new Error(invalidEntryFieldValue(field, value));
  }
  const moved = new Map([...existing].filter(([field, held]) => !Object.hasOwn(changes, field) && held.lines !== undefined)
    .map(([field, held]) => [field, held]));
  const group = Object.entries(fields).flatMap(([field, value]) => value === undefined ? [] : [[field, value] as const])
    .sort(([a], [b]) => fieldRank(a) - fieldRank(b));
  const placed = placeFields(raw, spans, { existing, moved, fields, comments, holder: group.length > 0 });
  const kept = attachTrailingEntryComments(initial.header, withoutCuts(raw, bodyAt, placed.cuts), newline);
  const body = kept.body.split("\n");
  while (body[0]?.trim() === "") body.shift();
  const openComment = htmlComments(body.join("\n")).some((comment) => !comment.closed);
  while (!openComment && body.at(-1)?.trim() === "") body.pop();
  const rendered = group.map(([field, value]) => moved.get(field)?.lines
    ?? [fieldBullet(field, value), placed.tails.get(field)].filter((text) => text !== undefined).join(newline));
  const last = rendered.pop();
  if (last !== undefined) rendered.push([last, ...placed.orphans].join(newline));
  const lines = fields.Disposition === undefined ? rendered : ["", ...rendered.slice(0, 1), "", ...rendered.slice(1)];
  return [kept.header, ...lines].join(newline) + (body.length ? `${newline}${newline}${body.join("\n")}` : "");
}

// a disposition leads the group and the identity closes it
function fieldRank(field: string): number {
  return field === "Disposition" ? -1 : Number(field === "Id");
}

function isEntryField(field: string): boolean {
  return (ENTRY_FIELDS as readonly string[]).includes(field);
}

interface HeldField { readonly value: string; readonly span: EntryFieldSpan; readonly lines: string | undefined }

// a field moves with its whole item only when no comment crosses the item's edges
function firstFields(raw: string, spans: readonly EntryFieldSpan[], comments: readonly (readonly [number, number])[]): Map<string, HeldField> {
  const held = new Map<string, HeldField>();
  for (const span of spans) {
    const value = fieldSpanValue(span);
    if (held.has(span.field) || value === undefined) continue;
    held.set(span.field, { value, span, lines: crosses(comments, span.start, span.itemEnd) ? undefined : itemLines(raw, span) });
  }
  return held;
}

// the item starts at column 0 wherever it lands, so an indented field stays a field of the group
function itemLines(raw: string, span: EntryFieldSpan): string {
  return raw.slice(span.start, span.itemEnd).replace(/\r?\n$/u, "").replace(/^[ \t]+/u, "");
}

function crosses(comments: readonly (readonly [number, number])[], start: number, end: number): boolean {
  return comments.some(([from, to]) => from < end && to > start && (from < start || to > end));
}

function commentRanges(raw: string): (readonly [number, number])[] {
  return htmlComments(raw).map((comment) => [comment.start, comment.end] as const);
}

interface FieldPlan {
  readonly existing: ReadonlyMap<string, HeldField>;
  readonly moved: ReadonlyMap<string, HeldField>;
  readonly fields: Readonly<Record<string, string | undefined>>;
  readonly comments: readonly (readonly [number, number])[];
  /** whether any field remains in the group to hold nested content */
  readonly holder: boolean;
}
interface Cut { readonly start: number; readonly end: number; readonly text: string }
interface Placement { readonly cuts: Cut[]; readonly tails: Map<string, string>; readonly orphans: string[] }

// a field leaves whole, its nested content stays nested, and the comments inside its value stay where it was
function placeFields(raw: string, spans: readonly EntryFieldSpan[], plan: FieldPlan): Placement {
  const placement: Placement = { cuts: [], tails: new Map(), orphans: [] };
  for (const span of spans) {
    if (plan.moved.get(span.field)?.span === span) {
      placement.cuts.push({ start: span.start, end: span.itemEnd, text: "" });
      continue;
    }
    const kept = spanComments(raw, span, plan.comments);
    const tail = raw.slice(span.end, span.itemEnd);
    if (tail.trim() === "" || crosses(plan.comments, span.end, span.itemEnd)) {
      placement.cuts.push({ start: span.start, end: span.end, text: kept });
      continue;
    }
    const nested = tail.replace(/\r?\n$/u, "");
    if (plan.existing.get(span.field)?.span === span && plan.fields[span.field] !== undefined) placement.tails.set(span.field, nested);
    else if (plan.holder) placement.orphans.push(nested);
    else {
      placement.cuts.push({ start: span.start, end: span.end, text: bareLabel(raw, span) + kept });
      continue;
    }
    placement.cuts.push({ start: span.start, end: span.itemEnd, text: kept });
  }
  return placement;
}

// a label without a value reads as no field, so the nested content under it stays nested
function bareLabel(raw: string, span: EntryFieldSpan): string {
  const value = raw.slice(span.start, span.end);
  return `${/^[ \t]*/u.exec(value)?.[0] ?? ""}- _${span.field}:_${/\r?\n$/u.exec(value)?.[0] ?? "\n"}`;
}

function withoutCuts(raw: string, bodyAt: number, cuts: readonly Cut[]): string {
  let body = "";
  let at = bodyAt;
  for (const cut of cuts) {
    body += raw.slice(at, cut.start) + cut.text;
    at = cut.end;
  }
  return body + raw.slice(at);
}

function spanComments(raw: string, span: EntryFieldSpan, comments: readonly (readonly [number, number])[]): string {
  const pieces = comments.filter(([start, end]) => start < span.end && end > span.start)
    .map(([start, end]) => raw.slice(Math.max(start, span.start), Math.min(end, span.end)));
  if (pieces.length === 0) return "";
  const kept = pieces.join(" ");
  return kept.endsWith("\n") ? kept : kept + (/\r?\n$/u.exec(raw.slice(span.start, span.end))?.[0] ?? "");
}

function fieldBullet(field: string, value: string | undefined): string {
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

function withoutVisibleLines(raw: string, omit: (line: string) => boolean): string {
  const visible = maskOpaque(raw).split("\n");
  const comments = htmlComments(raw);
  let lineStart = 0;
  return raw.split("\n").flatMap((line, index) => {
    const start = lineStart;
    lineStart += line.length + 1;
    if (!omit(visible[index] ?? "")) return [line];
    // an omitted line keeps the comment it opens
    const comment = comments.find((candidate) => candidate.start >= start && candidate.start < start + line.length);
    return comment === undefined ? [] : [line.slice(comment.start - start)];
  }).join("\n");
}
/** Replace or remove the routing prose by label; only a move writes an origin.
 * @param raw - Entry with a managed identity.
 * @param origin - List and section left, or undefined to drop the line.
 * @returns Entry with its origin directly after the identity.
 */
export function writeRoutedFrom(raw: string, origin?: string): string {
  const rewritten = withoutVisibleLines(raw, (line) => /^- _Routed from:_/u.test(line));
  if (origin === undefined) return rewritten;
  const identity = entryFieldSpans(rewritten).find((span) => span.field === "Id" && backtickedFieldValue(span) !== undefined);
  if (identity === undefined) throw new Error("A routed entry must have an identity");
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const originLine = `- _Routed from:_ ${origin}`;
  return rewritten.slice(0, identity.itemEnd).endsWith("\n")
    ? `${rewritten.slice(0, identity.itemEnd)}${originLine}${newline}${rewritten.slice(identity.itemEnd)}`
    : `${rewritten}${newline}${originLine}`;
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
