/** Lossless generic Markdown entry splitting and stable managed identity stamping. */

/** Role-based entry grammars; callers supply the sections that hold entries. */
export interface EntryListConfig { readonly shape: "heading" | "field-header"; readonly sections: readonly string[]; readonly managedFields?: readonly string[] }
/** A detected entry, with its trailing separator kept separately from its identity-bearing bytes. */
export interface ListEntry {
  readonly kind: "entry";
  readonly section: string;
  readonly id: string | undefined;
  readonly bytes: string;
  readonly separator: string;
}
/** Bytes surrounding entries, including comments and section boundaries. */
export interface OutsideEntry { readonly kind: "outside"; readonly bytes: string }
/** The ordered lossless representation of one document. */
export interface SplitEntryList { readonly parts: readonly (ListEntry | OutsideEntry)[] }

/** Split a document while retaining its exact bytes.
 * @param content - Complete document text.
 * @param config - Entry grammar and section names.
 * @returns Ordered entries and surrounding bytes.
 */
export function splitEntryList(content: string, config: EntryListConfig): SplitEntryList {
  const masked = maskOpaque(content);
  const parts: (ListEntry | OutsideEntry)[] = [];
  const lines = [...masked.matchAll(/[^\n]*(?:\n|$)/gu)].filter((line) => line[0].length > 0);
  const textLines = lines.map(line => line[0].replace(/\r?\n$/u, "").trimEnd());
  const fieldHeaders = new Set(config.shape === "field-header" ? fieldHeaderSpans(textLines).filter(span => span.problem === null).map(span => span.start) : []);
  let section: string | null = null;
  let started: {offset:number;section:string} | null = null;
  let consumed = 0;
  function flush(end: number): void {
    if (started === null) return;
    if (consumed < started.offset) parts.push({kind:"outside",bytes:content.slice(consumed,started.offset)});
    const block = content.slice(started.offset,end);
    const commentStart = entryContentEnd(block);
    const raw = block.slice(0,commentStart);
    const separator = raw.match(/(?:\r?\n[ \t]*)+$/u)?.[0] ?? "";
    const bytes = raw.slice(0,raw.length-separator.length);
    parts.push({kind:"entry",section:started.section,id:readEntryId(bytes,config.shape),bytes,separator});
    if (commentStart < block.length) parts.push({kind:"outside",bytes:block.slice(commentStart)});
    consumed = end;
    started = null;
  }
  for (const [index, line] of lines.entries()) {
    const text = textLines[index] ?? "";
    const offset = line.index;
    if (text.startsWith("## ") || text === "---") {
      flush(offset);
      const name = text.startsWith("## ") ? text.slice(3) : "";
      section = config.sections.includes(name) ? name : null;
    } else if (section !== null && isEntryHeader(text, config.shape, fieldHeaders.has(index))) {
      flush(offset);
      started = {offset,section};
    }
  }
  flush(content.length);
  if (consumed < content.length) parts.push({kind:"outside",bytes:content.slice(consumed)});
  return {parts};
}

/** Reassemble a lossless entry split.
 * @param split - Ordered parts produced by the splitter.
 * @returns The document bytes in original order.
 */
export function rejoinEntryList(split: SplitEntryList): string {
  return split.parts.map((part) => part.bytes + (part.kind === "entry" ? part.separator : "")).join("");
}


function isEntryHeader(line: string, shape: EntryListConfig["shape"], fieldHeader: boolean): boolean {
  return shape === "heading" ? /^###\s/u.test(line) : fieldHeader;
}

interface FieldHeaderSpan {
  readonly start: number;
  readonly end: number;
  readonly trigger: number;
  readonly problem: "opening" | "ending" | null;
}

/** recognize title paragraphs anchored by removal-trigger fields in masked content.
 * a title is the paragraph immediately before its trigger, back to the previous blank line,
 * section heading or ---. it must open with ** and its last line must end with :**.
 * interior text is opaque: nested bold, code spans and other inline Markdown have no parsing role.
 * decoding joins its trimmed lines with single spaces. an unseparated **-opening line belongs
 * to the title; a non-** paragraph needs a blank line before the title. bold-colon body lines
 * without a trigger do not start entries. callers restrict recognition to their configured sections.
 * @param lines - masked document lines, preserving original line positions
 * @returns trigger-anchored paragraphs and any missing opening or ending delimiter
 */
