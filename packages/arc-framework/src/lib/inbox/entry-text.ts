/** lossless existing-entry edits and canonical newly inserted list fragments */
import { maskComments, rejoinEntryList, splitEntryList } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS, type EntryKind } from "../store/kinds/entry-configs.js";
import { ENTRY_FIELDS, matchInboxEntryTitle, readEntryField, validEntryFieldValue, writeEntryFields, writeRoutedFrom, type EntryField } from "../store/kinds/entry-fields.js";
import type { RoutingCoordinate } from "./receipts.js";

const TRAILING_LINE_ENDS = /(?:\r?\n[ \t]*)+$/u;

/** find a comment that a text opens and never closes, which hides everything after it in its list
 * @param text - an entry's text, one value of it, or a whole list
 * @returns where the comment starts, or null when every comment is closed
 */
export function openCommentAt(text: string): number | null {
  const last = [...text.matchAll(/<!--[\s\S]*?(-->|$)/gu)].at(-1);
  return last === undefined || last[1] === "-->" ? null : last.index;
}

/** what an entry says about its own past, which a copy of its text does not bring to a new one */
const OWN_HISTORY: readonly string[] = ["Created", "Captured by", "Reviewed", "Hold"];

/** find a field that a list of this kind keeps and whose value it refuses, as an entry can bring one from a list that does
 * not keep the field and so never read it
 * @param raw - existing entry bytes
 * @param kind - destination grammar
 * @returns the field with its value and the line it starts on, or null when the destination can take every one
 */
export function unfitField(raw: string, kind: EntryKind): { field: EntryField; value: string; line: string } | null {
  const admitted: readonly string[] = ENTRY_CONFIGS[kind].managedFields, visible = maskComments(raw);
  for (const field of ENTRY_FIELDS) {
    // a move writes no citation of its source's
    const value = field === "Cites" || !admitted.includes(field) ? undefined : readEntryField(visible, field);
    if (value === undefined || validEntryFieldValue(field, value)) continue;
    const label = new RegExp(`^(?:-[ \\t]+)?[_\`]?${field}:`, "u");
    return { field, value, line: visible.split("\n").find(line => label.test(line))?.trim() ?? "" };
  }
  return null;
}

/** apply the destination's field rules while retaining every unowned prose descriptor
 * @param raw - existing entry bytes, or an added entry's text
 * @param kind - destination grammar
 * @param stamps - the entry's ID, the day and, where the write names one, the capturer. a moved entry takes the day and
 * the capturer only where it has none; an added one takes them always, and keeps no other history from its text
 * @param source - list and section left, null on insertion
 * @returns entry bytes ready for insertion
 */
export function entryForDestination(raw: string, kind: EntryKind, stamps: { id: string; date?: string; capturer: string | undefined }, source: RoutingCoordinate | null): string {
  const admitted: readonly string[] = ENTRY_CONFIGS[kind].managedFields;
  const dropped = ENTRY_FIELDS.filter((field) => !admitted.includes(field) || field === "Cites" || (source === null && OWN_HISTORY.includes(field)));
  const changes: Record<string, string | undefined> = { ...Object.fromEntries(dropped.map((field) => [field, undefined])), Id: stamps.id };
  const visible = maskComments(raw), lacks = (field: string): boolean => source === null || readEntryField(visible, field) === undefined;
  if (stamps.date !== undefined && lacks("Created")) changes.Created = stamps.date;
  if (stamps.capturer !== undefined && lacks("Captured by")) changes["Captured by"] = stamps.capturer;
  const rewritten = writeEntryFields(writeRoutedFrom(entryHeadingForDestination(raw, kind)), changes);
  const origin = kind === "work-item/inbound" && source !== null ? describeOrigin(source) : undefined;
  return writeRoutedFrom(rewritten, origin);
}

/** adapt a moved heading to the destination grammar, retaining any checkbox and remaining bytes
 * @param raw - admitted source entry
 * @param kind - destination grammar
 * @returns personal captures use bold titles; other destinations retain their heading
 */
