/** Own native object readers for one public ref-store operation. */
import { GitBatchReadScope } from "../../git/batch-reader.js";
import type { GitExec } from "../../git/exec.js";
import { basename, dirname, join, resolve } from "node:path";
import { readStoreGitDirectories } from "../checkout-location.js";
import type { Store } from "../contract.js";
import type { RefBackendContext } from "./context.js";

interface RememberedAnswer { began: number; result: Promise<unknown> }
type CoordinateMaintenance = <T>(operation: () => Promise<T>) => Promise<T>;

/** Readers and configuration evidence never escape their owning operation. */
export class RefOperationScope {
  readonly batchReader = new GitBatchReadScope();
  private generation = 0;
  private sequence = 0;
  private readonly heldLocks = new Set<number>();
  private readonly answers = new Map<object, Map<string, RememberedAnswer>>();

  /** Share successful parsed answers by lookup identity and physical arguments. */
  remember<T>(lookup: object, key: string, read: () => Promise<T>): Promise<T> {
    let entries = this.answers.get(lookup);
    if (!entries) { entries = new Map(); this.answers.set(lookup, entries); }
    const cached = entries.get(key);
    if (cached && cached.began >= Math.max(0, ...this.heldLocks)) return cached.result as Promise<T>;
    const generation = this.generation, began = ++this.sequence;
    const pending = read().then((value) => generation === this.generation ? value : this.remember(lookup, key, read));
    const entry = { began, result: pending };
    entries.set(key, entry);
    void pending.catch(() => { if (entries.get(key) === entry) entries.delete(key); });
    return pending;
  }

  /** Wrap ports before repository and deadline binding, preserving every supplied option. */
  bind(context: RefBackendContext): RefBackendContext {
    return { ...context, operationScope: this, batchReader: this.batchReader,
      exec: (...args) => this.invoke(args[1], () => context.exec(...args)),
      execInput: (...args) => this.invoke(args[0], () => context.execInput(...args)),
      rawExec: (...args) => this.invoke(args[0], () => context.rawExec(...args)),
      lock: (...args) => this.acquire(context, args),
      fs: { ...context.fs,
        rename: (...args) => this.directoryEvent(context, args, () => context.fs.rename(...args)),
        removeDirectory: (...args) => this.directoryEvent(context, args, () => context.fs.removeDirectory(...args)),
      },
    };
  }

  /** Apply the reader lifetime to Git calls made outside the store's own ports. */
  bindExec(exec: GitExec, coordinateMaintenance: CoordinateMaintenance): GitExec {
    return (command, args, options) => this.invoke(args, () => exec(command, args, options), coordinateMaintenance);
  }

  private async acquire(context: RefBackendContext, args: Parameters<RefBackendContext["lock"]>): Promise<() => Promise<void>> {
    const release = await context.lock(...args), stamp = ++this.sequence;
    this.heldLocks.add(stamp);
    return async () => { try { await release(); } finally { this.heldLocks.delete(stamp); } };
  }

  private async invoke<T>(args: string[], operation: () => Promise<T>, coordinateMaintenance?: CoordinateMaintenance): Promise<T> {
    const index = subcommandIndex(args), command = args[index];
    if (command && ["fetch", "maintenance", "gc"].includes(command)) {
      const afterReset = async () => {
        await this.batchReader.reset();
        return operation();
      };
      return coordinateMaintenance ? coordinateMaintenance(afterReset) : afterReset();
    }
    try { return await operation(); }
    finally { if (changesConfiguration(args, index)) this.refreshConfiguration(); }
  }

  /** Drop remembered answers so the next configuration lookup reads fresh evidence. */
  refreshConfiguration(): void { this.generation++; this.answers.clear(); }

  private async directoryEvent<T>(context: RefBackendContext, paths: readonly string[], operation: () => Promise<T>): Promise<T> {
    const candidates = paths.map((path) => resolve(path)).filter((path) => basename(dirname(path)) === "arc"
      && ["store", "store-migrate-build", "store-migrate-old"].includes(basename(path)));
    if (candidates.length) {
      const { commonDir } = await readStoreGitDirectories(context);
      if (candidates.some((path) => dirname(path) === join(commonDir, "arc"))) await this.refresh();
    }
    return operation();
  }

  /** Let a second backend own its call while the command yields readers and then refreshes evidence. */
  wrapStore(store: Store): Store {
    const readMany = store.readMany?.bind(store);
    const lookupSlugs = store.lookupSlugs?.bind(store);
    return {
      capabilities: store.capabilities,
      read: (...args) => this.nested(() => store.read(...args)),
      ...readMany && { readMany: async input => input.references.length === 0 ? [] : this.nested(() => readMany(input)) },
      list: (...args) => this.nested(() => store.list(...args)),
      write: (...args) => this.nested(() => store.write(...args)),
      batch: (...args) => this.nested(() => store.batch(...args)),
      version: (...args) => this.nested(() => store.version(...args)),
      history: (...args) => this.nested(() => store.history(...args)),
      changes: (...args) => this.nested(() => store.changes(...args)),
      lookup: (...args) => this.nested(() => store.lookup(...args)),
      ...lookupSlugs && { lookupSlugs: async input => input.slugs.length === 0 ? [] : this.nested(() => lookupSlugs(input)) },
      pull: (...args) => this.nested(() => store.pull(...args)),
      push: (...args) => this.nested(() => store.push(...args)),
      maintain: (...args) => this.nested(() => store.maintain(...args)),
    };
  }

  private async nested<T>(operation: () => Promise<T>): Promise<T> {
    await this.batchReader.reset();
    try { return await operation(); }
    finally { this.refreshConfiguration(); }
  }

  /** Release the abandoned attempt's readers before resolving a new one. */
  async refresh(): Promise<void> { this.refreshConfiguration(); await this.batchReader.reset(); }
}

/** Give a command's second backend independent operations without retaining command evidence across them. */
export function wrapRefCommandStore(context: RefBackendContext, store: Store): Store {
  return context.operationScope?.wrapStore(store) ?? store;
}

/** Reuse a supplied scope, or close an operation's own readers before returning. */
export async function withRefOperation<T>(context: RefBackendContext,
  operation: (context: RefBackendContext) => Promise<T>): Promise<T> {
  if (context.operationScope) return operation(context);
  const operationScope = new RefOperationScope();
  let result: T;
  try { result = await operation(operationScope.bind(context)); }
  catch (error) { await operationScope.batchReader.close().catch(() => undefined); throw error; }
  await operationScope.batchReader.close();
  return result;
}

function subcommandIndex(args: readonly string[]): number {
  let index = 0;
  while (args[index]?.startsWith("-")) index += args[index] === "-c" ? 2 : 1;
  return index;
}

/** Remember a parsed lookup only inside its current operation, never a rejected lookup. */
export function rememberRefLookup<T>(context: RefBackendContext, lookup: object, args: readonly unknown[],
  read: () => Promise<T>, repository = context.repository?.gitDir ?? context.checkoutRoot): Promise<T> {
  return context.operationScope?.remember(lookup, JSON.stringify([repository, args]), read) ?? read();
}

function changesConfiguration(args: readonly string[], index: number): boolean {
  const command = args[index], rest = args.slice(index + 1);
  if (command === "init") return true;
  if (command === "config") return !rest.some((arg) => ["--get", "--get-all", "--get-regexp", "--list"].includes(arg));
  if (command !== "remote") return false;
  const action = rest.find((arg) => !arg.startsWith("-"));
  return action !== undefined && action !== "get-url" && action !== "show";
}
