/** carry raced source prose without overwriting the destination's managed routing context */
import { ENTRY_FIELDS, drawEntryId, readRoutedFrom, writeEntryFields, writeRoutedFrom } from "../store/kinds/entry-fields.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { rejoinEntryList, splitEntryList } from "../store/concurrency/entries.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { applyEntryOptions } from "./entry-options.js";
import { appendEntry, entryHeadingForDestination } from "./entry-text.js";
import { mayReplaceEntry } from "./admission.js";
import { movedEntry, prepareEntryMove, type EntryMoveInput, type PreparedEntryMove } from "./mover.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import { entryConflictRefusal } from "./conflicts.js";
import { failure } from "./refusals.js";

/** preserve the observed source removal and receipts while replacing or citing its held home
 * @param input - source entry and its proven existing destination
 * @param held - existing entry sharing the source's identity
 * @param context - router identity, clock and randomness
 * @returns one atomic survivor carry
 */
export async function prepareSurvivorCarry(input: EntryMoveInput, held: InboxRow, context: InboxContext): Promise<InboxOutcome<PreparedEntryMove>> {
  if (input.section !== held.section) return failure("section-mismatch", `Entry ${held.id} is already held in ${held.section}, not ${input.section}.`,
    `Retry the survivor carry with --section ${JSON.stringify(held.section)}.`);
  const now = context.now();
  const prepared = await prepareEntryMove(input, { ...context, now: () => now });
  if (prepared.status === "refused") return prepared;
  const plan = prepared.result;
  const destination = input.destination;
  const replaces = mayReplaceEntry(destination, context.identity);
  const carried = replaces ? "replaced" : "cited";
  const id = replaces ? held.id : drawEntryId(new Set(splitEntryList(destination.saved?.content ?? "", ENTRY_CONFIGS[destination.kind]).parts.flatMap((part) => part.kind === "entry" && part.id !== undefined ? [part.id] : [])), context.random ?? Math.random);
  const conflict = await entryConflictRefusal(destination, id, context);
  if (conflict !== null) return conflict;
  const raw = replaces ? replacing(input, held, localCalendarDate(now))
    : writeEntryFields(movedEntry(input, context.identity, now), { Id: id, Cites: held.id });
  const content = replaces ? replaceEntry(destination.saved?.content ?? "", destination.kind, held.id, raw)
    : appendEntry(destination.saved?.content ?? "", input.section, raw);
  return { status: "ok", result: { ...plan, entryId: id, raw, carried, writes: plan.writes.map((write, index) => index === 0 && write.action === "put" ? { ...write, content } : write) } };
}

function replacing({ entry, destination, options }: EntryMoveInput, held: InboxRow, today: string): string {
  const raw = replacementProse(entryHeadingForDestination(entry.raw, destination.kind), held);
  return options === undefined ? raw : applyEntryOptions(raw, options, today);
}

function replacementProse(raw: string, held: InboxRow): string {
  const changes = Object.fromEntries(ENTRY_FIELDS.map((field) => [field, undefined]));
  const prose = writeRoutedFrom(writeEntryFields(raw, changes));
  const replacement = writeEntryFields(prose, held.fields);
  return writeRoutedFrom(replacement, readRoutedFrom(held.raw));
}

function replaceEntry(content: string, kind: EntryMoveInput["destination"]["kind"], id: string, raw: string): string {
  const split = splitEntryList(content, ENTRY_CONFIGS[kind]);
  return rejoinEntryList({ parts: split.parts.map((part) => part.kind === "entry" && part.id === id ? { ...part, bytes: raw } : part) });
}
