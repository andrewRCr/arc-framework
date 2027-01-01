/** Production entry-list parsing, preserving unknown descriptors and surrounding bytes. */
import { fieldHeaderSpans, itemFields, maskComments, outcomeHeadingProblem, rejoinEntryList, splitEntryList, type EntryListConfig, type ItemStanding, type ListEntry, type OutcomeListConfig, type SplitEntryList } from "../concurrency/entries.js";
import { ENTRY_CONFIGS, type EntryListKind } from "./entry-configs.js";
import { entryVersion, fieldLines, invalidEntryFieldValue, matchInboxEntryTitle, readEntryField, readRemovalTrigger, openCommentAt, readWorkNames, validEntryFieldValue, type FieldLines } from "./entry-fields.js";

/** A split entry with only its kind's admitted fields decoded. */
export interface ParsedListEntry extends ListEntry {
  title: string;
  fields: Readonly<Record<string, string>>;
  version: string;
  /** only in an outcome list: the design units that the item's `Work` names, in order, none for an outcome */
  work?: readonly string[];
  /** only in an outcome list: the fields that the item holds and that belong to the other sort of item */
  misplaced?: readonly MisplacedField[];
}
/** a field on an item it does not belong to: an outcome's on an entry, or an entry's on an outcome. it sets nothing, and
 * `value` is what its line says, fit or not. */
export interface MisplacedField { field: string; value: string }
/** Full lossless document plus its interpreted entry rows. */
export interface ParsedEntryList extends SplitEntryList { entries: readonly ParsedListEntry[] }
/** one entry the kind's grammar refuses, kept in place and named for its reader */
export interface MalformedListEntry { section: string; item?: ItemStanding; id?: string; title: string; reason: string; bytes: string }
/** a document whose refused entries are set aside; every part, refused entries included, stays in place */
export interface ReadableEntryList extends ParsedEntryList { malformed: readonly MalformedListEntry[] }
type ParseResult = { success: true; data: ParsedEntryList } | { success: false; error: string; readable?: ReadableEntryList };

/** parse a kind's document; malformed memory headers are rejected before splitting
 * @param content - entire document
 * @param kind - owning kind
 * @returns lossless parts and decoded rows, or a diagnostic; when only some entries are refused, the diagnostic names
 * each and carries the rest as `readable`
 */
export function parseEntryList(content: string, kind: EntryListKind): ParseResult { return parseListText(content, ENTRY_CONFIGS[kind]); }

/** parse a document by its grammar alone, as `parseEntryList` parses a stored kind's
 * @param content - entire document
 * @param config - its grammar
 * @returns what `parseEntryList` returns
 */
export function parseListText(content: string, config: EntryListConfig): ParseResult {
  const headerError = config.shape === "field-header" ? memoryHeaderError(content) : undefined;
  if (headerError !== undefined) return { success: false, error: headerError };
  const split = splitEntryList(content, config);
  const entries: ParsedListEntry[] = [];
  const malformed: MalformedListEntry[] = [];
  for (const part of split.parts) {
    if (part.kind !== "entry") continue;
    const parsed = parseEntry(part, config);
    if (typeof parsed === "string") malformed.push(malformedEntry(part, config, parsed));
    else entries.push(parsed);
  }
  const refused = malformed.map(entry => `${describeMalformedEntry(entry)}: ${entry.reason}`);
  const wholeDocumentProblem = config.shape === "outcomes" ? invalidOutcomeHeading(split, config) ?? unclosedComment(split, config) : undefined;
  // an item boundary can be hidden, so the visible items may include another item's text
  if (wholeDocumentProblem !== undefined) return { success: false, error: [...refused, wholeDocumentProblem].join("; ") };
  if (malformed.length === 0) return { success: true, data: { ...split, entries } };
  const error = refused.join("; ");
  const repeated = repeatedIdentity(split.parts);
  if (repeated !== undefined) return { success: false, error: `${error}; Duplicate entry identity ${repeated}.` };
  return { success: false, error, readable: { ...split, entries, malformed } };
}
/** how to repair a list whose only defects are named entries */
export const MALFORMED_ENTRY_REMEDY = "Correct each named entry in the projected list and run arc save, then retry.";
/** read a kind's document, setting aside the entries its grammar refuses; whole-document defects still fail
 * @param content - entire document
 * @param kind - owning kind
 * @returns the readable entries with the refused ones named, or the whole-document diagnostic
 */
