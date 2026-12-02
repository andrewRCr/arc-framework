/** Tell a slug's completed work-item history from a live or cohort holder among the generations a slug lookup tied. */
import type { Store } from "./contract.js";
import type { StoreRecord } from "./read.js";
import type { StoreRefusal, StoreResult } from "./refusal.js";

/** A slug lookup that matched more than one generation. */
export type SlugTie = Extract<StoreRefusal, { code: "ambiguous-match" }>;

/** Whether a slug lookup tied only completed work items: the slug's history, which a new generation may take. */
export function isCompletedWorkItemTie(refusal: StoreRefusal): refusal is SlugTie {
  return refusal.code === "ambiguous-match" && refusal.tie?.liveness === "completed"
    && refusal.candidates.every(reference => reference.kind === "work-item/meta" || reference.kind === "work-item/record");
}

/** Read every generation of such a tie, for the caller's own conflict policy. */
export async function readSlugHistory(store: Pick<Store, "read">, tie: SlugTie): Promise<StoreResult<readonly StoreRecord[]>> {
  const records: StoreRecord[] = [];
  for (const reference of tie.candidates) {
    const read = await store.read({ reference });
    if (read.status === "refused") return read;
    records.push(read.result);
  }
  return { status: "ok", result: records };
}
