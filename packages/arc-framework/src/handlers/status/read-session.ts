/** bind the measured status modes to one command-owned read session */
import { createStore, createStoreHandle, type StoreHandle } from "../../lib/store/create.js";
import type { Store } from "../../lib/store/contract.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../../lib/store/operational-sync.js";
import type { StoreMovedRefusal } from "../../lib/store/refusal.js";
import type { StorePorts } from "../../lib/store/ports.js";
import type { StatusCliOptions } from "./input.js";
import { renderStatusViewRefusal, writeWarningLines } from "./refusal.js";
import { renderStorePullWarnings } from "./store-locus.js";

interface StatusStoreBinding {
  store: Store;
  sync?: StoreSyncPort;
  closeStore?: StoreHandle["close"];
  unwrittenPulls?: StoreHandle["unwrittenPulls"];
  wrapExec?: StoreHandle["wrapExec"];
  openAfter?: StoreHandle["openAfter"];
}

export type StatusStoreSelection = StatusStoreBinding | { readSession: true };

type StoreReadContext = Pick<StatusStoreBinding, "closeStore" | "unwrittenPulls">;

/** select snapshot-based status modes after mode validation */
export function usesStatusReadSession(slug: string | undefined, options: StatusCliOptions): boolean {
  return slug === undefined && !options.recover
    && !options.user && !options.conflicts;
}

/** keep one live synchronization port beside the selected reader */
export function bindStatusStore(ports: StorePorts, selection?: StatusStoreSelection): StatusStoreBinding {
  if (selection && "readSession" in selection) {
    const handle = createStoreHandle(ports);
    return { store: handle.store, sync: handle.sync, closeStore: handle.close, unwrittenPulls: handle.unwrittenPulls,
      wrapExec: handle.wrapExec, openAfter: handle.openAfter };
  }
  const store = selection?.store ?? createStore(ports);
  return { store, sync: selection?.sync ?? bindStoreSyncPort(store) };
}

/** close after composition, retaining pull warnings when a move or failure stops the read */
export async function finishStoreRead<T>(context: StoreReadContext, read: () => Promise<T>):
  Promise<{ result: T } | { moved: StoreMovedRefusal; warnings: readonly string[] }> {
  const outcome = await Promise.resolve().then(read).then(result => ({ result }), (error: unknown) => ({ error }));
  try {
    const moved = await context.closeStore?.();
    if (moved) return { moved, warnings: unwrittenPullWarnings(context) };
    if ("error" in outcome) throw outcome.error;
    return outcome;
  } catch (error) {
    writeWarningLines(unwrittenPullWarnings(context));
    throw "error" in outcome ? outcome.error : error;
  }
}

/** render the applied pulls whose notices no consumer has written */
export function unwrittenPullWarnings(context: StoreReadContext): string[] {
  return (context.unwrittenPulls?.() ?? []).flatMap(pull => renderStorePullWarnings(pull).map(warning => warning.rendered));
}

/** render a status refusal even if a probe handled the store's error itself */
export async function finishStatusRead<T>(context: StoreReadContext, opts: StatusCliOptions,
  read: () => Promise<T>): Promise<{ result: T } | null> {
  const outcome = await finishStoreRead(context, read);
  if ("moved" in outcome) {
    renderStatusViewRefusal(outcome.moved, opts, outcome.warnings);
    return null;
  }
  return outcome;
}
