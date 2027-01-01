/** the insertion form of arc route: one new entry, given as Markdown */
import { localCalendarDate } from "../local-calendar-date.js";
import { maskComments, type SplitEntryList } from "../store/concurrency/entries.js";
import { drawEntryId, readEntryField } from "../store/kinds/entry-fields.js";
import { parseEntryList } from "../store/kinds/entry-list.js";
import { acceptsEntries, destinationSection } from "./admission.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision } from "./decision.js";
import { keepsEntryOptions, type EntryOptions } from "./entry-options.js";
import { openCommentAt } from "./entry-text.js";
import { readBackLists } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { prepareEntryMove, type PreparedEntryMove } from "./mover.js";
import { failure } from "./refusals.js";
import { templateCommand } from "./route-template.js";
import type { InboxContext, InboxOutcome, InboxRow, InboxWarning } from "./types.js";
import { warnOfWaits } from "./wait-warnings.js";

/** where a new entry goes, its text, and the labels, opening and decision to write on it */
export interface InsertRequest { to: string; section?: string; content: string; options: EntryOptions }

/** what an insertion reads and plans. its entry is new whatever the text says, so the request names none and decides
 * nothing about those already listed: it observes only the record that says whether the destination takes entries.
 * @param request - destination and entry text
 * @param context - store, identity, clock and random source
 */
export function insertDecision(request: InsertRequest, context: InboxContext): InboxDecision<never, ResolvedEntryList, never, PreparedEntryMove & { warnings: InboxWarning[] }> {
  return {
    entries: [], whenLeft: "write-nothing", judge: entry => entry,
    async read() {
      const destination = await resolveEntryList(request.to, context);
      if (destination.status === "refused") return destination;
      return { status: "ok", result: { records: destination.result, observed: listRecords(destination.result).filter(({ reference }) => reference !== destination.result.reference) } };
    },
    async plan(_passed, destination) {
      const prepared = await prepareInsert(request, destination, context);
      if (prepared.status === "refused") return prepared;
      const { entryId, raw, writes } = prepared.result, line = readEntryField(maskComments(raw), "Waits on");
      return { status: "ok", result: { result: { ...prepared.result, warnings: await warnOfWaits([{ list: request.to, id: entryId, line }], context) }, writes } };
    },
  };
}

async function prepareInsert(request: InsertRequest, destination: ResolvedEntryList, context: InboxContext): Promise<InboxOutcome<PreparedEntryMove>> {
  const admission = acceptsEntries(destination);
  if (admission.status === "refused") return admission;
  const section = destinationSection(destination, request.section);
  if (section.status === "refused") return section;
  const kept = keepsEntryOptions(request.options, destination);
  if (kept.status === "refused") return kept;
  const held = rowsInList(destination);
  if (held.status === "refused") return held;
  const written = readNewEntry(request.content, { destination, section: section.result, held: held.result }, context);
  if (written.status === "refused") return written;
  const entry = written.result;
  const conflict = await entryConflictRefusal(destination, entry.id, context);
  if (conflict !== null) return conflict;
  const now = context.now();
  const input = { source: null, destination, section: section.result, entry: { id: entry.id, raw: entry.bytes, section: section.result }, options: request.options };
  const prepared = await prepareEntryMove(input, { ...context, now: () => now });
  if (prepared.status === "refused") return prepared;
  const landed = { id: entry.id, section: section.result, raw: prepared.result.raw, options: { asked: request.options, since: localCalendarDate(now) } };
  return readBackLists(prepared.result.writes, [{ list: destination, written: [landed], removed: [] }])?.verdict ?? prepared;
}

/** read the one entry a new text holds, and draw it an ID. one that the text brings belongs to the entry it was copied
 * from, which may still be open somewhere else */
function readNewEntry(content: string, { destination, section, held }: { destination: ResolvedEntryList; section: string; held: readonly InboxRow[] },
  context: InboxContext): InboxOutcome<{ id: string; bytes: string }> {
  const parsed = parseEntryList(`## ${section}\n${content}`, destination.kind);
  const entry = parsed.success && parsed.data.entries.length === 1 ? parsed.data.entries[0] : undefined;
  if (!parsed.success || entry === undefined) return failure("invalid-input", parsed.success ? "Insert exactly one entry."
    : parsed.readable?.malformed.length === 1 && parsed.readable.entries.length === 0 ? parsed.readable.malformed[0]?.reason ?? parsed.error : parsed.error,
    `Supply one corrected entry on stdin; ${templateCommand(destination, section)} prints its shape.`);
  // one left open inside the entry is part of its text, which is read back with its list
  if (parsed.data.parts.some(part => part.kind === "outside" && openCommentAt(part.bytes) !== null)) return failure("invalid-text",
    "The text opens a comment after its entry and never closes it, which would hide the rest of the text.", "Close the comment with `-->`, or take it out, then retry with the corrected entry.");
  if (hasStrayText(parsed.data)) return failure("invalid-text", "The text has lines outside its entry, which would not be kept.",
    `Put them under the entry's heading or leave them out; ${templateCommand(destination, section)} prints an entry's shape.`);
  const taken = new Set([...held.map(row => row.id), ...(entry.id === undefined ? [] : [entry.id])]);
  return { status: "ok", result: { id: drawEntryId(taken, context.random ?? Math.random), bytes: entry.bytes } };
}

/** whether a document says something outside its entries; comments and section boundaries say nothing */
function hasStrayText({ parts }: SplitEntryList): boolean {
  return parts.some(part => part.kind === "outside" && maskComments(part.bytes).split("\n").some(line => line.trim() !== "" && !/^(?:## |---\s*$)/u.test(line)));
}
