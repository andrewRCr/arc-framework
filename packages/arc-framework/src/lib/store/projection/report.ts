/** Present command-scoped projection diagnostics without writing to stdout. */
import { identifyArcFileAddress, resolveArcPath } from "../../layout/index.js";
import type { Store } from "../contract.js";
import type { ListingOutcome } from "../read.js";
import type { Remedy, StoreResult } from "../refusal.js";
import { storeRemedyText } from "../native-refusal.js";
import { formatConflictToken } from "../../status/conflict-token.js";
import { projectionProcessState } from "./process-state.js";
import type { CopySettlement } from "./aside-copies.js";
import { projectionLinkRemedy } from "./discovery-links.js";

/** flush only new notices, diagnostics and resolutions, withholding personal direction details for a shared report */
export function createProjectionReporter(store: Pick<Store, "capabilities">,
  writeError: (text: string) => void = text => { process.stderr.write(text); }, privateInventory?: WeakMap<Remedy, string>): () => void {
  let diagnostics = 0;
  let resolutions = 0;
  let notices = 0;
  return () => {
    const state = projectionProcessState();
    for (const notice of state.notices.slice(notices)) writeError(`projection: ${notice}\n`);
    for (const diagnostic of state.diagnostics.slice(diagnostics)) {
      const privatePath = privateInventory === undefined ? undefined
        : privateInventory.get(diagnostic.mark.remedy) ?? (personalDirectionPath(diagnostic.path) ? diagnostic.path : undefined);
      if (privatePath !== undefined) {
        writeError(`projection: ${privatePath}: Something in it needs a repair. Run arc save to see what.\n`);
      } else {
        writeError(`projection: ${locus(diagnostic.path, diagnostic.copy)}: ${diagnostic.mark.reason}\n  ${storeRemedyText(store, diagnostic.mark.remedy)}\n`);
      }
    }
    for (const resolution of state.resolutions.slice(resolutions)) {
      if (privateInventory !== undefined && personalDirectionPath(resolution.path)) continue;
      writeError(`projection: ${locus(resolution.path, resolution.copy)}: resolved ${formatConflictToken(resolution.reference)}\n`);
    }
    diagnostics = state.diagnostics.length;
    resolutions = state.resolutions.length;
    notices = state.notices.length;
  };
}

/** report a shared command, with file names for the personal direction inventory diagnostics its rebuild can encounter */
export function createSharedProjectionReporter(store: Store, writeError?: (text: string) => void): { store: Store; report: () => void } {
  const privateInventory = new WeakMap<Remedy, string>();
  const observed: Store = { ...store, async list(input) {
    const listed = await store.list(input);
    if (input.family === "user-vector" && input.owner?.type === "person") {
      const path = resolveArcPath({ kind: "direction", scope: { kind: "identity", identity: input.owner.name } });
      // a rebuild reports these under the checkout path, preserving the remedy objects of the listing
      for (const remedy of listingRemedies(listed)) privateInventory.set(remedy, path);
    }
    return listed;
  } };
  return { store: observed, report: createProjectionReporter(store, writeError, privateInventory) };
}

function listingRemedies(listed: StoreResult<ListingOutcome>): Remedy[] {
  if (listed.status === "refused") return [listed.refusal.remedy];
  const { result } = listed;
  if (result.status === "unreadable") return [result.remedy];
  return result.status === "complete" ? result.diagnostics.map(({ remedy }) => remedy) : [];
}

function personalDirectionPath(path: string): boolean {
  const address = identifyArcFileAddress(path);
  return address?.kind === "direction" && address.scope.kind === "identity";
}

/** Retain the path and copy when settlement leaves a save for the person or a later command. */
export function reportProjectionCopy(path: string, copy: string, settlement: CopySettlement): void {
  const kind = settlement.kind;
  if (kind !== "moved-on" && kind !== "held-aside" && kind !== "kept" && kind !== "not-a-file") return;
  const mark = kind === "not-a-file" ? { reason: kind, remedy: settlement.remedy }
    : { reason: kind === "kept" ? `${kind}: ${settlement.answer}` : kind,
      remedy: { text: kind === "moved-on" || kind === "held-aside"
        ? "The original path changed. Recover anything wanted from this aside copy, then remove the copy explicitly."
        : "Keep this aside copy; the next command will retry once the save has settled or its refusal is repaired." } };
  projectionProcessState().diagnostics.push({ path, copy, mark });
}

/** Report unfollowed links without recording them as ownerless files or pending edits. */
export function reportProjectionLinks(paths: readonly string[]): void {
  for (const path of paths) projectionProcessState().diagnostics.push({ path, copy: null,
    mark: { reason: "not-a-file", remedy: projectionLinkRemedy(path) } });
}

function locus(path: string, copy: string | null): string {
  return copy === null ? path : `${path} (aside copy ${copy})`;
}
