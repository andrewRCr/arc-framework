/** the insertion form of arc route: one new entry, given as Markdown */
import { localCalendarDate } from "../local-calendar-date.js";
import { maskComments, type SplitEntryList } from "../store/concurrency/entries.js";
import { stampEntryIds } from "../store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { drawEntryId } from "../store/kinds/entry-fields.js";
import { parseEntryList } from "../store/kinds/entry-list.js";
import { acceptsEntries, destinationSection } from "./admission.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision } from "./decision.js";
import { keepsEntryOptions, type EntryOptions } from "./entry-options.js";
import { readBackMove } from "./list-readback.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { prepareEntryMove, type PreparedEntryMove } from "./mover.js";
import { failure } from "./refusals.js";
import { idClash } from "./route-move.js";
import { templateCommand } from "./route-template.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";

/** where a new entry goes, its text, and the labels, opening and decision to write on it */
export interface InsertRequest { to: string; section?: string; content: string; options: EntryOptions }

/** what an insertion reads and plans. it names no entry and decides nothing about those already listed, so it observes
 * only the record that says whether the destination takes entries.
 * @param request - destination and entry text
 * @param context - store, identity, clock and random source
 */
export function insertDecision(request: InsertRequest, context: InboxContext): InboxDecision<never, ResolvedEntryList, never, PreparedEntryMove> {
  return {
    entries: [], whenLeft: "write-nothing", judge: entry => entry,
    async read() {
      const destination = await resolveEntryList(request.to, context);
      if (destination.status === "refused") return destination;
      return { status: "ok", result: { records: destination.result, observed: listRecords(destination.result).filter(({ reference }) => reference !== destination.result.reference) } };
    },
    async plan(_passed, destination) {
      const prepared = await prepareInsert(request, destination, context);
      return prepared.status === "refused" ? prepared : { status: "ok", result: { result: prepared.result, writes: prepared.result.writes } };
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
  const duplicate = held.result.find(row => row.id === entry.id);
  if (duplicate !== undefined) return idClash({ id: entry.id, title: entry.title }, duplicate.title, destination.selector);
  const now = context.now();
  const input = { source: null, destination, section: section.result, entry: { id: entry.id, raw: entry.bytes, section: section.result }, options: request.options };
  const prepared = await prepareEntryMove(input, { ...context, now: () => now });
  return prepared.status === "refused" ? prepared : readBackMove(input, prepared.result, localCalendarDate(now)) ?? prepared;
}

/** read the one entry a new text holds, under the ID it names or a fresh one */
function readNewEntry(content: string, { destination, section, held }: { destination: ResolvedEntryList; section: string; held: readonly InboxRow[] },
  context: InboxContext): InboxOutcome<{ id: string; title: string; bytes: string }> {
  const document = `## ${section}\n${content}`;
  const parsed = parseEntryList(document, destination.kind);
  if (!parsed.success || parsed.data.entries.length !== 1) return failure("invalid-input", parsed.success ? "Insert exactly one entry."
    : parsed.readable?.malformed.length === 1 && parsed.readable.entries.length === 0 ? parsed.readable.malformed[0]?.reason ?? parsed.error : parsed.error,
    `Supply one corrected entry on stdin; ${templateCommand(destination, section)} prints its shape.`);
  if (hasStrayText(parsed.data)) return failure("invalid-text", "The text has lines outside its entry, which would not be kept.",
    `Put them under the entry's heading or leave them out; ${templateCommand(destination, section)} prints an entry's shape.`);
  const id = parsed.data.entries[0]?.id ?? drawEntryId(new Set(held.map(row => row.id)), context.random ?? Math.random);
  const stamped = stampEntryIds(document, ENTRY_CONFIGS[destination.kind], () => Number.parseInt(id, 16) / 0x100000000);
  const ready = parseEntryList(stamped, destination.kind);
  const entry = ready.success ? ready.data.entries[0] : undefined;
  if (entry?.id === undefined) return failure("invalid-input", "The inserted entry has no valid identity.", "Supply one valid entry heading and retry.");
  return { status: "ok", result: { id: entry.id, title: entry.title, bytes: entry.bytes } };
}

/** whether a document says something outside its entries; comments and section boundaries say nothing */
function hasStrayText({ parts }: SplitEntryList): boolean {
  return parts.some(part => part.kind === "outside" && maskComments(part.bytes).split("\n").some(line => line.trim() !== "" && !/^(?:## |---\s*$)/u.test(line)));
}
