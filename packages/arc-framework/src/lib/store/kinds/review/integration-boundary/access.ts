/** typed integration-boundary access: version-one content in the repository and all supported versions natively */
import { canonicalize } from "../../../../kernel/canonical/canonical-json.js";
import type { Mutation } from "../../../write.js";
import { SlugSchema } from "../../../../kernel/schema/slug.js";
import { OwnerIdentitySchema, recordReferences, RecordVersionSchema, type OwnerIdentity } from "../../../identity.js";
import { readSubmissionBoundaryVersioned as readFileBoundaryVersioned,
  writeSubmissionBoundary as writeFileBoundary,
  type SubmissionBoundaryReader, type SubmissionBoundaryStoreFs } from "../../../../work-unit/submission-boundary-store.js";
import { parseIntegrationBoundaryLocus } from "../../../../../scripts/review-gate/policy/integration-boundary-locus.js";
import { decodeStoredReviewRecord, isInRepoKeyMismatch, readReviewRecord, requireReviewRecordOwner, requireReviewRecordOwnerName, resolveReviewRecordAccess, selectReviewRecordOwner, storedWorkUnitMismatch, unwrapReviewRecordResult,
  type ReviewRecordAccessOptions } from "../access-shared.js";
import { SubmissionBoundaryVersionConflictError } from "../errors.js";
import { resolveSubmissionBoundaryPath } from "../paths.js";
import { type StoredReviewIntegrationBoundary, type VersionedSubmissionBoundary } from "./schema.js";
import { parseIntegrationBoundaryContent } from "./parser.js";
import { ReviewOwnerSelectionError } from "../errors.js";

export { SubmissionBoundaryVersionConflictError };

/** Boundary reads accept a minimal file reader or the invocation's store and Git runner. */
export type SubmissionBoundaryReadOptions = ReviewRecordAccessOptions<SubmissionBoundaryReader>;
/** Boundary writes accept a locking file adapter or the invocation's store and Git runner. */
type SubmissionBoundaryWriteOptions = ReviewRecordAccessOptions<SubmissionBoundaryStoreFs>;

/** Read a boundary paired with its exact backend version. */
export async function readStoredSubmissionBoundaryVersioned(cwd: string, name: string,
  input?: SubmissionBoundaryReader | SubmissionBoundaryReadOptions): Promise<VersionedSubmissionBoundary<StoredReviewIntegrationBoundary>> {
  const workUnit = SlugSchema.parse(name);
  const access = resolveReviewRecordAccess(cwd, input);
  if ("fs" in access) return readFileBoundaryVersioned(cwd, workUnit, access.fs);
  const stored = await readReviewRecord(access.store,
    recordReferences["review/integration-boundary"](selectReviewRecordOwner(access.store, workUnit, access.owner))).catch((error: unknown) => {
    if (isInRepoKeyMismatch(error)) throw new Error("Submission boundary design unit does not match its path");
    throw error;
  });
  if (stored === null) return { boundary: null, version: null };
  const boundary = decodeStoredReviewRecord(access.store, stored, raw => {
    const content: unknown = JSON.parse(raw);
    return access.store.capabilities.stateOffBranch ? parseIntegrationBoundaryContent(content) : parseIntegrationBoundaryLocus(content);
  });
  if (boundary.workUnit !== workUnit) {
    throw storedWorkUnitMismatch(access.store, "submission boundary", workUnit, boundary.workUnit,
      "Submission boundary design unit does not match its path");
  }
  requireBoundaryGeneration(boundary, stored.reference.owner);
  return { boundary, version: stored.version };
}

/** Read a validated boundary, retaining established absence as null. */
export async function readStoredSubmissionBoundary(cwd: string, name: string,
  input?: SubmissionBoundaryReader | SubmissionBoundaryReadOptions): Promise<StoredReviewIntegrationBoundary | null> {
  return (await readStoredSubmissionBoundaryVersioned(cwd, name, input)).boundary;
}

/** Prepare one integration-boundary put for the caller's atomic batch. */
export function prepareSubmissionBoundaryPut(boundary: StoredReviewIntegrationBoundary,
  expectedVersion: string | null, selectedOwner?: OwnerIdentity): Extract<Mutation, { action: "put" }> {
  const value = parseIntegrationBoundaryContent(boundary);
  requireReviewRecordOwnerName(selectedOwner, value.workUnit);
  const owner = selectedOwner ?? OwnerIdentitySchema.parse({ type: "work-item", name: value.workUnit });
  requireBoundaryGeneration(value, owner);
  return { action: "put", reference: recordReferences["review/integration-boundary"](owner),
    expected: expectedVersion === null ? null : RecordVersionSchema.parse(expectedVersion), content: canonicalize(value) };
}

/** Version-check and persist one integration boundary, returning its tracked path, or null where no tracked file holds it. */
export async function writeSubmissionBoundary(cwd: string, boundary: StoredReviewIntegrationBoundary, expectedVersion: string | null,
  input?: SubmissionBoundaryStoreFs | SubmissionBoundaryWriteOptions): Promise<string | null> {
  const access = resolveReviewRecordAccess(cwd, input);
  if ("fs" in access) return writeFileBoundary(cwd, parseIntegrationBoundaryLocus(boundary), expectedVersion, access.fs);
  const value = access.store.capabilities.stateOffBranch ? boundary : parseIntegrationBoundaryLocus(boundary);
  const owner = await requireReviewRecordOwner(access.store,
    selectReviewRecordOwner(access.store, SlugSchema.parse(boundary.workUnit), access.owner), boundary.workUnit);
  const result = await access.store.write({ ...prepareSubmissionBoundaryPut(value, expectedVersion, owner),
    provenance: { verb: "write-submission-boundary", lifecycleAction: "edit" } });
  if (result.status === "refused" && result.refusal.code === "version-conflict") throw new SubmissionBoundaryVersionConflictError();
  unwrapReviewRecordResult(access.store, result);
  return access.store.capabilities.stateOffBranch ? null : resolveSubmissionBoundaryPath(boundary.workUnit);
}


function requireBoundaryGeneration(boundary: StoredReviewIntegrationBoundary, owner: OwnerIdentity): void {
  if (boundary.schemaVersion === 3 && (owner.type !== "work-item" || owner.uid !== boundary.ownerUid)) {
    throw new ReviewOwnerSelectionError("invalid-input", "The publication boundary names a different design-unit generation.",
      { text: "Select the named design unit's exact generation and restore its boundary, then retry." });
  }
}

/** read a Candidate-era boundary for a consumer of retained Candidate authority */
export async function readSubmissionBoundaryVersioned(cwd: string, name: string,
  input?: SubmissionBoundaryReader | SubmissionBoundaryReadOptions): Promise<VersionedSubmissionBoundary> {
  const snapshot = await readStoredSubmissionBoundaryVersioned(cwd, name, input);
  const { boundary, version } = snapshot;
  return { boundary: boundary?.schemaVersion === 3 ? null : boundary, version };
}

/** read retained Candidate-era boundary content */
export async function readSubmissionBoundary(cwd: string, name: string,
  input?: SubmissionBoundaryReader | SubmissionBoundaryReadOptions): Promise<VersionedSubmissionBoundary["boundary"]> {
  return (await readSubmissionBoundaryVersioned(cwd, name, input)).boundary;
}
