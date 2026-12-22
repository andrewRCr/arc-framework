/** Ordered admission for a hosted-review reservation carried across publication. */
import { countCompleteLogicalPasses } from "../lane-progress.js";
import { deriveReviewNextPassContextFromAttempts } from "./review-next-pass.js";
import type { LocalReviewState } from "../core/operation-state-schema.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { IncrementalPredecessorApplicability } from "./incremental-coverage-basis.js";

import {
  sameDeliveryReviewMemberIdentity,
  sameDeliveryReviewMemberVehicle,
  type DeliveryReviewMemberVehicle,
} from "../../../lib/delivery/review-vehicle.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import type { ReviewOperationStateSnapshot } from "../core/ports.js";
import type { IncrementalReviewScope } from "../core/incremental-review-scope.js";
import {
  HostedProviderIdSchema, type HostedRequestEnvelope, type HostedReviewCoverage,
} from "../hosted/request.js";
import {
  projectReviewPolicyAttempt,
  resolveReviewPolicy,
  type ReviewPolicyCommandRequest,
  type ReviewPolicyRequest,
  type ReviewResolveEnvelope,
} from "./review-policy-driver.js";
import { assertStandardReviewExecutionAdmission, requireDriverAdmission } from "./review-execution-admission.js";
import type { StandardReviewReservationV1 } from "./integration-boundary-locus.js";
import type { ReviewApplicabilityConsumerAction } from "./review-applicability-authority.js";
import type { HostedReservationDischarge } from "./hosted-reservation-discharge.js";
import {
  bindReviewPolicyEvidence,
  resolveEvidenceBoundReviewPolicyContinuation,
  type EvidenceBoundReviewPolicyDependencies,
} from "./review-policy-evidence.js";

interface ReservationAttempt {
  sourceId: string;
  outcome: string;
}

interface HostedTargetAttempt extends ReservationAttempt {
  hosted?: {
    target: { repository: string; pullRequest: number; headSha: string };
    vehicle?: DeliveryReviewMemberVehicle;
  };
}

/** Factual standard-lane attempt retained for one stable delivery-member identity. */
export interface HostedReservationPolicyAttemptProgress {
  readonly updatedAt: string;
  readonly headSha: string;
  readonly sourceId: string;
  readonly outcome: string;
  readonly requestedCoverage: "complete" | "incremental";
  readonly effectiveCoverage: "complete" | "incremental" | null;
  readonly findingCount: number;
  readonly settledFindingCount: number;
}

/** Exact delivery-member progress projected for one standard-review driver invocation. */
export type HostedReservationPolicyProgress =
  | {
    readonly status: "complete";
    readonly completedPasses: number;
    readonly completePasses: number;
    readonly attempts: ReviewPolicyCommandRequest["attempts"];
    readonly attemptHistory: readonly HostedReservationPolicyAttemptProgress[];
    readonly predecessorProducerId?: string;
  }
  | { readonly status: "unavailable"; readonly detail: string };

/** Driver resolution or the typed snapshot failure that prevented one. */
export type HostedReservationPolicyResolution =
  | { readonly status: "resolved"; readonly policy: ReviewResolveEnvelope }
  | { readonly status: "unavailable"; readonly detail: string };

type HostedReservationPolicyInput = Parameters<typeof resolveHostedReservationPolicy>[0];
type EvidenceBoundHostedReservationPolicyInput = HostedReservationPolicyInput & {
  readonly coverageSelection?: {
    readonly sourceId: string;
    readonly coverage: HostedReviewCoverage;
  };
};
type HostedReservationEvidenceDependencies = Pick<
  EvidenceBoundReviewPolicyDependencies,
  "resultReader" | "dispositionStore" | "confirmTarget" | "confirmIncrementalApplicability"
    | "readResponsePerformance" | "nextPassContext" | "heldAdditionalPass"
> & { readonly confirmCurrentApplicability?: (predecessor: ReviewResult) => Promise<IncrementalPredecessorApplicability> };

