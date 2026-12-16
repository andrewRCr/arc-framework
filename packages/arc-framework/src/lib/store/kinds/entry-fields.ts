/** Shared readers and canonical writers for managed Markdown entry fields. */
import { createHash } from "node:crypto";
import {
  backtickedFieldValue, entryContentEnd, entryFieldSpans, maskOpaque, type EntryFieldSpan, type EntryListConfig,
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
/** The capture gates' exact top-level target spellings; the managed field reads with or without a backticked value. */
export const TARGET_LINE = /^- (?:`WU_Target:\s*([^`]+)`|_WU_Target:_\s*(?:`([^`]+)`|([^`\s].*))|WU_Target:\s*(.+))/u;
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
    const value = span.field === field ? spanValue(span) : undefined;
    if (value !== undefined) return value;
  }
  return undefined;
}

function spanValue(span: EntryFieldSpan): string | undefined {
  if (span.field === "Shapes") return shapesValue(span);
  if (span.field === "WU_Target" && span.continuation.length === 0) return targetLineValue(span.item) ?? backtickedFieldValue(span);
  return backtickedFieldValue(span);
}

function targetLineValue(line: string): string | undefined {
  const match = TARGET_LINE.exec(line.trimEnd());
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? match?.[4])?.trim();
}

// a Shapes value is prose, so it runs through every line of its field
function shapesValue(span: EntryFieldSpan): string | undefined {
  const value = [span.rest, ...span.continuation].map((text) => text.trim()).filter((text) => text !== "").join(" ");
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
 * each field leaves the body whole, and a field the changes leave alone moves into the group with its own lines.
 * @param raw - heading entry bytes, excluding surrounding document comments
 * @param changes - fields to replace or remove (undefined)
 * @returns entry with its managed fields before its prose
 */
export function writeEntryFields(raw: string, changes: Readonly<Record<string, string | undefined>>): string {
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const initial = entryFieldHeader(raw);
  const bodyAt = raw.length - initial.body.length;
  const spans = entryFieldSpans(raw).filter((span) => span.start >= bodyAt && isEntryField(span.field) && spanValue(span) !== undefined);
  const comments = commentRanges(raw);
  const existing = firstFields(raw, spans, comments);
  const fields: Record<string, string | undefined> = { ...Object.fromEntries([...existing].map(([field, held]) => [field, held.value])), ...changes };
  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined && !validEntryFieldValue(field, value)) throw new Error(invalidEntryFieldValue(field, value));
  }
  const moved = new Map([...existing].filter(([field, held]) => !Object.hasOwn(changes, field) && held.lines !== undefined)
    .map(([field, held]) => [field, held]));
  const movedSpans = new Set([...moved.values()].map((held) => held.span));
  const kept = attachTrailingEntryComments(initial.header, withoutSpans(raw, bodyAt, spans, movedSpans, comments), newline);
  const body = kept.body.split("\n");
  while (body[0]?.trim() === "") body.shift();
  const bodyText = body.join("\n");
  const openComment = bodyText.lastIndexOf("<!--") > bodyText.lastIndexOf("-->");
  while (!openComment && body.at(-1)?.trim() === "") body.pop();
  const render = (field: string, value: string): string => moved.get(field)?.lines ?? fieldBullet(field, value);
  const disposition = fields.Disposition === undefined ? [] : ["", render("Disposition", fields.Disposition), ""];
  const managed = Object.entries(fields).flatMap(([field, value]) => field === "Disposition" || value === undefined ? [] : [[field, value] as const])
    .sort(([a], [b]) => Number(a === "Id") - Number(b === "Id"))
    .map(([field, value]) => render(field, value));
  return [kept.header, ...disposition, ...managed].join(newline) + (body.length ? `${newline}${newline}${body.join("\n")}` : "");
}

function isEntryField(field: string): boolean {
  return (ENTRY_FIELDS as readonly string[]).includes(field);
}

interface HeldField { readonly value: string; readonly span: EntryFieldSpan; readonly lines: string | undefined }

// a field moves with its own lines only when no comment crosses its edges
function firstFields(raw: string, spans: readonly EntryFieldSpan[], comments: readonly (readonly [number, number])[]): Map<string, HeldField> {
  const held = new Map<string, HeldField>();
  for (const span of spans) {
    const value = spanValue(span);
    if (held.has(span.field) || value === undefined) continue;
    const crossed = comments.some(([start, end]) => start < span.end && end > span.start && (start < span.start || end > span.end));
    held.set(span.field, { value, span, lines: crossed ? undefined : raw.slice(span.start, span.end).replace(/\r?\n$/u, "") });
  }
  return held;
}

function commentRanges(raw: string): (readonly [number, number])[] {
  return [...raw.matchAll(/<!--[\s\S]*?(?:-->|$)/gu)].map((match) => [match.index, match.index + match[0].length] as const);
}

// a field leaves whole, and the comments inside it stay where it was unless they move with it
function withoutSpans(raw: string, bodyAt: number, spans: readonly EntryFieldSpan[], moved: ReadonlySet<EntryFieldSpan>,
  comments: readonly (readonly [number, number])[]): string {
  let body = "";
  let at = bodyAt;
  for (const span of spans) {
    body += raw.slice(at, span.start) + (moved.has(span) ? "" : spanComments(raw, span, comments));
    at = span.end;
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

function withoutVisibleLines(raw: string, omit: (line: string) => boolean): string {
  const visible = maskOpaque(raw).split("\n");
  return raw.split("\n").flatMap((line, index) => {
    if (!omit(visible[index] ?? "")) return [line];
    const comment = line.indexOf("<!--");
    return comment < 0 ? [] : [line.slice(comment)];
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
  return rewritten.slice(0, identity.end).endsWith("\n")
    ? `${rewritten.slice(0, identity.end)}${originLine}${newline}${rewritten.slice(identity.end)}`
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
