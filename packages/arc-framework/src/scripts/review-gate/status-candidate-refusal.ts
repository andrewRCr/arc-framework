/** Carry Candidate applicability, re-rooting, and publication refresh into review status. */
import type { CandidateEffectiveTargetProjection } from "../../lib/work-unit/candidate-effective-target.js";
import { projectGitCandidateEffectiveTarget } from "../../lib/work-unit/git-candidate-effective-target.js";
import { resolveGitCandidateBaseRevision } from "../../lib/work-unit/git-candidate-subject.js";
import { sameOwner, type OwnerIdentity } from "../../lib/store/identity.js";
import type { Store } from "../../lib/store/contract.js";
import type { StoreRecord } from "../../lib/store/read.js";
import { unwrapReviewRecordResult } from "../../lib/store/kinds/review/access-shared.js";
import { readLifecycleMetaFields, readWorkUnit } from "../../lib/store/lifecycle-write.js";
import type { ReviewIntegrationBoundary } from "../../lib/store/kinds/review/integration-boundary/schema.js";
import { attestArgv, attestNewRootArgv, spineRemedy } from "../integration/spine-refusal.js";
import { prePublicationCandidateRefusal } from "./core/pre-publication-remedy.js";
import { readPendingCandidateReviewFixAuthority } from "./policy/candidate-review-fix-continuation.js";
import { projectBlockedPrePublicationCandidateRead, readPrePublicationResolutionSelector } from "./policy/pre-publication-composition.js";
import type { ReviewInvocationOptions } from "./runtime/invocation.js";
import type { RoutedReviewObligation } from "./status.js";

type CandidateRefusalInput = Omit<Parameters<typeof projectGitCandidateEffectiveTarget>[0], "target" | "baseRevision">
  & ReviewInvocationOptions & { readonly recordVersion: string };

type UnrecognizedCandidate = Exclude<CandidateEffectiveTargetProjection, { state: "current" }>;

async function readPendingFixRefusal(
  input: CandidateRefusalInput, effective: UnrecognizedCandidate,
): Promise<RoutedReviewObligation | null> {
  if (effective.state !== "decision-required" && effective.state !== "changed" && effective.state !== "staged-change") return null;
  const pending = await readPendingCandidateReviewFixAuthority({ ...input, workUnitId: input.name, candidate: input.record });
  if (pending.status === "refused") {
    return { state: "blocked", detail: `Candidate review-fix authority is unavailable (${pending.reason}).` };
  }
  if (pending.status !== "selected" || pending.candidateId !== effective.candidateId) return null;
  return {
    state: "blocked",
    detail: `The pending approved review response for operation ${pending.operationId} owns this change. `
      + "Complete its `respond-verified-fix` re-entry through `arc review respond -`.",
  };
}

async function readStatusApplicabilityDecision(
  input: CandidateRefusalInput, effective: Extract<UnrecognizedCandidate, { state: "decision-required" }>,
): Promise<RoutedReviewObligation> {
  const { cwd, exec } = input;
  const revision = (await exec("git", ["rev-parse", "--verify", "HEAD^{commit}"], { cwd, objectAccess: "local-only" })).stdout.trim();
  const reviewedHead = effective.currentTarget.revision;
  if (revision !== reviewedHead) {
    return {
      state: "blocked",
      detail: `The checkout head ${revision} differs from the reviewed head ${reviewedHead}. `
        + "Push the commit and re-run `arc review status` with the new exact target, "
        + "or run status from the work unit's checkout at the reviewed head.",
    };
  }
  const baseRevision = await resolveGitCandidateBaseRevision(input);
  const decision = await projectGitCandidateEffectiveTarget({ ...input, target: { revision, currentBase: baseRevision } });
  if (decision.state !== "decision-required") {
    return { state: "blocked", detail: "The Candidate applicability decision is unavailable at the current checkout head and configured base." };
  }
  const selector = await readPrePublicationResolutionSelector({ ...input, decision });
  const { reason: detail, continuation } = projectBlockedPrePublicationCandidateRead(decision, selector);
  if (continuation.kind !== "resolve-applicability") return { state: "blocked", detail };
  const { remedy } = prePublicationCandidateRefusal(input.name, continuation);
  return { state: "blocked", reason: "candidate-applicability-required", detail, remedy: spineRemedy(
    "Review status requires an explicit selection for the Candidate's applicability decision.",
    "Add selectedBy and choice (plus targetedEvidenceRef for targeted-check) to the carried applicability's "
      + "resolutionSelector, then submit that request to",
    remedy.argv,
  ), applicability: continuation.applicability };
}

