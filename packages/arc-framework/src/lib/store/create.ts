/** The sole composition point for operational state backends. */

import type { Store, ReadOnlyStore } from "./contract.js";
import type { GitExec } from "../git/exec.js";
import type { StoreConflictInput, StoreConflictResult, StoreCreationDesignationResult, StoreMigrateInput, StoreMigrateResult,
  StoreRemoteInput, StoreRemoteResult } from "./commands.js";
import type { StorePorts, RefStorePorts } from "./ports.js";
import { createCommandStore, type CommandReadSession } from "./handle-sessions.js";
import type { PullResult, StoreSyncPort } from "./operational-sync.js";
import type { StoreMovedRefusal } from "./refusal.js";
import type { SyncState } from "./sync.js";
import { withFanOut } from "./projection/with-fan-out.js";
import { createProjectionFanOutDependencies } from "./projection/fan-out-binding.js";
import { recordComposedStoreCapability } from "./projection/process-state.js";
import { composeRefStorePorts, findTrackedStateRefusal, IN_REPO_STORE_OVERRIDE, refusingStore, type TrackedStateRefusal } from "./selection.js";
import type { PersonalMoveQuestion } from "./personal-move.js";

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
  return selectStoreBinding(ports, environment).store;
}

/** a command's store and the lifetime of its captured reads */
export interface StoreHandle {
  /** read live evidence for movement checks and push through the selected backend */
  readonly live: Store;
  /** end the current capture and keep reads live while an action runs */
  readonly withLiveReads: <T>(action: () => Promise<T>) => Promise<T>;
  readonly store: Store;
  /** pulls whose notices still need to be written if the command stops */
  readonly unwrittenPulls: () => readonly PullResult[];
  /** end the command's reads and report a move in place of its composed results */
  readonly close: () => Promise<StoreMovedRefusal | undefined>;
  /** synchronize through the live store, ending any open read session before a pull */
  readonly sync: StoreSyncPort;
  /** wrap a sync port that operates on the live store */
  readonly wrapSync: (sync: StoreSyncPort) => StoreSyncPort;
  /** run Git through the active read session when one is open */
  readonly wrapExec: (exec: GitExec) => GitExec;
  /** hold the first read until a pull on the live store settles, fulfilled or rejected */
  readonly openAfter: (pull: Promise<unknown>) => void;
}

/** compose a store whose first read opens a snapshot for the command */
export function createStoreHandle(ports: StorePorts): StoreHandle {
  const { store, openReadSession } = selectStoreBinding(ports, process.env);
  const live = withFanOut(store, createProjectionFanOutDependencies(ports.checkoutRoot));
  return createCommandStore(live, openReadSession);
}

interface StoreBinding {
  store: Store;
  openReadSession?: (prior?: CommandReadSession) => Promise<CommandReadSession | undefined>;
}

function selectStoreBinding(ports: StorePorts, environment: Readonly<Record<string, string | undefined>>): StoreBinding {
  if ((environment[IN_REPO_STORE_OVERRIDE] ?? "") !== "") {
    return { store: lazyStore(ports.checkoutRoot, { stateOffBranch: false, batchedReads: false }, () => import("./in-repo/backend.js")
      .then(({ createInRepoBackend }) => createInRepoBackend(ports))) };
  }
  let selection: Promise<RefStorePorts | TrackedStateRefusal> | undefined;
  const selectRef = () => selection ??= selectRefPorts(ports);
  const store = lazyStore(ports.checkoutRoot, { stateOffBranch: true, batchedReads: true }, async () => {
    const selected = await selectRef();
    if ("code" in selected) return refusingStore(selected);
    const { createRefBackend } = await import("./ref/backend.js");
    return createRefBackend(selected);
  });
  return { store, openReadSession: async (prior) => {
    const selected = await selectRef();
    if ("code" in selected) return undefined;
    const { openRefBackendReadSession } = await import("./ref/backend.js");
    return openRefBackendReadSession(selected, prior);
  } };
}

async function selectRefPorts(ports: StorePorts): Promise<RefStorePorts | TrackedStateRefusal> {
  const refusal = await findTrackedStateRefusal((cmd, args, options) =>
    ports.exec(cmd, args, { ...options, cwd: ports.checkoutRoot }));
  return refusal ?? composeRefStorePorts(ports);
}

