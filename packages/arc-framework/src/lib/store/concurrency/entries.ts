/** Lossless generic Markdown entry splitting and stable managed identity stamping. */
import type { Copies } from "./three-way.js";

/** the grammar of a list whose entries stand in sections that its caller names. `boldTitles` refuses an entry whose heading
 * has no bold title. */
export interface SectionListConfig {
  readonly shape: "heading" | "field-header";
  readonly sections: readonly string[];
  readonly managedFields?: readonly string[];
  readonly boldTitles?: true;
}
/** the grammar of a list whose headings are its items, in an order that means something. each second-level heading is an
 * outcome and each third-level one an entry, except that the second-level heading `lastList` opens the last list, whose
 * entries serve no outcome. the rest names the fields that an outcome, an entry and the text above the first item admit. */
export interface OutcomeListConfig {
  readonly shape: "outcomes";
  readonly lastList: string;
  readonly outcomeFields: readonly string[];
  readonly entryFields: readonly string[];
  readonly topFields: readonly string[];
  readonly confirmation: ConfirmationLine;
}
/** how a merge handles the line above an outcome list's first item that says when a person last stood behind its order. its
 * kind brings this along with the grammar, since the line is a field of its own, and the merge works out what it reads. */
export interface ConfirmationLine {
  /** takes the line out of the text above the first item, which has no blank line at its end */
  readonly take: (text: string) => TakenConfirmation;
  /** puts the line that was chosen, or one that says `unconfirmed`, back in that text once it is merged, in the place that a
   * copy gave it. `newline` is the line end for what it writes itself. */
  readonly put: (text: string, chosen: TakenConfirmation | "unconfirmed", taken: Copies<TakenConfirmation>, newline: string) => string;
}
/** the line that says when the order was confirmed, taken out of its text, where every part is empty when there is none */
export interface TakenConfirmation {
  /** the text without the line */
  readonly rest: string;
  /** a date, `unconfirmed`, or undefined when it says neither */
  readonly value: string | undefined;
  /** what stands after its label, comments aside, and the comments on it */
  readonly written: string;
  readonly comments: string;
  /** the whole line, over several when it wraps */
  readonly line: string;
  /** how many lines of `rest` stood above it, and the line ends and blank lines on each side of it */
  readonly at: number;
  readonly above: string;
  readonly below: string;
}
/** how a list is split into entries, told apart by `shape` */
export type EntryListConfig = SectionListConfig | OutcomeListConfig;
/** what one item of an outcome list is and, for an entry, where it stands: under an outcome, known by an ID that is missing
 * until that outcome has one, above every outcome, or in the last list. an entry in either of the last two serves none. */
export type ItemStanding =
  | { readonly role: "outcome" }
  | { readonly role: "entry"; readonly place: "under-outcome"; readonly outcome: string | undefined }
  | { readonly role: "entry"; readonly place: "above-outcomes" | "last-list" };