/** Project driver-grade progress for one delivery member across exact head movement. */
export function projectHostedReservationPolicyProgress(input: {
  readonly snapshot: ReviewOperationStateSnapshot;
  readonly repositoryId: string;
  readonly target: { readonly repository: string; readonly pullRequest: number; readonly headSha: string };
  readonly vehicle: DeliveryReviewMemberVehicle;
}): HostedReservationPolicyProgress {
  if (input.snapshot.status !== "complete") {
    return {
      status: "unavailable",
      detail: `Review operation progress is ${input.snapshot.status}: ${input.snapshot.reason}`,
    };
  }
  if (input.vehicle.head !== input.target.headSha) {
    return { status: "unavailable", detail: "The delivery-member vehicle does not identify the current target head." };
  }
  let predecessor: { attemptId: string; logicalPass: number } | undefined;
  const completedLogicalPasses = new Set<number>();
  const completeAttempts: Parameters<typeof countCompleteLogicalPasses>[0][number][] = [];
  const historyTimeline: Array<{
    readonly progress: HostedReservationPolicyAttemptProgress;
    readonly operationId: string;
    readonly attemptIndex: number;
  }> = [];
  const currentTimeline: Array<{
    readonly updatedAt: string;
    readonly operationId: string;
    readonly attemptIndex: number;
    readonly logicalPass: number;
    readonly attempt: ReviewPolicyCommandRequest["attempts"][number];
  }> = [];
  for (const { state } of input.snapshot.records) {
    if (state.kind !== "lane-progress"
      || state.lane !== "standard"
      || state.repositoryId !== input.repositoryId) continue;
    for (const [attemptIndex, attempt] of state.attempts.entries()) {
      const hosted = attempt.hosted;
      const local = attempt.local;
      const hostedIdentityMatches = hosted !== undefined
        && attempt.changeRequestId === `pull/${String(hosted.target.pullRequest)}`
        && hosted.vehicle !== undefined
        && hosted.target.repository.toLowerCase() === input.target.repository.toLowerCase()
        && hosted.target.headSha === attempt.headSha
        && hosted.reviewTarget.repositoryId === input.repositoryId
        && hosted.reviewTarget.headSha === attempt.headSha
        && sameDeliveryReviewMemberIdentity(input.vehicle, hosted.vehicle);
      const localMatches = attempt.changeRequestId === null
        && local?.deliveryAdmission !== undefined
        && local.vehicle.kind === "delivery-member"
        && sameDeliveryReviewMemberIdentity(input.vehicle, local.deliveryAdmission.vehicle)
        && local.deliveryAdmission.target.repository.toLowerCase() === input.target.repository.toLowerCase()
        && local.target.kind === "delivery-member"
        && local.target.repositoryId === input.repositoryId
        && local.target.headSha === attempt.headSha;
      if (!hostedIdentityMatches && !localMatches) continue;
      const coverageBinding = localMatches ? local : hosted;
      if (coverageBinding === undefined) continue;
      const requestedCoverage = localMatches ? local.requestedCoverage : hosted?.requestedCoverage;
      if (requestedCoverage === undefined) continue;
      historyTimeline.push({
        operationId: state.operationId,
        attemptIndex,
        progress: {
          updatedAt: state.updatedAt,
          headSha: attempt.headSha,
          sourceId: attempt.sourceId,
          outcome: attempt.outcome,
          requestedCoverage,
          effectiveCoverage: coverageBinding.effectiveCoverage,
          findingCount: hosted?.sealedResult?.findings.length ?? 0,
          settledFindingCount: hosted?.settledFindingIds.length ?? 0,
        },
      });
      if (attempt.terminalProducer
        && (attempt.outcome === "clean"
        || attempt.outcome === "findings"
        || attempt.outcome === "settled-findings")) {
        if (predecessor === undefined || attempt.logicalPass > predecessor.logicalPass) {
          predecessor = { attemptId: attempt.attemptId, logicalPass: attempt.logicalPass };
        }
        completedLogicalPasses.add(attempt.logicalPass);
        completeAttempts.push(attempt);
      }
      if (attempt.headSha === input.target.headSha
        && attempt.outcome !== "pending"
        && ((hostedIdentityMatches && hosted.target.pullRequest === input.target.pullRequest)
        || (localMatches && local.deliveryAdmission?.target.pullRequest === input.target.pullRequest
          && local.effectiveCoverage !== null))) {
        currentTimeline.push({
          updatedAt: state.updatedAt,
          operationId: state.operationId,
          attemptIndex,
          logicalPass: attempt.logicalPass,
          attempt: projectReviewPolicyAttempt(attempt),
        });
      }
    }
  }
  const compareTimeline = (
    left: { readonly updatedAt: string; readonly operationId: string; readonly attemptIndex: number },
    right: { readonly updatedAt: string; readonly operationId: string; readonly attemptIndex: number },
  ) => left.updatedAt.localeCompare(right.updatedAt)
    || left.operationId.localeCompare(right.operationId)
    || left.attemptIndex - right.attemptIndex;
  historyTimeline.sort((left, right) => compareTimeline(
    { updatedAt: left.progress.updatedAt, operationId: left.operationId, attemptIndex: left.attemptIndex },
    { updatedAt: right.progress.updatedAt, operationId: right.operationId, attemptIndex: right.attemptIndex },
  ));
  currentTimeline.sort(compareTimeline);
  const newestLogicalPass = currentTimeline.reduce((latest, { logicalPass }) => (
    Math.max(latest, logicalPass)
  ), 0);
  const attempts = currentTimeline
    .filter(({ logicalPass }) => logicalPass === newestLogicalPass)
    .map(({ attempt }) => attempt);
  const attemptHistory = historyTimeline.map(({ progress }) => progress);
  return {
    status: "complete",
    completedPasses: completedLogicalPasses.size,
    completePasses: countCompleteLogicalPasses(completeAttempts),
    attempts,
    attemptHistory,
    ...(predecessor === undefined ? {} : { predecessorProducerId: predecessor.attemptId }),
  };
}

