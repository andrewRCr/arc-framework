/** lossless existing-entry edits and canonical newly inserted list fragments */
import { maskComments, rejoinEntryList, splitEntryList } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS, type EntryKind } from "../store/kinds/entry-configs.js";
import { ENTRY_FIELDS, matchInboxEntryTitle, readEntryField, writeEntryFields, writeRoutedFrom } from "../store/kinds/entry-fields.js";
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

/** apply the destination's field rules while retaining every unowned prose descriptor
 * @param raw - existing entry bytes
 * @param kind - destination grammar
 * @param stamps - the day and, where the write names one, the capturer, each set only on an entry that has none
 * @param source - list and section left, null on insertion
 * @returns entry bytes ready for insertion
 */
export function entryForDestination(raw: string, kind: EntryKind, stamps: { date: string; capturer: string | undefined }, source: RoutingCoordinate | null): string {
  const admitted: readonly string[] = ["Id", ...ENTRY_CONFIGS[kind].managedFields];
  const changes = Object.fromEntries(ENTRY_FIELDS.filter((field) => !admitted.includes(field) || field === "Cites").map((field) => [field, undefined])) as Record<string, string | undefined>;
  const visible = maskComments(raw);
  if (readEntryField(visible, "Created") === undefined) changes.Created = stamps.date;
  if (stamps.capturer !== undefined && readEntryField(visible, "Captured by") === undefined) changes["Captured by"] = stamps.capturer;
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
export function withoutEntry(content: string, kind: EntryKind, id: string): string {
  const split = splitEntryList(content, ENTRY_CONFIGS[kind]);
  const parts = split.parts.filter((part) => part.kind !== "entry" || part.id !== id);
  const remaining = rejoinEntryList({ parts });
  // the entry before a removed last one keeps its separator, which would leave the list ending in blank lines
  return parts.length === split.parts.length ? remaining : remaining.replace(TRAILING_LINE_ENDS, remaining.includes("\r\n") ? "\r\n" : "\n");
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
