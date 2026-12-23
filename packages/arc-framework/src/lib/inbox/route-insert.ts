/** the insertion form of arc route: one new entry, given as Markdown */
import { stampEntryIds } from "../store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { drawEntryId } from "../store/kinds/entry-fields.js";
import { parseEntryList } from "../store/kinds/entry-list.js";
import { acceptsEntries, destinationSection } from "./admission.js";
import { entryConflictRefusal } from "./conflicts.js";
import { listRecords, type InboxDecision } from "./decision.js";
import { rowsInList } from "./listing.js";
import { resolveEntryList, type ResolvedEntryList } from "./lists.js";
import { prepareEntryMove, type PreparedEntryMove } from "./mover.js";
import { failure } from "./refusals.js";
import { idClash } from "./route-move.js";
import { templateCommand } from "./route-template.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** where a new entry goes, and its text */
export interface InsertRequest { to: string; section?: string; content: string }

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
  const held = rowsInList(destination);
  if (held.status === "refused") return held;
  const document = `## ${section.result}\n${request.content}`;
  const parsed = parseEntryList(document, destination.kind);
  if (!parsed.success || parsed.data.entries.length !== 1) return failure("invalid-input", parsed.success ? "Insert exactly one entry."
    : parsed.readable?.malformed.length === 1 && parsed.readable.entries.length === 0 ? parsed.readable.malformed[0]?.reason ?? parsed.error : parsed.error,
    `Supply one corrected entry on stdin; ${templateCommand(destination, section.result)} prints its shape.`);
  const id = parsed.data.entries[0]?.id ?? drawEntryId(new Set(held.result.map(row => row.id)), context.random ?? Math.random);
  const stamped = stampEntryIds(document, ENTRY_CONFIGS[destination.kind], () => Number.parseInt(id, 16) / 0x100000000);
  const ready = parseEntryList(stamped, destination.kind);
  const entry = ready.success ? ready.data.entries[0] : undefined;
  if (entry?.id === undefined) return failure("invalid-input", "The inserted entry has no valid identity.", "Supply one valid entry heading and retry.");
  const conflict = await entryConflictRefusal(destination, entry.id, context);
  if (conflict !== null) return conflict;
  const duplicate = held.result.find(row => row.id === entry.id);
  if (duplicate !== undefined) return idClash({ id: entry.id, title: entry.title }, duplicate.title, destination.selector);
  return prepareEntryMove({ source: null, destination, section: section.result, entry: { id: entry.id, raw: entry.bytes, section: section.result } }, context);
}