/** Resolve one delivery member's next request through the configured standard-review driver. */
export function resolveHostedReservationPolicy(input: {
  readonly reservation: StandardReviewReservationV1;
  readonly snapshot: ReviewOperationStateSnapshot;
  readonly repositoryId: string;
  readonly currentReviewTarget?: ReviewTarget;
  readonly target: { readonly repository: string; readonly pullRequest: number; readonly headSha: string };
  readonly vehicle: DeliveryReviewMemberVehicle;
  readonly nextPassContext?: ReviewPolicyRequest["nextPassContext"];
  readonly chosenCoverage?: HostedReviewCoverage;
  readonly maxPasses: number;
  readonly requestAttempts?: ReviewPolicyCommandRequest["attempts"];
  readonly invocation?: ReviewPolicyCommandRequest["invocation"];
  readonly ceilingOverride?: ReviewPolicyCommandRequest["ceilingOverride"];
  readonly additionalPassAuthorization?: ReviewPolicyCommandRequest["additionalPassAuthorization"];
  readonly scopeSelection?: ReviewPolicyCommandRequest["scopeSelection"];
}): HostedReservationPolicyResolution {
  const progress = projectHostedReservationPolicyProgress(input);
  if (progress.status === "unavailable") return progress;
  const attemptsBySource = new Map<string, ReviewPolicyCommandRequest["attempts"][number]>();
  for (const attempt of [...(input.requestAttempts ?? []), ...progress.attempts]) {
    attemptsBySource.set(attempt.sourceId, attempt);
  }
  const attempts = input.reservation.sources.flatMap((sourceId) => {
    const attempt = attemptsBySource.get(sourceId);
    return attempt === undefined ? [] : [attempt];
  });
  if (attempts.length !== attemptsBySource.size) {
    return { status: "unavailable", detail: "Review request progress names a source outside the reservation." };
  }
  return {
    status: "resolved",
    policy: resolveReviewPolicy({
      schemaVersion: 1,
      target: input.target,
      lane: "standard",
      standardReview: input.reservation.obligation,
      sources: input.reservation.sources,
      maxPasses: input.maxPasses,
      nextPassContext: input.nextPassContext,
      chosenCoverage: input.chosenCoverage,
      completedPasses: progress.completedPasses,
      attempts,
      ...(input.invocation === undefined ? {} : { invocation: input.invocation }),
      ...(input.ceilingOverride === undefined ? {} : { ceilingOverride: input.ceilingOverride }),
      ...(input.additionalPassAuthorization === undefined ? {}
        : { additionalPassAuthorization: input.additionalPassAuthorization }),
      ...(input.scopeSelection === undefined ? {} : { scopeSelection: input.scopeSelection }),
    }),
  };
}

/**
 * Resolve one delivery member after binding any terminal attempt to its immutable producer evidence.
 *
 * @param input - Reservation, target, policy progress, and caller-owned review judgments.
 * @param dependencies - Repository-bound readers and exact-target confirmation.
 * @returns The verified policy resolution or a typed progress-projection refusal.
 */
export async function resolveEvidenceBoundHostedReservationPolicy(
  input: EvidenceBoundHostedReservationPolicyInput,
  dependencies: HostedReservationEvidenceDependencies,
): Promise<HostedReservationPolicyResolution> {
  const progress = projectHostedReservationPolicyProgress(input);
  if (progress.status === "unavailable") return progress;
  const attemptsBySource = new Map<string, ReviewPolicyCommandRequest["attempts"][number]>();
  for (const attempt of [...(input.requestAttempts ?? []), ...progress.attempts]) {
    attemptsBySource.set(attempt.sourceId, attempt);
  }
  const attempts = input.reservation.sources.flatMap((sourceId) => {
    const attempt = attemptsBySource.get(sourceId);
    return attempt === undefined ? [] : [attempt];
  });
  if (attempts.length !== attemptsBySource.size) {
    return { status: "unavailable", detail: "Review request progress names a source outside the reservation." };
  }
  const request = {
    schemaVersion: 1 as const,
    target: input.target,
    lane: "standard" as const,
    standardReview: input.reservation.obligation,
    completedPasses: progress.completedPasses,
    attempts,
    ...(input.invocation === undefined ? {} : { invocation: input.invocation }),
    ...(input.ceilingOverride === undefined ? {} : { ceilingOverride: input.ceilingOverride }),
    ...(input.additionalPassAuthorization === undefined ? {}
      : { additionalPassAuthorization: input.additionalPassAuthorization }),
    ...(input.scopeSelection === undefined ? {} : { scopeSelection: input.scopeSelection }),
  };
  const latestCurrentAttempt = [...progress.attemptHistory].reverse().find((attempt) => (
    attempt.headSha === input.target.headSha
  ));
  const nextPassContext = await deriveReviewNextPassContextFromAttempts({ attempts, completedPasses: progress.completedPasses, completePasses: progress.completePasses,
    predecessorOperationId: progress.predecessorProducerId,
    currentTarget: input.currentReviewTarget ?? null,
    currentLineage: { kind: "delivery-member", planId: input.vehicle.planId,
      deliverableId: input.vehicle.deliverableId, workUnitId: input.vehicle.workUnitId },
    standardReview: input.reservation.obligation, resultReader: dependencies.resultReader,
    dispositionStore: dependencies.dispositionStore,
    readResponsePerformance: dependencies.readResponsePerformance ?? (() => Promise.resolve(null)),
    confirmApplicability: dependencies.confirmIncrementalApplicability,
    confirmCurrentApplicability: dependencies.confirmCurrentApplicability,
  });
  const policy = await resolveEvidenceBoundReviewPolicyContinuation(request, {
    terminalResponsePerformed: latestCurrentAttempt?.outcome === "settled-findings",
    coverageSelected: input.coverageSelection !== undefined,
  }, {
    sources: input.reservation.sources,
    maxPasses: input.maxPasses,
    ...dependencies,
    selectionSources: input.reservation.sources,
    nextPassContext,
    chosenCoverage: input.chosenCoverage,
  });
  return { status: "resolved", policy };
}

/**
 * Resolve the next singleton PR action from its carried Candidate reservation and durable pass count.
 *
 * @param input - Exact PR target, discharge position, and configured review judgments.
 * @param dependencies - Evidence readers that bind any terminal producer to its result.
 * @returns The verified policy route for the next singleton standard-review action.
 */