export function readEntryList(content: string, kind: EntryListKind): { success: true; data: ReadableEntryList } | { success: false; error: string } {
  const parsed = parseEntryList(content, kind);
  if (parsed.success) return { success: true, data: { ...parsed.data, malformed: [] } };
  return parsed.readable === undefined ? { success: false, error: parsed.error } : { success: true, data: parsed.readable };
}
/** name a refused entry by its identity, or by its title when the identity is unreadable
 * @param entry - refused entry
 * @returns a short label naming the entry and its section. an outcome's own heading stands in place of a section, unless it
 *   names the outcome already, and an entry above every outcome has neither.
 */
export function describeMalformedEntry(entry: Pick<MalformedListEntry, "id" | "title" | "section" | "item">): string {
  const outcome = entry.item?.role === "outcome", beside = outcome && entry.id === undefined ? "" : entry.section;
  return `${outcome ? "Outcome" : "Entry"} ${entry.id ?? `"${entry.title}"`}${beside === "" ? "" : ` (${beside})`}`;
}
/** Round-trip a parsed document without dropping unrecognized descriptors or outside bytes.
 * @param document - Lossless production parser result.
 * @returns Original document text.
 */
export function writeEntryList(document: ParsedEntryList): string { return rejoinEntryList(document); }

// a set-aside entry no longer passes the readers' uniqueness checks, so a repeat it shares must refuse the whole list
function repeatedIdentity(parts: SplitEntryList["parts"]): string | undefined {
  const seen = new Set<string>();
  for (const part of parts) {
    if (part.kind !== "entry" || part.id === undefined) continue;
    if (seen.has(part.id)) return part.id;
    seen.add(part.id);
  }
  return undefined;
}

function invalidOutcomeHeading({ parts }: SplitEntryList, config: OutcomeListConfig): string | undefined {
  for (const part of parts) {
    const problem = outcomeHeadingProblem(part.bytes);
    if (problem !== undefined) return `${outcomeTextPlace(part, config)}: ${problem}`;
  }
  return undefined;
}

function outcomeTextPlace(part: SplitEntryList["parts"][number], config: OutcomeListConfig): string {
  if (part.kind === "entry") return describeMalformedEntry(malformedEntry(part, config, ""));
  const title = /^##\s+([^\r\n]+)/u.exec(maskComments(part.bytes))?.[1]?.trimEnd();
  return title === config.lastList ? `The text under "${config.lastList}"` : "The text above the first item";
}

/** name the item of an outcome list, or the text around its items, that opens a comment and never closes it. it is the last
 * part of the document, since nothing below such a comment is read. */
function unclosedComment({ parts }: SplitEntryList, config: OutcomeListConfig): string | undefined {
  const last = parts.at(-1);
  if (last === undefined || openCommentAt(last.bytes) === null) return undefined;
  const place = outcomeTextPlace(last, config);
  return `${place} opens a comment and never closes it, which hides every item below it.`;
}

