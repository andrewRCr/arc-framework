/** carry raced source prose without overwriting the destination's managed routing context */
import { ENTRY_FIELDS, drawEntryId, readRoutedFrom, writeEntryFields, writeRoutedFrom } from "../store/kinds/entry-fields.js";
import { localCalendarDate } from "../local-calendar-date.js";
import { applyEntryOptions } from "./entry-options.js";
import { entryHeadingForDestination } from "./entry-text.js";
import { mayReplaceEntry } from "./admission.js";
import { movedEntry, type EntryMoveInput, type LandedEntry } from "./mover.js";
import type { DraftRow } from "./list-draft.js";
import type { InboxContext, InboxOutcome } from "./types.js";
import { entryConflictRefusal } from "./conflicts.js";
import { failure } from "./refusals.js";
import { leaveHiding } from "./removal.js";

/** write an edit as it lands beside the copy at its new home: over that copy's text, or as a new entry that cites it
 * where the carrier may not replace it
 * @param input - source entry and its proven existing destination
 * @param copy - the entry there that shares the source's identity
 * @param taken - every ID that the destination holds
 * @param context - router identity, clock and randomness
 * @returns the entry as the destination will hold it, or why the copy cannot take the edit
 */
export async function carriedEntry(input: EntryMoveInput, copy: DraftRow, taken: ReadonlySet<string>, context: InboxContext): Promise<InboxOutcome<LandedEntry>> {
  if (input.section !== copy.section) return failure("section-mismatch", `Entry ${copy.id} is already held in ${copy.section}, not ${input.section}.`,
    `Retry the survivor carry with --section ${JSON.stringify(copy.section)}.`);
  const { destination } = input, now = context.now();
  if (mayReplaceEntry(destination, context.identity)) return leaveHiding(destination, copy, "replacing") ?? { status: "ok", result: { id: copy.id, raw: replacing(input, copy, localCalendarDate(now)), carried: "replaced" } };
  const id = drawEntryId(taken, context.random ?? Math.random);
  const conflict = await entryConflictRefusal(destination, id, context);
  return conflict ?? { status: "ok", result: { id, raw: writeEntryFields(movedEntry(input, context.identity, now), { Id: id, Cites: copy.id }), carried: "cited" } };
}

function replacing({ entry, destination, options }: EntryMoveInput, copy: DraftRow, today: string): string {
  const raw = replacementProse(entryHeadingForDestination(entry.raw, destination.kind), copy);
  return options === undefined ? raw : applyEntryOptions(raw, options, today);
}

function replacementProse(raw: string, copy: DraftRow): string {
  const changes = Object.fromEntries(ENTRY_FIELDS.map((field) => [field, undefined]));
  const prose = writeRoutedFrom(writeEntryFields(raw, changes));
  const replacement = writeEntryFields(prose, copy.fields);
  return writeRoutedFrom(replacement, readRoutedFrom(copy.raw));
}
