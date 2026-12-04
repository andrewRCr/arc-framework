/** Carry singleton publication through a recorded Candidate applicability selection. */
import type { GitExec } from "../../../lib/git/exec.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import {
  readSubmissionBoundaryVersioned, SubmissionBoundaryVersionConflictError, writeSubmissionBoundary,
} from "../../../lib/store/kinds/review/integration-boundary/access.js";
import { resolveSubmissionBoundaryPath } from "../../../lib/store/kinds/review/paths.js";
import {
  resolveCandidateApplicability, type CandidateApplicabilityResolutionContext, type CandidateApplicabilityResolutionInput,
  type CandidateApplicabilityResolutionResult,
} from "../../../lib/work-unit/candidate-applicability-resolution.js";
import type { CandidateManagedRecordV1 } from "../../../lib/work-unit/candidate-attestation.js";
import { isSingletonPublicationBoundary, withPublicationSubject } from "../policy/integration-boundary-locus.js";

/** A publication boundary that must be repaired before the same selection can continue. */
export class ApplicabilityPublicationConflict extends Error {}

interface PublicationAccess {
  cwd: string;
  workUnit: string;
  store: Store;
  owner?: OwnerIdentity;
  exec: GitExec;
  requireMutationOwner: () => Promise<void>;
}

function latestSubjectTransition(record: CandidateManagedRecordV1 | null) {
  return record?.transitions.filter(transition => transition.transitionKind !== "review-applicability-selection").at(-1);
}

async function checkRequestedBoundary(access: PublicationAccess, record: CandidateManagedRecordV1 | null,
  input: CandidateApplicabilityResolutionInput): Promise<boolean> {
  const selection = latestSubjectTransition(record);
  if (record?.attestation.workUnit !== access.workUnit || selection?.transitionKind !== "applicability-selection"
    || selection.choice === "changed" || selection.choice !== input.choice || selection.candidateId !== input.candidateId
    || selection.selectedBy !== input.selectedBy || selection.projectionDigest !== input.projectionDigest
    || selection.residualDigest !== input.residualDigest
    || (selection.choice === "targeted-check" && (input.choice !== "targeted-check"
      || selection.targetedEvidenceRef !== input.targetedEvidenceRef))
    || canonicalize(selection.priorTarget) !== canonicalize(input.priorTarget)
    || canonicalize(selection.currentTarget) !== canonicalize(input.currentTarget)) {
    throw new ApplicabilityPublicationConflict("The recorded Candidate applicability selection changed.");
  }
  const { boundary } = await readSubmissionBoundaryVersioned(access.cwd, access.workUnit, access);
  if (!isSingletonPublicationBoundary(boundary)) return false;
  if (boundary.workUnit !== access.workUnit || boundary.candidateId !== selection.candidateId) {
    throw new ApplicabilityPublicationConflict("The singleton publication boundary belongs to another Candidate.");
  }
  if (boundary.candidateSubjectDigest !== selection.priorTarget.subject.subjectDigest
    && boundary.candidateSubjectDigest !== selection.currentTarget.subject.subjectDigest) {
    throw new ApplicabilityPublicationConflict("The singleton publication boundary names a different Candidate subject.");
  }
  return true;
}

async function finishPendingRebind(access: PublicationAccess, record: CandidateManagedRecordV1 | null): Promise<boolean> {
  if (record?.attestation.workUnit !== access.workUnit) return false;
  const selection = latestSubjectTransition(record);
  if (selection?.transitionKind !== "applicability-selection" || selection.choice === "changed") return false;

  const { boundary, version } = await readSubmissionBoundaryVersioned(access.cwd, access.workUnit, access);
  if (!isSingletonPublicationBoundary(boundary) || boundary.workUnit !== access.workUnit
    || boundary.candidateId !== selection.candidateId
    || boundary.candidateSubjectDigest !== selection.priorTarget.subject.subjectDigest) return false;
  const rebound = withPublicationSubject(boundary, selection.currentTarget.subject.subjectDigest);
  if (rebound === boundary) return false;

  await access.requireMutationOwner();
  try {
    await writeSubmissionBoundary(access.cwd, rebound, version, access);
  } catch (error) {
    if (!(error instanceof SubmissionBoundaryVersionConflictError)) throw error;
    throw new ApplicabilityPublicationConflict("The singleton publication boundary changed during the selection.", { cause: error });
  }
  return stageReboundBoundary(access);
}

async function stageReboundBoundary(access: PublicationAccess): Promise<boolean> {
  if (access.store.capabilities.stateOffBranch) return false;
  await access.requireMutationOwner();
  const path = resolveSubmissionBoundaryPath(access.workUnit);
  await access.exec("git", ["add", "--", path], { cwd: access.cwd });
  const staged = await access.exec("git", ["diff", "--cached", "--name-only", "--", path], { cwd: access.cwd });
  return staged.stdout.trim() !== "";
}

/** Finish any recorded publication rebind before resolving a request, then carry a newly recorded selection. */
export async function resolvePublishedCandidateApplicability(
  access: PublicationAccess,
  context: CandidateApplicabilityResolutionContext,
  input: CandidateApplicabilityResolutionInput,
): Promise<CandidateApplicabilityResolutionResult> {
  if (input.choice === "changed") return resolveCandidateApplicability(context, input);
  const stagedRepair = await finishPendingRebind(access, (await context.readRecord()).record);
  const resolution = await resolveCandidateApplicability({
    ...context,
    writeRecord: async (record, version) => {
      await checkRequestedBoundary(access, record, input);
      return context.writeRecord(record, version);
    },
  }, input);
  if (resolution.state !== "resolved" && resolution.state !== "exact-replay") return resolution;
  const { record } = await context.readRecord();
  const stagedSelection = await finishPendingRebind(access, record);
  const published = await checkRequestedBoundary(access, record, input);
  const stagedBoundary = stagedSelection || (published && await stageReboundBoundary(access));
  return stagedRepair || stagedBoundary ? { ...resolution, nextAction: "commit-selection" } : resolution;
}
