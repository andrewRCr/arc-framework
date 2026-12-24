/** the in-memory store's search for a record's older version, over the events of its landed writes */
import { sameReference, type PastVersion, type PastVersionInput, type SavedVersion, type StoreResult } from "../../../src/lib/store/index.js";
import type { ReferenceContext } from "./context.js";
import { canonicalReference, recordKey, type MemoryEvent } from "./model.js";
import { missingRecord, namespaceAdmission, ok, refused } from "./refusals.js";

/**
 * find the newest version saved by the asked time; this store has one line of writes, so no version came from another clone
 * @param context - the namespace and its reader
 * @param input - the record and the time
 * @returns the version, or the record's first one when none is that old
 */
export function pastVersionReference({ state, environment }: ReferenceContext, { reference, savedBy }: PastVersionInput): StoreResult<PastVersion> {
  const refusal = namespaceAdmission(state)
    ?? (reference.owner.type === "person" && environment.identity === undefined ? missingRecord(reference, environment.identity) : undefined);
  if (refusal) return refused(refusal);
  const key = recordKey(canonicalReference(state, reference));
  // this store names the project anew once its last record goes, though a store has one project
  const saves = state.events.filter(event => recordKey(event.reference) === key || reference.owner.type === "project" && sameReference(event.reference, { ...reference, owner: event.reference.owner }));
  const saved = (event: MemoryEvent): SavedVersion => ({ savedAt: new Date(event.label.time),
    content: event.version === undefined ? null : state.snapshots.get(event.stateVersion)?.get(recordKey(event.reference))?.content ?? null });
  const newest = saves.filter(({ label }) => new Date(label.time) <= savedBy).at(-1), [first] = saves;
  if (newest) return ok({ state: "saved", version: saved(newest) });
  return ok(first ? { state: "younger", first: saved(first) } : { state: "never-saved" });
}
