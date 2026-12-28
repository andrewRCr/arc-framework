/** A backend's report of records that lost saves outside ARC. */
import type { StateVersion } from "./identity.js";
import type { StoreRefusal } from "./refusal.js";

/** The state a checkout last recorded, if any, and the one it now sees. */
export interface RollbackInput { readonly from: StateVersion | null; readonly to: StateVersion }

/** What was found, across every checkout of the repository. */
export interface RollbackReport {
  /** Whether the caller's own earlier state holds saves that are lost, so its files are newer than the store. */
  readonly compared: boolean;
  /** Every unsettled rollback in one refusal, or null where there is none. */
  readonly refusal: Extract<StoreRefusal, { code: "record-rolled-back" }> | null;
}