export async function resolveEvidenceBoundSingletonHostedReservationPolicy(
  input: {
    readonly reservation: StandardReviewReservationV1;
    readonly discharge: HostedReservationDischarge;
    readonly target: { readonly repository: string; readonly pullRequest: number; readonly headSha: string };
    readonly maxPasses: number;
    readonly coverageSelected?: boolean;
    readonly chosenCoverage?: HostedReviewCoverage;
    readonly invocation?: HostedRequestEnvelope["invocation"];
    readonly ceilingOverride?: ReviewPolicyCommandRequest["ceilingOverride"];
    readonly additionalPassAuthorization?: ReviewPolicyCommandRequest["additionalPassAuthorization"];
  },
  dependencies: HostedReservationEvidenceDependencies,
): Promise<ReviewResolveEnvelope> {
  if (input.discharge.discharged || input.discharge.nextSource === null
    || input.discharge.completedPasses === undefined || input.discharge.requestAttempts === undefined) {
    throw new Error("The singleton Candidate has no admissible reserved review position.");
  }
  return resolveEvidenceBoundReviewPolicyContinuation({
    schemaVersion: 1,
    target: input.target,
    lane: "standard",
    frontlineActive: false,
    standardReview: input.reservation.obligation,
    completedPasses: input.discharge.completedPasses,
    attempts: dischargePolicyAttempts(input.discharge),
    ...(input.invocation === undefined ? {} : { invocation: input.invocation }),
    ...(input.ceilingOverride === undefined ? {} : { ceilingOverride: input.ceilingOverride }),
    ...(input.additionalPassAuthorization === undefined ? {}
      : { additionalPassAuthorization: input.additionalPassAuthorization }),
  }, { terminalResponsePerformed: false, coverageSelected: input.coverageSelected }, {
    sources: input.reservation.sources,
    maxPasses: input.maxPasses,
    ...dependencies,
    passNumbers: input.discharge.passNumbers,
    completedTerminalPasses: input.discharge.passNumbers?.terminal === undefined ? undefined : input.discharge.completedPasses,
    selectionSources: input.reservation.sources,
    nextPassContext: input.discharge.nextPassContext ?? dependencies.nextPassContext,
    chosenCoverage: input.chosenCoverage,
  });
}

function dischargePolicyAttempts(discharge: HostedReservationDischarge): ReviewPolicyCommandRequest["attempts"] {
  return [...discharge.requestAttempts ?? [], ...(discharge.terminalAttempt === undefined ? [] : [discharge.terminalAttempt])];
}

function assertHostedPolicyResolution(
  resolution: HostedReservationPolicyResolution,
  provider: string,
): asserts resolution is {
  readonly status: "resolved";
  readonly policy: Extract<ReviewResolveEnvelope, { state: "ready"; nextAction: "hosted-request" }>;
} {
  if (resolution.status === "unavailable") throw new Error(resolution.detail);
  requireDriverAdmission(resolution.policy, { nextAction: "hosted-request", sourceId: provider }, { hosted: true });
}

function assertHostedCoverageAdmission(
  provider: string,
  coverage: "complete" | "incremental",
): void {
  const recognized = HostedProviderIdSchema.safeParse(provider);
  if (recognized.success && coverage === "incremental") {
    throw new Error(`Hosted review source \`${provider}\` accepts complete coverage only; run the local fix check on delegated-agent.`);
  }
}

/** Refuse a hosted request that no longer has exact driver admission at capacity-spend time. */
export function assertHostedReservationPolicyAdmission(input: {
  readonly reservation: StandardReviewReservationV1;
  readonly snapshot: ReviewOperationStateSnapshot;
  readonly repositoryId: string;
  readonly currentReviewTarget?: ReviewTarget;
  readonly target: { readonly repository: string; readonly pullRequest: number; readonly headSha: string };
  readonly vehicle: DeliveryReviewMemberVehicle;
  readonly provider: string;
  readonly coverage: "complete" | "incremental";
  readonly correctionScope?: IncrementalReviewScope;
  readonly nextPassContext?: ReviewPolicyRequest["nextPassContext"];
  readonly maxPasses: number;
  readonly requestAttempts?: ReviewPolicyCommandRequest["attempts"];
  readonly invocation?: ReviewPolicyCommandRequest["invocation"];
  readonly ceilingOverride?: ReviewPolicyCommandRequest["ceilingOverride"];
  readonly additionalPassAuthorization?: ReviewPolicyCommandRequest["additionalPassAuthorization"];
}): void {
  assertHostedCoverageAdmission(input.provider, input.coverage);
  const resolution = resolveHostedReservationPolicy({ ...input, chosenCoverage: "complete" });
  assertHostedPolicyResolution(resolution, input.provider);
}

/**
 * Refuse a hosted request unless immutable terminal evidence admits the exact next source.
 *
 * @param input - Exact reservation request being authorized at capacity-spend time.
 * @param dependencies - Repository-bound readers and exact-target confirmation.
 * @returns Nothing; throws unless verified policy admits the requested source.
 */
export async function assertEvidenceBoundHostedReservationPolicyAdmission(
  input: Parameters<typeof assertHostedReservationPolicyAdmission>[0],
  dependencies: HostedReservationEvidenceDependencies,
): Promise<void> {
  assertHostedCoverageAdmission(input.provider, input.coverage);
  assertHostedPolicyResolution(
    await resolveEvidenceBoundHostedReservationPolicy({
      ...input,
      chosenCoverage: "complete",
      ...(input.invocation?.mode === "force" && input.invocation.sourceId === input.provider
        ? { coverageSelection: { sourceId: input.provider, coverage: input.coverage } }
        : {}),
    }, dependencies),
    input.provider,
  );
}

