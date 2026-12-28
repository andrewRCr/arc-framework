/** observed return of a failed start's freshly claimed Errand */
import type { ErrandReturn } from "../inbox/errand-return.js";
import type { EntryRefusal, EntryVerdict } from "../inbox/left-entry.js";
import type { StoreRecord } from "../store/read.js";
import { rollbackIdentityClaim } from "./identity-claims.js";
import { serializeTransientIdentityRecord } from "./identity-record.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";
import type { OpenOrdinaryErrandRuntimeOptions } from "./open-runtime.js";
import { transformStoreErrand } from "./store-runtime.js";

/** the origin captured by the landed claim and whether that same batch dropped its queue member */
export interface CapturedOpenEntry { entry: string; leftQueue: boolean }
/** read the current records for an early return check or for the exact identity being retired */
export type OpenReturnPlanner = (primary: StoreRecord | null) => Promise<EntryVerdict<ErrandReturn>>;
/** evidence of a claim's rollback or a refusal to retire it and return its entries */
export type OpenClaimRollback =
  | { kind: "rolled-back"; returned?: readonly string[] }
  | { kind: "generation-mismatch" }
  | { kind: "return-refused"; refusal: EntryRefusal };

/** retire only the claim made by this invocation, returning its entries in the retirement batch */
export async function rollbackOpenClaim(options: OpenOrdinaryErrandRuntimeOptions, record: OrdinaryErrandRecord): Promise<OpenClaimRollback> {
  if (!options.store?.capabilities.stateOffBranch) {
    const retired = await rollbackIdentityClaim(options, { remote: "origin", message: `arc: roll back errand ${record.slug}`, expected: record });
    return retired.kind === "retired" ? { kind: "rolled-back" } : { kind: "generation-mismatch" };
  }

  const check = await options.planRollbackCompanions?.(null);
  if (check?.status === "refused") return { kind: "return-refused", refusal: check.refusal };
  let returned: readonly string[] | undefined;
  const plan = options.planRollbackCompanions;
  const rolledBack = await transformStoreErrand({ ...options, store: options.store, companionWrites: [],
    planCompanions: plan === undefined ? undefined : async primary => {
      const prepared = await plan(primary);
      if (prepared.status === "ok") returned = prepared.result.returned;
      return prepared;
    } }, record, basis => {
    const actual = basis.get(record.slug);
    if (actual === undefined) return { kind: "idempotent", value: null };
    if (serializeTransientIdentityRecord(actual) !== serializeTransientIdentityRecord(record)) {
      return { kind: "refused", reason: "Errand generation changed before rollback." };
    }
    return { kind: "applied", records: new Map(), value: null };
  }, true);
  if (rolledBack.kind === "applied" || rolledBack.kind === "idempotent") return { kind: "rolled-back", returned };
  return rolledBack.kind === "refused" && rolledBack.entryRefusal !== undefined
    ? { kind: "return-refused", refusal: rolledBack.entryRefusal } : { kind: "generation-mismatch" };
}
