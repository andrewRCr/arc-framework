/** own the snapshots and write barriers for one operational store handle */
import type { GitExec } from "../git/exec.js";
import type { Store } from "./contract.js";
import type { StoreHandle } from "./create.js";
import type { StoreMovedRefusal, StoreResult } from "./refusal.js";
import { bindStoreSyncPort, type PullResult, type StoreSyncPort } from "./operational-sync.js";
import { projectPull } from "./operational-sync-bindings.js";
import { pullNoticesWritten } from "./pull-consumption.js";
import { StoreRefusalError, storeMovedRefusalFrom } from "./refusal-error.js";

/** the physical selection the session opened on */
export interface StoreReadLocation { readonly commonDir: string; readonly gitDir: string | null }

/** one owned reader and its captured view */
export interface CommandReadSession {
  readonly store: Store;
  readonly close: () => Promise<void>;
  readonly checkLocation: () => Promise<void>;
  readonly wrapExec: StoreHandle["wrapExec"];
  readonly location: StoreReadLocation;
  readonly tipsWithHistory: ReadonlyMap<string, string>;
}

type OpenSession = (prior?: CommandReadSession) => Promise<CommandReadSession | undefined>;
type AppliedPull<T> = (result: T) => PullResult | undefined;

/** what a change does beyond a write */
interface ChangeEffects<T> {
  /** it runs Git's maintenance, or a fetch that can start it, so no ended session may still hold a reader open */
  readonly maintains: true;
  readonly pull?: AppliedPull<T>;
}

interface SessionSlot {
  opened?: Promise<CommandReadSession | undefined>;
  operations: Set<Promise<unknown>>;
}

/** give each read the session current when it starts, retaining that session until its reads finish */
export function createCommandStore(live: Store, openSession?: OpenSession): StoreHandle {
  const sessions = new CommandStoreSessions(live, openSession);
  const wrapSync = (sync: StoreSyncPort): StoreSyncPort => ({
    pull: refs => sessions.change(() => sync.pull(refs), { maintains: true, pull: result => result }),
    maintain: () => sessions.change(() => sync.maintain(), { maintains: true }),
    historyRefs: refusal => sync.historyRefs(refusal),
  });
  return {
    live,
    withLiveReads: action => sessions.withLiveReads(action),
    store: {
      capabilities: live.capabilities,
      read: input => sessions.read(store => store.read(input)),
      list: input => sessions.read(store => store.list(input)),
      version: () => sessions.read(store => store.version()),
      ...live.versionWithDocuments && { versionWithDocuments: () => sessions.read(store => {
        if (!store.versionWithDocuments) throw new Error("The command's read session does not implement versionWithDocuments");
        return store.versionWithDocuments();
      }) },
      history: input => sessions.read(store => store.history(input)),
      changes: input => sessions.read(store => store.changes(input)),
      lookup: input => sessions.read(store => store.lookup(input)),
      ...live.openWork && { openWork: () => sessions.read(store => {
        if (!store.openWork) throw new Error("The command's read session does not implement openWork");
        return store.openWork();
      }) },
      ...live.pastRemovals && { pastRemovals: input => sessions.read(store => {
        if (!store.pastRemovals) throw new Error("The command's read session does not implement pastRemovals");
        return store.pastRemovals(input);
      }) },
      ...live.pastVersion && { pastVersion: input => sessions.read(store => {
        if (!store.pastVersion) throw new Error("The command's read session does not implement pastVersion");
        return store.pastVersion(input);
      }) },
      write: input => sessions.storeChange(() => live.write(input)),
      batch: input => sessions.storeChange(() => live.batch(input)),
      pull: input => sessions.storeChange(() => live.pull(input), { maintains: true,
        pull: result => result.status === "ok" ? projectPull(result.result) : undefined }),
      maintain: () => sessions.storeChange(() => live.maintain(), { maintains: true }),
      push: () => { throw new Error("The store handle cannot push."); },
    },
    close: () => sessions.close(),
    unwrittenPulls: () => sessions.unwrittenPulls(),
    sync: wrapSync(bindStoreSyncPort(live)),
    wrapSync,
    wrapExec: exec => sessions.wrapExec(exec),
    openAfter: pull => { sessions.openAfter(pull); },
  };
}

class CommandStoreSessions {
  private current: SessionSlot = { operations: new Set() };
  private barrier = Promise.resolve();
  private pending?: Promise<void>;
  private closing?: ReturnType<StoreHandle["close"]>;
  private readonly retired: Promise<void>[] = [];
  private readonly pulls: PullResult[] = [];
  private moved?: StoreMovedRefusal;
  private recaptureFailure?: { readonly error: unknown };
  private liveDepth = 0;

  constructor(private readonly live: Store, private readonly openSession?: OpenSession) {}

  read<T>(operation: (store: Store) => Promise<StoreResult<T>>): Promise<StoreResult<T>> {
    if (this.closing) return Promise.reject(new Error("The store handle is closed."));
    // claim no session before the pull settles: the pull ends the session it finds, whose reads finish on it
    const pending = this.pending;
    if (pending) return pending.then(() => {
      if (this.pending === pending) this.pending = undefined;
      return this.read(operation);
    });
    if (this.liveDepth > 0) return this.refuseMoved(this.barrier.then(() => {
      this.checkCanGoOn();
      return operation(this.live);
    }));
    const slot = this.current;
    const opened = slot.opened ??= this.rememberThrownMove(this.barrier.then(() => {
      this.checkCanGoOn();
      return this.openSession?.();
    }));
    const result = this.refuseMoved(opened.then(session => {
      this.checkCanGoOn();
      return operation(session?.store ?? this.live);
    }));
    return trackOperation(slot, result);
  }