function assertCandidateHostedReservationPosition(
  input: Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0],
): void {
  assertHostedCoverageAdmission(input.provider, input.coverage);
  if (input.coverage === "incremental"
    && canonicalize(input.correctionScope ?? null)
      !== canonicalize(input.discharge.correctionScope ?? null)) {
    throw new Error("Hosted Candidate correction scope no longer matches the fresh discharge position.");
  }
  if (input.discharge.discharged || input.discharge.nextSource === null
    || (input.invocation === undefined && input.discharge.nextSource !== input.provider)) {
    throw new Error("Hosted Candidate request no longer matches the fresh discharge position.");
  }
  if (input.discharge.requestCoverage !== undefined
    && input.discharge.requestCoverage !== input.coverage) {
    throw new Error("Hosted Candidate request coverage no longer matches the fresh discharge position.");
  }
}

type CandidateCapacityAttempt = NonNullable<
  Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0]["progress"]
>["attempts"][number];

function candidateCapacityAttemptMatchesTarget(
  attempt: CandidateCapacityAttempt,
  target: Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0]["target"],
): boolean {
  if (attempt.headSha !== target.headSha) return false;
  const local = attempt.local;
  if (local?.deliveryAdmission === undefined && local?.vehicle?.kind === "work-unit"
    && local.target?.kind === "change-set" && local.target.headSha === target.headSha
    && attempt.sourceId === "delegated-agent") return true;
  const boundTarget = attempt.hosted?.target ?? local?.deliveryAdmission?.target;
  return boundTarget !== undefined
    && boundTarget.repository.toLowerCase() === target.repository.toLowerCase()
    && boundTarget.pullRequest === target.pullRequest
    && boundTarget.headSha === target.headSha;
}

/** Refuse a Candidate request that no longer has fresh discharge and driver admission. */
export function assertCandidateHostedReservationPolicyAdmission(input: {
  readonly reservation: StandardReviewReservationV1;
  readonly discharge: HostedReservationDischarge;
  readonly progress: {
    readonly completedPasses: number;
    readonly attempts: ReadonlyArray<{
      readonly attemptId: string;
      readonly headSha: string;
      readonly sourceId: string;
      readonly outcome: "pending" | "settled-findings"
        | ReviewPolicyCommandRequest["attempts"][number]["outcome"];
      readonly logicalPass?: number;
      readonly terminalProducer?: boolean;
      readonly chunkSeriesComplete?: boolean;
      readonly hosted?: { readonly target: {
        readonly repository: string;
        readonly pullRequest: number;
        readonly headSha: string;
      } };
      readonly local?: { readonly vehicle?: LocalReviewState["vehicle"]; readonly target?: ReviewTarget;
        readonly deliveryAdmission?: { readonly target: {
        readonly repository: string;
        readonly pullRequest: number;
        readonly headSha: string;
      } } };
    }>;
  } | null;
  readonly target: { readonly repository: string; readonly pullRequest: number; readonly headSha: string };
  readonly provider: string;
  readonly coverage: "complete" | "incremental";
  readonly correctionScope?: IncrementalReviewScope;
  readonly nextPassContext?: ReviewPolicyRequest["nextPassContext"];
  readonly maxPasses: number;
  readonly logicalPass: number;
  /** Completed passes on explicitly validated superseded Candidate owners. */
  readonly inheritedCompletedPasses?: number;
  readonly invocation?: HostedRequestEnvelope["invocation"];
  readonly ceilingOverride?: ReviewPolicyCommandRequest["ceilingOverride"];
  readonly additionalPassAuthorization?: ReviewPolicyCommandRequest["additionalPassAuthorization"];
}): void {
  assertCandidateHostedReservationPosition(input);
  const currentHeadAttempts = input.progress?.attempts.filter((attempt) => (
    candidateCapacityAttemptMatchesTarget(attempt, input.target)
  )) ?? [];
  if (currentHeadAttempts.some(({ outcome }) => outcome === "pending")) {
    throw new Error("Hosted review capacity is already held by a pending request.");
  }
  const completedCurrentHeadAttempts = currentHeadAttempts.filter((attempt): attempt is typeof attempt & {
    outcome: Exclude<typeof attempt.outcome, "pending">;
  } => attempt.outcome !== "pending");
  let lastSettledIndex = -1;
  completedCurrentHeadAttempts.forEach((attempt, index) => {
    if (attempt.outcome === "settled-findings") lastSettledIndex = index;
  });
  const attemptsBySource = new Map<string, ReviewPolicyCommandRequest["attempts"][number]>();
  for (const attempt of [
    ...dischargePolicyAttempts(input.discharge),
    ...completedCurrentHeadAttempts.slice(lastSettledIndex + 1),
  ]) {
    attemptsBySource.set(attempt.sourceId, "attemptId" in attempt
      ? projectReviewPolicyAttempt(attempt)
      : attempt);
  }
  const attempts = input.reservation.sources.flatMap((sourceId) => {
    const attempt = attemptsBySource.get(sourceId);
    return attempt === undefined ? [] : [attempt];
  });
  if (attempts.length !== attemptsBySource.size) {
    throw new Error("Hosted Candidate request progress names a source outside the reservation.");
  }
  const passNumbers = input.discharge.passNumbers;
  const admission = assertStandardReviewExecutionAdmission({
    chosenCoverage: "complete",
    nextPassContext: input.nextPassContext,
    target: input.target,
    frontlineActive: false,
    standardReview: input.reservation.obligation,
    completedPasses: candidateHostedCompletedPasses(input),
    ...(passNumbers === undefined ? {} : { passNumbers }),
    attempts,
    sources: input.reservation.sources,
    maxPasses: input.maxPasses,
    expectedSourceId: input.provider,
    expectedNextAction: "hosted-request",
    ...(input.invocation === undefined
      ? {}
      : { judgment: { invocation: input.invocation } }),
    ...(input.ceilingOverride === undefined
      ? {}
      : { ceilingOverride: input.ceilingOverride }),
    ...(input.additionalPassAuthorization === undefined ? {}
      : { additionalPassAuthorization: input.additionalPassAuthorization }),
  });
  if (admission.payload.pass !== input.logicalPass) {
    throw new Error("Hosted review capacity changed before durable admission.");
  }
}

