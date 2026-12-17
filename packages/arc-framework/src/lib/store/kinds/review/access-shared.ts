/** Store selection and refusal handling shared by typed review-record access. */
import { z } from "zod";
import type { GitExec } from "../../../git/exec.js";
import type { Store } from "../../contract.js";
import { createStore } from "../../create.js";
import { createDefaultStorePorts } from "../../default-store-ports.js";
import { retryEndedItemHistory } from "../../history-retry.js";
import { OwnerIdentitySchema, type RecordReference, type OwnerIdentity, type StateVersion } from "../../identity.js";
import type { StoreRecord } from "../../read.js";
import type { StoreResult } from "../../refusal.js";
import { recordConflictRefusal } from "../../conflict-diagnostics.js";
import { StoreRefusalError } from "../../refusal-error.js";
import { readWorkUnit } from "../../lifecycle-write.js";
import { ReviewOwnerSelectionError } from "./errors.js";
import { FrontlineReviewWorkError } from "./stored-frontline.js";

/** An explicit filesystem port retains direct adapter semantics. */
interface ReviewRecordReader { readFile(path: string): Promise<string> }

/** An invocation may supply its existing store, Git runner, or explicit filesystem adapter. */
export interface ReviewRecordAccessOptions<TFs extends ReviewRecordReader> {
  store?: Store;
  /** Exact work-item generation retained by the invocation. */
  owner?: OwnerIdentity;
  exec?: GitExec;
  fs?: TFs;
}

/**
 * Select the caller's store first, retaining direct filesystem access when explicitly requested. A store opened here
 * retries an ended item's history.
 */
export function resolveReviewRecordAccess<TFs extends ReviewRecordReader>(cwd: string,
  input: TFs | ReviewRecordAccessOptions<TFs> | undefined): { store: Store; owner?: OwnerIdentity } | { fs: TFs } {
  const options: ReviewRecordAccessOptions<TFs> = input === undefined ? {} : "readFile" in input ? { fs: input } : input;
  if (options.store !== undefined) return { store: options.store, owner: options.owner };
  if (options.fs !== undefined) return { fs: options.fs };
  return { store: retryEndedItemHistory(createStore(createDefaultStorePorts({ checkoutRoot: cwd,
    ...(options.exec === undefined ? {} : { exec: options.exec }) }))), owner: options.owner };
}

/**
 * Select a work unit's review-record owner. In-repo records are keyed by slug; native ones only by the invocation's
 * exact work item, since a slug alone can name a live namesake of an ended item.
 */
export function selectReviewRecordOwner(store: Store, name: string, owner: OwnerIdentity | undefined): OwnerIdentity {
  if (!store.capabilities.stateOffBranch) return owner ?? OwnerIdentitySchema.parse({ type: "work-item", name });
  if (owner === undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", `Review records for ${name} need the invocation's exact work item.`,
      { text: `Run the command from ${name}'s checkout, or continue it from the reference its producer emitted.` });
  }
  return owner;
}

/** The repair for a native invocation that holds no exact work item: rerun where one is selected. */
const SELECT_WORK_ITEM = {
  text: "Run the command from the work item's checkout, or continue it from the reference its producer emitted.",
};

/**
 * Require a native invocation's exact work item before `subject` uses it, since a slug alone can name a live namesake
 * of an ended item.
 */
export function requireReviewWorkItem(owner: OwnerIdentity | undefined, subject: string): OwnerIdentity {
  if (owner !== undefined) return owner;
  throw new ReviewOwnerSelectionError("invalid-input", `${subject} needs the invocation's exact work item.`, SELECT_WORK_ITEM);
}

/** Refuse a selected owner for another work unit's review record, which would land under a work item it does not name. */
export function requireReviewRecordOwnerName(owner: OwnerIdentity | undefined, name: string): void {
  if (owner === undefined || owner.name === name) return;
  throw reviewRecordOwnerRefusal(owner, name);
}

/**
 * The selected work item's identity as work unit `name`: the selection when it carries that name, natively its current
 * identity when its UID now holds that name after a rename, and otherwise null.
 */
