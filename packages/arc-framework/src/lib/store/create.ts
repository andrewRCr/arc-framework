/** The sole composition point for operational state backends. */

import type { Store, ReadOnlyStore } from "./contract.js";
import type { StoreConflictInput, StoreConflictResult, StoreCreationDesignationResult, StoreMigrateInput, StoreMigrateResult,
  StoreRemoteInput, StoreRemoteResult } from "./commands.js";
import type { StorePorts, RefStorePorts } from "./ports.js";
import { withFanOut } from "./projection/with-fan-out.js";
import { createProjectionFanOutDependencies } from "./projection/fan-out-binding.js";
import { recordComposedStoreCapability } from "./projection/process-state.js";
import { composeRefStorePorts, findTrackedStateRefusal, IN_REPO_STORE_OVERRIDE, refusingStore } from "./selection.js";

/** Compose a checkout's default store through the backend selection, beneath the projection's fan-out.
 * @param ports - The caller's ports, which the selection uses as they are or composes into the ref backend's.
 * @returns A lazy store that reads no configuration, files, or Git topology until its first operation.
 */
export function createStore(ports: StorePorts): Store {
  return withFanOut(selectStore(ports), createProjectionFanOutDependencies(ports.checkoutRoot));
}

/** Compose a checkout's operational store, choosing its implementation without reading the repository.
 * @param ports - The caller's ports, used as they are by the in-repo implementation and composed for the ref backend.
 * @param environment - Where the in-repo override is read, once per composition.
 * @returns A lazy store whose capability is fixed at composition and whose backend is built at its first use. Over a
 *   `HEAD` that tracks ARC state, the ref backend is never built: every operation returns the tracked-state refusal.
 */
export function selectStore(ports: StorePorts, environment: Readonly<Record<string, string | undefined>> = process.env): Store {
  if ((environment[IN_REPO_STORE_OVERRIDE] ?? "") !== "") {
    return lazyStore(ports.checkoutRoot, { stateOffBranch: false, batchedReads: false }, () => import("./in-repo/backend.js")
      .then(({ createInRepoBackend }) => createInRepoBackend(ports)));
  }
  return lazyStore(ports.checkoutRoot, { stateOffBranch: true, batchedReads: true }, async () => {
    const refusal = await findTrackedStateRefusal((cmd, args, options) =>
      ports.exec(cmd, args, { ...options, cwd: ports.checkoutRoot }));
    if (refusal !== null) return refusingStore(refusal);
    const { createRefBackend } = await import("./ref/backend.js");
    return createRefBackend(await composeRefStorePorts(ports));
  });
}

/** Construct the dark ref backend without consulting any dependency. */
export function createRefStore(ports: RefStorePorts): Store {
  return lazyStore(ports.checkoutRoot, { stateOffBranch: true, batchedReads: true }, () => import("./ref/backend.js")
    .then(({ createRefBackend }) => createRefBackend(ports)));
}

/** Run reads against one capture of the ref store and close its reader when the callback settles. */
export async function withRefReadSession<T>(ports: RefStorePorts, read: (store: Store) => Promise<T>): Promise<T> {
  const { withRefBackendReadSession } = await import("./ref/backend.js");
  return withRefBackendReadSession(ports, read);
}

/** Construct a lazy read-only view of one remote's acquired project state. */
export function createReadSourceStore(ports: RefStorePorts, remote: string): ReadOnlyStore {
  return lazyReadStore({ stateOffBranch: true, batchedReads: true }, () => import("./ref/backend.js")
    .then(({ createRefReadSourceBackend }) => createRefReadSourceBackend(ports, remote)));
}

interface LazyStoreOptions {
  stateOffBranch: boolean;
  batchedReads: boolean;
}

function lazyStore(checkoutRoot: string, options: LazyStoreOptions, construct: () => Promise<Store>): Store {
  recordComposedStoreCapability(checkoutRoot, options.stateOffBranch);
  let backend: Promise<Store> | undefined;
  const get = (): Promise<Store> => backend ??= construct();
  return {
    ...lazyReadStore(options, get),
    write: async (input) => (await get()).write(input),
    batch: async (input) => (await get()).batch(input),
    push: async (input) => (await get()).push(input),
    pull: async (input) => (await get()).pull(input),
    maintain: async () => (await get()).maintain(),
  };
}

function lazyReadStore({ stateOffBranch, batchedReads }: LazyStoreOptions, construct: () => Promise<ReadOnlyStore>): ReadOnlyStore {
  let backend: Promise<ReadOnlyStore> | undefined;
  const get = (): Promise<ReadOnlyStore> => backend ??= construct();
  return {
    capabilities: { stateOffBranch },
    read: async (input) => (await get()).read(input),
    list: async (input) => (await get()).list(input),
    version: async () => (await get()).version(),
    history: async (input) => (await get()).history(input),
    changes: async (input) => (await get()).changes(input),
    lookup: async (input) => (await get()).lookup(input),
    ...batchedReads && {
      readMany: async (input) => {
        if (input.references.length === 0) return [];
        const store = await get();
        if (!store.readMany) throw new Error("The store backend does not implement readMany");
        return store.readMany(input);
      },
      lookupSlugs: async (input) => {
        if (input.slugs.length === 0) return [];
        const store = await get();
        if (!store.lookupSlugs) throw new Error("The store backend does not implement lookupSlugs");
        return store.lookupSlugs(input);
      },
    },
  };
}

/** Run an explicit migration against the ref backend, independently of operational backend selection. */
export async function runStoreMigrate(ports: RefStorePorts, input: StoreMigrateInput = {}): Promise<StoreMigrateResult> {
  const { runRefBackendMigrate } = await import("./ref/backend.js");
  return runRefBackendMigrate(ports, input);
}

/** Inspect or set ref-store roles, performing any layout move required by that setting. */
export async function runStoreRemote(ports: RefStorePorts, input: StoreRemoteInput = {}): Promise<StoreRemoteResult> {
  const { runRefBackendRemote } = await import("./ref/backend.js");
  return runRefBackendRemote(ports, input);
}

/** At a project's creation, designate its code remote as the state remote unless a remote already carries a role. */
export async function runStoreCreationDesignation(ports: RefStorePorts): Promise<StoreCreationDesignationResult> {
  const { runRefBackendCreationDesignation } = await import("./ref/backend.js");
  return runRefBackendCreationDesignation(ports);
}

/** Inspect or explicitly discard one conflict through the ref backend's exact history. */
export async function runStoreConflict(ports: RefStorePorts, input: StoreConflictInput,
  writeNotice?: (line: string) => void): Promise<StoreConflictResult> {
  const { runRefBackendConflict } = await import("./ref/backend.js");
  return runRefBackendConflict(ports, input, writeNotice);
}
