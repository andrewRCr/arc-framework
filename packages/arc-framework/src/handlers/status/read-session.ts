/** Bind the measured status modes to one command-owned read session. */
import { createStore, createStoreHandle, type StoreHandle } from "../../lib/store/create.js";
import type { Store } from "../../lib/store/contract.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../../lib/store/operational-sync.js";
import type { StorePorts } from "../../lib/store/ports.js";
import type { StatusCliOptions } from "./input.js";
import { renderStatusViewRefusal } from "./refusal.js";

interface StatusStoreBinding {
  store: Store;
  sync?: StoreSyncPort;
  closeStore?: StoreHandle["close"];
}

export type StatusStoreSelection = StatusStoreBinding | { readSession: true };

/** Select plain and project status after mode validation. */
export function usesStatusReadSession(slug: string | undefined, options: StatusCliOptions): boolean {
  return slug === undefined && !options.sessionInit && !options.sessionHandoff && !options.recover
    && !options.user && !options.conflicts;
}

/** Keep one live synchronization port beside the selected reader. */
export function bindStatusStore(ports: StorePorts, selection?: StatusStoreSelection): StatusStoreBinding {
  if (selection && "readSession" in selection) {
    const handle = createStoreHandle(ports);
    return { store: handle.store, sync: handle.sync, closeStore: handle.close };
  }
  const store = selection?.store ?? createStore(ports);
  return { store, sync: selection?.sync ?? bindStoreSyncPort(store) };
}

/** A move remembered by a probe's store replaces its report even if that probe handled the error itself. */
export async function finishStatusRead<T>(context: { closeStore?: StoreHandle["close"] }, opts: StatusCliOptions,
  read: () => Promise<T>): Promise<{ result: T } | null> {
  const outcome = await read().then(result => ({ result }), (error: unknown) => ({ error }));
  const moved = await context.closeStore?.().catch((error: unknown) => { throw "error" in outcome ? outcome.error : error; });
  if (moved) {
    renderStatusViewRefusal(moved, opts);
    return null;
  }
  if ("error" in outcome) throw outcome.error;
  return outcome;
}