export async function currentNamedWorkItem(store: Pick<Store, "capabilities" | "lookup" | "read">, selected: OwnerIdentity,
  name: string): Promise<OwnerIdentity | null> {
  if (selected.name === name) return selected;
  if (!store.capabilities.stateOffBranch) return null;
  const current = await readWorkUnit(store, name, selected);
  if (current.status === "refused" && current.refusal.code === "not-found") return null;
  const record = unwrapReviewRecordResult(store, current);
  return record.reference.owner.name === name ? record.reference.owner : null;
}

/** Select the owner a write of work unit `name`'s review record lands under, refusing a work item that is not it. */
export async function requireReviewRecordOwner(store: Pick<Store, "capabilities" | "lookup" | "read">, owner: OwnerIdentity,
  name: string): Promise<OwnerIdentity> {
  const current = await currentNamedWorkItem(store, owner, name);
  if (current === null) throw reviewRecordOwnerRefusal(owner, name);
  return current;
}

function reviewRecordOwnerRefusal(owner: OwnerIdentity, name: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input",
    `The selected work item \`${owner.name}\` cannot hold design unit \`${name}\`'s review record.`,
    { text: `Name design unit \`${owner.name}\`, or run the command from \`${name}\`'s checkout.` });
}

/**
 * Refuse a stored review record that names another work unit than the one requested: in-repo as the tracked file's
 * mismatch, natively as the bound work item's record, which no tracked path holds.
 */
export function storedWorkUnitMismatch(store: Pick<Store, "capabilities">, record: string, requested: string, stored: string,
  inRepoMessage: string): Error {
  if (!store.capabilities.stateOffBranch) return new Error(inRepoMessage);
  return new ReviewOwnerSelectionError("invalid-input",
    `The bound work item's ${record} belongs to design unit \`${stored}\`, not \`${requested}\`.`,
    { text: `Name design unit \`${stored}\`, or run the command from \`${requested}\`'s checkout.` });
}

/** Carry every non-absence refusal whole, its message the store's condition and retry remedy. */
export function unwrapReviewRecordResult<T>(store: Pick<Store, "capabilities">, result: StoreResult<T>): T {
  if (result.status === "refused") throw new StoreRefusalError(result.refusal, store.capabilities.stateOffBranch);
  return result.result;
}

/** Read one record, distinguishing established absence from every other refusal. */
export async function readReviewRecord(store: Store, reference: RecordReference, asOf?: StateVersion): Promise<StoreRecord | null> {
  const result = await store.read({ reference, ...(asOf === undefined ? {} : { asOf }) });
  if (result.status === "refused" && result.refusal.code === "not-found") return null;
  const record = unwrapReviewRecordResult(store, result);
  if (record.conflicts.length > 0) {
    throw new StoreRefusalError(recordConflictRefusal(record, "Review record", "review.record-conflict"), store.capabilities.stateOffBranch);
  }
  return record;
}

/**
 * Decode a stored review record's content. Natively a record its kind's schema rejects refuses as a recoverable
 * malformed record naming its reference and the decoder's issue; in-repo the decoder's own error stands.
 */
export function decodeStoredReviewRecord<T>(store: Pick<Store, "capabilities">, record: Pick<StoreRecord, "reference" | "content">,
  decode: (content: string) => T): T {
  if (!store.capabilities.stateOffBranch) return decode(record.content);
  try {
    return decode(record.content);
  } catch (error) {
    if (error instanceof FrontlineReviewWorkError) throw error;
    const issue = error instanceof z.ZodError ? z.prettifyError(error) : error instanceof Error ? error.message : String(error);
    throw new StoreRefusalError({ code: "record-malformed", class: "recoverable", reference: record.reference, rule: "review.record-schema",
      condition: `The stored ${record.reference.kind} record does not match its schema: ${issue}`,
      remedy: { text: "If a newer ARC build wrote this record, update this checkout's ARC CLI and retry. If the record is damaged, restore a valid version and retry." } }, true);
  }
}

/** Whether an in-repo read refused a file whose own key names another work unit, which the file readers report themselves. */
export function isInRepoKeyMismatch(error: unknown): boolean {
  return error instanceof StoreRefusalError && !error.offBranch && error.refusal.code === "identity-mismatch";
}
