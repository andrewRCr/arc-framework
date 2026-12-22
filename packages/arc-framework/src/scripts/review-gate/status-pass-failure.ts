/** Project terminal hosted failures from the unfiltered standard lane owner. */
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../../lib/store/kinds/review/launch/access.js";
import { reviewAttemptLaunchRequestId } from "../../lib/store/kinds/review/launch/request-id.js";
import { readRepositoryCandidateSupersessionChain } from "../../lib/store/kinds/review/candidate/history.js";
import type { CandidateManagedRecordV1 } from "../../lib/work-unit/candidate-attestation.js";
import { spineRemedy } from "../integration/spine-refusal.js";
import type { LaneSubjectLineage } from "./core/lane-admission.js";
import type { ReviewOperationStateStore } from "./core/ports.js";
import { resolveRepositoryIdentity } from "./hosts/local/git-common-state.js";
import { findHostedPassFailure } from "./lane-progress-hosted-request.js";
import { readCandidateInheritedLaneProgress, readLaneProgressOwner } from "./lane-progress.js";
import { createReviewCompositionContext } from "./runtime/composition-context.js";
import { readAcceptedStopComparison, usesLaunchedReviewAuthority } from "./runtime/accepted-stop-policy.js";
import type { ReviewInvocationInput } from "./runtime/invocation.js";
import { reviewStatusRouteArgv, type ReviewStatusRoute } from "./status-route.js";
import type { z } from "zod";
import type { ReviewDriverRefusalSchema } from "./status-driver-refusal.js";

type PassFailure = z.infer<typeof ReviewDriverRefusalSchema>;

/** Find a terminal hosted failure at this head before filtering the current pass by configured sources. */
export async function readReviewStatusPassFailure(input: ReviewInvocationInput & {
  operationStore: Pick<ReviewOperationStateStore, "readOperation">;
  repositoryId: string;
  lineage: LaneSubjectLineage;
  headSha: string;
  baseTipSha?: string;
  route: ReviewStatusRoute;
  candidate?: CandidateManagedRecordV1;
}): Promise<PassFailure | null> {
  const coordinates = { ...input, lane: "standard" as const };
  const owner = await readLaneProgressOwner(input.operationStore, coordinates);
  if (owner === null || owner.attempts.length === 0) return null;
  const failed = await selectStatusPassFailure(input, owner);
  if (failed === undefined) return null;
  if (await hostedFailureCoveredByStop(input)) return null;
  const { logicalPass } = failed;
  const failure = failed.hosted?.requestFailureReason;
  const detail = `Review source '${failed.sourceId}' ended logical pass ${logicalPass} at this head with ${failed.outcome} `
    + `(attempt ${failed.attemptId})${failure == null ? "." : `: ${failure}.`}`;
  const updatedTarget = input.route.kind === "target" ? " with the new exact target in --target" : "";
  return { state: "blocked", reason: "source-attempt-terminal", detail, remedy: spineRemedy(detail,
    "A new head starts the next attempt. Push a fix commit or a base merge, then re-run status"
      + updatedTarget, reviewStatusRouteArgv(input.route)) };
}

async function hostedFailureCoveredByStop(input: Parameters<typeof readReviewStatusPassFailure>[0]): Promise<boolean> {
  const { workItem: owner, store, lineage } = input;
  if (lineage.kind === "delivery-member" || owner === undefined || store?.capabilities.stateOffBranch !== true) return false;
  const standing = await readAcceptedStopComparison({ ...input, store, owner });
  return standing?.acceptedStop.kind === "holds";
}

async function selectStatusPassFailure(input: Parameters<typeof readReviewStatusPassFailure>[0],
  owner: NonNullable<Awaited<ReturnType<typeof readLaneProgressOwner>>>) {
  if (input.lineage.kind !== "delivery-member" && input.store?.capabilities.stateOffBranch === true && input.workItem !== undefined) {
    const launches = await listLiveReviewLaunches(input.store, input.workItem);
    const ids = reviewLaunchRequestIds(launches.map(record => record.value));
    if (ids.size > 0 || await usesLaunchedReviewAuthority(input, input.lineage)) {
      const latest = owner.attempts.filter(attempt => attempt.headSha === input.headSha
        && ids.has(reviewAttemptLaunchRequestId(attempt) ?? "")).at(-1);
      return latest?.hosted !== undefined && latest.outcome === "terminal-failure" ? latest : undefined;
    }
  }
  const candidate = input.candidate;
  const ancestors = input.lineage.kind === "candidate" && candidate !== undefined
    ? await readRepositoryCandidateSupersessionChain({ ...input, workUnit: candidate.attestation.workUnit, record: candidate })
    : [];
  const inherited = await readCandidateInheritedLaneProgress(input.operationStore, { ...input, lane: "standard", ancestors });
  return findHostedPassFailure(owner.attempts, owner.completedPasses + inherited.inheritedCompletedPasses + 1, input.headSha);
}

/** Bind a published singleton's status to the Candidate owner used for request admission. */
export async function readSingletonStatusPassFailure(input: ReviewInvocationInput & {
  record: CandidateManagedRecordV1;
  target: { headSha: string };
  baseTipSha?: string;
  statusRoute: ReviewStatusRoute;
}): Promise<PassFailure | null> {
  const context = createReviewCompositionContext(input);
  const repositoryId = await resolveRepositoryIdentity(context.publisher, undefined, context);
  return readReviewStatusPassFailure({ ...input, ...context, repositoryId,
    operationStore: context.family.ports.inFlight, lineage: { kind: "candidate", candidateId: input.record.attestation.candidateId },
    headSha: input.target.headSha, route: input.statusRoute, candidate: input.record });
}
