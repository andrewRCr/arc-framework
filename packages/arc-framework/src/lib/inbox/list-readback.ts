/** the check that a list will hold just what a write was asked for, made on the text before it is written */
import { rejoinEntryList, splitEntryList, type ListEntry } from "../store/concurrency/entries.js";
import { sameReference } from "../store/identity.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { entryVersion } from "../store/kinds/entry-fields.js";
import { parseEntryList, type ParsedListEntry } from "../store/kinds/entry-list.js";
import type { Mutation } from "../store/write.js";
import { memberOf, readingCommand } from "./direction-name.js";
import { hasEntryOptions, type EntryOptions } from "./entry-options.js";
import { openCommentAt } from "./entry-text.js";
import type { EntryVerdict, LeftVerdict } from "./left-entry.js";
import { isDirection, type NamedList, type ResolvedEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import { leaveHiding } from "./removal.js";
import type { InboxRow } from "./types.js";

/** an entry that a write puts in a list, or puts back there changed. `options` are what it must say. */
export interface WrittenEntry { id: string; section: string; raw: string; options?: { asked: EntryOptions; since: string } }

/** one list a write changes: as it was read, and the entries that are to be written in it and taken out of it */
export interface ListChange { list: ResolvedEntryList; written: readonly WrittenEntry[]; removed: readonly string[] }

/** the entry to leave, by its ID in the list where the check failed, and why */
export interface UnfitEntry { id: string; verdict: LeftVerdict }

/** read each changed list back from the writes that change it: it must hold every written entry whole, in its section
 * and saying what was asked for, no entry that was taken out, and every other entry as it was
 * @param writes - the prepared writes, before they are sent
 * @param changes - what they are to do to each list
 * @returns the first entry that cannot be written as asked, with an `invalid-text` refusal that names the entry already
 * in the list when that one is the cause; or null when every list reads back as it should
 */
export function readBackLists(writes: readonly Mutation[], changes: readonly ListChange[]): UnfitEntry | null {
  for (const change of changes) {
    const write = writes.find(({ reference }) => sameReference(reference, change.list.reference));
    if (write?.action !== "put") continue;
    const unfit = readBackList(write.content, change);
    if (unfit !== null) return unfit;
  }
  return null;
}

/** read a move of one entry back from both of its lists
 * @param move - the lists and the entry as they were read, and the section the entry goes to
 * @param prepared - the move's writes, and the entry as its destination is to hold it
 * @returns an `invalid-text` refusal when the entry would be hidden, or would hide or take along another; otherwise null
 */
export function readBackMove({ source, destination, entry, section }: { source: ResolvedEntryList; destination: ResolvedEntryList; entry: InboxRow; section: string },
  { writes, raw }: { writes: readonly Mutation[]; raw: string }): LeftVerdict | null {
  const hiding = leaveHiding(source, entry);
  if (hiding !== null) return hiding;
  return readBackLists(writes, [{ list: destination, written: [{ id: entry.id, section, raw }], removed: [] },
    { list: source, written: [], removed: [entry.id] }])?.verdict ?? null;
}

function readBackList(content: string, change: ListChange): UnfitEntry | null {
  const { list, written, removed } = change, after = entriesIn(content, list);
  for (const entry of written) {
    const alone = readWritten(entry, list);
    if (alone.status === "refused") return { id: entry.id, verdict: alone };
    const landed = after.filter(({ id }) => id === entry.id);
    if (landed.length !== 1 || !landed.every(found => entryVersion(found) === alone.result.version)) return { id: entry.id, verdict: refuseHidden(entry.id, list) };
  }
  const leaving = new Set([...removed, ...written.map(({ id }) => id)]);
  const others = entriesIn(list.saved?.content ?? "", list).filter(({ id }) => id === undefined || !leaving.has(id));
  const kept = after.filter(({ id }) => !written.some(entry => entry.id === id));
  const asItWas = kept.length === others.length && kept.every((entry, index) => {
    const other = others[index];
    return other !== undefined && entry.id === other.id && entryVersion(entry) === entryVersion(other);
  });
  const id = written[0]?.id ?? removed[0];
  return asItWas || id === undefined ? null : { id, verdict: refuseHidden(id, list) };
}

function entriesIn(content: string, { kind }: ResolvedEntryList): ListEntry[] {
  return splitEntryList(content, ENTRY_CONFIGS[kind]).parts.filter(part => part.kind === "entry");
}

/** read a written entry by itself, so that what it lacks there is its own fault and not its list's
 * @param entry - the entry, its section and what it must say
 * @param list - the list it is to be in
 * @returns the entry as that list will show it, or an `invalid-text` refusal
 */
export function readWritten({ id, section, raw, options }: WrittenEntry, { kind, selector }: ResolvedEntryList): EntryVerdict<ParsedListEntry> {
  if (openCommentAt(raw) !== null) return failure("invalid-text", `The text of entry ${id} opens a comment and never closes it, which would hide what follows it in ${selector}.`,
    "Close the comment with `-->`, or take it out, then retry with the corrected entry.");
  const parsed = parseEntryList(`## ${section}\n\n${raw}\n`, kind), entry = parsed.success && parsed.data.entries.length === 1 ? parsed.data.entries[0] : undefined;
  if (entry?.id === id && (options === undefined || hasEntryOptions(entry.bytes, options.asked, options.since))) return { status: "ok", result: entry };
  return failure("invalid-text", `Entry ${id} would not read back from ${selector} as one entry with all that was asked for.`, "Change the text or the value that reads as something else, then retry.");
}

/** refuse a write after which its list would not read as asked
 * @param id - the entry it writes
 * @param list - the list as it was read
 * @returns an `invalid-text` refusal, which names the entry already there when that one hides the rest
 */
export function refuseHidden(id: string, list: NamedList): LeftVerdict {
  const holder = commentHolder(list);
  if (holder === null) return failure("invalid-text", `Writing ${isDirection(list) ? "item" : "entry"} ${id} would change how the rest of ${list.selector} reads.`,
    isDirection(list) ? `Read the order as it stands with \`${readingCommand(list.selector)}\`, correct the text of the item, then retry.` : "Leave this entry where it is, and correct its text before you retry.");
  return failure("invalid-text", `${holder} opens a comment and never closes it, which would hide ${isDirection(list) ? "item" : "entry"} ${id} after it.`,
    "Close that comment in the projected list and run arc save, then retry.");
}

/** name what opens the comment that a list, as it was read, never closes */
function commentHolder(list: NamedList): string | null {
  const content = list.saved?.content ?? "", at = openCommentAt(content);
  if (at === null) return null;
  let offset = 0;
  for (const part of splitEntryList(content, ENTRY_CONFIGS[list.kind]).parts) {
    offset += rejoinEntryList({ parts: [part] }).length;
    if (at < offset) return part.kind === "entry" ? `${memberOf(list.selector)} ${list.selector}:${part.id ?? "without an ID"} (${titleOf(part, list)})` : `Text beside the ${isDirection(list) ? "items" : "entries"} of ${list.selector}`;
  }
  return null;
}

function titleOf(entry: ListEntry, { kind }: NamedList): string {
  const parsed = parseEntryList(`## ${entry.section}\n\n${entry.bytes}\n`, kind);
  // in a direction document the section above the entry is an item of its own
  return (parsed.success ? parsed.data.entries.at(-1)?.title : undefined) ?? "unreadable title";
}
