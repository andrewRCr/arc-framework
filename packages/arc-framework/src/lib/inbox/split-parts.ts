/** the parts that take an entry's place when it is split, given as Markdown entries */
import { maskComments, rejoinEntryList, type ListEntry, type SplitEntryList } from "../store/concurrency/entries.js";
import { insertEntryId } from "../store/concurrency/stamp.js";
import { ENTRY_CONFIGS, type EntryKind } from "../store/kinds/entry-configs.js";
import { changeEntryFields, drawEntryId, readRoutedFrom, writeRoutedFrom } from "../store/kinds/entry-fields.js";
import { parseEntryList } from "../store/kinds/entry-list.js";
import { openCommentAt } from "./entry-text.js";
import type { WrittenEntry } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import type { InboxOutcome, InboxRow } from "./types.js";

/** read the parts and write on each what it keeps from the entry they replace: its dates, who captured it and the list it
 * came from. the entry's ID stays on the part that carries it, or on the first when none does, and the others get new ones.
 * a part may say `Hold` only where it keeps the ID of an entry that did.
 * @param given - the parts' text. comments beside the parts are kept.
 * @param row - the entry to be split
 * @param list - its list, whose IDs the new ones must not repeat
 * @param random - independent draws from zero up to one
 * @returns the bytes that take the entry's place, and each part in them; or `invalid-text` for the whole split
 */
export function readParts(given: string, row: InboxRow, list: ResolvedEntryList, random: () => number): InboxOutcome<{ raw: string; written: WrittenEntry[] }> {
  const newline = row.raw.includes("\r\n") ? "\r\n" : "\n", text = given.replace(/\r?\n/gu, newline), open = openCommentAt(text);
  if (open !== null) return failure("invalid-text", `The parts open a comment and never close it, which would hide what follows it: ${text.slice(open).split(newline)[0] ?? ""}`,
    "Close the comment with `-->`, or take it out, then retry.");
  const header = `## ${row.section}${newline}${newline}`, parsed = parseEntryList(`${header}${text}`, list.kind);
  if (!parsed.success) return failure("invalid-text", `A part cannot be read. ${parsed.error}`, "Correct that part, then retry with every part.");
  const { entries, parts } = parsed.data, stray = textBeside({ parts }, header.length);
  if (stray !== undefined) return failure("invalid-text", `The parts have a line outside every entry: ${stray}`, "Put it under a part's heading or leave it out, then retry. Every part stays in the entry's own section.");
  if (entries.length < 2) return failure("invalid-text", `A split needs at least two parts, and the text has ${entries.length === 1 ? "one" : "none"}.`,
    "Give each part a `###` heading of its own. To change the entry without splitting it, use `arc entry edit`.");
  const listed = rowsInList(list), carriers = entries.filter(({ id }) => id === row.id);
  if (listed.status === "refused") return listed;
  if (carriers.length > 1) return failure("invalid-text", `${carriers.length} parts carry the ID ${row.id}: ${carriers.map(({ title }) => title).join(", ")}.`, "Leave the `_Id:_` line on the one part that is to keep it, then retry.");
  return { status: "ok", result: writeParts(parts, carriers[0]?.bytes, { row, kind: list.kind, newline, start: header.length,
    draw: idDrawer(listed.result, random) }) };
}

/** the first line that says something outside the entries, where comments say nothing */
function textBeside({ parts }: SplitEntryList, start: number): string | undefined {
  return parts.flatMap((part, index) => part.kind === "entry" ? [] : maskComments(part.bytes).slice(index === 0 ? start : 0).split("\n")).find(line => line.trim() !== "")?.trim();
}

function idDrawer(listed: readonly InboxRow[], random: () => number): () => string {
  const used = new Set(listed.map(({ id }) => id));
  return () => {
    const id = drawEntryId(used, random);
    used.add(id);
    return id;
  };
}

/** write each part in its place; the ID stays on the part with the carrier's bytes, or on the first where none is given */
function writeParts(parts: SplitEntryList["parts"], carrier: string | undefined, { row, kind, newline, start, draw }: { row: InboxRow; kind: EntryKind;
  newline: string; start: number; draw: () => string }): { raw: string; written: WrittenEntry[] } {
  const written: WrittenEntry[] = [];
  const placed = parts.map(part => {
    if (part.kind !== "entry") return part;
    const keeps = carrier === undefined ? written.length === 0 : part.bytes === carrier, id = keeps ? row.id : draw();
    const bytes = writePart(part, id, row, kind);
    written.push({ id, section: row.section, raw: bytes });
    return { ...part, bytes, separator: part.separator.split("\n").length > 2 ? part.separator : `${newline}${newline}` };
  });
  return { raw: rejoinEntryList({ parts: placed }).slice(start).replace(/(?:\r?\n[ \t]*)+$/u, ""), written };
}

function writePart(part: ListEntry, id: string, { id: original, raw, fields, held }: InboxRow, kind: EntryKind): string {
  const identified = part.id === undefined ? insertEntryId(part, ENTRY_CONFIGS[kind], id) : changeEntryFields(part.bytes, { Id: id });
  const kept = changeEntryFields(identified, { Created: fields.Created, "Captured by": fields["Captured by"], Reviewed: fields.Reviewed,
    ...(held && id === original ? {} : { Hold: undefined }) });
  return writeRoutedFrom(kept, readRoutedFrom(raw));
}