export function fieldHeaderSpans(lines: readonly string[]): readonly FieldHeaderSpan[] {
  const spans: FieldHeaderSpan[] = [];
  let start = 0;
  for (const [index, line] of lines.entries()) {
    const text = line.trimEnd();
    if (!text.trim() || text.startsWith("## ") || text === "---") { start = index + 1; continue; }
    const field = text.trimStart();
    if (!field.startsWith("_Remove when:") && !field.startsWith("*Remove when:")) continue;
    spans.push({ start, end: index - 1, trigger: index, problem: fieldHeaderProblem(lines, start, index - 1) });
  }
  return spans;
}

function fieldHeaderProblem(lines: readonly string[], start: number, end: number): FieldHeaderSpan["problem"] {
  if (!(lines[start] ?? "").startsWith("**")) return "opening";
  return (lines[end] ?? "").trimEnd().endsWith(":**") ? null : "ending";
}

/** Hide comments from recognition while retaining offsets and line endings.
 * @param content - Markdown containing opaque HTML comments.
 * @returns Equal-length text with comment characters hidden.
 */
export function maskComments(content: string): string {
  return content.replace(/<!--[\s\S]*?(?:-->|$)/gu, (comment) => comment.replace(/[^\r\n]/g," "));
}

/** hide HTML comments and closed fenced code from recognition while retaining offsets and line endings.
 * whichever opens first runs to its own close. a comment that opens its line also hides the rest of the line it closes
 * on, which Markdown reads as part of the comment, and a fence with no closing line stays ordinary text.
 * @param content - Markdown holding opaque comments and examples
 * @returns equal-length text with opaque characters hidden
 */
export function maskOpaque(content: string): string {
  let masked = "";
  let at = 0;
  for (const [start, end] of opaqueRegions(content)) {
    // one space per UTF-16 unit, so every offset holds
    masked += content.slice(at, start) + content.slice(start, end).replace(/[^\r\n]/g, " ");
    at = end;
  }
  return masked + content.slice(at);
}

function opaqueRegions(content: string): (readonly [number, number])[] {
  const regions: (readonly [number, number])[] = [];
  let at = 0;
  while (at < content.length) {
    const comment = content.indexOf("<!--", at);
    const fence = closedFence(content, at, comment < 0 ? content.length : comment);
    const closing = comment < 0 ? -1 : content.indexOf("-->", comment + 4);
    const region = fence ?? (comment < 0 ? undefined : [comment, closing < 0 ? content.length : commentEnd(content, comment, closing + 3)] as const);
    if (region === undefined) break;
    regions.push(region);
    at = region[1];
  }
  return regions;
}

// Markdown reads a comment that opens its line as a block running to the end of the line it closes on
function commentEnd(content: string, start: number, closed: number): number {
  const lineStart = content.lastIndexOf("\n", start - 1) + 1;
  if (content.slice(lineStart, start).trim() !== "") return closed;
  const lineEnd = content.indexOf("\n", closed);
  return lineEnd < 0 ? content.length : lineEnd;
}

function closedFence(content: string, from: number, before: number): readonly [number, number] | undefined {
  let start: number | undefined = from === 0 || content[from - 1] === "\n" ? from : nextLineStart(content, from);
  while (start !== undefined && start < before) {
    const end = lineEndAt(content, start);
    const opening = fenceOpening(content.slice(start, end));
    const close = opening === undefined ? undefined : fenceClose(content, end, opening);
    if (close !== undefined) return [start, close];
    start = nextLineStart(content, end);
  }
  return undefined;
}

function fenceOpening(line: string): string | undefined {
  const match = /^[ \t]*(`{3,}|~{3,})([^\r]*)\r?$/u.exec(line);
  if (match?.[1] === undefined) return undefined;
  // an info string after backticks holds none, or the line is inline code
  return match[1].startsWith("`") && match[2]?.includes("`") === true ? undefined : match[1];
}

function fenceClose(content: string, openingEnd: number, opening: string): number | undefined {
  for (let start = nextLineStart(content, openingEnd); start !== undefined; start = nextLineStart(content, lineEndAt(content, start))) {
    const end = lineEndAt(content, start);
    const fence = /^[ \t]*(`{3,}|~{3,})[ \t]*\r?$/u.exec(content.slice(start, end))?.[1];
    if (fence !== undefined && fence[0] === opening[0] && fence.length >= opening.length) return end;
  }
  return undefined;
}