function candidateHostedCompletedPasses(input: Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0]): number {
  return (input.discharge.passNumbers === undefined ? undefined : input.discharge.completedPasses)
    ?? ((input.progress?.completedPasses ?? 0) + (input.inheritedCompletedPasses ?? 0));
}

/**
 * Refuse a Candidate request unless its current terminal producer and performed response admit it.
 *
 * @param input - Candidate request, fresh discharge, progress, and policy judgments.
 * @param dependencies - Repository-bound readers and exact-target confirmation.
 * @returns Nothing; throws unless verified policy admits the requested source and logical pass.
 */
function assertNoPendingHostedRequest(attempts: readonly { outcome: string }[]): void {
  if (attempts.some(({ outcome }) => outcome === "pending")) {
    throw new Error("Hosted review capacity is already held by a pending request.");
  }
}

async function verifyCandidateAdditionalPassPredecessor(
  input: Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0],
  completed: readonly CandidateCapacityAttempt[],
  attempts: ReviewPolicyCommandRequest["attempts"],
  completedPasses: number,
  dependencies: HostedReservationEvidenceDependencies,
): Promise<boolean> {
  const authorization = input.additionalPassAuthorization;
  if (authorization === undefined
    || attempts.at(-1)?.outcome === "clean"
    || attempts.at(-1)?.outcome === "findings") return false;
  const predecessor = [...completed].reverse().find((attempt) => (
    attempt.terminalProducer === true
    && (attempt.outcome === "clean" || attempt.outcome === "findings"
      || attempt.outcome === "settled-findings")
  ));
  const passNumbers = input.discharge.passNumbers;
  if (predecessor === undefined
    || predecessor.attemptId !== authorization.precedingProducerId
    || predecessor.logicalPass !== (passNumbers?.terminal ?? completedPasses)) {
    throw new Error("Additional review pass lacks its exact latest completed terminal producer.");
  }
  const predecessorRequest = {
    schemaVersion: 1,
    target: input.target,
    lane: "standard" as const,
    standardReview: input.reservation.obligation,
    completedPasses,
    attempts: [projectReviewPolicyAttempt(predecessor)],
  };
  const predecessorResponse = {
    terminalResponsePerformed: predecessor.outcome === "settled-findings",
  };
  const producer = await dependencies.resultReader.readResult(predecessor.attemptId);
  const completePasses = (input.discharge.nextPassContext ?? input.nextPassContext ?? dependencies.nextPassContext)?.completePasses;
  if (completePasses === undefined) {
    throw new Error("Additional review requires repository-derived complete-pass counts. Re-read the exact lane and retry.");
  }
  const nextPassContext = await deriveReviewNextPassContextFromAttempts({ attempts: predecessorRequest.attempts, completePasses, completedPasses,
    predecessorLogicalPass: passNumbers?.terminal,
    currentTarget: producer.target, currentLineage: producer.admission.lineage,
    standardReview: input.reservation.obligation, resultReader: dependencies.resultReader,
    dispositionStore: dependencies.dispositionStore,
    readResponsePerformance: dependencies.readResponsePerformance ?? (() => Promise.resolve(null)),
    confirmApplicability: dependencies.confirmIncrementalApplicability,
  });
  const predecessorDependencies = {
    sources: input.reservation.sources,
    maxPasses: input.maxPasses,
    ...dependencies,
    selectionSources: input.reservation.sources,
    nextPassContext,
    passNumbers,
    completedTerminalPasses: passNumbers?.terminal === undefined ? undefined : completedPasses,
  };
  const preceding = await bindReviewPolicyEvidence(predecessorRequest, predecessorDependencies);
  const signal = preceding.verifiedTerminalSignal;
  if (signal?.coverageAdequate !== true || signal.materialFix) {
    const terminal = await resolveEvidenceBoundReviewPolicyContinuation(
      predecessorRequest, predecessorResponse, predecessorDependencies,
    );
    throw new Error(`Additional review pass lacks a verified, completed predecessor (${terminal.state}/${terminal.nextAction}). `
      + "Re-read the exact lane with arc review resolve and use the successor it admits.");
  }
  const predecessorPolicy = await resolveEvidenceBoundReviewPolicyContinuation({
    ...predecessorRequest,
    additionalPassAuthorization: authorization,
  }, predecessorResponse, predecessorDependencies);
  if (predecessorPolicy.state !== "ready"
    || predecessorPolicy.payload.pass !== (passNumbers?.next ?? completedPasses + 1)) {
    throw new Error(
      `Additional review pass lacks a verified, completed predecessor `
      + `(${predecessorPolicy.state}/${predecessorPolicy.nextAction}).`,
    );
  }
  return true;
}

function candidateContinuationRequest(
  input: Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0],
  attempts: ReviewPolicyCommandRequest["attempts"],
  completedPasses: number,
  verifiedSettledPredecessor: boolean,
  completePasses: number,
): ReviewPolicyCommandRequest {
  const ceilingOverride = input.ceilingOverride
    ?? (verifiedSettledPredecessor && completePasses >= input.maxPasses
      ? {
          target: input.target,
          lane: "standard" as const,
          exhaustedPassCount: completedPasses,
          nextPass: input.discharge.passNumbers?.next ?? completedPasses + 1,
        }
      : undefined);
  return {
    schemaVersion: 1,
    target: input.target,
    lane: "standard",
    frontlineActive: false,
    standardReview: input.reservation.obligation,
    completedPasses,
    attempts,
    ...(input.invocation === undefined ? {} : { invocation: input.invocation }),
    ...(ceilingOverride === undefined ? {} : { ceilingOverride }),
    ...(input.additionalPassAuthorization === undefined || verifiedSettledPredecessor ? {}
      : { additionalPassAuthorization: input.additionalPassAuthorization }),
  };
}

