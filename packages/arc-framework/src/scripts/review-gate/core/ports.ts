/** Behavioral ports around review operations and records. */

import type { ReviewReceiptV2 } from "./gate-contract-v2-schema.js";
import type { ReviewOperationState } from "./operation-state-schema.js";
import type { LocalReviewSource } from "./local-review-source.js";
import type {
  ApprovedDispositionRecord,
} from "./advisory-records.js";
import type { ReviewReduceEnvelope } from "./review-command-envelope.js";
import type { LaunchedReviewPassProgress } from "./review-pass-allocation.js";
import type { ReviewResult } from "./review-result.js";
import type { RecordReference, RecordVersion } from "../../../lib/store/identity.js";
import type { Mutation } from "../../../lib/store/write.js";
import type { StoreRefusal } from "../../../lib/store/refusal.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import type { ReviewEvidence } from "../../../lib/store/kinds/review/evidence/schema.js";
import type { ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";

/** One portable review fact with its backend mutation basis. */
export interface StoredReviewFact<T> {
  reference: RecordReference;
  version: RecordVersion;
  value: T;
}

/** A complete fact selection or an explicit failure to establish completeness. */
export type ReviewFactListing<T> =
  | { status: "complete"; records: readonly StoredReviewFact<T>[] }
  /** Off the branch, `refusal` is the store's own refusal or a recoverable one naming the listing's unread or conflicted state. */
  | { status: "incomplete" | "unavailable"; reason: string; refusal?: StoreRefusal };

/** One durable put, ready to join an invocation's atomic batch. */
export type ReviewFactPut = Extract<Mutation, { action: "put" }>;

/** Create-only access to a work item's immutable review facts. */
interface ReviewFactPort<T> {
  read(key: string): Promise<StoredReviewFact<T> | null>;
  list(): Promise<ReviewFactListing<T>>;
  create(value: T): Promise<StoredReviewFact<T>>;
  prepareCreate(value: T): ReviewFactPut;
}

/** Ended producer results. */
export type ReviewOutcomePort = ReviewFactPort<ReviewOutcome>;

/** Approved responses with version-bound monotonic advances and legacy composed reads. */
export interface ReviewEvidencePort extends ReviewFactPort<ReviewEvidence> {
  advance(value: ReviewEvidence, expectedVersion: RecordVersion): Promise<StoredReviewFact<ReviewEvidence>>;
  prepareAdvance(value: ReviewEvidence, expectedVersion: RecordVersion): ReviewFactPut;
  readDispositionRecord(producerId: string): Promise<ApprovedDispositionRecord | null>;
  listDispositionRecords(): Promise<readonly ApprovedDispositionRecord[]>;
}

/** Immutable decisions keyed by their canonical content. */
export type ReviewDecisionPort = ReviewFactPort<ReviewDecision>;

/** Selected approval facts from the same snapshot as their immutable producer. */
export type ReviewResponseAuthority = { status: "found"; outcome: StoredReviewFact<ReviewOutcome>;
  authority: "loaded"; evidence: readonly StoredReviewFact<ReviewEvidence>[] };
/** An absent producer is distinct from a producer with no approved response. */
export type ReviewResponseMissing = { status: "missing-producer" };
/** Immutable-only projections explicitly do not request approval authority. */
export type ReviewResponseRead = ReviewResponseMissing | ReviewResponseAuthority
  | { status: "found"; outcome: StoredReviewFact<ReviewOutcome>; authority: "not-requested" };
/** Owner-bound response authority with snapshot tokens retained inside its adapter. */
export interface ReviewResponsePort {
  read(producerId: string, purpose: "authority"): Promise<ReviewResponseMissing | ReviewResponseAuthority>;
  read(producerId: string, purpose: "producer-result"): Promise<ReviewResponseRead>;
  list(): Promise<{ outcomes: readonly StoredReviewFact<ReviewOutcome>[]; evidence: readonly StoredReviewFact<ReviewEvidence>[] }>;
}

/** Portable review facts selected together by one native invocation. */
export interface NativeReviewFactPorts {
  outcomes: ReviewOutcomePort;
  evidence: ReviewEvidencePort;
  decisions: ReviewDecisionPort;
  responses: ReviewResponsePort;
  readProjectId(): Promise<string>;
  /** the owner's launched passes, with the next one free beside the hosted request named as its caller's own */
  readLaunchedPassProgress?: (producerId?: string, ownRequestId?: string) => Promise<LaunchedReviewPassProgress | undefined>;
}

/** Numeric working-state CAS and completeness-preserving operation observations. */
export type ReviewInFlightPort = ReviewOperationStateStore & ReviewOperationStateSnapshotIndex;

/** Working-state access plus the selected immutable result writer for lane transitions. */
export interface ReviewLaneTransitionStore extends ReviewOperationStateStore {
  readonly outcomeWriter?: ReviewOutcomePort;
}

/** Versioned forward receipt snapshot, optionally filtered to one target. */
export interface ForwardReceiptLedger {
  ledgerVersion: number;
  receipts: ReviewReceiptV2[];
}

/** Receipt persistence boundary for advisory local review. */
export interface ForwardReviewReceiptStore {
  /** read one target's receipts, or every recorded one when no target is named */
  readReceipts(targetId?: string): Promise<ForwardReceiptLedger>;
  appendReceipt(
    receipt: ReviewReceiptV2,
    expectedLedgerVersion: number,
  ): Promise<{ ledgerVersion: number; durableEvidenceRef: string }>;
}

/** Read-only exact-reference and target-index access to the native local receipt ledger. */
export interface ForwardReviewReceiptIndex {
  readReceiptEntries(targetId: string): Promise<Array<{
    receipt: ReviewReceiptV2;
    durableEvidenceRef: string;
  }>>;
  readReceiptReference(reference: string): Promise<ReviewReceiptV2 | null>;
}

/** Versioned storage boundary for resumable, explicitly non-evidentiary review operations. */
export interface ReviewOperationStateStore {
  /** Immutable authority available only on the selected native adapter. */
  readonly nativeFacts?: NativeReviewFactPorts;
  /** Fact placement carried from the invocation's selected backend for recovery guidance. */
  readonly stateOffBranch?: boolean;
  readonly withReviewAdmissionLock?: <T>(action: () => Promise<T>) => Promise<T>;
  /** Actual clone-local source locator, when retained after the execution ends. */
  readLocalSourceReference?(operationId: string): Promise<string | null>;
  readOperation(operationId: string): Promise<{
    version: number;
    state: ReviewOperationState | null;
  }>;
  publishOperation(
    state: ReviewOperationState,
    expectedVersion: number,
  ): Promise<{ version: number }>;
}

/** One strictly parsed record from an atomic operation-namespace snapshot. */
export interface ReviewOperationStateSnapshotRecord {
  readonly version: number;
  readonly state: ReviewOperationState;
}

/** Complete-or-typed-unavailable read of every operation record at one instant. */
export type ReviewOperationStateSnapshot =
  | { readonly status: "complete"; readonly records: readonly ReviewOperationStateSnapshotRecord[] }
  | { readonly status: "incomplete"; readonly reason: string }
  | { readonly status: "unavailable"; readonly reason: string };

/** Read-only enumeration boundary, separate from keyed operation mutation. */
export interface ReviewOperationStateSnapshotIndex {
  readOperationSnapshot(): Promise<ReviewOperationStateSnapshot>;
}

/** Path-agnostic immutable source storage for local review materializations. */
export interface LocalReviewSourceStore {
  readSource(sourceRef: string): Promise<LocalReviewSource | null>;
  appendSource(source: LocalReviewSource): Promise<{ sourceRef: string }>;
}

/** Append-only approved-disposition storage keyed by the exact operation. */
export interface ApprovedDispositionRecordStore {
  readDispositionRecord(operationId: string): Promise<ApprovedDispositionRecord | null>;
  appendDispositionRecord(record: ApprovedDispositionRecord, heldPassSaved?: true): Promise<{ dispositionRecordRef: string }>;
}

/** Keyed approved-response access without mutation authority. */
export type ApprovedDispositionRecordReader = Pick<ApprovedDispositionRecordStore, "readDispositionRecord">;

/**
 * Enumeration boundary for consumers holding a disposition-set identity rather than an operation.
 *
 * Separate from the keyed store because lineage settlement and cursorless delivery correction begin
 * from durable response authority rather than an operation identity. Enumeration returns only readable
 * records; each consumer must fail when required identity or uniqueness cannot be established. Keyed
 * reads remain strict for exact-record callers.
 */
export interface ApprovedDispositionRecordIndex {
  listDispositionRecords(): Promise<readonly ApprovedDispositionRecord[]>;
}

/** Source-neutral read boundary for one immutable terminal producer result. */
export interface ReviewResultReader {
  readResult(producerId: string): Promise<ReviewResult>;
}

/** Read-only reduction boundary over durable advisory review records. */
export interface ReviewReductionPort {
  reduce(operationId: string): Promise<ReviewReduceEnvelope>;
}
