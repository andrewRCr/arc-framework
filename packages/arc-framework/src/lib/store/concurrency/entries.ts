/** Lossless generic Markdown entry splitting and the entry field grammar. */
import { parseMarkdown, type MarkdownNode } from "./markdown-tree.js";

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
  const masked = maskComments(content);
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

/** hide HTML comments from a list's structure while retaining offsets and line endings, so a section, entry or
 * boundary inside one is not read. a comment left open runs to the text's end.
 * @param content - a whole list
 * @returns equal-length text with comment characters hidden
 */
export function maskComments(content: string): string {
  return content.replace(/<!--[\s\S]*?(?:-->|$)/gu, (comment) => comment.replace(/[^\r\n]/g, " "));
}

/** hide what Markdown renders as code or raw HTML, comments included, while retaining offsets and line endings, so
 * text inside a fence or a comment is never read as a field
 * @param content - one entry's text, or another stretch of a list read alone
 * @returns equal-length text with those characters hidden
 */
export function maskCodeAndComments(content: string): string {
  return maskRanges(content, opaqueRanges(parseMarkdown(content)));
}

/** The fields owned by the shared entry grammar, including compatibility-only disposition. */
export const ENTRY_FIELD_LABELS = ["Id", "Created", "Remind", "Hold", "WU_Target", "Shapes", "Cites", "Disposition", "Inbox", "Rank"] as const;

/** one labeled item of an entry's descriptor list, or a memory's identity line */
export interface EntryFieldSpan {
  readonly field: string;
  /** offset of the field's first line */
  readonly start: number;
  /** offset after its last line, line ending included */
  readonly end: number;
  /** the field's first line as Markdown renders it, code and comments hidden */
  readonly item: string;
  /** the visible text after the label on the field's first line */
  readonly rest: string;
  /** the visible lines that continue the field */
  readonly continuation: readonly string[];
}

/** what an entry holds as fields, where they sit, and why the entry is malformed, when it is */
export interface EntryStructure {
  /** the labeled items of the descriptor list under the heading, or a memory's identity line, in order */
  readonly spans: readonly EntryFieldSpan[];
  /** offset of the descriptor list's first item, or undefined when the entry has none */
  readonly blockStart: number | undefined;
  /** offset after the descriptor list's last line, or undefined when the entry has none */
  readonly blockEnd: number | undefined;
  /** offset after the heading line, or after a memory's removal trigger */
  readonly bodyStart: number;
  /** the identity the descriptor list or memory header holds, read even when the entry is malformed */
  readonly id: string | undefined;
  /** why the entry is malformed: a managed field line in a form ARC does not write, or one outside the descriptors */
  readonly problem: string | undefined;
}

/** read an entry's fields from the descriptor list ARC writes, the list directly under the heading, and from nowhere
 * else. a managed field there is one line, `- _Field:_ \`value\``, except that `Shapes` and `Disposition` may wrap; a
 * target may also read `` - `WU_Target: slug` ``. a managed field line in any other form or place makes the entry
 * malformed, apart from lines Markdown renders as code or comments, which are never read. a memory's fields are its
 * identity line after the removal trigger.
 * @param bytes - one entry's text
 * @param shape - the entry's list shape
 * @returns the entry's fields and placement, and any reason it is malformed
 */
export function entryStructure(bytes: string, shape: EntryListConfig["shape"] = "heading"): EntryStructure {
  const key = `${shape}\0${bytes}`;
  const cached = structures.get(key);
  if (cached !== undefined) return cached;
  const structure = shape === "heading" ? headingStructure(bytes) : headerStructure(bytes);
  if (structures.size >= STRUCTURE_CACHE_SIZE) structures.delete(structures.keys().next().value as string);
  structures.set(key, structure);
  return structure;
}

/** read an entry's descriptor fields
 * @param bytes - one entry's text
 * @param shape - the entry's list shape
 * @returns every labeled descriptor in document order
 */
export function entryFieldSpans(bytes: string, shape: EntryListConfig["shape"] = "heading"): readonly EntryFieldSpan[] {
  return entryStructure(bytes, shape).spans;
}

/** read a field's backticked value, when that value is all its one line holds
 * @param span - one field
 * @returns the text between the backticks, or undefined when the field holds prose or runs on
 */
