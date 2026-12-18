/** Commit pre-publication outcomes while preserving their readiness guard and native decision batch. */
import type { Store } from "../lib/store/contract.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import type { SingletonPublicationBoundary } from "../lib/store/kinds/review/integration-boundary/singleton.js";
import type { ReviewReadinessBinding } from "../lib/store/kinds/review/integration-boundary/readiness.js";
import type { ReviewIntegrationBoundary } from "../lib/store/kinds/review/integration-boundary/schema.js";
import type { CanonicalDigest } from "../lib/kernel/index.js";
import { SubmissionBoundaryVersionConflictError, writeSubmissionBoundary } from "../lib/store/kinds/review/integration-boundary/access.js";
import type { ReviewFactPut } from "../scripts/review-gate/core/ports.js";
import { prePublicationBoundary, type PrePublicationReviewEnvelope } from "../scripts/review-gate/policy/pre-publication-procedure.js";
import { prePublicationProgressUnchanged, type PrePublicationProgressAccess } from "./review-pre-publication-progress.js";

export interface PrePublicationPersistenceAccess extends PrePublicationProgressAccess {
  withStandardLaneLock<T>(root: string, candidateId: CanonicalDigest, headSha: string, action: () => Promise<T>): Promise<T>;
  persistBoundary(root: string, boundary: ReviewIntegrationBoundary, decision?: ReviewFactPut): Promise<void>;
  persistTerminusDecision?(root: string, decision: ReviewFactPut): Promise<void>;
  recoverAttestationOrdering(root: string, boundary: ReviewIntegrationBoundary,
    expectedVersion: string, decision?: ReviewFactPut): Promise<void>;
}
interface PersistenceInput {
  root: string;
  envelope: PrePublicationReviewEnvelope;
  currentHead: string;
  recoveryVersion?: string;
  decision?: ReviewFactPut;
}
type PersistenceResult = "written" | "lane-moved" | SubmissionBoundaryVersionConflictError;

/** Record an accepted native terminus decision alone, outside any boundary write. */
async function persistPrePublicationTerminusDecision(
  access: Pick<PrePublicationPersistenceAccess, "persistTerminusDecision">, root: string, decision: ReviewFactPut,
): Promise<void> {
  if (access.persistTerminusDecision === undefined) {
    throw new Error("Restore native terminus persistence on the selected backend before retrying pre-publication review.");
  }
  await access.persistTerminusDecision(root, decision);
}

/** Persist a settled boundary, or its accepted native decision alone while review remains unfinished. */
export async function persistPrePublicationOutcome(access: PrePublicationPersistenceAccess,
  input: PersistenceInput): Promise<PersistenceResult> {
  const { envelope, root, decision } = input;
  if (envelope.locus !== "candidate-publish-ready" && envelope.locus !== "candidate-convergence-verification-pending") {
    if (decision !== undefined) await persistPrePublicationTerminusDecision(access, root, decision);
    return "written";
  }
  const persist = () => persistBoundaryOutcome(access, input);
  return envelope.locus === "candidate-publish-ready"
    ? access.withStandardLaneLock(root, envelope.candidateId, input.currentHead, persist) : persist();
}

async function persistBoundaryOutcome(access: PrePublicationPersistenceAccess, input: PersistenceInput): Promise<PersistenceResult> {
  const { root, envelope, decision, recoveryVersion } = input;
  if (envelope.locus === "candidate-publish-ready"
    && !await prePublicationProgressUnchanged(access, root, envelope, input.currentHead)) return "lane-moved";
  const boundary = prePublicationBoundary(envelope);
  if (recoveryVersion !== undefined) {
    try {
      if (decision === undefined) await access.recoverAttestationOrdering(root, boundary, recoveryVersion);
      else await access.recoverAttestationOrdering(root, boundary, recoveryVersion, decision);
    } catch (error) {
      if (error instanceof SubmissionBoundaryVersionConflictError) return error;
      throw error;
    }
  } else if (decision === undefined) await access.persistBoundary(root, boundary);
  else await access.persistBoundary(root, boundary, decision);
  return "written";
}

/** recheck live head and pending work under the singleton admission lock before saving readiness */
export async function persistSingletonPrePublication(input: {
  cwd: string; store: Store; owner: OwnerIdentity; boundary: SingletonPublicationBoundary; expectedVersion: string | null;
  readReadiness(): Promise<ReviewReadinessBinding>; readCoordinates(): Promise<{ branch: string; headSha: string }>;
  branch: string; lock<T>(action: () => Promise<T>): Promise<T>;
}): Promise<boolean> {
  return input.lock(async () => {
    const { boundary } = input;
    const live = await input.readCoordinates();
    if (live.headSha !== boundary.headSha || live.branch !== input.branch) return false;
    if (boundary.locus !== "review-pending") {
      const readiness = await input.readReadiness();
      if (readiness.status !== "complete" || readiness.digest !== boundary.readinessBinding) return false;
    }
    try {
      await writeSubmissionBoundary(input.cwd, boundary, input.expectedVersion, { store: input.store, owner: input.owner });
      return true;
    } catch (error) {
      if (error instanceof SubmissionBoundaryVersionConflictError) return false;
      throw error;
    }
  });
}
