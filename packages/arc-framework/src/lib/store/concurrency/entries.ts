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

/** hide HTML comments and closed fenced code from recognition while retaining offsets and line endings.
 * whichever opens first runs to its own close. a comment that opens its line also hides the rest of the line it closes
 * on, which Markdown reads as part of the comment, and a fence with no closing line stays ordinary text.
 * @param content - Markdown holding opaque comments and examples
 * @returns equal-length text with opaque characters hidden
 */
export function maskOpaque(content: string): string {
  let masked = "";
  let at = 0;
  for (const { start, end } of opaqueRegions(content)) {
    // one space per UTF-16 unit, so every offset holds
    masked += content.slice(at, start) + content.slice(start, end).replace(/[^\r\n]/g, " ");
    at = end;
  }
  return masked + content.slice(at);
}

/** one HTML comment a reader honors: its opener outside closed fenced code, through its own close */
export interface HtmlComment {
  readonly start: number;
  /** offset after its closing delimiter, or the text's end when it is left open */
  readonly end: number;
  readonly closed: boolean;
}

/** find the HTML comments in Markdown by the same pass that masks it, so a comment opener inside a fence is text
 * @param content - Markdown text
 * @returns comments in document order
 */
export function htmlComments(content: string): readonly HtmlComment[] {
  return opaqueRegions(content).flatMap((region) => region.comment === undefined ? [] : [region.comment]);
}

interface OpaqueRegion { readonly start: number; readonly end: number; readonly comment?: HtmlComment }

function opaqueRegions(content: string): OpaqueRegion[] {
  const regions: OpaqueRegion[] = [];
  let at = 0;
  while (at < content.length) {
    const opener = content.indexOf("<!--", at);
    const fence = closedFence(content, at, opener < 0 ? content.length : opener);
    const region = fence === undefined ? commentRegion(content, opener) : { start: fence[0], end: fence[1] };
    if (region === undefined) break;
    regions.push(region);
    at = region.end;
  }
  return regions;
}

function commentRegion(content: string, opener: number): OpaqueRegion | undefined {
  if (opener < 0) return undefined;
  const closing = content.indexOf("-->", opener + 4);
  const comment = { start: opener, end: closing < 0 ? content.length : closing + 3, closed: closing >= 0 };
  return { start: opener, end: comment.closed ? commentEnd(content, opener, comment.end) : content.length, comment };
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
  /** offset after the last line of its value, line ending included */
  readonly end: number;
  /** offset after the last line of its whole list item, nested items, later paragraphs and lazy lines included */
  readonly itemEnd: number;
  /** the visible item from its marker on, spelled with one `- `; a memory's field line as written */
  readonly item: string;
  /** the visible text after the label on the field's first line */
  readonly rest: string;
  /** the visible lines that continue the field */
  readonly continuation: readonly string[];
}

/** find an entry's descriptor fields by their place in its structure.
 * a heading entry's fields are its top-level `- _Field:_` items, each value running through its indented continuation
 * lines or a value alone on the next line, and each item through its nested content. a memory's fields are the
 * column-0 `_Field:_` lines after its removal trigger, up to the first blank line. comments, closed fences, titles,
 * paragraphs and nested items hold none.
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
const ITEM_HEADING = /^[ \t]*#{1,6}(?:[ \t]|$)/u;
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

interface OpenField { field: string; start: number; end: number; itemEnd: number; item: string; rest: string; continuation: string[] }
interface HeadingScan { content: number | undefined; blank: boolean; field: OpenField | undefined; value: boolean; readonly spans: OpenField[] }

function headingFieldSpans(lines: readonly TextLine[]): EntryFieldSpan[] {
  const scan: HeadingScan = { content: undefined, blank: false, field: undefined, value: false, spans: [] };
  for (const line of lines) {
    if (line.text.trim() === "") {
      scan.value = false;
      scan.blank = true;
      continue;
    }
    const item = listItem(line.text);
    // a line indented to the open item's content belongs to that item, a heading included
    const inItem = scan.content !== undefined && indentation(line.text) >= scan.content;
    if (!inItem && ATX_HEADING.test(line.text)) endList(scan);
    else if (item !== undefined && item.indent < (scan.content ?? 4)) openField(scan, item, line);
    else if (inItem) itemLine(scan, line, item === undefined && !ITEM_HEADING.test(line.text));
    else otherLine(scan, line);
    scan.blank = false;
  }
  return scan.spans;
}

function openField(scan: HeadingScan, item: ListItem, line: TextLine): void {
  scan.content = item.content;
  const label = item.marker === "-" ? FIELD_LABEL.exec(item.body) : null;
  const field = label?.[1] ?? label?.[2];
  scan.field = label === null || field === undefined ? undefined
    : { field, start: line.start, end: line.end, itemEnd: line.end, item: `- ${item.body}`, rest: item.body.slice(label[0].length), continuation: [] };
  scan.value = scan.field !== undefined;
  if (scan.field !== undefined) scan.spans.push(scan.field);
}

// indented text continues the value until a blank line, a nested item or a heading ends it
function itemLine(scan: HeadingScan, line: TextLine, text: boolean): void {
  if (!text) scan.value = false;
  extendField(scan, line);
}

// left of the item's content, indented text or a label's lone value continues the value; any other line is a lazy line
// of the item, unless a blank line came first, which ends the list
function otherLine(scan: HeadingScan, line: TextLine): void {
  const field = scan.field;
  if (scan.value && field !== undefined && (indentation(line.text) > 0 || (field.rest.trim() === "" && field.continuation.length === 0))) {
    extendField(scan, line);
    return;
  }
  scan.value = false;
  if (scan.blank || scan.content === undefined) endList(scan);
  else extendField(scan, line);
}

function extendField(scan: HeadingScan, line: TextLine): void {
  if (scan.field === undefined) return;
  if (scan.value) {
    scan.field.continuation.push(line.text);
    scan.field.end = line.end;
  }
  scan.field.itemEnd = line.end;
}

function endList(scan: HeadingScan): void {
  scan.content = undefined;
  scan.field = undefined;
  scan.value = false;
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
  const end = (value ?? line).end;
  return { field: label[1], start: line.start, end, itemEnd: end, item: line.text, rest, continuation: value === undefined ? [] : [value.text] };
}

/** decode the value a field holds. a Shapes value is prose running through its lines, a target also reads in its
 * legacy spellings, and any other field holds only a backticked value.
 * @param span - one field
 * @returns the decoded value, or undefined when the field holds prose
 */
export function fieldSpanValue(span: EntryFieldSpan): string | undefined {
  if (span.field === "Shapes") return shapesValue(span);
  if (span.field === "WU_Target" && span.continuation.length === 0) return targetLineValue(span.item) ?? backtickedFieldValue(span);
  return backtickedFieldValue(span);
}

// the capture gates' top-level target spellings; a backticked value is the whole item, but for a commitment hint
const TARGET_LINE = /^- (?:`WU_Target:\s*([^`]+)`(?:\s+\((?:planned|provisional)\))?$|_WU_Target:_\s*(?:`([^`]+)`(?:\s+\((?:planned|provisional)\))?$|([^`\s].*))|WU_Target:\s*(.+))/u;

/** read the value a target item names in any of its spellings
 * @param line - one item, spelled with one `- `
 * @returns the named value, or undefined when the item is no target spelling
 */
export function targetLineValue(line: string): string | undefined {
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
  for (const comment of htmlComments(block).filter((candidate) => candidate.closed).reverse()) {
    if (block.slice(comment.end, end).trim().length > 0) break;
    end = comment.start;
  }
  return end;
}
