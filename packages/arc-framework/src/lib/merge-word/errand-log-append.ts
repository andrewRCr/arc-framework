/** one entry added to an Errand's stored log, and refused where the log is no longer the one its caller read */
import {
  referenceKind, type CallerProvenance, type Mutation, type RecordObservation, type RecordReference, type Remedy, type Store, type StoreRecord,
  type StoreRefusal, type StoreResult, type WriteResult,
} from "../store/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";

/**
 * the log an entry goes to. an observation of the log is one too: its version and conflicts as the caller read them, or
 * null for no log. the entry then goes in only if that still holds.
 */
export type ErrandLogTarget = Pick<RecordObservation, "reference"> & Partial<Pick<RecordObservation, "expected">>;

/** an entry to add, with the time, the source of its ID and its title, and who the write comes from */
export interface ErrandLogAddition {
  readonly log: ErrandLogTarget;
  readonly entry: AutonomyEntry;
  readonly draw: Parameters<typeof addAutonomyEntry>[2];
  readonly provenance: CallerProvenance;
}

/** why an entry is too long to store, which no state of the store would change */
export interface ErrandLogEntryRefusal {
  readonly code: "entry-too-long" | "endings-do-not-fit";
  readonly class: "recoverable" | "terminal";
  readonly condition: string;
  readonly remedy: Remedy;
}

/** the entry's ID and what the store wrote, or why nothing was written */
export type ErrandLogAppend =
  | { readonly status: "ok"; readonly result: { readonly id: string; readonly written: WriteResult } }
  | { readonly status: "refused"; readonly refusal: StoreRefusal | ErrandLogEntryRefusal };

/** read an Errand's log as the store holds it now, or null where there is none */
export async function readStoredErrandLog(store: Pick<Store, "read">, reference: RecordReference): Promise<StoreResult<StoreRecord | null>> {
  const kind = referenceKind(reference);
  if (kind !== "work-item/autonomy-log") throw new Error(`An entry goes into an Errand's log, not ${kind}`);
  const read = await store.read({ reference });
  return read.status === "refused" && read.refusal.code === "not-found" ? { status: "ok", result: null } : read;
}

/**
 * prepare the write that adds one entry to the end of a log, for a caller whose batch also holds other writes
 * @param held - the log as `readStoredErrandLog` gave it
 */
export function prepareErrandLogWrite(reference: RecordReference, held: StoreRecord | null, { entry, draw }: Pick<ErrandLogAddition, "entry" | "draw">):
  { readonly status: "ok"; readonly result: { readonly id: string; readonly write: Mutation } } | { readonly status: "refused"; readonly refusal: ErrandLogEntryRefusal } {
  const added = addAutonomyEntry(held?.content ?? null, entry, draw);
  if (added.status === "refused") return { status: "refused", refusal: tooLong(entry, draw, added) };
  return { status: "ok", result: { id: added.id, write: { action: "put", reference, content: added.log, expected: held?.version ?? null } } };
}

/**
 * add one entry to the end of an Errand's stored log, making the log where there is none
 * @returns the store's own refusal where it gives one. `version-conflict` means that an observed log has changed, or that
 *   another write made the log first. without an observation the store merges in an entry that landed since this read.
 */
export async function appendToErrandLog(store: Pick<Store, "read" | "batch">, { log: target, entry, draw, provenance }: ErrandLogAddition): Promise<ErrandLogAppend> {
  const { reference, expected: observed } = target, read = await readStoredErrandLog(store, reference);
  if (read.status === "refused") return read;
  const added = prepareErrandLogWrite(reference, read.result, { entry, draw });
  if (added.status === "refused") return added;
  // the store compares the observation itself as it writes, so a change after the read above is caught too
  const stored = await store.batch({ provenance, writes: [added.result.write],
    ...(observed === undefined ? {} : { observations: [{ reference, expected: observed }] }) });
  if (stored.status === "refused") return stored;
  const [written] = stored.result.writes;
  if (written === undefined) throw new Error("The store wrote an Errand's log without a result for it");
  return { status: "ok", result: { id: added.result.id, written } };
}

/** say whether the list of endings is what made an entry too long, since only a word's list grows with the log */
function tooLong(entry: AutonomyEntry, draw: ErrandLogAddition["draw"], { condition, remedy }: { condition: string; remedy: Remedy }): ErrandLogEntryRefusal {
  if (entry.type === "merge-word" && entry.entry === "word"
    && addAutonomyEntry(null, { ...entry, endings: entry.endings.slice(0, 1) }, draw).status === "added") return {
    code: "endings-do-not-fit", class: "terminal",
    condition: `${condition} It is a merge approval that has to list ${entry.endings.length} endings, and that list no longer fits.`,
    remedy: { text: "This Errand's log can hold no further approval given ahead. Ask for the merge once it is ready." },
  };
  return { code: "entry-too-long", class: "recoverable", condition, remedy };
}