/** A detected entry, with its trailing separator kept separately from its identity-bearing bytes. */
export interface ListEntry {
  readonly kind: "entry";
  readonly section: string;
  readonly id: string | undefined;
  readonly bytes: string;
  readonly separator: string;
  /** set only in an outcome list, whose `section` is a heading to show a reader and never decides anything */
  readonly item?: ItemStanding;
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
  if (config.shape === "outcomes") return splitOutcomeList(content, config);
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
    parts.push({kind:"entry",section:started.section,id:readEntryId(bytes),bytes,separator});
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

/** the line end after a text's last line, with the blank lines below it */
export const BLANK_END = /(?:\r?\n[ \t]*)+$/u;

/** one stretch of an outcome list: the text above every heading, or a heading with everything below it to the next one */
export interface OutcomeBlock {
  readonly kind: "top" | "outcome" | "entry" | "last-list";
  readonly title: string;
  readonly start: number;
  readonly end: number;
}

const OUTCOME_HEADING = /^( {0,3})(#{2,3})(?=[ \t]|$)[ \t]*(.*)$/u;
const EMPTY_HEADING_TITLE = /^#*$/u;

/** find the first visible outcome or entry heading that cannot open an item in this text */
export function outcomeHeadingProblem(text: string): string | undefined {
  for (const line of maskComments(text).matchAll(/[^\n]+/gu)) {
    const [, indent, , title] = OUTCOME_HEADING.exec(line[0].trimEnd()) ?? [];
    if (indent === undefined || title === undefined) continue;
    const written = text.slice(line.index, line.index + line[0].length).replace(/\r$/u, "");
    if (!written.startsWith(indent + "#")) continue;
    if (indent !== "") return `Heading "${written}" is indented. Start it at the beginning of the line.`;
    if (EMPTY_HEADING_TITLE.test(title)) return `Heading "${written}" has no title. Give it a title.`;
  }
  return undefined;
}

/** find the stretches of an outcome list, which cover it whole
 * @param content - the document's text
 * @param config - its grammar
 * @returns each stretch in the document's order, the text above the first heading always first, empty or not
 */
export function outcomeBlocks(content: string, config: OutcomeListConfig): readonly OutcomeBlock[] {
  const starts: Omit<OutcomeBlock, "end">[] = [{ kind: "top", title: "", start: 0 }];
  for (const line of maskComments(content).matchAll(/[^\n]+/gu)) {
    const [, level, title] = /^(###?)\s+([\s\S]+)$/u.exec(line[0].trimEnd()) ?? [];
    if (title === undefined || EMPTY_HEADING_TITLE.test(title)) continue;
    starts.push({ kind: level === "###" ? "entry" : title === config.lastList ? "last-list" : "outcome", title, start: line.index });
  }
  return starts.map((block, index) => ({ ...block, end: starts[index + 1]?.start ?? content.length }));
}

function splitOutcomeList(content: string, config: OutcomeListConfig): SplitEntryList {
  const parts: (ListEntry | OutsideEntry)[] = [];
  let entryAt: Pick<ListEntry, "section" | "item"> = { section: "", item: { role: "entry", place: "above-outcomes" } };
  for (const { kind, title, start, end } of outcomeBlocks(content, config)) {
    const text = content.slice(start, end);
    if (kind === "last-list") entryAt = { section: title, item: { role: "entry", place: "last-list" } };
    if (kind === "top" || kind === "last-list") {
      if (text !== "") parts.push({ kind: "outside", bytes: text });
      continue;
    }
    const separator = BLANK_END.exec(text)?.[0] ?? "", bytes = text.slice(0, text.length - separator.length), id = readEntryId(bytes);
    if (kind === "entry") parts.push({ kind: "entry", ...entryAt, id, bytes, separator });
    else {
      parts.push({ kind: "entry", section: title, item: { role: "outcome" }, id, bytes, separator });
      entryAt = { section: title, item: { role: "entry", place: "under-outcome", outcome: id } };
    }
  }
  return { parts };
}

/** list the fields that an outcome list admits on its items, its outcomes' and its entries' alike
 * @param config - the list's grammar
 * @returns their labels, the ID's first
 */
export function itemFields(config: OutcomeListConfig): readonly string[] {
  return [...new Set(["Id", ...config.outcomeFields, ...config.entryFields])];
}

/** Reassemble a lossless entry split.
 * @param split - Ordered parts produced by the splitter.
 * @returns The document bytes in original order.
 */
export function rejoinEntryList(split: SplitEntryList): string {
  return split.parts.map((part) => part.bytes + (part.kind === "entry" ? part.separator : "")).join("");
}


function isEntryHeader(line: string, shape: SectionListConfig["shape"], fieldHeader: boolean): boolean {
  return shape === "heading" ? /^###\s/u.test(line) : fieldHeader;
}

interface FieldHeaderSpan {
  readonly start: number;
  readonly end: number;
  readonly trigger: number;
  readonly problem: "opening" | "ending" | null;
}

/** Recognize title paragraphs anchored by removal-trigger fields in comment-masked content.
 * A title is the paragraph immediately before its trigger, back to the previous blank line,
 * section heading or ---. It must open with ** and its last line must end with :**.
 * Interior text is opaque: nested bold, code spans and other inline Markdown have no parsing role.
 * Decoding joins its trimmed lines with single spaces. An unseparated **-opening line belongs
 * to the title; a non-** paragraph needs a blank line before the title. Bold-colon body lines
 * without a trigger do not start entries. Callers restrict recognition to their configured sections.
 * @param lines - Comment-masked document lines, preserving original line positions.
 * @returns Trigger-anchored paragraphs and any missing opening or ending delimiter.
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

/** Match one managed field at column 0, as a bullet or a field-header line, holding only its backticked value.
 * @param field - Literal field label.
 * @param value - Pattern the backticked value must match.
 * @returns A pattern whose first group is the value. A line begins and ends at a newline or the text's edge, as where a
 *   list is split into entries, so no other separator inside a line of prose starts a field.
 */
export function managedFieldLine(field: string, value = "[^`]*"): RegExp {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  // prose that names a field, nested examples and wrapped continuation lines are indented or go on, so never set it
  return new RegExp(`(?<![^\\n])(?:-[ \\t]+)?_${escaped}:_[ \\t]*(?:\\r?\\n[ \\t]+)?\`(${value})\`[ \\t]*\\r?(?![^\\n])`, "u");
}
/** An entry's identity field line */
export const ENTRY_ID_FIELD = managedFieldLine("Id", "[0-9a-f]{8}");

/** Read the stable managed entry field outside comment examples.
 * @param bytes - One entry's text.
 * @returns Its valid lowercase eight-hex identity, if present.
 */
export function readEntryId(bytes: string): string | undefined {
  return ENTRY_ID_FIELD.exec(maskComments(bytes))?.[1];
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