export async function assertEvidenceBoundCandidateHostedReservationPolicyAdmission(
  input: Parameters<typeof assertCandidateHostedReservationPolicyAdmission>[0],
  dependencies: HostedReservationEvidenceDependencies,
): Promise<void> {
  if (dependencies.heldAdditionalPass === true) assertHostedCoverageAdmission(input.provider, "complete");
  else assertCandidateHostedReservationPosition(input);
  const currentHeadAttempts = input.progress?.attempts.filter((attempt) => (
    candidateCapacityAttemptMatchesTarget(attempt, input.target)
  )) ?? [];
  assertNoPendingHostedRequest(currentHeadAttempts);
  const completed = currentHeadAttempts.filter((attempt): attempt is typeof attempt & {
    outcome: Exclude<typeof attempt.outcome, "pending">;
  } => attempt.outcome !== "pending");
  let lastSettledIndex = -1;
  completed.forEach((attempt, index) => {
    if (attempt.outcome === "settled-findings") lastSettledIndex = index;
  });
  const attemptsBySource = new Map<string, ReviewPolicyCommandRequest["attempts"][number]>();
  for (const attempt of [
    ...dischargePolicyAttempts(input.discharge),
    ...completed.slice(lastSettledIndex + 1).map(projectReviewPolicyAttempt),
  ]) {
    attemptsBySource.set(attempt.sourceId, attempt);
  }
  const attempts = input.reservation.sources.flatMap((sourceId) => {
    const attempt = attemptsBySource.get(sourceId);
    return attempt === undefined ? [] : [attempt];
  });
  if (attempts.length !== attemptsBySource.size) {
    throw new Error("Hosted Candidate request progress names a source outside the reservation.");
  }
  const completedPasses = candidateHostedCompletedPasses(input);
  const verifiedSettledPredecessor = dependencies.heldAdditionalPass !== true && await verifyCandidateAdditionalPassPredecessor(
    input, completed, attempts, completedPasses, dependencies,
  );
  const latest = completed.at(-1);
  const policy = await resolveEvidenceBoundReviewPolicyContinuation(candidateContinuationRequest(
    input, attempts, completedPasses, verifiedSettledPredecessor,
    (input.discharge.nextPassContext ?? dependencies.nextPassContext)?.completePasses ?? 0,
  ), {
    terminalResponsePerformed: latest?.outcome === "settled-findings",
  }, {
    sources: input.reservation.sources,
    maxPasses: input.maxPasses,
    ...dependencies,
    selectionSources: input.reservation.sources,
    nextPassContext: input.discharge.nextPassContext ?? dependencies.nextPassContext,
    passNumbers: input.discharge.passNumbers,
    completedTerminalPasses: input.discharge.passNumbers?.terminal === undefined ? undefined : completedPasses,
    chosenCoverage: "complete",
  });
  assertHostedPolicyResolution({ status: "resolved", policy }, input.provider);
  if (!("pass" in policy.payload) || policy.payload.pass !== input.logicalPass) {
    throw new Error("Hosted review capacity changed before durable admission.");
  }
}

/**
 * Select only source progress recorded for one exact hosted target and optional delivery member.
 *
 * @param input - Lane attempts plus the exact host coordinates and optional member selector.
 * @returns Source outcomes admissible as ordering evidence for that exact target.
 */
export function hostedReservationAttemptsForTarget(input: {
  attempts: readonly HostedTargetAttempt[];
  target: { repository: string; pullRequest: number; headSha: string };
  vehicle?: DeliveryReviewMemberVehicle;
}): ReservationAttempt[] {
  return input.attempts.filter((attempt) => (
    attempt.hosted !== undefined
    && attempt.hosted.target.repository.toLowerCase() === input.target.repository.toLowerCase()
    && attempt.hosted.target.pullRequest === input.target.pullRequest
    && attempt.hosted.target.headSha === input.target.headSha
    && sameDeliveryReviewMemberVehicle(input.vehicle, attempt.hosted.vehicle)
  )).map(({ sourceId, outcome }) => ({ sourceId, outcome }));
}

/**
 * Return the selected source and its ordered fallbacks from current configuration.
 *
 * @param configuredSources - Current ordered standard-review source configuration.
 * @param selectedSource - Explicit source selected for this review run.
 * @returns The exact configured suffix beginning at the selected source.
 */
export function configuredSourceSuffix(
  configuredSources: readonly string[],
  selectedSource: string,
): readonly string[] {
  const selectedSourceIndex = configuredSources.indexOf(selectedSource);
  if (selectedSourceIndex < 0) {
    throw new Error(`Hosted review source \`${selectedSource}\` is not a configured standard-review source.`);
  }
  return configuredSources.slice(selectedSourceIndex);
}

/**
 * Refuse carrier fields that can be checked against existing standard-review authority.
 *
 * @param input - Carried binding plus the independently resolved source order and rubric identity.
 * @returns Nothing; throws when either authoritative comparison fails.
 */
