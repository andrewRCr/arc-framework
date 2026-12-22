/** One connection point for the projection's editable Markdown selection. */
import { createStore } from "../store/create.js";
import { createDefaultStorePorts } from "../store/default-store-ports.js";
import { canonicalCheckoutSync } from "../store/projection/checkout-identity.js";
import { projectionProcessState } from "../store/projection/process-state.js";
import { projectionSelectionResult } from "../store/projection/selection.js";
import { projectionStartRefusal, type ProjectionStartRefusal } from "../store/projection/start-refusal.js";
import type { Store } from "../store/contract.js";
import type { CheckRequest } from "./request.js";
import type { PathListSelection } from "./path-list.js";
import { readProjectedSelectionViaCli, type ProjectedSelectionCommand } from "./projected-selection-cli.js";

/** Lazy capability composition and the literal subprocess boundary used outside commands. */
export interface ProjectedSelectionIO {
  readonly createStore: (root: string) => Pick<Store, "capabilities">;
  readonly run: ProjectedSelectionCommand;
}

/** The projected Markdown files this checkout may edit, or the part changed since its last save. */
export async function readProjectedSelection(root: string, options: { changed: boolean },
  io: Partial<ProjectedSelectionIO> = {}): Promise<PathListSelection> {
  try {
    const state = projectionProcessState(), command = state.command;
    if (command?.checkout === canonicalCheckoutSync(root)) {
      const refusal = projectionStartRefusal("arc selection", root);
      if (refusal !== null) return unavailableRefusal(refusal);
      const result = await projectionSelectionResult(command.store, root, options);
      return result.status === "ok" ? { status: "ok", paths: result.result.paths } : unavailableRefusal(result.refusal);
    }
    const store = (io.createStore ?? composeStore)(root);
    if (!store.capabilities.stateOffBranch) return { status: "ok", paths: [] };
    return await readProjectedSelectionViaCli(root, options, io.run);
  } catch (error) {
    return { status: "unavailable", reason: String(error) };
  }
}

function composeStore(root: string): Pick<Store, "capabilities"> {
  return createStore(createDefaultStorePorts({ checkoutRoot: root }));
}

function unavailableRefusal(refusal: Pick<ProjectionStartRefusal, "condition" | "remedy"> & { readonly code: string }): PathListSelection {
  return { status: "unavailable", reason: `${refusal.code}: ${refusal.condition}\n${refusal.remedy.text}` };
}

/** Selection acquisition shared by check execution and Markdown tooling. */
export type ProjectedSelectionReader = typeof readProjectedSelection;

/** Acquire one request-wide scope, retaining provider refusals and thrown read failures. */
export async function requestProjectedSelection(reader: ProjectedSelectionReader, root: string,
  request: CheckRequest): Promise<PathListSelection> {
  const scope = request.scope;
  const changed = request.form.kind !== "run" || (scope !== undefined && scope.kind !== "all" && scope.kind !== "paths");
  try {
    return await reader(root, { changed });
  } catch (error) {
    return { status: "unavailable", reason: String(error) };
  }
}
