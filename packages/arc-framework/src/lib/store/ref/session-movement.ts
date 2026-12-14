/** Detect a move against the repository a read session captured. */
import type { RefBackendContext } from "./context.js";
import { readRefRepository, storeDirectoryVanished } from "./repository.js";
import { StoreRefusalError, storeMovedRefusalFrom } from "../refusal-error.js";
import type { StoreMovedRefusal } from "../refusal.js";
import { isManifestRef, isStateRef } from "./manifest.js";
import type { StoreReadLocation } from "../handle-sessions.js";

/** Compare the current selection against the bound read session's directory. */
export async function checkReadSessionLocation(bound: RefBackendContext): Promise<void> {
  const opened = bound.repository;
  if (!opened) throw new Error("A read session has no selected repository.");
  const { repository: selected } = await readRefRepository(opened.source);
  checkSameStoreLocation(opened, selected);
}

/** Refuse a capture from a different repository, even if it holds the same refs. */
export function checkSameStoreLocation(opened: StoreReadLocation, selected: StoreReadLocation | undefined): void {
  if (selected?.commonDir !== opened.commonDir || selected.gitDir !== opened.gitDir) {
    throw new StoreRefusalError(storeMovedRefusal(opened.gitDir ?? opened.commonDir, "location"), true);
  }
}

/** Interpret a read failure against the bound repository, retaining other failures. */
export async function readSessionMove(bound: RefBackendContext, error: unknown): Promise<StoreMovedRefusal | undefined> {
  const refusal = storeMovedRefusalFrom(error);
  if (refusal) return refusal;
  const directory = bound.repository?.gitDir;
  if (directory && await storeDirectoryVanished(bound, error)) return storeMovedRefusal(directory, "location");
}

/** Keep a pull's next session on the same state. */
export function checkPulledState(opened: StoreReadLocation, before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): void {
  const changed = [...before].some(([ref, tip]) => isStateRef(ref) && after.get(ref) !== tip);
  const added = [...after.keys()].some(ref => isManifestRef(ref) && !before.has(ref));
  if (changed || added) {
    throw new StoreRefusalError(storeMovedRefusal(opened.gitDir ?? opened.commonDir, "state"), true);
  }
}

function storeMovedRefusal(store: string, moved: "location" | "state"): StoreMovedRefusal {
  return { code: "store-moved", class: "recoverable", store,
    condition: `The store ${moved} moved while the command was running (store: ${store}).`,
    remedy: { text: "Run the command again." } };
}