export function backtickedFieldValue(span: Pick<EntryFieldSpan, "rest" | "continuation">): string | undefined {
  if (span.continuation.length > 0) return undefined;
  return /^`([^`]*)`$/u.exec(span.rest.trim())?.[1];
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

/** one line of text with the offsets it occupies */
export interface TextLine {
  /** the line without its ending */
  readonly text: string;
  readonly start: number;
  /** offset after the line, its ending included */
  readonly end: number;
}

/** split text into lines, keeping each line's offsets
 * @param text - any text
 * @returns its lines, with no empty line after a final line ending
 */
export function textLines(text: string): TextLine[] {
  return [...text.matchAll(/[^\n]*(?:\n|$)/gu)].filter((line) => line[0].length > 0)
    .map((line) => ({ text: line[0].replace(/\r?\n?$/u, ""), start: line.index, end: line.index + line[0].length }));
}

/** the index of the line holding an offset
 * @param lines - a text's lines
 * @param offset - an offset within the text
 * @returns the line's index, or the line count when the offset is past the last line
 */
export function lineIndexAt(lines: readonly TextLine[], offset: number): number {
  const index = lines.findIndex((line) => offset < line.end);
  return index < 0 ? lines.length : index;
}

/** replace, remove and insert whole lines, keeping each kept line's own ending and whether the text ends with one. an
 * inserted line takes the text's line ending.
 * @param text - one entry's text
 * @param replaced - line indices mapped to a replacement line, or null to remove the line
 * @param insert - lines to insert before a line index, or at the line count to append
 * @returns the edited text
 */
export function editLines(text: string, replaced: ReadonlyMap<number, string | null>, insert?: { readonly before: number; readonly lines: readonly string[] }): string {
  const lines = textLines(text);
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const out: { readonly text: string; readonly ending: string }[] = [];
  const blankBefore = (): boolean => (out.at(-1)?.text ?? "x").trim() === "";
  let removedAfterBlank = false;
  for (let index = 0; index <= lines.length; index++) {
    if (insert?.before === index) out.push(...insert.lines.map((inserted) => ({ text: inserted, ending: newline })));
    const line = lines[index];
    if (line === undefined) break;
    const replacement = replaced.has(index) ? replaced.get(index) ?? null : line.text;
    if (replacement === null) {
      removedAfterBlank ||= blankBefore();
      continue;
    }
    // a removal between two blank lines leaves one
    if (removedAfterBlank && replacement.trim() === "" && blankBefore()) { removedAfterBlank = false; continue; }
    removedAfterBlank = false;
    out.push({ text: replacement, ending: text.slice(line.start + line.text.length, line.end) });
  }
  while (out.length > 1 && (out.at(-1)?.text ?? "").trim() === "" && replaced.size > 0) out.pop();
  const final = /\r?\n$/u.exec(text)?.[0] ?? "";
  return out.map((line, index) => line.text + (index === out.length - 1 ? final : line.ending || newline)).join("");
}

/** the identity line a removal trigger is followed by in a memory, or a heading entry's identity item
 * @param id - eight lowercase hexadecimal digits
 * @param shape - the entry's list shape
 * @returns the line ARC writes
 */
export function identityLine(id: string, shape: EntryListConfig["shape"]): string {
  return `${shape === "heading" ? "- " : ""}_Id:_ \`${id}\``;
}

/** where a new managed field line goes: before the identity when one is kept and the field is not the identity, else
 * after the last managed field, else at the descriptor list's end, else in a new list under the heading
 * @param structure - the entry's structure, which must not be malformed
 * @param text - the entry's text
 * @param options - whether the line is the identity, and which fields leave
 * @returns the line index to insert before, and whether the line opens the descriptor list
 */
export function fieldInsertion(structure: EntryStructure, text: string, options: { readonly identity: boolean; readonly leaving?: ReadonlySet<EntryFieldSpan> }): { before: number; opens: boolean } {
  const lines = textLines(text);
  const managed = structure.spans.filter((span) => (ENTRY_FIELD_LABELS as readonly string[]).includes(span.field) && options.leaving?.has(span) !== true);
  const identity = options.identity ? undefined : managed.find((span) => span.field === "Id");
  if (identity !== undefined) return { before: lineIndexAt(lines, identity.start), opens: false };
  const last = managed.at(-1);
  if (last !== undefined) return { before: lineIndexAt(lines, last.end - 1) + 1, opens: false };
  if (structure.blockEnd !== undefined) return { before: lineIndexAt(lines, structure.blockEnd - 1) + 1, opens: false };
  return { before: lineIndexAt(lines, structure.bodyStart), opens: true };
}

