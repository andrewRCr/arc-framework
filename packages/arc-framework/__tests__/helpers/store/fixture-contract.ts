/** Backend-neutral hooks and named exclusions used by the eighteen-item conformance suite. */

import type {
  FamilyId, KindId, KindDefinition, RecordReference, RefusalCode, StateVersion, Store, StoreResult,
  UnsupportedCase, WriteInput, WriteResult, StoreRecord, WritePlacement,
} from "../../../src/lib/store/index.js";
import type { EntryListConfig } from "../../../src/lib/store/concurrency/index.js";

/** The numbered contract item, kept stable across every backend fixture. */
export type SuiteItem = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18;
/** One refusal scenario; interim unsupported cases and missing identity have their own names. */
export type RecoveryCaseId = Exclude<RefusalCode, "unsupported" | "not-found">
  | `unsupported:${UnsupportedCase}` | "not-found:name" | "not-found:identity"
  | `transient-write:${"unreachable" | "refused" | "retries-exhausted" | "version-conflict" | "record-malformed"}`;
/** A deliberately planted bad stored entry, or an unreadable whole family. */
export type PlantKind = "unreadable" | "oversized" | "malformed" | "key-mismatch" | "unknown-format-version" | "family-unreadable";
/** The remote's observable transport or contention state. */
export type RemoteState = "available" | "down" | "contended" | "refusing";

/** Reasons a backend cannot produce an entire item or named assertion in a served family. */
export interface FamilyExclusions {
  items?: Partial<Record<SuiteItem, string>>;
  assertions?: Record<string, string>;
}
/** Fixture facts belong to tests, rather than the production capability report. */
export interface FixtureDeclarations {
  families: readonly FamilyId[];
  /** Reason for each family left out of `families`; the suite reports every one as a named skip. */
  unservedFamilies: Partial<Record<FamilyId, string>>;
  mergesConcurrentWrites: boolean;
  runsWriteChecks: boolean;
  substrates: readonly string[];
  stateOffBranch: boolean;
  liveListingStateVersion: boolean;
  syncFamilies: readonly FamilyId[];
  identitySyncFamilies: readonly FamilyId[];
  /** Exact attempts observed at the fixture's contended sync boundary. */
  syncRetryCount?: number;
  /** Elapsed time supplied by the fixture clock for that sync failure. */
  syncWaitedMs?: number;
  entryShapes: Partial<Record<KindId, EntryListConfig>>;
  familyExclusions: Partial<Record<FamilyId, FamilyExclusions>>;
  refusalExclusions: Partial<Record<RecoveryCaseId, string>>;
  rejectingContentUnavailable: Partial<Record<KindId, string>>;
}

/** A caused refusal's real operation, kept for retry after the fixture applies its remedy. */
export interface RecoveryOperation {
  run(): Promise<StoreResult<unknown>>;
}
/** Backend-neutral test interface; all state and faults enter through these hooks. */
export interface ConformanceFixture {
  readonly store: Store;
  readonly declarations: FixtureDeclarations;
  reference(kind: KindId, suffix?: string): RecordReference;
  content(reference: RecordReference, variant?: "valid" | "changed" | "changed-again" | "invalid"): string;
  settle(): Promise<StateVersion>;
  /** Materialize an existing lifecycle surface for completed listing setup. */
  materialize?(reference: RecordReference, placement: WritePlacement): Promise<StoreRecord>;
  reopen(): Store;
  race(left: WriteInput, right: WriteInput): Promise<[StoreResult<WriteResult>, StoreResult<WriteResult>]>;
  remote(enabled: boolean): Store | undefined;
  identity(name: string | undefined): void;
  plant(reference: RecordReference, kind: PlantKind): void | Promise<void>;
  hold(reference: RecordReference, held: boolean): void | Promise<void>;
  remoteState(state: RemoteState, message?: string): void;
  produce(caseId: RecoveryCaseId): Promise<RecoveryOperation>;
  repair(caseId: RecoveryCaseId): Promise<void>;
}

/** Registration pairs static declarations with a fresh isolated fixture for each assertion. */
export interface ConformanceRegistration {
  declarations: FixtureDeclarations;
  create(registryOverrides?: Partial<Record<KindId, Partial<KindDefinition>>>): ConformanceFixture | Promise<ConformanceFixture>;
  /** How the registration's files divide its cases; absent when one file runs them all. */
  runs?: ConformanceRuns;
}

/** A registration's declared per-change subset and the item range each of its split files runs. */
export interface ConformanceRuns {
  /** Case IDs, by item, that a per-change run selects. */
  subset?: Partial<Record<SuiteItem, readonly string[]>>;
  /** Each split file's item range or part of one; together they cover every case once. */
  ranges?: Readonly<Record<string, ItemRange>>;
}

/** One split file's cases: every case of an item range, given as its first and last item, or one part of a range. */
export type ItemRange = readonly [SuiteItem, SuiteItem] | ItemRangePart;

/** Part `index` of `of`: every `of`-th case of the range's items in registration order, starting at case `index`. */
export interface ItemRangePart { readonly items: readonly [SuiteItem, SuiteItem]; readonly part: readonly [number, number] }

/** The cases one file runs: every case, one declared item range, or the declared per-change subset. */
export type ConformanceRun = { range: string } | "subset";
