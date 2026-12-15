/** The typed refusals a native read raises, which a caller reports whole rather than folding into its own failure. */
import { isOffBranchStoreRefusal, type StoreRefusalError } from "./refusal-error.js";
import { ProjectIdentityError } from "./project-identity.js";
import { ReviewOwnerSelectionError } from "./kinds/review/errors.js";
import { FrontlineReviewWorkError } from "./kinds/review/stored-frontline.js";
import { renderRemedyArgument } from "../../scripts/integration/spine-refusal.js";
import { formatUnexpectedError } from "../errors.js";
import type { Store } from "./contract.js";
import type { Remedy, StoreRefusal } from "./refusal.js";

/** An off-branch store refusal, project or owner selection failure, or stored frontline work. */
export type NativeTypedRefusal = StoreRefusalError | ProjectIdentityError | ReviewOwnerSelectionError | FrontlineReviewWorkError;

/** A native typed refusal as the code commands report it under, with its condition and remedy. */
export interface NativeRefusalReport {
  readonly code: "project-identity-unavailable" | "store-refused" | ReviewOwnerSelectionError["code"];
  readonly message: string;
  readonly condition: string;
  readonly remedy: Remedy;
  /** An off-branch store's refusal, carried whole. */
  readonly refusal?: StoreRefusal;
}

/** Report refusals that supply their own code. Frontline work uses the reporting command's code. */
export function nativeRefusalReport(error: unknown): NativeRefusalReport | null {
  if (error instanceof ProjectIdentityError) {
    return { code: "project-identity-unavailable", message: error.message, condition: error.failure.reason,
      remedy: error.failure.remedy };
  }
  if (error instanceof ReviewOwnerSelectionError) {
    return { code: error.code, message: error.message, condition: error.condition, remedy: error.remedy };
  }
  if (!isOffBranchStoreRefusal(error)) return null;
  return { code: "store-refused", message: error.message, condition: error.refusal.condition,
    remedy: error.refusal.remedy, refusal: error.refusal };
}

/** Whether a native read's failure needs to reach the reporting command whole. */
export function isNativeTypedRefusal(error: unknown): error is NativeTypedRefusal {
  return isOffBranchStoreRefusal(error) || error instanceof ProjectIdentityError
    || error instanceof ReviewOwnerSelectionError || error instanceof FrontlineReviewWorkError;
}

/** Rethrow a native typed refusal so it reaches the command whole; any other failure stays the caller's to handle. */
export function rethrowNativeRefusal(error: unknown): void {
  if (isNativeTypedRefusal(error)) throw error;
}

/** Render a failure no command reported; leftover frontline work keeps its shared remedy, so its route still shows. */
export async function formatUnreportedFailure(error: unknown): Promise<string> {
  const formatted = formatUnexpectedError(error);
  if (!(error instanceof FrontlineReviewWorkError)) return formatted;
  await error.completeVehicle().catch(() => undefined);
  return `${formatted}\n  ${error.remedy.text}`;
}

/** A native typed refusal's condition, remedy text and supplied corrective command, or null for any other failure. */
export function nativeRefusalText(error: unknown): string | null {
  if (error instanceof FrontlineReviewWorkError) return error.remedy.text;
  const report = nativeRefusalReport(error);
  return report === null ? null : withRemedyCommand(report.message, report.remedy);
}

/** Render a supplied native remedy whole, retaining repository-backed presentation. */
export function storeRemedyText(store: Pick<Store, "capabilities">, remedy: Remedy): string {
  return store.capabilities.stateOffBranch ? withRemedyCommand(remedy.text, remedy) : remedy.text;
}

function withRemedyCommand(message: string, remedy: Remedy): string {
  return remedy.argv === undefined ? message
    : `${message} \`${remedy.argv.map(renderRemedyArgument).join(" ")}\``;
}
