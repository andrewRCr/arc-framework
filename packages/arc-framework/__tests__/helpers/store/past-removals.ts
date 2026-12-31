/** the in-memory store's search for past removals, over the provenance each landed write keeps */
import { selectPastRemovals, type PastRemovals, type PastRemovalsInput, type StoreResult } from "../../../src/lib/store/index.js";
import type { ReferenceContext } from "./context.js";
import { namespaceAdmission, ok, refused } from "./refusals.js";

/**
 * find the removals a search asks for; this store holds every ended item's history and damages none
 * @param context - the namespace and its reader
 * @param input - which lists, and which IDs or period
 * @returns the removals, newest first
 */
export function pastRemovalsReference({ state, environment }: ReferenceContext, input: PastRemovalsInput): StoreResult<PastRemovals> {
  const refusal = namespaceAdmission(state);
  if (refusal) return refused(refusal);
  const archived = new Set([...state.records.values()].flatMap(({ reference: { owner }, placement }) =>
    placement?.kind === "completed" && owner.type !== "person" ? [owner.uid] : []));
  const events = input.lists === "live" ? state.events.filter(({ reference: { owner } }) => owner.type === "person" || !archived.has(owner.uid)) : state.events;
  const batches = events.flatMap(({ provenance, label }) => "removals" in provenance && provenance.removals && provenance.batchId
    ? [{ batchId: provenance.batchId, writtenAt: new Date(label.time), removals: provenance.removals }] : []);
  return ok({ removals: structuredClone(selectPastRemovals(batches, input, environment.identity ?? null)),
    unitsWithoutHistory: [], unread: [], personalSearched: environment.identity !== undefined && input.lists !== "live" });
}
