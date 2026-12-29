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
import { resolveChangeRequest, resolveLocalChangeRequest, type ChangeRequestResolveResult } from "../change-request.js";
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

/** resolve the public or private policy coordinates for the local checkout */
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
  const request = { headRef: branch, headSha: target.headSha, baseRef };
  const port = createGhChangeRequestResolutionPort(input.exec, input.cwd);
  const local = target.kind === "delivery-member" ? null : await resolveLocalChangeRequest(request, port);
  const changeRequest = local?.resolution ?? await resolveChangeRequest(request, port);
  const advance = local?.advance;
  if (advance !== undefined) {
    return { repository: advance.target.repository, pullRequest: advance.candidate?.number ?? null, headSha: target.headSha };
  }
  if (changeRequest.targetRef !== null && (changeRequest.state === "blocked"
    || changeRequest.state === "ambiguous")) {
    const condition = local?.detail ?? (changeRequest.state === "blocked" ? changeRequest.detail
      : "The host did not identify one change request whose head the checkout contains.");
    throw new LocalPrepareInputError(`${changeRequestRefusalMessage(changeRequest)}\n${condition} Restore the matching branch and change request, then retry local review.`);
  }
  if (local?.detail !== undefined) throw new LocalPrepareInputError(local.detail);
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
  readObservedBaseTip?: () => Promise<string>;
}) {
  const observeTarget = async (baseTipSha?: string) => deriveLocalReviewTarget({
    ...input.context.input, baseRef: input.baseRef, repositoryId: input.repositoryId,
    observedBaseTipSha: baseTipSha ?? await input.readObservedBaseTip?.(),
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
        readObservedBaseTip: input.readObservedBaseTip,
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
    candidateProof: { candidate: input.candidate, ...input.context.input, baseRef: input.baseRef, observeTarget,
      readObservedBaseTip: input.readObservedBaseTip },
    confirmGrounds: () => confirmGrounds(predecessor, currentTarget, currentLineage, currentResult),
  });
}
