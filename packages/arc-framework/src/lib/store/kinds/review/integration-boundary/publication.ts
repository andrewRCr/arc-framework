/** Prepare publication claims against the exact native boundary and live review progress. */
import type { Store } from "../../../contract.js";
import type { OwnerIdentity } from "../../../identity.js";
import type { Mutation } from "../../../write.js";
import type { Remedy } from "../../../refusal.js";
import type { SingletonPublicationBoundary } from "./singleton.js";
import type { IntegrationBoundaryLocusV2 } from "./schema.js";
import type { ReviewReadinessBinding } from "./readiness.js";
import { prepareSubmissionBoundaryPut, readStoredSubmissionBoundaryVersioned, SubmissionBoundaryVersionConflictError } from "./access.js";

interface NativePublicationClaimInput {
  store: Store;
  cwd: string;
  owner: OwnerIdentity;
  boundary: IntegrationBoundaryLocusV2 | SingletonPublicationBoundary;
  expectedVersion: string | null;
  readReadinessBinding(): Promise<ReviewReadinessBinding>;
  /** the head the stored readiness names, where publication committed the design copy on it and claims that commit */
  reviewedHead?: string;
}

/** A claim the stored boundary or live review progress no longer supports, with the remedy that repairs it. */
export class PublicationClaimRefusal extends Error {
  constructor(readonly condition: string, readonly remedy: Remedy) {
    super(`${condition} ${remedy.text}`);
    this.name = "PublicationClaimRefusal";
  }
}

function prePublicationRefusal(workUnit: string, condition: string): PublicationClaimRefusal {
  return new PublicationClaimRefusal(condition, { text: `Run arc review pre-publication ${workUnit}, then retry publication.`,
    argv: ["arc", "review", "pre-publication", workUnit] });
}

/** Prepare a claim without publishing any record before the lifecycle batch. */
export async function prepareNativePublicationClaim(input: NativePublicationClaimInput): Promise<Extract<Mutation, { action: "put" }>> {
  const snapshot = await readStoredSubmissionBoundaryVersioned(input.cwd, input.boundary.workUnit, { store: input.store, owner: input.owner });
  if (snapshot.version !== input.expectedVersion) throw new SubmissionBoundaryVersionConflictError();
  const stored = snapshot.boundary;
  if (input.boundary.schemaVersion === 3) {
    await assertSingletonClaim(input, stored);
    return prepareSubmissionBoundaryPut(input.boundary, input.expectedVersion, input.owner);
  }
  if (input.boundary.locus !== "publication-pending" || stored?.schemaVersion !== 2
    || (stored.locus !== "candidate-publish-ready" && stored.locus !== "publication-pending")) {
    throw prePublicationRefusal(input.boundary.workUnit, "The stored publication boundary records no native publication readiness.");
  }
  if (stored.candidateId !== input.boundary.candidateId || stored.candidateSubjectDigest !== input.boundary.candidateSubjectDigest) {
    throw prePublicationRefusal(input.boundary.workUnit, "The publication Candidate changed after readiness was recorded.");
  }
  const binding = await input.readReadinessBinding();
  if (binding.status !== "complete") throw new PublicationClaimRefusal(`Publication readiness is incomplete: ${binding.condition}`,
    { text: "Restore complete review listings, then retry publication." });
  if (stored.readinessBinding === null || input.boundary.readinessBinding !== stored.readinessBinding
    || binding.digest !== stored.readinessBinding) {
    throw prePublicationRefusal(input.boundary.workUnit, "Standard review progress changed after publication readiness.");
  }
  return prepareSubmissionBoundaryPut(input.boundary, input.expectedVersion, input.owner);
}

async function assertSingletonClaim(input: NativePublicationClaimInput,
  stored: Awaited<ReturnType<typeof readStoredSubmissionBoundaryVersioned>>["boundary"]): Promise<void> {
  const { boundary } = input;
  if (boundary.schemaVersion !== 3 || boundary.locus !== "publication-claimed" || stored?.schemaVersion !== 3
    || stored.locus === "review-pending" || stored.headSha !== (input.reviewedHead ?? boundary.headSha) || stored.ownerUid !== boundary.ownerUid) {
    throw prePublicationRefusal(boundary.workUnit, "The stored publication boundary does not name this design unit and head.");
  }
  const readiness = await input.readReadinessBinding();
  if (readiness.status !== "complete" || readiness.digest !== stored.readinessBinding
    || boundary.readinessBinding !== stored.readinessBinding) {
    throw prePublicationRefusal(boundary.workUnit, readiness.status === "incomplete"
      ? `Publication readiness is incomplete: ${readiness.condition}`
      : "Standard review progress changed after publication readiness was recorded.");
  }
}
