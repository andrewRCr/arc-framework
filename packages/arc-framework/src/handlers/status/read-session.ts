/** bind the measured status modes to one command-owned read session */
import { createStore, createStoreHandle, type StoreHandle } from "../../lib/store/create.js";
import type { Store } from "../../lib/store/contract.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../../lib/store/operational-sync.js";
import type { StoreMovedRefusal } from "../../lib/store/refusal.js";
import type { StorePorts } from "../../lib/store/ports.js";
import type { StatusCliOptions } from "./input.js";
import { renderStatusViewRefusal } from "./refusal.js";

interface StatusStoreBinding {
  store: Store;
  sync?: StoreSyncPort;
  closeStore?: StoreHandle["close"];
  wrapExec?: StoreHandle["wrapExec"];
  openAfter?: StoreHandle["openAfter"];
}

export type StatusStoreSelection = StatusStoreBinding | { readSession: true };

/** select snapshot-based status modes after mode validation */
export function usesStatusReadSession(slug: string | undefined, options: StatusCliOptions): boolean {
  return slug === undefined && !options.recover
    && !options.user && !options.conflicts;
}

/** keep one live synchronization port beside the selected reader */
export function bindStatusStore(ports: StorePorts, selection?: StatusStoreSelection): StatusStoreBinding {
  if (selection && "readSession" in selection) {
    const handle = createStoreHandle(ports);
    return { store: handle.store, sync: handle.sync, closeStore: handle.close, wrapExec: handle.wrapExec,
      openAfter: handle.openAfter };
  }
  const store = selection?.store ?? createStore(ports);
  return { store, sync: selection?.sync ?? bindStoreSyncPort(store) };
}

/** close after composition, preferring a remembered move to any probe result or failure */
export async function finishStoreRead<T>(context: { closeStore?: StoreHandle["close"] }, read: () => Promise<T>):
  Promise<{ result: T } | { moved: StoreMovedRefusal }> {
  const outcome = await read().then(result => ({ result }), (error: unknown) => ({ error }));
  const moved = await context.closeStore?.().catch((error: unknown) => { throw "error" in outcome ? outcome.error : error; });
  if (moved) return { moved };
  if ("error" in outcome) throw outcome.error;
  return outcome;
}

/** render a status refusal even if a probe handled the store's error itself */
export async function finishStatusRead<T>(context: { closeStore?: StoreHandle["close"] }, opts: StatusCliOptions,
  read: () => Promise<T>, warnings: readonly string[] = []): Promise<{ result: T } | null> {
  const outcome = await finishStoreRead(context, read);
  if ("moved" in outcome) {
    renderStatusViewRefusal(outcome.moved, opts, warnings);
    return null;
  }
  return outcome;
}
