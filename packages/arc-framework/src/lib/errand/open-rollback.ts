/** observed return of a failed start's freshly claimed Errand */
import { retireRun, type RunEndNews } from "../autonomy/run-end.js";
import type { ErrandReturn } from "../inbox/errand-return.js";
import type { EntryRefusal, EntryVerdict } from "../inbox/left-entry.js";
import type { StoreRecord } from "../store/read.js";
import { rollbackIdentityClaim } from "./identity-claims.js";
import type { IdentityTransactionOutcome } from "./identity-transaction.js";
import { serializeTransientIdentityRecord } from "./identity-record.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";
import type { OpenOrdinaryErrandRuntimeOptions } from "./open-runtime.js";
import { transformStoreErrand } from "./store-runtime.js";

/** the origin captured by the landed claim and whether that same batch dropped its queue member */
export interface CapturedOpenEntry { entry: string; leftQueue: boolean }
/** plan the return of the entries that the exact identity being retired holds */
export type OpenReturnPlanner = (primary: StoreRecord | null) => Promise<EntryVerdict<ErrandReturn>>;
/** evidence of a claim's rollback or a refusal to retire it and return its entries. `news` is what a person has to hear of
 * the run that ended with it. */
export type OpenClaimRollback =
  | { kind: "rolled-back"; returned?: readonly string[]; news?: RunEndNews }
  | { kind: "generation-mismatch" }
  | { kind: "return-refused"; refusal: EntryRefusal }
  | { kind: "undo-failed"; condition: string };

/** tell a changed Errand record, and a return that was refused, from any other failure to undo a start */
export function classifyFailedUndo(outcome: Extract<IdentityTransactionOutcome<unknown>, { kind: "refused" | "error" }>):
  Exclude<OpenClaimRollback, { kind: "rolled-back" }> {
  if (outcome.kind === "error") return { kind: "undo-failed", condition: outcome.message };
  if (outcome.entryRefusal !== undefined) return { kind: "return-refused", refusal: outcome.entryRefusal };
  return outcome.recordChanged ? { kind: "generation-mismatch" } : { kind: "undo-failed", condition: outcome.reason };
}

/** retire only the claim made by this invocation. its entries go back and its run ends in the retirement batch. */
export async function rollbackOpenClaim(options: OpenOrdinaryErrandRuntimeOptions, record: OrdinaryErrandRecord): Promise<OpenClaimRollback> {
  if (!options.store?.capabilities.stateOffBranch) {
    const retired = await rollbackIdentityClaim(options, { remote: "origin", message: `arc: roll back errand ${record.slug}`, expected: record });
    return retired.kind === "retired" ? { kind: "rolled-back" } : classifyFailedUndo(retired.cause);
  }

  let returned: readonly string[] | undefined;
  const plan = options.planRollbackCompanions;
  const run = retireRun(options.store, { end: { type: "close", end: "rolled-back" }, checkoutRoot: options.cwd, identity: options.identity, verb: "arc errand open" });
  const rolledBack = await transformStoreErrand({ ...options, store: options.store, companionWrites: [], planRetire: run.planRetire,
    planCompanions: plan === undefined ? undefined : async primary => {
      const prepared = await plan(primary);
      if (prepared.status === "ok") returned = prepared.result.returned;
      return prepared;
    } }, record, basis => {
    const actual = basis.get(record.slug);
    if (actual === undefined) return { kind: "idempotent", value: null };
    if (serializeTransientIdentityRecord(actual) !== serializeTransientIdentityRecord(record)) {
      return { kind: "refused", reason: "Errand generation changed before rollback.", recordChanged: true };
    }
    return { kind: "applied", records: new Map(), value: null };
  }, true);
  return rolledBack.kind === "applied" || rolledBack.kind === "idempotent" ? { kind: "rolled-back", returned, news: run.news() ?? undefined } : classifyFailedUndo(rolledBack);
}