function lineEndAt(content: string, start: number): number {
  const end = content.indexOf("\n", start);
  return end < 0 ? content.length : end;
}

function nextLineStart(content: string, from: number): number | undefined {
  const end = content.indexOf("\n", from);
  return end < 0 ? undefined : end + 1;
}

/** one descriptor field of an entry: its label, the visible text it holds, and the bytes its lines occupy */
export interface EntryFieldSpan {
  readonly field: string;
  /** offset of the field's first line */
  readonly start: number;
  /** offset after its last line, line ending included */
  readonly end: number;
  /** the visible item from its marker on, spelled with one `- `; a memory's field line as written */
  readonly item: string;
  /** the visible text after the label on the field's first line */
  readonly rest: string;
  /** the visible lines that continue the field */
  readonly continuation: readonly string[];
}

/** find an entry's descriptor fields by their place in its structure.
 * a heading entry's fields are its top-level `- _Field:_` items, each running through its indented continuation lines
 * or a value alone on the next line. a memory's fields are the column-0 `_Field:_` lines after its removal trigger, up
 * to the first blank line. comments, closed fences, titles, paragraphs and nested items hold none.
 * @param bytes - one entry's text
 * @param shape - the entry's list shape
 * @returns every field in document order
 */
export function entryFieldSpans(bytes: string, shape: EntryListConfig["shape"] = "heading"): readonly EntryFieldSpan[] {
  const lines = textLines(maskOpaque(bytes));
  return shape === "heading" ? headingFieldSpans(lines) : headerFieldSpans(lines);
}

/** read a field's backticked value, when that value is all the field holds, on its first line or alone on the next
 * @param span - one field
 * @returns the text between the backticks, or undefined when the field holds prose
 */
export function backtickedFieldValue(span: Pick<EntryFieldSpan, "rest" | "continuation">): string | undefined {
  const rest = span.rest.trim();
  const [next, ...more] = span.continuation;
  let text: string | undefined;
  if (rest !== "") text = next === undefined ? rest : undefined;
  else if (more.length === 0) text = next?.trim();
  return text === undefined ? undefined : /^`([^`]*)`$/u.exec(text)?.[1];
}

/** find the last line of a removal trigger, which wraps until its closing delimiter
 * @param lines - masked entry lines
 * @param trigger - index of the trigger's first line
 * @returns index of its last line
 */
export function triggerEnd(lines: readonly string[], trigger: number): number {
  const first = lines[trigger] ?? "";
  if (/^\s*[_*]Remove when:[_*]/u.test(first)) return trigger;
  const delimiter = first.trim()[0] ?? "_";
  let position = trigger;
  while (!(lines[position] ?? "").trimEnd().endsWith(delimiter) && position + 1 < lines.length) position++;
  return position;
}

interface TextLine { readonly text: string; readonly start: number; readonly end: number }

function textLines(text: string): TextLine[] {
  return [...text.matchAll(/[^\n]*(?:\n|$)/gu)].filter((line) => line[0].length > 0)
    .map((line) => ({ text: line[0].replace(/\r?\n?$/u, ""), start: line.index, end: line.index + line[0].length }));
}

const LIST_ITEM = /^([ \t]*)([-+*]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/u;
const ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/u;
const FIELD_LABEL = /^(?:_(.+?):_|`?(WU_Target):)/u;

interface ListItem { readonly indent: number; readonly content: number; readonly marker: string; readonly body: string }

function listItem(text: string): ListItem | undefined {
  const match = LIST_ITEM.exec(text);
  if (match === null) return undefined;
  const [, lead = "", marker = "", gap = "", body = ""] = match;
  const indent = columns(lead);
  const after = indent + marker.length;
  const spacing = columns(lead + marker + gap) - after;
  return { indent, marker, body, content: body === "" || spacing > 4 ? after + 1 : after + spacing };
}

function columns(text: string): number {
  let width = 0;
  for (const char of text) width = char === "\t" ? width + 4 - (width % 4) : width + 1;
  return width;
}

function indentation(text: string): number {
  return columns(/^[ \t]*/u.exec(text)?.[0] ?? "");
}

