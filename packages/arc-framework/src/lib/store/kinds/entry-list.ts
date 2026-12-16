/** Production entry-list parsing, preserving unknown descriptors and surrounding bytes. */
import { fieldHeaderSpans, maskComments, rejoinEntryList, splitEntryList, type ListEntry, type SplitEntryList } from "../concurrency/entries.js";
import { ENTRY_CONFIGS, type EntryKind } from "./entry-configs.js";
import { entryVersion, invalidEntryFieldValue, matchInboxEntryTitle, readEntryField, readRemovalTrigger, validEntryFieldValue } from "./entry-fields.js";

/** A split entry with only its kind's admitted fields decoded. */
export interface ParsedListEntry extends ListEntry {
  title: string;
  fields: Readonly<Record<string, string>>;
  version: string;
}
/** Full lossless document plus its interpreted entry rows. */
export interface ParsedEntryList extends SplitEntryList { entries: readonly ParsedListEntry[] }
/** one entry the kind's grammar refuses, kept in place and named for its reader */
export interface MalformedListEntry { section: string; id?: string; title: string; reason: string; bytes: string }
/** a document whose refused entries are set aside; every part, refused entries included, stays in place */
export interface ReadableEntryList extends ParsedEntryList { malformed: readonly MalformedListEntry[] }
type ParseResult = { success: true; data: ParsedEntryList } | { success: false; error: string; readable?: ReadableEntryList };

/** parse a kind's document; malformed memory headers are rejected before splitting
 * @param content - entire document
 * @param kind - owning kind
 * @returns lossless parts and decoded rows, or a diagnostic; when only some entries are refused, the diagnostic names
 * each and carries the rest as `readable`
 */
export function parseEntryList(content: string, kind: EntryKind): ParseResult {
  const config = ENTRY_CONFIGS[kind];
  const headerError = config.shape === "field-header" ? memoryHeaderError(content) : undefined;
  if (headerError !== undefined) return { success: false, error: headerError };
  const split = splitEntryList(content, config);
  const entries: ParsedListEntry[] = [];
  const malformed: MalformedListEntry[] = [];
  for (const part of split.parts) {
    if (part.kind !== "entry") continue;
    const parsed = parseEntry(part, kind);
    if (typeof parsed === "string") malformed.push(malformedEntry(part, kind, parsed));
    else entries.push(parsed);
  }
  if (malformed.length === 0) return { success: true, data: { ...split, entries } };
  const error = malformed.map(entry => `${describeMalformedEntry(entry)}: ${entry.reason}`).join("; ");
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
export function readEntryList(content: string, kind: EntryKind): { success: true; data: ReadableEntryList } | { success: false; error: string } {
  const parsed = parseEntryList(content, kind);
  if (parsed.success) return { success: true, data: { ...parsed.data, malformed: [] } };
  return parsed.readable === undefined ? { success: false, error: parsed.error } : { success: true, data: parsed.readable };
}
/** name a refused entry by its identity, or by its title when the identity is unreadable
 * @param entry - refused entry
 * @returns a short label naming the entry and its section
 */
export function describeMalformedEntry(entry: Pick<MalformedListEntry, "id" | "title" | "section">): string {
  return `Entry ${entry.id ?? `"${entry.title}"`} (${entry.section})`;
}
/** rejoin a kind's document without the entries its grammar refuses, keeping every other byte in place
 * @param content - entire document
 * @param kind - owning kind
 * @returns the document text with each refused entry's bytes left out
 */
export function withoutSetAsideEntries(content: string, kind: EntryKind): string {
  return splitEntryList(content, ENTRY_CONFIGS[kind]).parts.map((part) => part.kind === "outside" ? part.bytes
    : `${typeof parseEntry(part, kind) === "string" ? "" : part.bytes}${part.separator}`).join("");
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

function malformedEntry(part: ListEntry, kind: EntryKind, reason: string): MalformedListEntry {
  const visible = maskComments(part.bytes);
  const heading = visible.split("\n")[0] ?? "";
  const title = entryTitle(visible, kind) ?? heading.replace(/^###\s*/u, "").trim();
  return { section: part.section, ...(part.id === undefined ? {} : { id: part.id }), title, reason, bytes: part.bytes };
}

function entryTitle(visible: string, kind: EntryKind): string | null {
  const heading = visible.split("\n")[0] ?? "";
  return ENTRY_CONFIGS[kind].shape === "heading" ? completeHeadingTitle(heading) : completeFieldHeaderTitle(visible);
}

function parseEntry(part: ListEntry, kind: EntryKind): ParsedListEntry | string {
  const config = ENTRY_CONFIGS[kind];
  const visible = maskComments(part.bytes);
  const heading = visible.split("\n")[0] ?? "";
  const title = entryTitle(visible, kind);
  // Project captures historically admit any H3 heading; personal captures retain their bold-title contract.
  if (title === null && kind === "personal/inbox") return `${part.section} entry missing bold title: ${heading} — a personal entry's heading is ### \`[ ]\` **<title>**.`;
  const fields: Record<string, string> = {};
  for (const field of ["Id", ...config.managedFields]) {
    const value = field === "Remove when" ? readRemovalTrigger(visible) : readEntryField(visible, field);
    if (value !== undefined) {
      if (!validEntryFieldValue(field, value)) return invalidEntryFieldValue(field, value);
      fields[field] = value;
    }
  }
  if (config.shape === "field-header" && fields["Remove when"] === undefined) return `Entry missing '_Remove when:_' trigger: ${title}`;
  return { ...part, title: title ?? heading.replace(/^###\s*/u, ""), fields, version: entryVersion(part) };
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
