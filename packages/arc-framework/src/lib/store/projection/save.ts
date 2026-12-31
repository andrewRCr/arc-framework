/** Produce the save command's result from its completed start and current store version. */
import type { Store } from "../contract.js";
import type { StateVersion } from "../identity.js";
import type { Remedy, StoreRefusal } from "../refusal.js";
import type { FillingListWarning } from "../filling-lists.js";
import { takeSavedListWarnings } from "./list-warnings.js";
import { projectionProcessState, projectionSwitchedOff } from "./process-state.js";
import { projectionStartRefusal } from "./start-refusal.js";
import { saveProjectionChanges } from "./save-changed.js";
import { projectionSaveStep } from "../pre-flip-steps.js";

/** A save-specific stop, independent of the backend's closed refusal vocabulary. */
export interface ProjectionSaveRefusal {
  readonly code: "unsupported" | "projection-not-started" | "projection-skipped" | "projection-refused" | "resolution-refused";
  readonly condition: string;
  readonly remedy: Remedy;
}
/** A file the save's start laid read-only and closed, with the `arc edit` command to reopen it. */
type RelockedFile = { readonly path: string; readonly remedy: Remedy };

/** What a save tells beside its outcome: the files it re-locked, and each inbox or inbound list its writes left filling up. */
interface SaveReports { readonly relocked?: readonly RelockedFile[]; readonly warnings?: readonly FillingListWarning[] }

/** One whole result, including backend refusals without flattening their evidence. */
export type ProjectionSaveResult =
  | { readonly status: "ok"; readonly result: { readonly version: StateVersion } & SaveReports }
  | { readonly status: "refused"; readonly refusal: ProjectionSaveRefusal | StoreRefusal } & SaveReports;

/** Report the completed save, including files re-locked and lists written at start even if a later step refused. */
export async function projectionSaveResult(store: Store): Promise<ProjectionSaveResult> {
  const outcome = await saveOutcome(store);
  const { relocked } = projectionProcessState(), warnings = takeSavedListWarnings();
  const reports: SaveReports = { ...(relocked.length === 0 ? {} : { relocked }), ...(warnings.length === 0 ? {} : { warnings }) };
  return outcome.status === "ok" ? { ...outcome, result: { ...outcome.result, ...reports } } : { ...outcome, ...reports };
}

async function saveOutcome(store: Store): Promise<ProjectionSaveResult> {
  const skip = projectionProcessState().skip;
  if (skip !== null && projectionSwitchedOff(skip)) return { status: "refused", refusal: { code: "projection-skipped",
    condition: skip.mark.reason, remedy: skip.mark.remedy } };
  if (!store.capabilities.stateOffBranch) return { status: "refused", refusal: { code: "unsupported",
    condition: "Projection save is unavailable with the current storage backend.",
    remedy: { text: projectionSaveStep() } } };
  const startRefusal = projectionStartRefusal("arc save");
  if (startRefusal !== null) return { status: "refused", refusal: startRefusal };
  const intent = projectionProcessState().resolution;
  if (intent !== null && !intent.accepted) return { status: "refused", refusal: { code: "resolution-refused",
    condition: intent.refusal?.reason ?? `The requested resolution ${intent.token} remains pending.`,
    remedy: intent.refusal?.remedy ?? { text: "Repair the subject file's reported condition, then retry arc save --resolve with the same token." } } };
  return saveProjectionChanges(store);
}
