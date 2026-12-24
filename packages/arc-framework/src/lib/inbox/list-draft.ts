/** a list as a request is changing it: every entry it will hold, and the one write that gets it there */
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import type { Mutation } from "../store/write.js";
import { appendEntry, replaceEntries, withoutEntries } from "./entry-text.js";
import { readBackLists, type UnfitEntry, type WrittenEntry } from "./list-readback.js";
import type { ResolvedEntryList } from "./lists.js";
import type { InboxRow } from "./types.js";

/** what a list's text loses and gains. `replaced` holds new bytes by the entry's ID, and `added` goes to its section's end, in order. */
export interface ListRewrite { removed?: ReadonlySet<string>; replaced?: ReadonlyMap<string, string>; added?: readonly { section: string; raw: string }[] }

/** write a list with all of its changes at once
 * @param list - the list as it was read
 * @param change - what it loses and gains; an entry taken out can come back as an added one
 * @returns one write over the version read, with every other byte as it was but blank lines where entries went or came
 */
export function rewriteList({ reference, saved, kind }: ResolvedEntryList, { removed = new Set(), replaced = new Map(), added = [] }: ListRewrite): Mutation {
  let content = saved?.content ?? "";
  if (replaced.size > 0) content = replaceEntries(content, kind, replaced);
  if (removed.size > 0) content = withoutEntries(content, kind, removed);
  for (const section of new Set(added.map(entry => entry.section))) {
    content = appendEntry(content, section, added.filter(entry => entry.section === section).map(({ raw }) => raw).join("\n\n"));
  }
  return { action: "put", reference, content, expected: saved?.version ?? null };
}

/** an entry as a list shows it, or will once the request is written */
export type DraftRow = Pick<InboxRow, "id" | "title" | "section" | "raw" | "version" | "fields">;

/** a list between its reading and its one write. `rows` is what it holds after the changes so far, by ID. */
export interface ListDraft {
  readonly list: ResolvedEntryList; readonly rows: Map<string, DraftRow>;
  readonly removed: Set<string>; readonly written: Map<string, WrittenEntry & { replaces: boolean }>;
}

/** start from a list as it was read
 * @param list - the list
 * @param rows - its entries
 */
export function draftList(list: ResolvedEntryList, rows: readonly InboxRow[]): ListDraft {
  return { list, rows: new Map(rows.map(row => [row.id, row])), removed: new Set(), written: new Map() };
}

/** take out an entry that the list held when it was read */
export function takeOut({ rows, removed }: ListDraft, id: string): void {
  rows.delete(id);
  removed.add(id);
}

/** put an entry in the list: in place of the one that has its ID, or else at its section's end
 * @param draft - the list
 * @param entry - the entry as it is to stand there, and what it was asked to say
 * @param read - the same entry as `readWritten` read it
 */
export function putIn({ rows, written }: ListDraft, entry: WrittenEntry, { title, version, fields }: ParsedListEntry): void {
  const { id, section, raw } = entry;
  written.set(id, { ...entry, replaces: written.get(id)?.replaces ?? rows.has(id) });
  rows.set(id, { id, section, raw, title, version, fields });
}

/** write the list out, and read it back before it is sent
 * @param draft - the list with all of its changes
 * @returns the write, null for a list left as it was; or the entry at fault when the list would not read as asked
 */
export function finishDraft({ list, removed, written }: ListDraft): { write: Mutation | null; unfit: UnfitEntry | null } {
  if (removed.size === 0 && written.size === 0) return { write: null, unfit: null };
  const entries = [...written.values()];
  const write = rewriteList(list, { removed, replaced: new Map(entries.filter(({ replaces }) => replaces).map(({ id, raw }) => [id, raw])),
    added: entries.filter(({ replaces }) => !replaces) });
  return { write, unfit: readBackLists([write], [{ list, written: entries, removed: [...removed] }]) };
}