export function entryHeadingForDestination(raw: string, kind: EntryKind): string {
  const visible = maskComments(raw).split("\n")[0] ?? "";
  if (kind !== "personal/inbox" || matchInboxEntryTitle(visible) !== null) return raw;
  const prefix = /^###[ \t]+(?:`?\[[ xX]\]`?[ \t]+)?/u.exec(visible)?.[0];
  if (prefix === undefined) return raw;
  const end = visible.trimEnd().length;
  return `${raw.slice(0, prefix.length)}**${raw.slice(prefix.length, end)}**${raw.slice(end)}`;
}

function describeOrigin(source: RoutingCoordinate): string {
  return `${source.list}${source.list === "personal" ? ` (${source.identity ?? "unknown"})` : ""}${source.section === undefined ? "" : ` \u00a7 ${source.section}`}`;
}

/** remove exactly one identity-bearing entry from the caller's observed document
 * @param content - observed complete list
 * @param kind - its declared grammar
 * @param id - entry identity
 * @returns the remaining original bytes, with any blank lines at its end reduced to one newline once an entry is removed
 */
export function withoutEntry(content: string, kind: EntryKind, id: string): string { return withoutEntries(content, kind, new Set([id])); }

/** remove every entry named, as `withoutEntry` removes one
 * @param content - observed complete list
 * @param kind - its declared grammar
 * @param ids - the entries' identities
 */
export function withoutEntries(content: string, kind: EntryKind, ids: ReadonlySet<string>): string {
  const split = splitEntryList(content, ENTRY_CONFIGS[kind]);
  const parts = split.parts.filter((part) => part.kind !== "entry" || part.id === undefined || !ids.has(part.id));
  const remaining = rejoinEntryList({ parts });
  // the entry before a removed last one keeps its separator, which would leave the list ending in blank lines
  return parts.length === split.parts.length ? remaining : remaining.replace(TRAILING_LINE_ENDS, remaining.includes("\r\n") ? "\r\n" : "\n");
}
/** put each entry named in place of the one that has its ID, leaving everything else in the document as it is
 * @param content - observed complete list
 * @param kind - its declared grammar
 * @param replacements - the new bytes by the entry's ID, without surrounding separators
 * @returns the document, with each replaced entry's own separator after its new bytes
 */
export function replaceEntries(content: string, kind: EntryKind, replacements: ReadonlyMap<string, string>): string {
  const { parts } = splitEntryList(content, ENTRY_CONFIGS[kind]);
  return rejoinEntryList({ parts: parts.map(part => part.kind === "entry" && part.id !== undefined ? { ...part, bytes: replacements.get(part.id) ?? part.bytes } : part) });
}
/** insert an entry in the explicitly selected section, preserving every existing byte but blank lines at the join
 * @param content - destination list, empty for a newly created list
 * @param section - declared section name
 * @param raw - entry bytes without surrounding separators
 * @returns the list with the new entry at its section's end, set apart by one blank line
 */
export function appendEntry(content: string, section: string, raw: string): string {
  const visible = [...maskComments(content).matchAll(/[^\n]*(?:\n|$)/gu)].filter((line) => line[0].length > 0);
  const header = visible.findIndex((line) => line[0].trimEnd() === `## ${section}`);
  if (header < 0) return `${separate(content)}## ${section}\n\n${raw}\n`;
  const boundary = visible.slice(header + 1).find((line) => /^## |^---\s*$/u.test(line[0].trimEnd()));
  const position = boundary?.index ?? content.length;
  const rest = content.slice(position);
  return `${separate(content.slice(0, position))}${raw}${rest.length === 0 ? "\n" : `\n\n${rest}`}`;
}

function separate(content: string): string { return content.length === 0 ? content : `${content.replace(TRAILING_LINE_ENDS, "")}\n\n`; }