/** read the name of the checkout's single state publisher */
export async function readStorePublisher(ports: RefStorePorts): Promise<string | undefined> {
  const [{ createRefBackendContext }, { readRefDesignation, statePublisher }] = await Promise.all([
    import("./ref/context.js"), import("./ref/designation.js"),
  ]);
  return statePublisher(await readRefDesignation(createRefBackendContext(ports)))?.name;
}

/** the roles a checkout's remotes have for ARC's state, as they are configured */
export interface StoreRemoteRoles {
  readonly remotes: readonly { readonly name: string; readonly role?: "push" | "read" | "off" }[];
  /** what about the roles would stop a pull before it fetched anything */
  readonly stop: Exclude<SyncState, { status: "no-remote" }> | null;
}

/** read the role each remote has for ARC's state. nothing is fetched, and no role is set. */
export async function readStoreRemoteRoles(ports: RefStorePorts): Promise<StoreRemoteRoles> {
  const [{ createRefBackendContext }, { readRefDesignation, refDesignationStop }] = await Promise.all([
    import("./ref/context.js"), import("./ref/designation.js"),
  ]);
  const designation = await readRefDesignation(createRefBackendContext(ports)), stop = refDesignationStop(designation);
  // a remote's address can hold a credential, so only its name leaves the store
  return { remotes: designation.remotes.map(({ name, role }) => role === undefined ? { name } : { name, role }),
    stop: stop?.status === "no-remote" ? null : stop };
}

/** Construct the dark ref backend without consulting any dependency. */
export function createRefStore(ports: RefStorePorts): Store {
  return lazyStore(ports.checkoutRoot, { stateOffBranch: true, batchedReads: true }, () => import("./ref/backend.js")
    .then(({ createRefBackend }) => createRefBackend(ports)));
}

/** run reads against one capture of the ref store and close its reader when the callback settles */
export async function withRefReadSession<T>(ports: RefStorePorts, read: (store: Store) => Promise<T>): Promise<T> {
  const { withRefBackendReadSession } = await import("./ref/backend.js");
  return withRefBackendReadSession(ports, read);
}

/** Construct a lazy read-only view of one remote's acquired project state. */
export function createReadSourceStore(ports: RefStorePorts, remote: string): ReadOnlyStore {
  let backend: Promise<ReadOnlyStore> | undefined;
  return readOperations({ stateOffBranch: true, batchedReads: true }, () => backend ??= import("./ref/backend.js")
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
    ...readOperations(options, get),
    write: async (input) => (await get()).write(input),
    batch: async (input) => (await get()).batch(input),
    push: async (input) => (await get()).push(input),
    pull: async (input) => (await get()).pull(input),
    maintain: async () => (await get()).maintain(),
  };
}

function readOperations({ stateOffBranch, batchedReads }: LazyStoreOptions, get: () => Promise<ReadOnlyStore>): ReadOnlyStore {
  return {
    capabilities: { stateOffBranch },
    read: async (input) => (await get()).read(input),
    list: async (input) => (await get()).list(input),
    version: async () => (await get()).version(),
    history: async (input) => (await get()).history(input),
    changes: async (input) => (await get()).changes(input),
    lookup: async (input) => (await get()).lookup(input),
    openWork: async () => {
      const store = await get();
      if (!store.openWork) throw new Error("The store backend does not implement openWork");
      return store.openWork();
    },
    pastRemovals: async (input) => {
      const store = await get();
      if (!store.pastRemovals) throw new Error("The store backend does not implement pastRemovals");
      return store.pastRemovals(input);
    },
    pastVersion: async (input) => {
      const store = await get();
      if (!store.pastVersion) throw new Error("The store backend does not implement pastVersion");
      return store.pastVersion(input);
    },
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
export async function runStoreMigrate(ports: RefStorePorts, input: StoreMigrateInput = {}, askPersonal?: PersonalMoveQuestion): Promise<StoreMigrateResult> {
  const { runRefBackendMigrate } = await import("./ref/backend.js");
  return runRefBackendMigrate(ports, input, askPersonal);
}

/** Inspect or set ref-store roles, performing any layout move required by that setting. */
export async function runStoreRemote(ports: RefStorePorts, input: StoreRemoteInput = {}, askPersonal?: PersonalMoveQuestion): Promise<StoreRemoteResult> {
  const { runRefBackendRemote } = await import("./ref/backend.js");
  return runRefBackendRemote(ports, input, askPersonal);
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