export function assertHostedErrandBindingAuthority(input: {
  binding: {
    sources: readonly string[];
    standardReview: { rubricVersion: string; rubricDigest: string };
  };
  configuredSources: readonly string[];
  rubricIdentity: { version: string; digest: string };
}): void {
  const firstBoundSource = input.binding.sources[0];
  const configuredSuffix = firstBoundSource === undefined
    ? []
    : configuredSourceSuffix(input.configuredSources, firstBoundSource);
  if (input.binding.sources.length === 0
    || input.binding.sources.length !== configuredSuffix.length
    || input.binding.sources.some((source, index) => source !== configuredSuffix[index])) {
    throw new Error("Hosted Errand source binding is not an exact configured suffix.");
  }
  if (input.binding.standardReview.rubricVersion !== input.rubricIdentity.version
    || input.binding.standardReview.rubricDigest !== input.rubricIdentity.digest) {
    throw new Error("Hosted Errand rubric binding does not match the current standard-review rubric.");
  }
}

/** The first reserved source whose current-head attempts are not all safely unavailable. */
export function firstAdmissibleHostedSource(
  reservation: { readonly sources: readonly string[] },
  attempts: readonly ReservationAttempt[],
): string | null {
  for (const sourceId of reservation.sources) {
    const sourceAttempts = attempts.filter((attempt) => attempt.sourceId === sourceId);
    const safelyUnavailable = sourceAttempts.length > 0 && sourceAttempts.every(({ outcome }) => (
      outcome === "rate-limited" || outcome === "transient-unavailable"
    ));
    if (!safelyUnavailable) return sourceId;
  }
  return null;
}

/** Refuse hosted progress that is not bound to the exact active Errand and ordered source. */
export function assertHostedErrandAdmission(input: {
  binding: { key: string; claimId: string; branch: string; sources: readonly string[] };
  current: { key: string; claimId: string; branch: string };
  provider: string;
  attempts: readonly ReservationAttempt[];
}): void {
  if (input.binding.key !== input.current.key
    || input.binding.claimId !== input.current.claimId
    || input.binding.branch !== input.current.branch) {
    throw new Error("Hosted review progress does not match the current Errand.");
  }
  const expected = firstAdmissibleHostedSource(input.binding, input.attempts);
  if (expected === null) {
    throw new Error("Every source in the Errand's standard-review binding is safely unavailable.");
  }
  if (input.provider !== expected) {
    throw new Error(
      `Hosted review source \`${input.provider}\` is not admissible; the Errand binding requires \`${expected}\` next.`,
    );
  }
}

type HostedReservationBindingAuthority = {
  reservation: StandardReviewReservationV1;
  repository: string;
  headSha: string;
  targetKind: "change-set" | "delivery-member";
  vehicle?: DeliveryReviewMemberVehicle;
} & ({
  boundary: { candidateId: string; candidateSubjectDigest: string | null };
  candidate: { candidateId: string; subjectDigest: string; headSha: string };
} | { publicationHead: string });

/** refuse a hosted target outside the carried reservation and its owning authority */
export function assertHostedReservationBindingAuthority(input: HostedReservationBindingAuthority): void {
  if (input.reservation.target.repository.toLowerCase() !== input.repository.toLowerCase()) {
    throw new Error("Hosted review target does not match the carried standard-review reservation.");
  }
  if (input.targetKind === "delivery-member") {
    const marker = input.reservation.target;
    if (marker.kind !== "delivery"
      || input.vehicle === undefined
      || input.vehicle.planId !== marker.planId
      || input.vehicle.workUnitId !== marker.workUnitId
      || input.vehicle.head !== input.headSha) {
      throw new Error("Hosted delivery-member target does not match the carried reservation vehicle.");
    }
  } else if (input.reservation.target.kind !== "pinned-head") {
    throw new Error("Hosted change-set target does not match the carried reservation vehicle.");
  }
  if ("publicationHead" in input) {
    if (input.targetKind !== "change-set" || input.publicationHead !== input.headSha
      || input.reservation.target.kind !== "pinned-head" || input.reservation.target.headSha !== input.headSha) {
      throw new Error("Hosted review requires the exact published singleton head. Refresh pre-publication and retry.");
    }
    return;
  }
  // The caller supplies only a Candidate already proven current. Candidate review binds its current
  // host head directly; a delivery member instead arrives through the exact-head reverse lookup, while
  // this gate retains the originating Candidate's lineage authority without equating the two heads.
  if (input.boundary.candidateSubjectDigest === null
    || input.boundary.candidateId !== input.candidate.candidateId
    || (input.targetKind === "change-set" && input.candidate.headSha !== input.headSha)) {
    throw new Error("Hosted review reservation does not match the current Candidate.");
  }
}

/** Admit the ordered source or an explicit selection within the current reservation. */
export function assertHostedReservationAdmission(input: HostedReservationBindingAuthority & {
  provider: string;
  attempts: readonly ReservationAttempt[];
  applicabilityAction?: ReviewApplicabilityConsumerAction;
  invocation?: HostedRequestEnvelope["invocation"];
}): void {
  if (input.applicabilityAction === "retain-prior-attempt") {
    throw new Error("Hosted review capacity is not admissible while the prior attempt remains applicable.");
  }
  if (input.applicabilityAction === "stop") {
    throw new Error("Hosted review capacity is not admissible while contribution applicability is unresolved.");
  }
  assertHostedReservationBindingAuthority(input);
  if (input.invocation !== undefined) {
    configuredSourceSuffix(input.reservation.sources, input.invocation.sourceId);
  }
  const expected = input.invocation?.sourceId ?? firstAdmissibleHostedSource(input.reservation, input.attempts);
  if (expected === null) {
    throw new Error("Every source in the carried standard-review reservation is safely unavailable.");
  }
  if (input.provider !== expected) {
    throw new Error(
      `Hosted review source \`${input.provider}\` is not admissible; the reservation requires \`${expected}\` next.`,
    );
  }
}
