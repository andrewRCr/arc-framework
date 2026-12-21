/** Shared read-only composition of local correction applicability and policy-target facts. */
import type { GitExec } from "../../../lib/git/exec.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import type { CandidateManagedRecordV1 } from "../../../lib/work-unit/candidate-attestation.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewResult } from "../core/review-result.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import { deriveLocalReviewTarget } from "../hosts/local/repository-target.js";
import { readLiveErrandClaimId } from "../hosts/local/live-context.js";
import type { ApprovedDispositionRecordReader, ReviewOperationStateStore } from "../core/ports.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { resolveChangeRequest, type ChangeRequestResolveResult } from "../change-request.js";
import { readLaneResponsePerformance } from "../lane-progress.js";
import { confirmReviewCorrectionLeg } from "../policy/review-next-pass.js";
import { confirmErrandFixResponseApplicability, confirmPrivateCandidateCorrectionBasis,
  confirmNonDeliveryIncrementalApplicability } from "../policy/local-review-coverage-selection.js";
import { LocalPrepareInputError } from "./local-prepare-error.js";

const HOST_FAILURE_GUIDANCE = "Check that there is an authenticated gh, that origin is reachable, and that the commits "
  + "the detail names are in the local repository. Or turn standard review off with review.standard_sources: []. That "
  + "does not end a review under way where a stop observes it, or a stored hosted reservation.";

function changeRequestRefusalMessage(
  lookup: Extract<ChangeRequestResolveResult, { state: "blocked" | "ambiguous" }>,
): string {
  if (lookup.state === "ambiguous") {
    const candidates = lookup.candidates.map(({ number, url }) => `#${number} (${url})`).join(", ");
    const observation = `The change-request lookup was ambiguous. It returned ${candidates} as candidate pull requests.`;
    return [observation, lookup.remedy?.text].filter(Boolean).join("\n");
  }
  const observation = `The change-request lookup was blocked (${lookup.reason}). ${lookup.detail}`;
  const guidance = lookup.reason === "host-failure" ? HOST_FAILURE_GUIDANCE : undefined;
  return [observation, lookup.remedy?.text, guidance].filter(Boolean).join("\n");
}

/** Resolve the exact public or private change-request target without publishing state. */
export async function resolveLocalPolicyTarget(
  input: { cwd: string; exec: GitExec; headRef?: string },
  repositoryId: string,
  target: ReviewTarget,
  baseRef: string,
) {
  const branch = input.headRef ?? (await input.exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: input.cwd,
  })).stdout.trim();
  if (branch === "" || branch === "HEAD") {
    throw new Error("Local review requires an attached originating branch.");
  }
  const changeRequest = await resolveChangeRequest({
    headRef: branch,
    headSha: target.headSha,
    baseRef,
  }, createGhChangeRequestResolutionPort(input.exec, input.cwd));
  if (changeRequest.targetRef !== null && (changeRequest.state === "blocked"
    || changeRequest.state === "ambiguous")) {
    throw new LocalPrepareInputError(changeRequestRefusalMessage(changeRequest));
  }
  const policyTarget = changeRequest.targetRef === null
    ? {
        repository: `local/${repositoryId}`,
        pullRequest: null,
        headSha: target.headSha,
      }
    : {
        repository: changeRequest.targetRef.repository,
        pullRequest: changeRequest.state === "open" ? changeRequest.candidate.number : null,
        headSha: target.headSha,
      };
  return policyTarget;
}

/** Bind the exact Errand fix-response bridge and ordinary contribution proof to one live target. */
export function createLocalContributionConfirmation(input: {
  context: {
    input: ReviewInvocationInput;
    dispositionStore: ApprovedDispositionRecordReader;
    operationStore: ReviewOperationStateStore;
  };
  repositoryId: string;
  baseRef: string;
  policyTarget: { repository: string; pullRequest: number | null };
  candidate: CandidateManagedRecordV1 | null;
}) {
  const observeTarget = () => deriveLocalReviewTarget({
    ...input.context.input, baseRef: input.baseRef, repositoryId: input.repositoryId,
  });
  const confirmGrounds = async (
    predecessor: ReviewResult,
    currentTarget: ReviewTarget,
    currentLineage: LaneSubjectLineage,
    currentResult?: ReviewResult,
  ) => {
    if (input.policyTarget.pullRequest === null && currentLineage.kind === "head-bound"
      && currentLineage.vehicleKind === "errand") {
      return confirmErrandFixResponseApplicability({
        predecessor,
        currentTarget,
        currentLineage,
        currentClaimId: await readLiveErrandClaimId(input.context.input, currentLineage.vehicleIdentity),
        ...(currentResult === undefined ? {} : { currentResult }),
        observeTarget,
        dispositionStore: input.context.dispositionStore,
        readResponsePerformance: (result) => readLaneResponsePerformance(input.context.operationStore, result),
      });
    }
    if (input.policyTarget.pullRequest === null && currentLineage.kind === "candidate") {
      return confirmPrivateCandidateCorrectionBasis({
        predecessor,
        currentTarget,
        currentLineage,
        ...(currentResult === undefined ? {} : { currentResult }),
        candidate: input.candidate,
        cwd: input.context.input.cwd,
        baseRef: input.baseRef,
        exec: input.context.input.exec,
        observeTarget,
        readResponsePerformance: (result) => readLaneResponsePerformance(
          input.context.operationStore, result,
        ),
      });
    }
    return confirmNonDeliveryIncrementalApplicability({
      stateOffBranch: input.context.operationStore.stateOffBranch === true,
      predecessor,
      currentTarget,
      currentLineage,
      repository: input.policyTarget.repository,
      pullRequest: input.policyTarget.pullRequest,
      candidate: input.candidate,
      exec: createRawGitExec(input.context.input.cwd),
      observeTarget,
    });
  };
  return (predecessor: ReviewResult, currentTarget: ReviewTarget, currentLineage: LaneSubjectLineage,
    currentResult?: ReviewResult) => confirmReviewCorrectionLeg({
    predecessor, currentTarget, currentLineage, currentResult, rangeProof: input.context.input,
    dispositionStore: input.context.dispositionStore,
    readResponsePerformance: result => readLaneResponsePerformance(input.context.operationStore, result),
    candidateProof: { candidate: input.candidate, ...input.context.input, baseRef: input.baseRef, observeTarget },
    confirmGrounds: () => confirmGrounds(predecessor, currentTarget, currentLineage, currentResult),
  });
}