function malformedEntry(part: ListEntry, config: EntryListConfig, reason: string): MalformedListEntry {
  const visible = maskComments(part.bytes);
  const heading = visible.split("\n")[0] ?? "";
  const title = entryTitle(visible, config) ?? heading.replace(/^###\s*/u, "").trim();
  return { section: part.section, ...(part.item === undefined ? {} : { item: part.item }), ...(part.id === undefined ? {} : { id: part.id }), title, reason, bytes: part.bytes };
}

function entryTitle(visible: string, config: EntryListConfig): string | null {
  const heading = visible.split("\n")[0] ?? "";
  if (config.shape === "outcomes") return heading.replace(/^###?\s+/u, "").trim();
  return config.shape === "heading" ? completeHeadingTitle(heading) : completeFieldHeaderTitle(visible);
}

function parseEntry(part: ListEntry, config: EntryListConfig): ParsedListEntry | string {
  if (config.shape === "outcomes") return parseItem(part, config);
  const visible = maskComments(part.bytes);
  const heading = visible.split("\n")[0] ?? "";
  const title = entryTitle(visible, config);
  // Project captures historically admit any H3 heading; personal captures retain their bold-title contract.
  if (title === null && config.boldTitles === true) return `${part.section} entry missing bold title: ${heading} — a personal entry's heading is ### \`[ ]\` **<title>**.`;
  const fields: Record<string, string> = {};
  for (const field of ["Id", ...(config.managedFields ?? [])]) {
    const value = field === "Remove when" ? readRemovalTrigger(visible) : readEntryField(visible, field);
    if (value !== undefined) {
      if (!validEntryFieldValue(field, value)) return invalidEntryFieldValue(field, value);
      fields[field] = value;
    }
  }
  if (config.shape === "field-header" && fields["Remove when"] === undefined) return `Entry missing '_Remove when:_' trigger: ${title}`;
  return { ...part, title: title ?? heading.replace(/^###\s*/u, ""), fields, version: entryVersion(part) };
}

function parseItem(part: ListEntry, config: OutcomeListConfig): ParsedListEntry | string {
  const visible = maskComments(part.bytes), fields: Record<string, string> = {};
  const own = ["Id", ...(part.item?.role === "outcome" ? config.outcomeFields : config.entryFields)];
  const held = fieldLines(visible, itemFields(config)).filter(({ written }) => written !== "");
  for (const field of own) {
    const read = readEntryField(visible, field), value = read ?? held.find(line => line.field === field)?.written;
    if (value === undefined) continue;
    // what a line says in a form its field does not take, as a date without its backticks, is refused rather than passed over
    if (read === undefined || !validEntryFieldValue(field, value)) return invalidEntryFieldValue(field, value);
    if (field === "By") {
      const problem = laterByProblem(visible, held, value);
      if (problem !== undefined) return problem;
    }
    fields[field] = value;
  }
  return { ...part, title: entryTitle(visible, config) ?? "", fields, version: entryVersion(part), work: readWorkNames(fields.Work ?? "") ?? [],
    misplaced: held.filter(({ field }) => !own.includes(field)).map(({ field, written }) => ({ field, value: written })) };
}

function laterByProblem(visible: string, held: readonly FieldLines[], first: string): string | undefined {
  for (const { start, end, written } of held.filter(({ field }) => field === "By").slice(1)) {
    const date = readEntryField(visible.slice(start, end), "By");
    if (date === undefined || !validEntryFieldValue("By", date)) return invalidEntryFieldValue("By", date ?? written);
    if (date !== first) return `Invalid By entry value: ${date} — By takes one date.`;
  }
  return undefined;
}

function completeHeadingTitle(heading: string): string | null {
  // An enclosing bold heading can contain inline bold spans of its own.
  return /^###\s+(?:`?\[[ xX]\]`?\s+)?\*\*(.+)\*\*\s*$/u.exec(heading)?.[1]?.trim()
    ?? matchInboxEntryTitle(heading);
}

function completeFieldHeaderTitle(visible: string): string {
  const lines = visible.split(/\r?\n/u);
  const end = fieldHeaderSpans(lines).find(span => span.problem === null)?.end ?? 0;
  return lines.slice(0, end + 1).map(line => line.trim()).join(" ");
}

function memoryHeaderError(content: string): string | undefined {
  const lines = maskComments(content).split(/\r?\n/u);
  const paragraphs = new Map(fieldHeaderSpans(lines).map(span => [span.trigger, span]));
  let inMemories = false;
  for (const [index, line] of lines.entries()) {
    const boundary = line.trimEnd();
    if (boundary.startsWith("## ") || boundary === "---") inMemories = boundary === "## Memories";
    const paragraph = paragraphs.get(index);
    if (!inMemories || paragraph === undefined || paragraph.problem === null) continue;
    if (paragraph.problem === "opening") {
      return `Line ${paragraph.start + 1}: put a blank line before the title; removal triggers require a **Title:** paragraph.`;
    }
    return `Line ${paragraph.end + 1}: removal triggers require a **Title:** paragraph ending with :**.`;
  }
  return undefined;
}
