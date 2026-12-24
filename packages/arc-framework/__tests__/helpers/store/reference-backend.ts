/** Test-only, Git-free implementation of the whole operational state contract. */

import type {
  BatchInput, BatchResult, ChangesInput, HistoryEntry, ListInput, ListingOutcome, LookupInput,
  LookupResult, OpenWork, PastRemovals, PastRemovalsInput, PastVersion, PastVersionInput, ReadInput, RecordReference, StateVersion, Store, StoreRecord, StoreResult,
  PullInput, PullResult, PushInput, PushResult, MaintainResult, WriteInput, WriteResult,
} from "../../../src/lib/store/index.js";
import { currentStateVersion, type MemoryState } from "./model.js";
import { missingRecord, namespaceAdmission, ok, refused } from "./refusals.js";
import { createReferenceContext, type ReferenceBackendOptions, type ReferenceContext, type ReferenceEnvironment } from "./context.js";
import { malformedChangesLimit } from "../../../src/lib/store/malformed-input.js";
import { changesReference, historyReference, listReference, readReference, checkedMemoryHistory } from "./read.js";
import { batchReference, writeReference } from "./write.js";
import { lookupReference } from "./lookup.js";
import { openWorkReference } from "./open-work.js";
import { pastRemovalsReference } from "./past-removals.js";
import { pastVersionReference } from "./past-version.js";
import { pullReference, pushReference } from "./sync.js";

/** Runtime configuration shared by reopened instances and the in-memory remote. */
export type { ReferenceEnvironment, ReferenceBackendOptions } from "./context.js";

/** Whole-contract memory backend; its shared state is durable at method return. */
export class ReferenceBackend implements Store {
  readonly capabilities = { stateOffBranch: true } as const;
  readonly state: MemoryState;
  readonly environment: ReferenceEnvironment;
  readonly context: ReferenceContext;

  /** Open a new or existing independently owned memory namespace.
   * @param options - Optional shared state and injected identity/clock.
   */
  constructor(options: ReferenceBackendOptions = {}) {
    this.context = createReferenceContext(options);
    this.state = this.context.state;
    this.environment = this.context.environment;
  }

  /** Read bytes, metadata and open conflict references from the selected saved state. */
  async read(input: ReadInput): Promise<StoreResult<StoreRecord>> {
    return readReference(this.context, input);
  }

  /** Enumerate a family with complete diagnostics and exact per-record mutation bases. */
  async list(input: ListInput): Promise<StoreResult<ListingOutcome>> { return listReference(this.context, input); }

  /** Compare-and-swap or merge a write under its surface's injected machine lock. */
  async write(input: WriteInput): Promise<StoreResult<WriteResult>> {
    return writeReference(this.context, input);
  }

  /** Preflight every mutation before publishing the complete atomic result. */
  async batch(input: BatchInput): Promise<StoreResult<BatchResult>> {
    return batchReference(this.context, input);
  }

  /** Return the current saved state without advancing it. */
  async version(): Promise<StoreResult<StateVersion>> {
    const refusal = namespaceAdmission(this.state);
    return refusal ? refused(refusal) : ok(currentStateVersion(this.state));
  }

  /** Return one record's newest-first mutation stream across renames. */
  async history(input: { reference: RecordReference }): Promise<StoreResult<HistoryEntry[]>> {
    const refusal = namespaceAdmission(this.state)
      ?? (input.reference.owner.type === "person" && this.environment.identity === undefined ? missingRecord(input.reference, this.environment.identity) : undefined);
    if (refusal) return refused(refusal);
    const history = historyReference(this.context, input.reference);
    return history.length === 0 ? refused(missingRecord(input.reference, this.environment.identity)) : checkedMemoryHistory(history, this.state.events);
  }

  /** Return every scoped landed mutation strictly after from and through to. */
  async changes(input: ChangesInput): Promise<StoreResult<HistoryEntry[]>> {
    const malformedLimit = malformedChangesLimit(input.limit);
    if (malformedLimit) return refused(malformedLimit);
    const namespace = namespaceAdmission(this.state);
    if (namespace) return refused(namespace);
    const missingIdentity = input.references?.find((reference) => reference.owner.type === "person" && this.environment.identity === undefined);
    if (missingIdentity) return refused(missingRecord(missingIdentity, this.environment.identity));
    const changes = changesReference(this.context, input);
    return changes.status === "refused" ? changes : checkedMemoryHistory(changes.result, this.state.events);
  }

  /** Resolve names, origins, logical claims and repository-qualified code links. */
  async lookup(input: LookupInput): Promise<StoreResult<LookupResult>> { return lookupReference(this.context, input); }

  /** Return every open item, naming each one that could not be read. */
  async openWork(): Promise<StoreResult<OpenWork>> { return openWorkReference(this.context); }

  /** Return the recorded removals a search asks for. */
  async pastRemovals(input: PastRemovalsInput): Promise<StoreResult<PastRemovals>> { return pastRemovalsReference(this.context, input); }

  /** Return what a record held at a time in the past. */
  async pastVersion(input: PastVersionInput): Promise<StoreResult<PastVersion>> { return pastVersionReference(this.context, input); }

  /** Publish eligible families against the injected in-memory remote. */
  async push(input?: PushInput): Promise<StoreResult<PushResult>> {
    void input;
    return pushReference(this.context, this.context.publication);
  }
  /** Fetch and reconcile against the memory remote without publishing. */
  async pull(input?: PullInput): Promise<StoreResult<PullResult>> {
    void input;
    return pullReference(this.context, this.context.publication);
  }
  /** The memory backend has no Git maintenance or disk measurements. */
  async maintain(): Promise<StoreResult<MaintainResult>> { return ok({ measurements: null }); }
}
