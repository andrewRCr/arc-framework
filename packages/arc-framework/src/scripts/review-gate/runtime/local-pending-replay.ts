/** Recover one exact pending local admission before resolving fresh evaluator input. */
import { finishLocalCancellation, readLocalCancellation } from "../../../lib/store/kinds/review/decision/local-cancellation.js";

import { projectDeliveryLocalReviewAdmissionIdentity } from "../policy/delivery-local-review-admission.js";
import { localAttemptCoverageAdmission } from "../policy/local-review-coverage-selection.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import { GitObjectIdSchema, type ReviewTarget } from "../core/gate-contract-v2-schema.js";
import { laneSubjectOwnerMatches, type LaneSubjectLineage } from "../core/lane-admission.js";
import { assertLocalReviewClaimBinding } from "../core/local-operation.js";
import { LocalReviewCoverageAdmissionSchema, projectLocalReviewCoverageAdmission, type LocalReviewCoverageAdmission }
  from "../core/local-review-coverage.js";
import type { LocalReviewState } from "../core/operation-state-schema.js";
import type { ReviewScopeMode } from "../core/review-primitives.js";
import {
  readAdmittedLocalLaneAttempt, readLaneProgressOwner, readLaneProgressOwnerVersioned, recordLaneAttempt,
} from "../lane-progress.js";
import type { LocalPrepareDependencies, LocalPrepareRequest } from "./local-prepare.js";
import { bindLocalLaunchReplay } from "./local-launch-admission.js";
import { LocalPrepareCommandError } from "./local-prepare-error.js";
import { reviewAttemptLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";

type PendingAttempt = NonNullable<Awaited<ReturnType<typeof readLaneProgressOwner>>>["attempts"][number];

export interface StablePendingReplayContext {
  request: LocalPrepareRequest;
  repositoryId: string;
  target: ReviewTarget;
  lineage: LaneSubjectLineage;
  scopeMode: ReviewScopeMode;
  coverageAdmission: LocalReviewCoverageAdmission;
  cleanupTtlMs: number;
}

function requestedReplayPass(request: LocalPrepareRequest): number | undefined {
  return request.launchReplay?.codeRead.logicalPass ?? request.policyJudgment?.additionalPassAuthorization?.nextPass
    ?? request.deliveryAdmission?.additionalPassAuthorization?.nextPass
    ?? request.policyJudgment?.ceilingOverride?.nextPass
    ?? request.deliveryAdmission?.ceilingOverride?.nextPass;
}

/** restrict launch re-entry to the named request, even when another attempt holds identical terms */
export function matchesLocalLaunchReplay(request: LocalPrepareRequest, attempt: PendingAttempt): boolean {
  return request.launchReplay === undefined || request.launchReplay.codeRead.requestId === reviewAttemptLaunchRequestId(attempt);
}

/**
 * A completed replay may answer only the pass, target, and coverage this request names.
 *
 * @param attempt - Durable completed lane attempt.
 * @param input - Target, pass, and coverage selected by the current request.
 * @returns Whether the completed attempt may be replayed.
 */
export function completedReplayAttemptMatches(
  attempt: PendingAttempt,
  input: Pick<StablePendingReplayContext, "request" | "target" | "scopeMode" | "coverageAdmission">,
): boolean {
  const requestedPass = requestedReplayPass(input.request);
  if (!attempt.terminalProducer || attempt.local === undefined || !matchesLocalLaunchReplay(input.request, attempt)) return false;
  if (requestedPass !== undefined && attempt.logicalPass !== requestedPass) return false;
  if (input.request.deliveryAdmission === undefined && attempt.outcome === "settled-findings") return false;
  if (input.request.deliveryAdmission !== undefined
    && attempt.logicalPass !== input.request.deliveryAdmission.pass) return false;
  return canonicalize(localAttemptCoverageAdmission(attempt.local)) === canonicalize(input.coverageAdmission)
    && attempt.local.scopeMode === input.scopeMode
    && attempt.headSha === input.target.headSha
    && attempt.local.target.targetId === input.target.targetId;
}

/** The scope and coverage a request selects before its target or authority resolves. */
export function localRequestScope(request: LocalPrepareRequest): Pick<StablePendingReplayContext, "scopeMode" | "coverageAdmission"> {
  return { scopeMode: request.deliveryAdmission?.scopeSelection?.mode ?? request.policyJudgment?.scopeMode ?? "whole-target",
    coverageAdmission: request.deliveryAdmission === undefined
      ? request.coverageAdmission ?? LocalReviewCoverageAdmissionSchema.parse({ requestedCoverage: "complete" })
      : projectLocalReviewCoverageAdmission(request.deliveryAdmission) };
}

/** A request naming no coverage replays an attempt at the coverage that attempt was admitted with. */
export function replayAttemptCoverage(input: Pick<StablePendingReplayContext, "request" | "coverageAdmission">,
  attempt: PendingAttempt | undefined): LocalReviewCoverageAdmission {
  return input.request.coverageAdmission === undefined && input.request.deliveryAdmission === undefined
    && attempt?.local !== undefined ? localAttemptCoverageAdmission(attempt.local) : input.coverageAdmission;
}

/** select the newest recorded completion matching the requested head, scope and pass */
export function completedLocalReplayTarget(input: {
  request: LocalPrepareRequest;
  attempts: readonly PendingAttempt[];
  headSha: string;
  member: Awaited<ReturnType<LocalPrepareDependencies["resolveVehicle"]>>["member"];
}): ReviewTarget | undefined {
  const { request, attempts, headSha, member } = input;
  const { scopeMode, coverageAdmission } = localRequestScope(request);
  const completed = attempts.filter(attempt => {
    const target = attempt.local?.target;
    if (target === undefined || target.headSha !== headSha) return false;
    if (member === null ? target.kind !== "change-set"
      : target.kind !== "delivery-member" || member.base !== target.diffBaseSha) return false;
    return completedReplayAttemptMatches(attempt, { request, target, scopeMode,
      coverageAdmission: replayAttemptCoverage({ request, coverageAdmission }, attempt) });
  }).sort((left, right) => right.logicalPass - left.logicalPass);
  return completed[0]?.local?.target;
}

async function pendingAdmissionMatches(
  state: LocalReviewState,
  subject: Awaited<ReturnType<LocalPrepareDependencies["resolveVehicle"]>>,
  lineage: LaneSubjectLineage,
  request: LocalPrepareRequest,
  dependencies: LocalPrepareDependencies,
): Promise<boolean> {
  const sameDelivery = request.deliveryAdmission === undefined
    || canonicalize(projectDeliveryLocalReviewAdmissionIdentity(request.deliveryAdmission))
      === canonicalize(projectDeliveryLocalReviewAdmissionIdentity(state.deliveryAdmission));
  return canonicalize(state.vehicle) === canonicalize(subject.vehicle)
    && state.request.authorIdentity === subject.authorIdentity
    && laneSubjectOwnerMatches(state.lineage, lineage)
    && sameDelivery
    && await readAdmittedLocalLaneAttempt(dependencies.operationStore, state) !== null;
}

async function retireStalePendingAdmission(
  state: LocalReviewState,
  attempt: PendingAttempt,
  ownerVersion: number,
  dependencies: LocalPrepareDependencies,
  readMemberTarget?: () => Promise<ReviewTarget>,
): Promise<boolean> {
  const memberTarget = await readMemberTarget?.();
  const confirmation = await dependencies.confirmTarget(state.target);
  if (confirmation.state === "current" && (memberTarget === undefined || memberTarget.targetId === state.targetId
    || (await readMemberTarget?.())?.targetId === state.targetId)) return false;
  const receipts = (await dependencies.readReceipts(state.targetId)).receipts
    .filter((receipt) => receipt.requestId === state.requestId);
  if (receipts.length > 1) throw new LocalPrepareCommandError("local review operation has multiple terminal receipts");
  if (receipts.length === 1) return false;
  const source = await dependencies.sourceStore.readSource(state.sourceRef);
  if (source === null || source.sourceDigest !== state.sourceDigest || source.targetId !== state.targetId) {
    throw new LocalPrepareCommandError("local review source reference mismatch");
  }
  const memberHead = state.vehicle.kind === "delivery-member" ? state.target.headSha : undefined;
  const { authority } = await dependencies.resolveAuthority(
    state.request.evaluatorIdentity, memberHead, state.deliveryAdmission,
  );
  if (canonicalize(authority.vehicle) !== canonicalize(state.vehicle)
    || authority.authorIdentity !== state.request.authorIdentity
    || authority.evaluatorIdentity !== state.request.evaluatorIdentity
    || authority.attestationRuntimeKind !== state.attestationRuntimeKind
    || authority.attestationMechanism !== state.attestation.mechanism) {
    throw new LocalPrepareCommandError("local pending admission authority mismatch");
  }
  await recordLaneAttempt(dependencies.operationStore, {
    lane: "standard", repositoryId: state.repositoryId, changeRequestId: attempt.changeRequestId,
    headSha: state.target.headSha, lineage: state.lineage, attemptId: state.operationId,
    sourceId: state.laneSourceId, logicalPass: state.logicalPass, retryGeneration: state.retryGeneration,
    outcome: "stale-target", consumedPass: false, advancePendingAttempt: true, localOutcome: { state },
    local: attempt.local, expectedOwnerVersion: ownerVersion, now: dependencies.now(),
  });
  return true;
}

/** the still current target of a completed read this request names again, outside a delivery */
async function completedReplayTarget(request: LocalPrepareRequest, { headSha, subject, attempts }: {
  headSha: string; subject: Awaited<ReturnType<LocalPrepareDependencies["resolveVehicle"]>>; attempts: readonly PendingAttempt[];
}, dependencies: LocalPrepareDependencies) {
  if (subject.member !== null) return undefined;
  const target = completedLocalReplayTarget({ request, attempts, headSha, member: subject.member });
  if (target === undefined || (await dependencies.confirmTarget(target)).state !== "current") return undefined;
  const { authority } = await dependencies.resolveAuthority(request.evaluatorIdentity, request.memberHeadObjectId, request.deliveryAdmission);
  if (canonicalize(authority.vehicle) !== canonicalize(subject.vehicle)) {
    throw new LocalPrepareCommandError("local completed admission authority mismatch");
  }
  return target;
}

function startsFreshLaunch(request: LocalPrepareRequest): boolean {
  return request.launch !== undefined && request.launchId === undefined;
}

/** retire the one pending read a fresh launch would find holding its lane, and leave any that isn't stale for the launch to report */
async function retireBeforeFreshLaunch(pending: readonly PendingAttempt[], ownerVersion: number, entry: {
  subject: Awaited<ReturnType<LocalPrepareDependencies["resolveVehicle"]>>; lineage: LaneSubjectLineage; request: LocalPrepareRequest;
}, dependencies: LocalPrepareDependencies): Promise<null> {
  const [attempt] = pending;
  if (pending.length !== 1 || attempt?.local === undefined || entry.subject.member !== null) return null;
  const { state } = await dependencies.operationStore.readOperation(attempt.local.operationId);
  if (state?.kind !== "local-review" || !await pendingAdmissionMatches(state, entry.subject, entry.lineage, entry.request, dependencies)
    || await readLocalCancellation(dependencies.operationStore.nativeFacts?.decisions, state)) return null;
  await retireStalePendingAdmission(state, attempt, ownerVersion, dependencies);
  return null;
}

function replayRequestFromState(
  request: LocalPrepareRequest,
  state: LocalReviewState,
): LocalPrepareRequest {
  if (state.deliveryAdmission !== undefined) {
    return {
      ...request,
      evaluatorIdentity: state.request.evaluatorIdentity,
      memberHeadObjectId: state.target.headSha,
      deliveryAdmission: state.deliveryAdmission,
    };
  }
  return {
    ...request,
    evaluatorIdentity: state.request.evaluatorIdentity,
    policyJudgment: { ...request.policyJudgment, scopeMode: state.scopeMode },
    coverageAdmission: state.coverageAdmission,
  };
}

/**
 * replay a recorded local operation before deriving a fresh target. a fresh launch replays nothing, and only retires a
 * pending read whose target has moved on, which would otherwise hold the lane against it.
 *
 * @param request - Caller request, which may contain stale fresh-only selections.
 * @param dependencies - Live repository and operation readers.
 * @param replay - Existing idempotent replay under the same admission locks.
 * @returns The replay result, or null when no pending operation exists.
 */
export async function resolveStableLocalReplay<T>(
  request: LocalPrepareRequest,
  dependencies: LocalPrepareDependencies,
  defaultCleanupTtlMs: number,
  replay: (context: StablePendingReplayContext) => Promise<T | null>,
): Promise<T | null> {
  const repositoryId = await dependencies.resolveRepositoryId();
  const subject = await dependencies.resolveVehicle(
    request.memberHeadObjectId, request.deliveryAdmission,
  );
  const headSha = GitObjectIdSchema.parse(subject.member?.head ?? await dependencies.readCurrentHeadSha());
  const lineage = await dependencies.resolveLineage(
    subject.vehicle, headSha, request.deliveryAdmission, subject.member ?? undefined,
  );
  const lock = { lane: "standard" as const, repositoryId, headSha, lineage };
  return dependencies.withLaneOperationLock(lock, () => dependencies.withLocalReviewLock(async () => {
    request = await bindLocalLaunchReplay(request, dependencies.launches);
    const { state: owner, version: ownerVersion } = await readLaneProgressOwnerVersioned(dependencies.operationStore, lock);
    const pending = owner?.attempts.filter((attempt) => attempt.outcome === "pending"
      && attempt.local !== undefined && matchesLocalLaunchReplay(request, attempt)) ?? [];
    if (startsFreshLaunch(request)) return retireBeforeFreshLaunch(pending, ownerVersion, { subject, lineage, request }, dependencies);
    if (pending.length === 0) {
      const target = await completedReplayTarget(request, { headSha, subject, attempts: owner?.attempts ?? [] }, dependencies);
      return target === undefined ? null : replay({ request, repositoryId, target, lineage, ...localRequestScope(request),
        cleanupTtlMs: request.freshnessMs ?? defaultCleanupTtlMs });
    }
    if (pending.length !== 1) {
      throw new LocalPrepareCommandError("multiple pending local admissions claim the same review owner");
    }
    const attempt = pending[0];
    const binding = attempt?.local;
    if (attempt === undefined || binding === undefined) {
      throw new LocalPrepareCommandError("local pending admission is incomplete");
    }
    const state = (await dependencies.operationStore.readOperation(binding.operationId)).state;
    if (state?.kind !== "local-review"
      || !await pendingAdmissionMatches(state, subject, lineage, request, dependencies)) {
      throw new LocalPrepareCommandError("local pending admission does not match its live owner and operation");
    }
    assertLocalReviewClaimBinding(state);
    if (await readLocalCancellation(dependencies.operationStore.nativeFacts?.decisions, state)) {
      throw new LocalPrepareCommandError(finishLocalCancellation(state.operationId));
    }
    const member = subject.member;
    if (await retireStalePendingAdmission(state, attempt, ownerVersion, dependencies,
      member === null ? undefined : () => dependencies.deriveTarget(repositoryId, member))) return null;
    const result = await replay({
      request: replayRequestFromState(request, state),
      repositoryId,
      target: state.target,
      lineage: state.lineage,
      scopeMode: state.scopeMode,
      coverageAdmission: state.coverageAdmission,
      cleanupTtlMs: request.freshnessMs ?? state.cleanupTtlMs,
    });
    if (result === null) {
      throw new LocalPrepareCommandError("local pending admission could not be replayed from its durable operation");
    }
    return result;
  }));
}

/** Compare exact replay identity and grant constraints without treating transient decision references as identity. */
export function localReplayAdmissionMatches(state: LocalReviewState, attempt: PendingAttempt,
  binding: NonNullable<PendingAttempt["local"]>,
  input: Pick<StablePendingReplayContext, "request" | "target" | "scopeMode" | "lineage" | "coverageAdmission">): boolean {
  return state.operationId === attempt.attemptId && state.operationId === binding.operationId
    && state.requestId === binding.requestId && state.targetId === input.target.targetId
    && binding.target.targetId === input.target.targetId && canonicalize(state.target) === canonicalize(input.target)
    && state.scopeMode === binding.scopeMode && state.scopeMode === input.scopeMode
    && state.logicalPass === attempt.logicalPass && state.retryGeneration === attempt.retryGeneration
    && canonicalize(state.coverageAdmission) === canonicalize(input.coverageAdmission)
    && canonicalize(state.lineage) === canonicalize(input.lineage)
    && canonicalize(projectDeliveryLocalReviewAdmissionIdentity(state.deliveryAdmission))
      === canonicalize(projectDeliveryLocalReviewAdmissionIdentity(input.request.deliveryAdmission));
}