/** the capture gates' top-level target spellings, read in lines outside any entry and by the unit-rename planner */
const TARGET_LINE = /^- (?:`WU_Target:\s*([^`]+)`(?:\s+\((?:planned|provisional)\))?$|_WU_Target:_\s*(?:`([^`]+)`(?:\s+\((?:planned|provisional)\))?$|([^`\s].*))|WU_Target:\s*(.+))/u;

/** read the value a target item names in any of its spellings
 * @param line - one item, spelled with one `- `
 * @returns the named value, or undefined when the item is no target spelling
 */
export function targetLineValue(line: string): string | undefined {
  const match = TARGET_LINE.exec(line.trimEnd());
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? match?.[4])?.trim();
}

/** decode the value a field holds. a Shapes value is prose running through its lines, a target also reads in its
 * whole-backticked spelling, and any other field holds only a backticked value on its one line.
 * @param span - one field
 * @returns the decoded value, or undefined when the field holds prose
 */
export function fieldSpanValue(span: EntryFieldSpan): string | undefined {
  if (span.field === "Shapes") return shapesValue(span);
  if (span.field === "WU_Target" && span.continuation.length === 0) {
    const legacy = LEGACY_TARGET_ITEM.exec(span.item.trimEnd())?.[1]?.trim();
    if (legacy !== undefined) return legacy;
  }
  return backtickedFieldValue(span);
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

/** read the entry's stable managed identity
 * @param bytes - one entry's text
 * @param shape - the entry's list shape
 * @returns its valid lowercase eight-hex identity, if present
 */
export function readEntryId(bytes: string, shape: EntryListConfig["shape"] = "heading"): string | undefined {
  return entryStructure(bytes, shape).id;
}

/** find the start of document-level closed comments following an entry's content. a comment opener inside a closed
 * fence opens no comment.
 * @param block - entry block whose trailing closed comments are outside its content
 * @returns first trailing comment offset, or the block length when none follows
 */
export function entryContentEnd(block: string): number {
  if (!block.includes("<!--")) return block.length;
  const fences = closedFenceRanges(block);
  const comments: (readonly [number, number])[] = [];
  for (let at = block.indexOf("<!--"); at >= 0; at = block.indexOf("<!--", at)) {
    const fence = fences.find(([start, end]) => at >= start && at < end);
    if (fence !== undefined) {
      at = fence[1];
      continue;
    }
    const close = block.indexOf("-->", at + 4);
    if (close < 0) break;
    comments.push([at, close + 3]);
    at = close + 3;
  }
  let end = block.length;
  for (const [start, stop] of comments.reverse()) {
    if (block.slice(stop, end).trim().length > 0) break;
    end = start;
  }
  return end;
}

const STRUCTURE_CACHE_SIZE = 4096;
// entries repeat across one command's reads and writes, and a reading depends only on the bytes and the shape
const structures = new Map<string, EntryStructure>();
const WRAPPING_FIELDS: ReadonlySet<string> = new Set(["Shapes", "Disposition"]);
const LABELS = ENTRY_FIELD_LABELS.join("|");
// a line ARC would take for a managed field in any spelling, as an item or not
const FIELD_LIKE = new RegExp(`^[ \\t]*(?:[-*+][ \\t]+|\\d{1,9}[.)][ \\t]+)?(?:_(${LABELS}):_|\\*{1,2}(${LABELS}):\\*{1,2}|\`?(WU_Target):)`, "u");
const ITEM_LABEL = /^- (?:_([^\r\n]+?):_|`(WU_Target):)/u;
const MANAGED_ITEM = /^- _([A-Za-z_]+):_ `[^`]+`[ \t]*$/u;
const LEGACY_TARGET_ITEM = /^- `WU_Target:[ \t]*([^`]+)`(?:[ \t]+\((?:planned|provisional)\))?[ \t]*$/u;
const WRAPPING_ITEM = /^- _(Shapes|Disposition):_(?:[ \t]|$)/u;
const IDENTITY_ITEM = /^- _Id:_ `([0-9a-f]{8})`/u;
const MEMORY_IDENTITY = /^_Id:_ `([0-9a-f]{8})`[ \t]*$/u;

function opaqueRanges(tree: MarkdownNode): (readonly [number, number])[] {
  const ranges: (readonly [number, number])[] = [];
  const visit = (node: MarkdownNode): void => {
    const start = node.position?.start.offset, end = node.position?.end.offset;
    if ((node.type === "code" || node.type === "html") && start !== undefined && end !== undefined) ranges.push([start, end]);
    else if ("children" in node) for (const child of node.children) visit(child);
  };
  visit(tree);
  return ranges;
}

// a fence left open is ordinary text here, so it never hides what follows its entry
function closedFenceRanges(text: string): (readonly [number, number])[] {
  const ranges: (readonly [number, number])[] = [];
  const visit = (node: MarkdownNode): void => {
    const start = node.position?.start.offset, end = node.position?.end.offset;
    if (node.type === "code" && start !== undefined && end !== undefined) {
      const lines = text.slice(start, end).split(/\r?\n/u);
      const opener = /^[ \t]*(`{3,}|~{3,})/u.exec(lines[0] ?? "")?.[1];
      const closer = lines.length > 1 ? /^[ \t]*(`{3,}|~{3,})[ \t]*$/u.exec(lines.at(-1) ?? "")?.[1] : undefined;
      if (opener !== undefined && closer !== undefined && closer[0] === opener[0] && closer.length >= opener.length) ranges.push([start, end]);
    } else if ("children" in node) for (const child of node.children) visit(child);
  };
  visit(parseMarkdown(text));
  return ranges;
}

function maskRanges(content: string, ranges: readonly (readonly [number, number])[]): string {
  let masked = "";
  let at = 0;
  for (const [start, end] of ranges) {
    // one space per UTF-16 unit, so every offset holds
    masked += content.slice(at, start) + content.slice(start, end).replace(/[^\r\n]/g, " ");
    at = end;
  }
  return masked + content.slice(at);
}

function fieldLike(line: string): string | undefined {
  const match = FIELD_LIKE.exec(line);
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function quoted(line: string): string {
  const trimmed = line.trim();
  return `'${trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed}'`;
}

function wellFormedItem(field: string, line: string, oneLine: boolean): boolean {
  if (WRAPPING_FIELDS.has(field)) return WRAPPING_ITEM.exec(line)?.[1] === field;
  if (!oneLine) return false;
  return MANAGED_ITEM.exec(line)?.[1] === field || (field === "WU_Target" && LEGACY_TARGET_ITEM.test(line));
}

type ListItem = Extract<MarkdownNode, { type: "listItem" }>;

// an entry's lines as written and with code and comments hidden, which every step of its reading shares
interface EntryText {
  readonly bytes: string;
  readonly lines: readonly TextLine[];
  readonly visible: readonly TextLine[];
}

function headingStructure(bytes: string): EntryStructure {
  const tree = parseMarkdown(bytes);
  const text: EntryText = { bytes, lines: textLines(bytes), visible: textLines(maskRanges(bytes, opaqueRanges(tree))) };
  const { lines } = text;
  const headed = tree.children[0]?.type === "heading";
  const node = tree.children[headed ? 1 : 0];
  const items = node?.type === "list" && node.ordered !== true ? node.children : [];
  const reading = readDescriptorItems(text, items);
  const problems = [...reading.problems, ...strayFieldLines(text, reading.firstLines, headed ? 1 : 0), ...indentedOpening(lines, headed && items.length === 0)];
  const listEnd = node?.type === "list" && items.length > 0 ? node.position?.end.offset : undefined;
  return { spans: reading.spans, blockStart: items.length === 0 ? undefined : lines[lineIndexAt(lines, items[0]?.position?.start.offset ?? 0)]?.start,
    blockEnd: listEnd === undefined ? undefined : lines[lineIndexAt(lines, Math.max(0, listEnd - 1))]?.end,
    bodyStart: headed ? lines[0]?.end ?? bytes.length : 0, id: reading.id, problem: problems.length === 0 ? undefined : problems.join("; ") };
}

function readDescriptorItems(text: EntryText, items: readonly ListItem[]): { spans: EntryFieldSpan[]; problems: string[]; firstLines: Set<number>; id: string | undefined } {
  const reading = { spans: [] as EntryFieldSpan[], problems: [] as string[], firstLines: new Set<number>(), id: undefined as string | undefined };
  const seen = new Set<string>();
  for (const item of items) {
    const start = item.position?.start.offset ?? 0;
    const first = lineIndexAt(text.lines, start);
    const last = lineIndexAt(text.lines, Math.max(start, (item.position?.end.offset ?? start) - 1));
    reading.firstLines.add(first);
    const problem = itemProblem(text.lines[first]?.text ?? "", text.visible[first]?.text ?? "", first === last, seen);
    if (problem !== undefined) reading.problems.push(problem);
    const span = itemSpan(text, first, last);
    if (span === undefined) continue;
    if (span.field === "Id" && reading.id === undefined) reading.id = IDENTITY_ITEM.exec(text.lines[first]?.text ?? "")?.[1];
    reading.spans.push(span);
  }
  return reading;
}

function itemProblem(line: string, shown: string, oneLine: boolean, seen: Set<string>): string | undefined {
  const managed = fieldLike(shown);
  if (managed === undefined) return undefined;
  const repeated = seen.has(managed);
  seen.add(managed);
  if (repeated) return `the managed field ${managed} appears more than once in the descriptor list`;
  if (wellFormedItem(managed, line, oneLine)) return undefined;
  return `${quoted(line)} is not a ${managed} field ARC writes, which is ${WRAPPING_FIELDS.has(managed) ? `- _${managed}:_ <value>` : `- _${managed}:_ \`<value>\` alone on its line`}`;
}

function itemSpan(text: EntryText, first: number, last: number): EntryFieldSpan | undefined {
  const shown = text.visible[first]?.text ?? "";
  const label = ITEM_LABEL.exec(shown);
  const field = label?.[1] ?? label?.[2];
  if (label === null || field === undefined) return undefined;
  return { field, start: text.lines[first]?.start ?? 0, end: text.lines[last]?.end ?? text.bytes.length, item: shown,
    rest: shown.slice(label[0].length), continuation: text.visible.slice(first + 1, last + 1).map((line) => line.text) };
}

function strayFieldLines(text: EntryText, itemLines: ReadonlySet<number>, from: number): string[] {
  return text.visible.flatMap((line, index) => {
    const managed = index < from || itemLines.has(index) ? undefined : fieldLike(line.text);
    return managed === undefined ? [] : [`${quoted(text.lines[index]?.text ?? "")} names the managed field ${managed} outside the descriptor list under the heading, where it is never read`];
  });
}

function indentedOpening(lines: readonly TextLine[], listless: boolean): string[] {
  const opening = listless ? lines.slice(1).find((line) => line.text.trim() !== "") : undefined;
  // a descriptor list opened above indented text would take that text in as its own
  return opening !== undefined && /^(?: {2}|\t| \t)/u.test(opening.text) ? [`${quoted(opening.text)} starts the entry's text indented, so no descriptor list can open above it`] : [];
}

function headerStructure(bytes: string): EntryStructure {
  const lines = textLines(bytes);
  const texts = textLines(maskComments(bytes)).map((line) => line.text);
  const header = fieldHeaderSpans(texts).find((span) => span.problem === null);
  if (header === undefined) return { spans: [], blockStart: undefined, blockEnd: undefined, bodyStart: bytes.length, id: undefined, problem: undefined };
  const trigger = triggerEnd(texts, header.trigger);
  const spans: EntryFieldSpan[] = [];
  const problems: string[] = [];
  let index = trigger + 1;
  for (; index < lines.length && (lines[index]?.text ?? "").trim() !== ""; index++) {
    const line = lines[index] as TextLine;
    if (MEMORY_IDENTITY.test(line.text) && spans.length === 0) {
      spans.push({ field: "Id", start: line.start, end: line.end, item: line.text, rest: line.text.slice("_Id:_".length), continuation: [] });
    } else problems.push(`${quoted(line.text)} is not a header line ARC writes: after the removal trigger only _Id:_ \`<value>\` follows`);
  }
  const body = textLines(maskCodeAndComments(bytes)).slice(index);
  for (const line of body) if (/^[ \t]*(?:[-*+][ \t]+)?_Id:_/u.test(line.text)) problems.push(`${quoted(lines[lineIndexAt(lines, line.start)]?.text ?? "")} is an identity line in the memory's body, where it is never read`);
  const id = spans[0] === undefined ? undefined : MEMORY_IDENTITY.exec(spans[0].item)?.[1];
  return { spans, blockStart: undefined, blockEnd: undefined, bodyStart: lines[trigger]?.end ?? bytes.length, id, problem: problems.length === 0 ? undefined : problems.join("; ") };
}