interface OpenField { field: string; start: number; end: number; item: string; rest: string; continuation: string[] }
interface HeadingScan { content: number | undefined; blank: boolean; open: OpenField | undefined; readonly spans: EntryFieldSpan[] }

function headingFieldSpans(lines: readonly TextLine[]): EntryFieldSpan[] {
  const scan: HeadingScan = { content: undefined, blank: false, open: undefined, spans: [] };
  for (const line of lines) {
    if (line.text.trim() === "") {
      closeField(scan);
      scan.blank = true;
      continue;
    }
    const item = listItem(line.text);
    if (ATX_HEADING.test(line.text)) {
      closeField(scan);
      scan.content = undefined;
    } else if (item !== undefined && item.indent < (scan.content ?? 4)) openField(scan, item, line);
    else if (item !== undefined) closeField(scan);
    else continueField(scan, line);
    scan.blank = false;
  }
  closeField(scan);
  return scan.spans;
}

function openField(scan: HeadingScan, item: ListItem, line: TextLine): void {
  closeField(scan);
  scan.content = item.content;
  const label = item.marker === "-" ? FIELD_LABEL.exec(item.body) : null;
  const field = label?.[1] ?? label?.[2];
  if (label === null || field === undefined) return;
  scan.open = { field, start: line.start, end: line.end, item: `- ${item.body}`, rest: item.body.slice(label[0].length), continuation: [] };
}

// an indented line continues a field; so does a lone value line after a label that holds nothing
function continueField(scan: HeadingScan, line: TextLine): void {
  const open = scan.open;
  if (open !== undefined && (indentation(line.text) > 0 || (open.rest.trim() === "" && open.continuation.length === 0))) {
    open.continuation.push(line.text);
    open.end = line.end;
    return;
  }
  closeField(scan);
  if (scan.blank && scan.content !== undefined && indentation(line.text) < scan.content) scan.content = undefined;
}

function closeField(scan: HeadingScan): void {
  if (scan.open !== undefined) scan.spans.push({ ...scan.open });
  scan.open = undefined;
}

const HEADER_FIELD = /^_(.+?):_/u;

function headerFieldSpans(lines: readonly TextLine[]): EntryFieldSpan[] {
  const texts = lines.map((line) => line.text);
  const header = fieldHeaderSpans(texts).find((span) => span.problem === null);
  if (header === undefined) return [];
  const spans: EntryFieldSpan[] = [];
  for (let index = triggerEnd(texts, header.trigger) + 1; index < lines.length && texts[index]?.trim() !== ""; index++) {
    const span = headerField(lines, index);
    if (span === undefined) continue;
    spans.push(span);
    if (span.continuation.length > 0) index++;
  }
  return spans;
}

function headerField(lines: readonly TextLine[], index: number): EntryFieldSpan | undefined {
  const line = lines[index];
  const label = line === undefined ? null : HEADER_FIELD.exec(line.text);
  if (line === undefined || label?.[1] === undefined) return undefined;
  const rest = line.text.slice(label[0].length);
  const next = lines[index + 1];
  const value = rest.trim() === "" && next !== undefined && next.text.trim() !== "" && !HEADER_FIELD.test(next.text) ? next : undefined;
  return { field: label[1], start: line.start, end: (value ?? line).end, item: line.text, rest, continuation: value === undefined ? [] : [value.text] };
}

/** read the entry's stable managed identity from its fields
 * @param bytes - one entry's text
 * @param shape - the entry's list shape
 * @returns its valid lowercase eight-hex identity, if present
 */
export function readEntryId(bytes: string, shape: EntryListConfig["shape"] = "heading"): string | undefined {
  for (const span of entryFieldSpans(bytes, shape)) {
    const value = span.field === "Id" ? backtickedFieldValue(span) : undefined;
    if (value !== undefined && /^[0-9a-f]{8}$/u.test(value)) return value;
  }
  return undefined;
}

/** Find the start of document-level closed comments following an entry's content.
 * @param block - Entry block whose trailing closed comments are outside its content.
 * @returns First trailing comment offset, or the block length when none follows.
 */
export function entryContentEnd(block: string): number {
  let end = block.length;
  for (const comment of [...block.matchAll(/<!--[\s\S]*?-->/gu)].reverse()) {
    if (block.slice(comment.index+comment[0].length,end).trim().length > 0) break;
    end = comment.index;
  }
  return end;
}
