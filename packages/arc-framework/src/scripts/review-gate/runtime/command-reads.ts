/** bind the store and Git observations to the lifetime of one command */
import { resolve } from "node:path";
import { RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import type { GitExec, RawGitExec } from "../../../lib/git/exec.js";
import { resolveIdentity } from "../../../lib/git/identity.js";
import { createGitFloorGate } from "../../../lib/git/version-floor.js";
import { ReviewGitReadSession } from "../../../lib/git/review-read-session.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import { createStoreHandle, type StoreHandle } from "../../../lib/store/create.js";
import type { Store } from "../../../lib/store/contract.js";
import { createDefaultStorePorts } from "../../../lib/store/default-store-ports.js";
import type { StorePorts } from "../../../lib/store/ports.js";
import { StoreRefusalError } from "../../../lib/store/refusal-error.js";
import { retryEndedItemHistory } from "../../../lib/store/history-retry.js";

/** observations and live authority for one checkout */
export class ReviewCheckoutReads {
  readonly publisher: RepositoryGitCommonStatePublisher;
  readonly exec: GitExec;
  readonly store: Store;
  readonly live: Store;
  readonly identity: StorePorts["identity"];
  private readonly git = new ReviewGitReadSession();
  private readonly handle?: StoreHandle;

  constructor(cwd: string, exec: GitExec, options: { store?: Store; readIdentity?: StorePorts["identity"] } = {}) {
    const bound: GitExec = (command, args, controls) => exec(command, args, { cwd, ...controls });
    const storeExec = this.git.wrapExec(bound, cwd, action => action());
    this.exec = this.git.wrapExec(bound, cwd, action => this.handle?.withLiveReads(action) ?? action());
    let identity: ReturnType<StorePorts["identity"]> | undefined;
    this.identity = options.readIdentity ?? (() => identity ??= resolveIdentity({ exec: storeExec }).catch((error: unknown) => {
      identity = undefined;
      throw error;
    }));
    if (options.store === undefined) {
      const ports = createDefaultStorePorts({ checkoutRoot: cwd, exec: storeExec, readIdentity: this.identity });
      const floor = createGitFloorGate();
      this.handle = createStoreHandle({ ...ports, gitFloor: {
        check: () => floor.check("git", async () => (await storeExec("git", ["--version"])).stdout),
      } });
      this.live = this.handle.live;
      this.store = retryEndedItemHistory(this.handle.store);
    } else {
      this.live = options.store;
      this.store = retryEndedItemHistory(options.store);
    }
    this.publisher = new RepositoryGitCommonStatePublisher(this.exec, cwd);
    this.cwd = cwd;
  }

  private readonly cwd: string;

  /** use the same byte-preserving executor policy and exact-answer lifetime */
  rawExec(exec = createRawGitExec(this.cwd)): RawGitExec {
    return this.git.wrapRaw(exec, this.cwd);
  }

  /** take fresh endpoint object evidence after an external observation */
  withLiveObjects<T>(action: () => Promise<T>): Promise<T> {
    return this.git.withLiveObjects(action);
  }

  /** observe fresh object and store state throughout a review lock or an endpoint observation */
  withLiveReads<T>(action: () => Promise<T>): Promise<T> {
    return this.git.withLiveObjects(() => this.handle?.withLiveReads(action) ?? action());
  }

  /** finish readers before a command emits its result */
  async close(): Promise<void> {
    const moved = await this.handle?.close();
    if (moved !== undefined) throw new StoreRefusalError(moved, true);
  }
}

/** lazy per-checkout bindings with command-wide cleanup */
export class ReviewCommandReads {
  private readonly checkouts = new Map<string, ReviewCheckoutReads>();

  constructor(private readonly exec: GitExec) {}

  /** select the checkout's existing binding or open one on first use */
  forCheckout(cwd: string, options?: ConstructorParameters<typeof ReviewCheckoutReads>[2]): ReviewCheckoutReads {
    const key = resolve(cwd);
    let selected = this.checkouts.get(key);
    if (selected === undefined) {
      selected = new ReviewCheckoutReads(key, this.exec, options);
      this.checkouts.set(key, selected);
    }
    return selected;
  }

  /** each checkout the command has read so far */
  opened(): readonly ReviewCheckoutReads[] {
    return [...this.checkouts.values()];
  }

  /** compose the operation's result, closing every checkout on success or failure */
  async run<T>(action: () => Promise<T>): Promise<T> {
    const outcome = await Promise.resolve().then(action).then(result => ({ result }), (error: unknown) => ({ error }));
    const closed = await Promise.allSettled([...this.checkouts.values()].map(checkout => checkout.close()));
    const failure = closed.find(result => result.status === "rejected");
    if (failure !== undefined) throw failure.reason;
    if ("error" in outcome) throw outcome.error;
    return outcome.result;
  }
}
