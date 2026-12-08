/** Tell a slug's completed work-item history from a live or cohort holder, and read every generation of that history. */
import type { Store } from "./contract.js";
import { sameReference, type RecordReference } from "./identity.js";
import type { ListingOutcome, StoreRecord } from "./read.js";
import type { StoreRefusal, StoreResult } from "./refusal.js";
import type { RecordObservation } from "./write.js";

/** A slug lookup that matched more than one generation. */
export type SlugTie = Extract<StoreRefusal, { code: "ambiguous-match" }>;

/** Whether a slug lookup tied only completed work items: the slug's history, which a new generation may take. */
export function isCompletedWorkItemTie(refusal: StoreRefusal): refusal is SlugTie {
  return refusal.code === "ambiguous-match" && refusal.tie?.liveness === "completed"
    && refusal.candidates.every(reference => reference.kind === "work-item/meta" || reference.kind === "work-item/record");
}

/** Read every completed work item whose current name is the slug, beside the generations a lookup named. A lookup's
 * completed tier names only its latest work unit, so the rest are listed; each is read for its version and conflicts.
 * @param store - Selected operational store.
 * @param slug - The name a new generation would take.
 * @param named - The completed generations the slug lookup selected or tied.
 * @returns Every generation under the name, or the refusal that leaves the history unknown.
 */
export async function readSlugHistory(store: Pick<Store, "list" | "read">, slug: string,
  named: readonly RecordReference[]): Promise<StoreResult<readonly StoreRecord[]>> {
  const references = [...named];
  for (const kind of ["work-item/meta", "work-item/record"] as const) {
    const listed = await listCompletedUnder(store, kind, slug);
    if (listed.status === "refused") return listed;
    for (const reference of listed.result) if (!references.some(known => sameReference(known, reference))) references.push(reference);
  }
  const records: StoreRecord[] = [];
  for (const reference of references) {
    const read = await store.read({ reference });
    if (read.status === "refused") return read;
    records.push(read.result);
  }
  return { status: "ok", result: records };
}

/** Fence a generation of the history at the version and conflicts it was read with. */
export function observeGeneration(record: StoreRecord): RecordObservation {
  return { reference: record.reference, expected: { version: record.version, conflicts: [...record.conflicts] } };
}

async function listCompletedUnder(store: Pick<Store, "list">, kind: "work-item/meta" | "work-item/record",
  slug: string): Promise<StoreResult<readonly RecordReference[]>> {
  const listed = await store.list({ family: "work-item", kind, filter: { locations: ["completed"] } });
  if (listed.status === "refused") return listed;
  const unknown = incompleteListing(listed.result);
  if (unknown !== null) return { status: "refused", refusal: unknown };
  return { status: "ok", result: listed.result.status === "complete"
    ? listed.result.records.map(({ reference }) => reference).filter(reference => reference.owner.name === slug) : [] };
}

function incompleteListing(listing: ListingOutcome): StoreRefusal | null {
  if (listing.status === "absent") return null;
  const failure = listing.status === "unreadable" ? listing : listing.diagnostics[0] ?? (listing.missed
    ? { condition: "The completed work-item listing missed records.", remedy: { text: "Repair the store's completed work items, then retry." } }
    : undefined);
  return failure === undefined ? null : { code: "record-malformed", class: "recoverable", rule: "work-item.slug-history",
    condition: `The slug's completed history cannot be read in full: ${failure.condition}`, remedy: failure.remedy };
}
