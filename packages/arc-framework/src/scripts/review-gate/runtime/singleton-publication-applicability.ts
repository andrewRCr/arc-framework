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

async function readRebind(access: PublicationAccess, record: CandidateManagedRecordV1 | null,
  input: CandidateApplicabilityResolutionInput) {
  const selection = record?.transitions.at(-1);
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
  const snapshot = await readSubmissionBoundaryVersioned(access.cwd, access.workUnit, access);
  const stored = snapshot.boundary;
  if (!isSingletonPublicationBoundary(stored)) return null;
  if (stored.workUnit !== access.workUnit || stored.candidateId !== selection.candidateId) {
    throw new ApplicabilityPublicationConflict("The singleton publication boundary belongs to another Candidate.");
  }
  const prior = selection.priorTarget.subject.subjectDigest;
  const current = selection.currentTarget.subject.subjectDigest;
  if (stored.candidateSubjectDigest !== prior && stored.candidateSubjectDigest !== current) {
    throw new ApplicabilityPublicationConflict("The singleton publication boundary names a different Candidate subject.");
  }
  return { snapshot, rebound: withPublicationSubject(stored, current) };
}

async function writeRebind(access: PublicationAccess, record: CandidateManagedRecordV1 | null,
  input: CandidateApplicabilityResolutionInput): Promise<boolean> {
  const rebind = await readRebind(access, record, input);
  if (rebind === null) return false;
  await access.requireMutationOwner();
  const { snapshot, rebound } = rebind;
  if (snapshot.boundary !== rebound) {
    try {
      await writeSubmissionBoundary(access.cwd, rebound, snapshot.version, access);
    } catch (error) {
      if (!(error instanceof SubmissionBoundaryVersionConflictError)) throw error;
      throw new ApplicabilityPublicationConflict("The singleton publication boundary changed during the selection.", { cause: error });
    }
  }
  return true;
}

async function stageReboundBoundary(access: PublicationAccess): Promise<boolean> {
  if (access.store.capabilities.stateOffBranch) return false;
  const path = resolveSubmissionBoundaryPath(access.workUnit);
  await access.exec("git", ["add", "--", path], { cwd: access.cwd });
  const staged = await access.exec("git", ["diff", "--cached", "--name-only", "--", path], { cwd: access.cwd });
  return staged.stdout.trim() !== "";
}

/** Rebind the published boundary before recording a selection, or finish a previously recorded selection. */
export async function resolvePublishedCandidateApplicability(
  access: PublicationAccess,
  context: CandidateApplicabilityResolutionContext,
  input: CandidateApplicabilityResolutionInput,
): Promise<CandidateApplicabilityResolutionResult> {
  if (input.choice === "changed") return resolveCandidateApplicability(context, input);
  let rebound = false;
  const resolution = await resolveCandidateApplicability({
    ...context,
    writeRecord: async (record, version) => {
      rebound = await writeRebind(access, record, input);
      return context.writeRecord(record, version);
    },
  }, input);
  if (resolution.state !== "resolved" && resolution.state !== "exact-replay") return resolution;
  if (resolution.state === "exact-replay") {
    const { record } = await context.readRecord();
    rebound = await writeRebind(access, record, input);
  }
  return rebound && await stageReboundBoundary(access) ? { ...resolution, nextAction: "commit-selection" } : resolution;
}
