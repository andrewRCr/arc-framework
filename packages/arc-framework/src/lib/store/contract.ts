/** The backend-independent operational state contract. */

import { z } from "zod";
import type { Slug } from "../kernel/schema/slug.js";
import { RecordReferenceSchema, RecordVersionSchema, StateVersionSchema, type RecordReference, type StateVersion } from "./identity.js";
import { CommitShaSchema, StoredProvenanceSchema } from "./links.js";
import { BatchCreationReceiptSchema } from "./creation-receipt.js";
import type { LookupInput, LookupResult } from "./lookup.js";
import type { OpenWork } from "./open-work.js";
import type { PastRemovals, PastRemovalsInput } from "./past-removals.js";
import type { PastVersion, PastVersionInput } from "./past-version.js";
import type { VersionWithDocuments } from "./documents.js";
import type { ListingOutcome, ListInput, ReadInput, StoreCapabilities, StoreRecord } from "./read.js";
import type { StoreResult } from "./refusal.js";
import type { PullInput, PullResult, PushInput, PushResult, MaintainResult } from "./sync.js";
import type { BatchInput, BatchResult, WriteInput, WriteResult } from "./write.js";

/** the state a history read may stop at: a version, or the Git blob ID of the content a version held */
export const HistoryEndSchema = z.union([z.strictObject({ version: RecordVersionSchema }), z.strictObject({ blob: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u) })]);
/** the state a history read may stop at */
export type HistoryEnd = z.infer<typeof HistoryEndSchema>;
/** Record history input. */
export const HistoryInputSchema = z.strictObject({ reference: RecordReferenceSchema,
  /**
   * lets the backend leave out versions older than this state, for a caller that looks for it alone. the whole history
   * still comes back when no version matches, so an answer without it means the record never held it.
   */
  through: HistoryEndSchema.optional(),
  /** asks for each version's `author` and `date`; a read that leaves it out does not work them out */
  attribution: z.literal(true).optional(),
  /**
   * asks for each version's `ancestry`. the answer then has every commit that led to the record's state, those that left
   * the record as it was included, so that each commit a version names is there. it is never cut short by `through`.
   */
  ancestry: z.literal(true).optional() });
/** which commit holds a version, and which ones it was made from */
export const VersionAncestrySchema = z.strictObject({ commit: CommitShaSchema,
  /** none for a first version, one for a version saved over another, and two for one that a sync made: this clone's own
   * copy first, then the published one */
  madeFrom: z.array(CommitShaSchema),
  /** only on a version made from two: the one that both copies came from, or null when each was begun on its own */
  partedFrom: CommitShaSchema.nullable().optional() });
/** one version's place in the history of its record */
export type VersionAncestry = z.infer<typeof VersionAncestrySchema>;
/** Changes between saved states, optionally bound to named records. */
export const ChangesInputSchema = z.strictObject({ from: StateVersionSchema, to: StateVersionSchema, references: z.array(RecordReferenceSchema).optional(),
  /**
   * Lets the backend refuse as `window-too-long`, before reading any change, when it estimates that the compared state
   * is more than this many commits behind. The estimate may be low or high: it decides only whether to refuse, never
   * what a full answer contains. A backend that cannot estimate a comparison's commits answers it in full.
   */
  limit: z.number().int().positive().optional() });
/** Exact landed record content and provenance; removals pair null version and content. */
export const HistoryEntrySchema = z.strictObject({ reference: RecordReferenceSchema, version: RecordVersionSchema.nullable(), content:z.string().nullable(), provenance: StoredProvenanceSchema,
  creationReceipt: BatchCreationReceiptSchema.optional(),
  /** who saved this version, for a read that asked and a store that records it */
  author: z.string().min(1).optional(),
  /** when it was saved, by the clock of whoever saved it, for such a read */
  date: z.iso.datetime().optional(),
  /** what it was made from, for a read that asked and a store that records it */
  ancestry: VersionAncestrySchema.optional() })
  .refine((entry)=>(entry.version === null) === (entry.content === null),"Removal pairs null content with a null version")
  .refine(entry => entry.creationReceipt === undefined || ("verb" in entry.provenance
    && entry.provenance.batchId === entry.creationReceipt.batchId), "Creation receipt must match structured provenance batchId");
/** One history or change entry. */
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;
/** a record's versions, whole or from the newest through one state */
export type HistoryInput = z.infer<typeof HistoryInputSchema>;
/** A scoped state change query. */
export type ChangesInput = z.infer<typeof ChangesInputSchema>;

/** All backend operations share one envelope and preserve exact record references. */
export interface Store {
  /** The only backend distinction callers may inspect. */
  readonly capabilities: StoreCapabilities;
  /** Read bytes and optional parsed fields by reference. */
  read(input: ReadInput): Promise<StoreResult<StoreRecord>>;
  /** Read current records in input order, rejecting the whole batch on a thrown failure. */
  readMany?(input: { references: readonly RecordReference[] }): Promise<StoreResult<StoreRecord>[]>;
  /** Enumerate one family without erasing incomplete evidence. */
  list(input: ListInput): Promise<StoreResult<ListingOutcome>>;
  /** Apply or merge one expected-version mutation. */
  write(input: WriteInput): Promise<StoreResult<WriteResult>>;
  /** Apply every requested mutation or none. */
  batch(input: BatchInput): Promise<StoreResult<BatchResult>>;
  /** Return the current saved state anchor. */
  version(): Promise<StoreResult<StateVersion>>;
  /** return the current saved state anchor with the tip of each document it leaves out, for a caller that keeps a file of one */
  versionWithDocuments?(): Promise<StoreResult<VersionWithDocuments>>;
  /** Return newest-first record versions with their exact content and provenance. */
  history(input: HistoryInput): Promise<StoreResult<HistoryEntry[]>>;
  /** Return landed content, versions and provenance for records changed between two anchors. */
  changes(input: ChangesInput): Promise<StoreResult<HistoryEntry[]>>;
  /** Resolve human handles, lineage, claims, and code links. */
  lookup(input: LookupInput): Promise<StoreResult<LookupResult>>;
  /** Resolve slugs in input order, rejecting the whole batch on a thrown failure. */
  lookupSlugs?(input: { slugs: readonly Slug[] }): Promise<StoreResult<LookupResult>[]>;
  /** Return every open design unit, cohort and Errand, naming each one that could not be read. */
  openWork?(): Promise<StoreResult<OpenWork>>;
  /** Return the entry removals recorded with a reason, naming what could not be searched. Never reads another person's inbox. */
  pastRemovals?(input: PastRemovalsInput): Promise<StoreResult<PastRemovals>>;
  /** Return what a record held at a time in the past, or its first version when it has none that old. */
  pastVersion?(input: PastVersionInput): Promise<StoreResult<PastVersion>>;
  /** Publish every eligible family and retain independent failures. */
  push(input?: PushInput): Promise<StoreResult<PushResult>>;
  /** Fetch and merge state without publishing it. */
  pull(input?: PullInput): Promise<StoreResult<PullResult>>;
  /** Maintain the store and report available growth measurements. */
  maintain(): Promise<StoreResult<MaintainResult>>;
}

/** Read operations available over another remote's state. */
export type ReadOnlyStore = Pick<Store, "capabilities" | "read" | "readMany" | "list" | "version" | "history" | "changes" | "lookup" | "lookupSlugs"
  | "versionWithDocuments" | "openWork" | "pastRemovals" | "pastVersion">;
