/** Version-bound acquisition and atomic application of a work unit's complete record group. */
import { familyOf, KIND_SHAPES, type KindId } from "../store/catalog.js";
import type { Store } from "../store/contract.js";
import { sameReference, type RecordReference } from "../store/identity.js";
import type { StoreRecord } from "../store/read.js";
import type { StoreResult, StoreRefusal } from "../store/refusal.js";
import type { CallerProvenance } from "../store/links.js";
import type { BatchResult, Mutation, RecordObservation } from "../store/write.js";
import { batchLifecycleWrites, recordPut } from "../store/lifecycle-write.js";
const KINDS_BUT_THE_GRANT = (Object.keys(KIND_SHAPES) as KindId[]).filter(kind => familyOf(kind) === "work-item" && kind !== "work-item/autonomy-grant");
/** Every selected input keeps its exact version even when no edit is needed. */
export interface PreparedLifecycleWrite {
  records: readonly StoreRecord[];
  writes: readonly Mutation[];
  observations?: readonly RecordObservation[];
}
/** Acquire the whole artifact group plus explicitly selected cohort documents. */
export async function acquireLifecycleRecords(store: Pick<Store, "read" | "list">, reference: RecordReference,
  additional: readonly RecordReference[] = []): Promise<StoreResult<readonly StoreRecord[]>> {
  const group = { family: "work-item", owner: reference.owner } as const, whole = await store.list(group);
  // the unit keeps the grant of an Errand that became it, which ended with the Errand's claim. one that this build can't read goes along unread.
  const listing = whole.status === "ok" && whole.result.status === "complete" && whole.result.diagnostics.length > 0
    ? await store.list({ ...group, kinds: KINDS_BUT_THE_GRANT }) : whole;
  if (listing.status === "refused") return listing;
  const missing = (): StoreResult<never> => ({ status: "refused", refusal: {
    code: "not-found", class: "recoverable", reference,
    condition: "The selected owner's artifact group has no design-unit metadata.",
    remedy: { text: "Select an existing design-unit generation, then acquire its complete artifact group again." },
  } });
  if (listing.result.status === "absent") return missing();
  if (listing.result.status !== "complete" || listing.result.missed || listing.result.diagnostics.length > 0) {
    return { status: "refused", refusal: incomplete(reference, "The whole artifact group could not be read completely.") };
  }
  const records = [...listing.result.records];
  if (!records.some(record => record.reference.kind === "work-item/meta")) return missing();
  for (const reference of additional) {
    if (records.some((record) => sameReference(record.reference, reference))) continue;
    const read = await store.read({ reference });
    if (read.status === "refused") return read;
    records.push(read.result);
  }
  return { status: "ok", result: records };
}
/** Apply edits under every acquired version guard in one backend batch. */
export async function applyPreparedLifecycleWrite(store: Store, prepared: PreparedLifecycleWrite, provenance: CallerProvenance): Promise<StoreResult<BatchResult>> {
  const valid = await revalidateLifecycleRecords(store, prepared.records);
  if (valid.status === "refused") return valid;
  const writes = [...prepared.writes];
  for (const record of prepared.records) {
    if (!writes.some((write) => sameReference(write.reference, record.reference))) writes.push(recordPut(record));
  }
  return batchLifecycleWrites(store, writes, provenance, prepared.observations);
}
function incomplete(reference: RecordReference, condition: string): StoreRefusal {
  return { code: "record-malformed", class: "recoverable", reference, rule: "lifecycle.prepared-write", condition,
    remedy: {
      text: "Read the complete design-unit artifact group again, prepare against its current versions, then retry.",
    } };
}

/** Validate every acquired input even when the prepared plan contains no edits. */
export async function revalidateLifecycleRecords(store: Pick<Store, "read" | "readMany">,
  records: readonly StoreRecord[]): Promise<StoreResult<true>> {
  let batch: StoreResult<StoreRecord>[] | undefined;
  try {
    batch = await store.readMany?.({ references: records.map(record => record.reference) });
  } catch {
    // A later read failure can hide an earlier refusal or version conflict. Read in order again.
  }
  for (const [index, record] of records.entries()) {
    const fresh = batch === undefined ? await store.read({ reference: record.reference }) : batch[index];
    if (fresh === undefined) throw new Error("Store readMany omitted an acquired record.");
    if (fresh.status === "refused") return fresh;
    if (fresh.result.version !== record.version) {
      return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [record.reference],
        condition: "An acquired record changed after preparation; no edits were applied.",
        remedy: { text: "Acquire the complete record group again, prepare against its current versions, then retry." } } };
    }
  }
  return { status: "ok", result: true };
}