/** Route an unrecognized Candidate, honoring any approved fix before composing a selection or re-root. */
export async function readReviewStatusCandidateRefusal(
  input: CandidateRefusalInput, effective: UnrecognizedCandidate,
): Promise<RoutedReviewObligation> {
  const pending = await readPendingFixRefusal(input, effective);
  if (pending !== null) return pending;
  if (effective.state === "decision-required") return readStatusApplicabilityDecision(input, effective);
  const { reason: detail, continuation } = projectBlockedPrePublicationCandidateRead(effective, undefined);
  if (continuation.kind !== "establish-new-root") return { state: "blocked", detail };
  const { remedy } = prePublicationCandidateRefusal(input.name, continuation);
  return { state: "blocked", reason: "candidate-new-root-required", detail, remedy };
}

interface PublicationRefusalContext {
  readonly store: Pick<Store, "capabilities" | "lookup" | "read">;
  readonly workItem?: OwnerIdentity;
  readonly lifecycle?: string | undefined;
  readonly workUnitMeta?: StoreRecord | undefined;
}

async function isShipped(workUnit: string, input: PublicationRefusalContext): Promise<boolean> {
  if (input.lifecycle !== undefined) return input.lifecycle === "Shipped";
  const { workUnitMeta, workItem } = input;
  const read = workUnitMeta !== undefined && workItem !== undefined && sameOwner(workUnitMeta.reference.owner, workItem)
    ? { status: "ok" as const, result: workUnitMeta }
    : await readWorkUnit(input.store, workUnit, workItem);
  if (read.status === "refused" && read.refusal.code === "not-found") return false;
  const record = unwrapReviewRecordResult(input.store, read);
  return unwrapReviewRecordResult(input.store, readLifecycleMetaFields(record)).state === "Shipped";
}

/** Report a mismatched publication, carrying attestation for a stale published subject of the same Candidate. */
export async function projectReviewStatusPublicationRefusal(
  boundary: ReviewIntegrationBoundary,
  candidate: Extract<CandidateEffectiveTargetProjection, { state: "current" }>,
  input: PublicationRefusalContext,
): Promise<RoutedReviewObligation | null> {
  const mismatched = { state: "blocked" as const, detail: "The publication boundary belongs to a different Candidate subject." };
  if (boundary.candidateId !== candidate.candidateId) return mismatched;
  if (boundary.candidateSubjectDigest === candidate.recognizedTarget.subject.subjectDigest) return null;
  if (boundary.locus !== "publication-pending"
    && boundary.locus !== "hosted-review-pending"
    && boundary.locus !== "delivery-status-required") return mismatched;
  const attest = await isShipped(boundary.workUnit, input) ? attestNewRootArgv : attestArgv;
  const correction = input.store.capabilities.stateOffBranch
    ? "Run the following command, then re-run status"
    : "Run the following command, then commit the refreshed record and re-run status";
  const detail = "The recognized Candidate boundary must be refreshed before review status can continue.";
  return { state: "blocked", reason: "candidate-publication-refresh-required", detail, remedy: spineRemedy(
    detail, correction, [...attest(boundary.workUnit), "--json"],
  ) };
}
