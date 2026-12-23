/** Fresh hosted applicability reads for one exact Candidate or delivery member. */
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { GitExec, RawGitExec } from "../../../lib/git/exec.js";
import type { DeliveryHostPort } from "../../../lib/delivery/host.js";
import { readGitCandidateTargetBase } from "../../../lib/work-unit/git-candidate-effective-target.js";
import type { DeliveryDischargeTargetLookup } from "../core/delivery-member-lookup.js";
import type { ReviewInFlightPort, ApprovedDispositionRecordReader } from "../core/ports.js";
import { projectComparedEarlierReview, projectEarlierReviewApplicability, type EarlierHostedAttemptApplicabilityRead } from "./earlier-review-applicability.js";
import type { HostedReservationDischargeReaderArgs } from "./hosted-reservation-support.js";

interface HostedApplicabilityContextInput {
  readonly nativeWorkItem?: OwnerIdentity;
  readonly cwd: string;
  readonly exec: GitExec;
  readonly rawExec: RawGitExec;
  readonly remote?: string;
  readonly delivery?: DeliveryDischargeTargetLookup;
  readonly host?: Pick<DeliveryHostPort, "readRequest">;
  readonly store: Pick<ReviewInFlightPort, "readOperationSnapshot" | "stateOffBranch">;
  readonly dispositions: ApprovedDispositionRecordReader;
  readonly repositoryId: () => Promise<string>;
  readonly compareEarlierReview?: (repositoryId: string, currentHeadSha: string) =>
    Promise<{ kind: "observed"; producerId: string | null } | { kind: "unavailable"; detail: string } | undefined>;
  readonly args: Omit<HostedReservationDischargeReaderArgs, "workUnitId" | "reservation">;
}

/** Observe exact request endpoints and retain the repository's existing earlier-attempt authority. */
export async function createHostedApplicabilityContext(input: HostedApplicabilityContextInput): Promise<{
  readonly currentRepositoryId: string;
  readonly lineage: LaneSubjectLineage | undefined;
  readonly readEarlierAttemptApplicability: ((sourceId: string) => Promise<EarlierHostedAttemptApplicabilityRead>) | undefined;
}> {
  const { baseRevision, approvedHead, changeRequest, vehicle, candidate, singletonOwnerUid } = input.args;
  const { store, dispositions, repositoryId, rawExec } = input;
  const currentRepositoryId = await repositoryId();
  const lineage = vehicle !== undefined
    ? {
        kind: "delivery-member" as const,
        planId: vehicle.planId,
        deliverableId: vehicle.deliverableId,
        workUnitId: vehicle.workUnitId,
      }
    : hostedSingletonLineage(approvedHead, singletonOwnerUid, candidate);
  const readsEarlierAttempts = candidate !== undefined || lineage?.kind === "head-bound";
  const snapshot = !readsEarlierAttempts || changeRequest === null
    ? null
    : await store.readOperationSnapshot();
  const observeEndpoints = async (): Promise<{ readonly head: string; readonly base: string }> => {
    if (changeRequest === null || input.host === undefined) {
      throw new Error("Fresh hosted-review endpoints are unavailable.");
    }
    if (vehicle !== undefined) {
      if (input.delivery === undefined) {
        throw new Error("Fresh delivery-member endpoints are unavailable.");
      }
      const resolved = await input.delivery.resolveDischargeTargets(vehicle.workUnitId);
      const matching = resolved.status !== "resolved"
        ? []
        : resolved.targets.filter((target) => (
            target.planId === vehicle.planId
            && target.deliverableId === vehicle.deliverableId
            && target.workUnitId === vehicle.workUnitId
            && target.changeRequestId === String(changeRequest.pullRequest)
          ));
      const current = matching.length === 1 ? matching[0] : undefined;
      if (current === undefined) throw new Error("Fresh delivery-member endpoints are ambiguous.");
      const observed = await input.host.readRequest(changeRequest.repository, {
        providerId: current.providerId,
        changeRequestId: current.changeRequestId,
      });
      if (observed.status !== "observed"
        || observed.request.repository.toLowerCase() !== changeRequest.repository.toLowerCase()) {
        throw new Error("Fresh delivery-member request coordinates are unavailable.");
      }
      return { head: observed.request.headSha, base: current.base };
    }
    const observed = await input.host.readRequest(changeRequest.repository, {
      providerId: "github",
      changeRequestId: String(changeRequest.pullRequest),
    });
    if (observed.status !== "observed"
      || observed.request.repository.toLowerCase() !== changeRequest.repository.toLowerCase()) {
      throw new Error("Fresh hosted-review request coordinates are unavailable.");
    }
    const observedBase = await readGitCandidateTargetBase({
      cwd: input.cwd,
      revision: observed.request.headSha,
      baseBranch: observed.request.baseRef,
      ...(input.remote === undefined ? {} : { remote: input.remote }),
      exec: input.exec,
    });
    if (observedBase.status !== "resolved") throw new Error(observedBase.detail);
    return { head: observed.request.headSha, base: observedBase.base };
  };
  let comparison: ReturnType<NonNullable<HostedApplicabilityContextInput["compareEarlierReview"]>> | undefined;
  const readEarlierAttemptApplicability = snapshot === null
    || changeRequest === null
    || lineage === undefined
    ? undefined
    : async (sourceId: string): Promise<EarlierHostedAttemptApplicabilityRead> => {
        comparison ??= input.compareEarlierReview?.(currentRepositoryId, approvedHead);
        const compared = await comparison;
        if (compared?.kind === "unavailable") return { status: "unavailable", detail: compared.detail };
        const request = {
          stateOffBranch: store.stateOffBranch,
          sourceOwner: input.nativeWorkItem === undefined ? undefined
            : { repositoryId: currentRepositoryId, workItem: input.nativeWorkItem },
          query: {
            schemaVersion: 1 as const,
            repositoryId: currentRepositoryId, repository: changeRequest.repository, pullRequest: changeRequest.pullRequest,
            currentHead: approvedHead, currentBase: baseRevision, lane: "standard" as const, sourceId, lineage,
            ...(vehicle === undefined ? {} : { currentVehicle: vehicle }),
          },
          currentBase: baseRevision, snapshot, exec: rawExec, observeEndpoints,
          comparedProducerId: compared?.producerId,
          readDispositionRecord: (attemptId: string) => dispositions.readDispositionRecord(attemptId),
        };
        if (candidate !== undefined) return projectEarlierReviewApplicability({ ...request, candidate });
        return compared === undefined ? { status: "unavailable", detail: "The earlier look's comparison is unavailable." }
          : projectComparedEarlierReview({ ...request, comparedProducerId: compared.producerId });
      };
  return { currentRepositoryId, lineage, readEarlierAttemptApplicability };
}

function hostedSingletonLineage(headSha: string, ownerUid?: string, candidate?: HostedReservationDischargeReaderArgs["candidate"]):
LaneSubjectLineage | undefined {
  if (ownerUid !== undefined) return { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: ownerUid, headSha };
  return candidate === undefined ? undefined : { kind: "candidate", candidateId: candidate.attestation.candidateId };
}