  openAfter(pull: Promise<unknown>): void {
    const previous = this.pending;
    this.pending = Promise.all([previous, settled(pull)]).then(() => undefined);
  }

  async withLiveReads<T>(action: () => Promise<T>): Promise<T> {
    if (this.closing) throw new Error("The store handle is closed.");
    const outer = this.liveDepth++ === 0;
    try {
      if (!outer) return await action();
      const ended = this.current;
      await this.change(() => Promise.resolve(), { maintains: true });
      try { return await action(); }
      finally {
        await this.rememberThrownMove(this.endBeforeChange(ended));
      }
    } finally {
      this.liveDepth--;
    }
  }

  wrapExec(exec: GitExec): GitExec {
    return (...args) => {
      const slot = this.current;
      if (!slot.opened) return exec(...args);
      const result = openedSession(slot).then(session => (session?.wrapExec(exec) ?? exec)(...args));
      return trackOperation(slot, result);
    };
  }

  storeChange<T>(operation: () => Promise<StoreResult<T>>, effects?: ChangeEffects<StoreResult<T>>): Promise<StoreResult<T>> {
    return this.refuseMoved(this.change(operation, effects));
  }

  change<T>(operation: () => Promise<T>, effects?: ChangeEffects<T>): Promise<T> {
    if (this.closing) return Promise.reject(new Error("The store handle is closed."));
    const ended = this.current;
    const cleanup = closeSlot(ended);
    this.retired.push(cleanup);
    void cleanup.catch(() => undefined);
    // taken now, since a session that a later change ends can itself wait for this one. a write waits for no reader.
    const readersClosed = effects?.maintains ? Promise.allSettled(this.retired) : undefined;
    const next: SessionSlot = { operations: new Set() };
    this.current = next;

    // the checks come after the wait, since a read it waits for can find that the store moved
    const ready = this.barrier.then(() => readersClosed).then(() => this.endBeforeChange(ended));
    const result = ready.then(async () => {
      const value = await operation();
      const applied = effects?.pull?.(value);
      if (applied !== undefined) this.pulls.push(applied);
      return value;
    });
    const completed = effects?.pull && ended.opened ? this.recaptureAfterPull(next, ready, result) : result;
    const observed = this.rememberThrownMove(completed);
    this.barrier = settled(observed);
    return observed;
  }

  close(): ReturnType<StoreHandle["close"]> {
    return this.closing ??= this.finish();
  }

  unwrittenPulls(): readonly PullResult[] {
    return this.pulls.filter(pull => !pullNoticesWritten(pull));
  }

  private async endBeforeChange(slot: SessionSlot): Promise<CommandReadSession | undefined> {
    const session = await openedSession(slot);
    this.checkCanGoOn();
    await session?.checkLocation();
    return session;
  }

  private recaptureAfterPull<T>(next: SessionSlot, ready: Promise<CommandReadSession | undefined>, result: Promise<T>): Promise<T> {
    const pulled = settled(result);
    next.opened = this.rememberThrownMove(ready.then(async prior => {
      await pulled;
      this.checkCanGoOn();
      return this.openSession?.(prior);
    })).catch((error: unknown) => {
      // without the capture nothing shows the state is as the ended session had it, so the command cannot go on
      if (!this.moved) this.recaptureFailure ??= { error };
      throw error;
    });
    return next.opened.then(() => result);
  }

  private async finish(): ReturnType<StoreHandle["close"]> {
    await this.barrier;
    const checked = this.rememberThrownMove(this.checkEnd(this.current));
    const results = await Promise.allSettled([checked, closeSlot(this.current), ...this.retired]);
    if (this.moved) return this.moved;
    if (this.recaptureFailure) throw this.recaptureFailure.error;
    const failure = results.find(result => result.status === "rejected");
    if (failure) throw failure.reason;
  }

  private async checkEnd(slot: SessionSlot): Promise<void> {
    await Promise.allSettled(slot.operations);
    if (this.moved) return;
    await (await openedSession(slot))?.checkLocation();
  }

  private checkCanGoOn(): void {
    if (this.moved) throw new StoreRefusalError(this.moved, true);
    if (this.recaptureFailure) throw this.recaptureFailure.error;
  }

  private async rememberThrownMove<T>(pending: Promise<T>): Promise<T> {
    try { return await pending; }
    catch (error) {
      this.moved ??= storeMovedRefusalFrom(error);
      throw error;
    }
  }

  private async refuseMoved<T>(pending: Promise<StoreResult<T>>): Promise<StoreResult<T>> {
    try {
      const result = await pending;
      if (result.status === "refused" && result.refusal.code === "store-moved") this.moved ??= result.refusal;
      return result;
    } catch (error) {
      const refusal = storeMovedRefusalFrom(error);
      if (!refusal) throw error;
      return { status: "refused", refusal: this.moved ??= refusal };
    }
  }
}

function settled(result: Promise<unknown>): Promise<void> {
  return result.then(() => undefined, () => undefined);
}

function trackOperation<T>(slot: SessionSlot, operation: Promise<T>): Promise<T> {
  slot.operations.add(operation);
  const done = () => { slot.operations.delete(operation); };
  void operation.then(done, done);
  return operation;
}

async function openedSession(slot: SessionSlot): Promise<CommandReadSession | undefined> {
  return slot.opened?.catch(() => undefined);
}

async function closeSlot(slot: SessionSlot): Promise<void> {
  await Promise.allSettled(slot.operations);
  await (await openedSession(slot))?.close();
}
