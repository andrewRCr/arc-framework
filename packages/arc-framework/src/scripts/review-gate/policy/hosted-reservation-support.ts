/** Shared support for hosted-review reservation discharge. */
import { confirmReviewCorrectionLeg, type ReviewCorrectionLegInput } from "./review-next-pass.js";
import { deriveHostedReviewTarget } from "./hosted-review-target.js";

import type { ReviewNextPassContext } from "./review-next-pass-schema.js";

import {
  DeliveryReviewMemberVehicleSchema,
  sameDeliveryReviewMemberVehicle,
  type DeliveryReviewMemberVehicle,
} from "../../../lib/delivery/review-vehicle.js";
import { canonicalize } from "../../../lib/kernel/canonical/canonical-json.js";
import type { DeliveryHostChangeRequest, DeliveryHostPort } from "../../../lib/delivery/host.js";
import type { GitExec } from "../../../lib/git/index.js";
import type { CandidateManagedRecordV1 } from "../../../lib/work-unit/candidate-attestation.js";
import type {
  DeliveryDischargeTargetBinding,
  DeliveryDischargeTargetLookup,
} from "../core/delivery-member-lookup.js";
import {
  type LaneProgressProjection,
} from "../lane-progress.js";
import type { StandardReviewReservationV1 } from "./integration-boundary-locus.js";
import type { EarlierHostedAttemptApplicabilityRead } from "./earlier-review-applicability.js";
import type { ReviewResolveEnvelope, ReviewPolicyCommandRequest } from "./review-policy-driver.js";
import type { ReviewContributionApplicabilityResult } from
  "./review-contribution-applicability.js";
import type { HostedFindingsResponsePlan } from "../core/response-plan-schema.js";
import type { ReviewResult } from "../core/review-result.js";
import type { HostedAwaitEnvelope } from "../hosted/await.js";
import {
  hostedRequestHandleMatchesProgress,
  type HostedReviewCoverage,
  type HostedRequestEnvelope,
  type HostedAdmission,
  type HostedRequestHandle,
} from "../hosted/request.js";
import { laneSubjectOwnerMatches, type LaneSubjectLineage } from "../core/lane-admission.js";
import type { IncrementalReviewScope } from "../core/incremental-review-scope.js";
import {
  type IncrementalPredecessorApplicability,
} from "./incremental-coverage-basis.js";
import {
  type ReviewCoverageSelectionAction,
  type ReviewCoverageSelectionChoice,
} from "./review-coverage-selection.js";

export type ProjectedLaneAttempt = Extract<LaneProgressProjection, { status: "recorded" }>["attempts"][number];
export type EarlierApplicableAttempt = Extract<
  EarlierHostedAttemptApplicabilityRead,
  { status: "complete" }
>["attempts"][number];

/** Refuse inconsistent current and retained terminal evidence for the same logical pass. */
export function projectConflictingHostedTerminalPass(
  latest: ProjectedLaneAttempt | undefined, retained: readonly EarlierApplicableAttempt[],
): HostedReservationDischarge | null {
  return latest !== undefined && retained.some(attempt => attempt.logicalPass === latest.logicalPass
    && (attempt.attemptId !== latest.attemptId || attempt.outcome !== latest.outcome))
    ? { discharged: false, detail: "The latest logical pass contains conflicting current and retained terminal review evidence.",
      nextSource: null } : null;
}

function isCompleteCleanCoverage(attempt: EarlierApplicableAttempt): boolean {
  return attempt.outcome === "clean"
    && attempt.effectiveCoverage === "complete"
    && attempt.producerTarget !== undefined
    && (attempt.scopeMode === "whole-target" || attempt.chunkSeriesComplete === true);
}

function isCoverageDecision(attempt: EarlierApplicableAttempt): boolean {
  return attempt.outcome !== "findings" && attempt.outcome !== "pending"
    && (attempt.applicability === "request-review"
      || (attempt.applicability === "stop" && attempt.authorityState === "decision-required"));
}

function isSafeUnavailableAttempt(attempt: EarlierApplicableAttempt): boolean {
  return attempt.outcome === "rate-limited" || attempt.outcome === "transient-unavailable";
}

function precedesWithinPass(previous: EarlierApplicableAttempt, later: EarlierApplicableAttempt): boolean {
  return previous.operationId === later.operationId
    ? previous.attemptIndex !== undefined && later.attemptIndex !== undefined
      && previous.attemptIndex < later.attemptIndex
    : Date.parse(previous.updatedAt) < Date.parse(later.updatedAt);
}

/**
 * Keep findings and blocked evidence while a later complete clean pass replaces older coverage decisions.
 *
 * @param attempts - Complete earlier attempts for one exact Candidate, source, and review vehicle.
 * @param resolveTerminalPolicy - Evidence-bound convergence policy for the immutable review producer.
 * @returns Coverage attempts to consider without changing the retained audit or response history.
 */
export async function selectRetainedCoverageAttempts(
  attempts: readonly EarlierApplicableAttempt[],
  resolveTerminalPolicy: (attempt: EarlierApplicableAttempt) => Promise<ReviewResolveEnvelope>,
): Promise<readonly EarlierApplicableAttempt[]> {
  const latestPass = Math.max(0, ...attempts.map((attempt) => attempt.logicalPass));
  const latest = attempts.filter((attempt) => attempt.logicalPass === latestPass);
  const terminal = latest.filter((attempt) => !isSafeUnavailableAttempt(attempt));
  const coverage = terminal.length === 1 ? terminal[0] : undefined;
  if (coverage === undefined || !isCompleteCleanCoverage(coverage)
    || !(coverage.applicability === "retain-prior-attempt" || isCoverageDecision(coverage))) return attempts;
  if (latest.some((attempt) => attempt !== coverage && !precedesWithinPass(attempt, coverage))) return attempts;
  const superseded = (attempt: EarlierApplicableAttempt): boolean => isCoverageDecision(attempt)
    && (attempt.logicalPass < latestPass
      || (attempt.logicalPass === latestPass && isSafeUnavailableAttempt(attempt)
        && precedesWithinPass(attempt, coverage)));
  if (!attempts.some(superseded)) return attempts;
  if ((await resolveTerminalPolicy(coverage)).state !== "pass-complete") return attempts;
  return attempts.filter((attempt) => !superseded(attempt));
}

/** Require the retained producer to cover the same standard-review policy as this reservation. */
export function predecessorMatchesHostedReservationPolicy(
  predecessor: ReviewResult,
  reservation: StandardReviewReservationV1,
): boolean {
  const predecessorPolicy = {
    obligation: predecessor.requirement.obligation,
    reasons: [...predecessor.requirement.reasons].sort(),
    rubricVersion: predecessor.requirement.rubricVersion, rubricDigest: predecessor.requirement.rubricDigest,
    retrigger: predecessor.requirement.retrigger, count: predecessor.requirement.count,
  };
  return canonicalize(predecessorPolicy) === canonicalize({
    ...reservation.obligation, reasons: [...reservation.obligation.reasons].sort(),
  });
}

/** Minimal immutable producer identity eligible to seed one exact correction scope. */
export interface IncrementalCorrectionScopeCandidate {
  readonly attemptId: string;
  readonly logicalPass: number;
  readonly sourceId: string;
  readonly outcome: string;
  readonly producerTarget?: ReviewResult["target"];
}

/** Resolve one immutable predecessor against the current Candidate applicability projection. */
export function incrementalApplicabilityFromEarlierRead(input: {
  readonly producerId: string;
  readonly producerTarget: NonNullable<EarlierApplicableAttempt["producerTarget"]>;
  readonly currentTarget: ReviewResult["target"];
  readonly earlier: EarlierHostedAttemptApplicabilityRead;
}): IncrementalPredecessorApplicability {
  if (input.earlier.status !== "complete") return "unavailable";
  const exact = input.earlier.attempts.filter((attempt) => (
    attempt.attemptId === input.producerId
    && attempt.producerTarget !== undefined
    && canonicalize(attempt.producerTarget) === canonicalize(input.producerTarget)
  ));
  if (exact.length !== 1) return "unavailable";
  const retained = exact[0];
  if (retained?.retentionBasis === "verified-fix-response"
    && (input.producerTarget.baseRef !== input.currentTarget.baseRef
      || input.producerTarget.diffBaseSha !== input.currentTarget.diffBaseSha
      || input.producerTarget.diffBaseTree !== input.currentTarget.diffBaseTree)) return "review-required";
  const applicability = retained?.applicability;
  return applicability === "retain-prior-attempt"
    ? "applicable"
    : applicability === "request-review"
      ? "review-required"
      : "unavailable";
}

/** Confirm one predecessor against the current target's fresh applicability projection. */
export async function confirmIncrementalPredecessorApplicability(input: {
  readonly predecessor: ReviewResult;
  readonly current: ReviewResult;
  readonly readEarlierAttemptApplicability?: (
    sourceId: string,
  ) => Promise<EarlierHostedAttemptApplicabilityRead>;
} & Pick<ReviewCorrectionLegInput, "dispositionStore" | "readResponsePerformance" | "candidateProof" | "rangeProof">): Promise<IncrementalPredecessorApplicability> {
  const { predecessor, current } = input;
  const scope = current.admission.correctionScope;
  if (scope === undefined
    || scope.headSha !== current.target.headSha) return "unavailable";
  if (!laneSubjectOwnerMatches(predecessor.admission.lineage, current.admission.lineage)) {
    return "unavailable";
  }
  if (predecessor.repositoryId !== current.repositoryId) return "unavailable";
  const confirmGrounds = async () => {
    if (canonicalize(predecessor.target) === canonicalize(current.target)) return "applicable";
    const sourceId = predecessor.kind === "hosted" ? predecessor.sourceIdentity : "delegated-agent";
    if (input.readEarlierAttemptApplicability === undefined) return "unavailable";
    return incrementalApplicabilityFromEarlierRead({
      producerId: predecessor.producerId,
      producerTarget: predecessor.target,
      currentTarget: current.target,
      earlier: await input.readEarlierAttemptApplicability(sourceId),
    });
  };
  return confirmReviewCorrectionLeg({ ...input, currentTarget: current.target,
    currentLineage: current.admission.lineage, currentResult: current, confirmGrounds });
}

/** Retain a current-head correction predecessor only for its exact live review target and owner. */
export function exactCurrentCorrectionPredecessorMatches(input: {
  readonly predecessor: ReviewResult;
  readonly currentTarget: ReviewResult["target"];
  readonly currentRepositoryId: string;
  readonly currentLineage?: LaneSubjectLineage;
}): boolean {
  return input.currentLineage !== undefined
    && input.predecessor.repositoryId === input.currentRepositoryId
    && laneSubjectOwnerMatches(input.predecessor.admission.lineage, input.currentLineage)
    && canonicalize(input.predecessor.target) === canonicalize(input.currentTarget);
}

/** Re-derive the current immutable target before offering the same-head correction scope. */
export async function confirmExactCurrentCorrectionPredecessor(input: {
  readonly predecessor: ReviewResult;
  readonly currentHeadSha: string;
  readonly approvedHeadSha: string;
  readonly baseRevision: string;
  readonly currentRepositoryId: string;
  readonly currentLineage?: LaneSubjectLineage;
  readonly vehicle?: DeliveryReviewMemberVehicle;
  readonly exec: GitExec;
  readonly cwd: string;
}): Promise<boolean> {
  if (input.currentHeadSha !== input.approvedHeadSha
    || input.predecessor.target.headSha !== input.currentHeadSha) return false;
  try {
    const currentTarget = await deriveHostedReviewTarget({ ...input, approvedHeadSha: input.currentHeadSha });
    return exactCurrentCorrectionPredecessorMatches({
      predecessor: input.predecessor,
      currentTarget,
      currentRepositoryId: input.currentRepositoryId,
      currentLineage: input.currentLineage,
    });
  } catch {
    return false;
  }
}

export function isCompleteStandardVerdict(attempt: ProjectedLaneAttempt): boolean {
  return attempt.local?.effectiveCoverage === "complete" || attempt.hosted?.effectiveCoverage === "complete";
}

/** A complete exact-member clean attempt whose source was explicitly selected by the Owner. */
export function selectedOwnerCleanAttempt<T extends {
  readonly sourceId: string;
  readonly outcome: string;
  readonly hosted?: { readonly admission: HostedAdmission; readonly handle?: HostedRequestHandle };
}>(
  attempts: readonly T[],
  reservation: StandardReviewReservationV1,
): T | undefined {
  return attempts.find((attempt) => {
    const hosted = attempt.hosted;
    const handle = hosted?.handle;
    return attempt.outcome === "clean"
      && hosted !== undefined
      && handle?.invocation?.mode === "force"
      && handle.invocation.sourceId === attempt.sourceId
      && reservation.sources.includes(attempt.sourceId)
      && handle.effectiveCoverage === "complete"
      && hostedRequestHandleMatchesProgress(handle, { admission: hosted.admission });
  });
}

/**
 * Recover source authority from the latest retained complete clean request, without deciding applicability.
 *
 * @param attempts - All retained sources, including unresolved and pending attempts.
 * @param currentAttempts - Current-target evidence that may supersede the retained selection.
 * @param reservation - The unchanged review obligation and configured source order.
 * @returns The admitted selected attempt, leaving coverage and terminal policy to the discharge consumer.
 */
export function retainedOwnerCleanAttempt(
  attempts: readonly EarlierApplicableAttempt[],
  currentAttempts: readonly ProjectedLaneAttempt[],
  reservation: StandardReviewReservationV1,
): EarlierApplicableAttempt | undefined {
  const latestPass = Math.max(0, ...attempts.map(({ logicalPass }) => logicalPass),
    ...currentAttempts.map(({ logicalPass }) => logicalPass));
  const latest = attempts.filter((attempt) => attempt.logicalPass === latestPass
    && (attempt.outcome === "clean" || attempt.outcome === "settled-findings"));
  if (latest.length !== 1 || currentAttempts.some(({ logicalPass }) => logicalPass >= latestPass)) return undefined;
  const selected = selectedOwnerCleanAttempt(latest, reservation);
  return selected !== undefined && isCompleteCleanCoverage(selected) ? selected : undefined;
}

function isTerminal({ outcome }: { readonly outcome: string }): boolean {
  return outcome === "clean" || outcome === "settled-findings";
}

/** list the settled reviews whose applicability can't be established, then the converged local review itself */
export function attemptsStandingBesideLocal(
  attempts: readonly EarlierApplicableAttempt[],
  local: EarlierApplicableAttempt,
): readonly EarlierApplicableAttempt[] {
  return [...attempts.filter((attempt) => isTerminal(attempt) && attempt !== local
    && attempt.applicability === "stop" && attempt.authorityState !== "decision-required"), local];
}

/**
 * find the settled local review a later head may still rely on, whichever source the plan names first
 *
 * @param attempts - all retained sources' attempts, each with its applicability to the current head
 * @param currentAttempts - current-target evidence, whose own terminal at that pass or later comes first
 * @returns the latest terminal attempt when it ran locally and either still applies or awaits that decision
 */
export function retainedLocalTerminalAttempt(
  attempts: readonly EarlierApplicableAttempt[],
  currentAttempts: readonly ProjectedLaneAttempt[],
): EarlierApplicableAttempt | undefined {
  const terminals = attempts.filter(isTerminal);
  const latestPass = Math.max(0, ...terminals.map(({ logicalPass }) => logicalPass));
  const latest = terminals.filter(({ logicalPass }) => logicalPass === latestPass);
  const [local] = latest;
  if (local === undefined || latest.length > 1 || local.sourceId !== "delegated-agent"
    || currentAttempts.some((attempt) => isTerminal(attempt) && attempt.logicalPass >= latestPass)) return undefined;
  return local.applicability === "retain-prior-attempt"
    || (local.applicability === "stop" && local.authorityState === "decision-required") ? local : undefined;
}

/**
 * Preserve a pending request across source selection and head movement.
 *
 * @param attempts - Unfiltered current or earlier evidence for the complete reservation.
 * @param reservation - Sources whose pending requests remain binding.
 * @param position - The request's position relative to the current target.
 * @returns The exact await continuation, an ambiguous-progress stop, or no pending request.
 */
export function pendingHostedReservationReview(
  attempts: readonly {
    readonly sourceId: string;
    readonly outcome: string;
    readonly hosted?: { readonly admission: HostedAdmission; readonly handle?: HostedRequestHandle };
  }[],
  reservation: StandardReviewReservationV1,
  position: "current" | "retained",
  bindOperationRef?: (operationId: string) => string,
): HostedReservationDischarge | null {
  const pending = attempts.filter((attempt) => attempt.outcome === "pending"
    && reservation.sources.includes(attempt.sourceId));
  if (pending.length === 0) return null;
  const attempt = pending.length === 1 ? pending[0] : undefined;
  const hosted = attempt?.hosted;
  const handle = hosted?.handle;
  if (attempt === undefined || hosted === undefined || handle === undefined
    || !hostedRequestHandleMatchesProgress(handle, hosted)) return {
    discharged: false,
    detail: `The ${position === "current" ? "reserved hosted" : "retained reserved"} sources have pending request `
      + "progress without one exact durable handle.",
    nextSource: null,
  };
  return {
    discharged: false,
    detail: `Hosted source \`${attempt.sourceId}\` has one ${position === "retained" ? "retained " : ""}`
      + "pending request awaiting a verdict.",
    nextSource: null,
    awaitAction: { schemaVersion: 1, handle,
      ...(bindOperationRef === undefined ? {} : { operationRef: bindOperationRef(handle.admission.admissionId) }) },
  };
}

export function projectSelectedOwnerDischarge(
  selected: ProjectedLaneAttempt,
  retainedFindings: HostedReservationDischarge | null,
): HostedReservationDischarge {
  return retainedFindings ?? {
    discharged: true,
    detail: `Hosted source \`${selected.sourceId}\` by explicit Owner selection.`,
    nextSource: null,
  };
}

export function terminalPolicyOutcome(outcome: string): "clean" | "settled-findings" {
  if (outcome === "clean" || outcome === "settled-findings") return outcome;
  throw new Error("Terminal discharge evidence has no policy-bearing outcome.");
}

export function currentCorrectionScopeCandidate(
  attempt: ProjectedLaneAttempt,
): IncrementalCorrectionScopeCandidate | null {
  const producerTarget = attempt.local?.target ?? attempt.hosted?.reviewTarget;
  if (producerTarget === undefined
    || (attempt.outcome !== "clean" && attempt.outcome !== "settled-findings")) return null;
  return {
    attemptId: attempt.attemptId,
    logicalPass: attempt.logicalPass,
    sourceId: attempt.sourceId,
    outcome: attempt.outcome,
    producerTarget,
  };
}

type ReservationAttemptTarget = {
    repository: string;
    pullRequest: number;
    headSha: string;
    baseRevision?: string;
    vehicle?: DeliveryReviewMemberVehicle;
};

function currentBaseMatches(
  producerBase: string,
  stateHead: string,
  target: ReservationAttemptTarget,
): boolean {
  return stateHead !== target.headSha || target.baseRevision === undefined
    || producerBase === target.baseRevision;
}

function hostedAttemptMatchesTarget(
  hosted: NonNullable<ProjectedLaneAttempt["hosted"]>,
  stateHead: string,
  target: ReservationAttemptTarget,
): boolean {
  return hosted.target.repository.toLowerCase() === target.repository.toLowerCase()
    && hosted.target.pullRequest === target.pullRequest
    && hosted.target.headSha === stateHead
    && currentBaseMatches(hosted.reviewTarget.diffBaseSha, stateHead, target)
    && sameDeliveryReviewMemberVehicle(target.vehicle, hosted.vehicle);
}

function localAttemptMatchesTarget(
  attempt: ProjectedLaneAttempt,
  stateHead: string,
  target: ReservationAttemptTarget,
): boolean {
  const local = attempt.local;
  if (local === undefined || local.target.headSha !== stateHead) return false;
  if (!currentBaseMatches(local.target.diffBaseSha, stateHead, target)) return false;
  if (target.vehicle === undefined) return local.vehicle.kind === "work-unit";
  const admission = local.deliveryAdmission;
  return admission !== undefined
    && local.vehicle.kind === "delivery-member"
    && local.target.kind === "delivery-member"
    && sameDeliveryReviewMemberVehicle(target.vehicle, admission.vehicle)
    && admission.target.repository.toLowerCase() === target.repository.toLowerCase()
    && admission.target.pullRequest === target.pullRequest
    && admission.target.headSha === stateHead;
}

export function attemptMatchesTarget(
  attempt: ProjectedLaneAttempt,
  stateHead: string,
  target: ReservationAttemptTarget,
): boolean {
  return attempt.hosted === undefined
    ? localAttemptMatchesTarget(attempt, stateHead, target)
    : hostedAttemptMatchesTarget(attempt.hosted, stateHead, target);
}

/** Safe source progress retained for the next request's standard-review driver admission. */
export interface HostedReservationRequestAttempt {
  readonly sourceId: string;
  readonly outcome: "rate-limited" | "transient-unavailable";
}

export interface PendingFindingRoute {
  readonly sourceId: string;
  readonly responsePlan?: HostedFindingsResponsePlan;
  readonly localResumeAction?: { readonly schemaVersion: 1; readonly operationId: string; readonly operationRef?: string };
}

export function projectPendingFindings(
  attempts: readonly PendingFindingRoute[],
  timing: "current" | "retained",
): HostedReservationDischarge | null {
  if (attempts.length === 0) return null;
  const exact = attempts.length === 1 ? attempts[0] : undefined;
  if (exact?.responsePlan !== undefined && exact.localResumeAction === undefined) {
    return {
      discharged: false,
      detail: `Hosted source \`${exact.sourceId}\` has ${timing} findings awaiting disposition.`,
      nextSource: null,
      responsePlan: exact.responsePlan,
    };
  }
  if (exact?.localResumeAction !== undefined && exact.responsePlan === undefined) {
    return {
      discharged: false,
      detail: `Standard source \`${exact.sourceId}\` has ${timing === "retained" ? "retained " : ""}`
        + "local findings awaiting disposition.",
      nextSource: null,
      localResumeAction: exact.localResumeAction,
    };
  }
  return {
    discharged: false,
    detail: `The reserved standard-review sources have ${timing} findings without one exact response route.`,
    nextSource: null,
  };
}

export function retainedSafeUnavailableAttempt(
  sourceId: string,
  attempts: readonly { readonly outcome: string }[],
): HostedReservationRequestAttempt | null {
  if (attempts.length === 0 || attempts.some(({ outcome }) => (
    outcome !== "rate-limited" && outcome !== "transient-unavailable"
  ))) return null;
  const outcome = attempts.at(-1)?.outcome;
  return outcome === "rate-limited" || outcome === "transient-unavailable"
    ? { sourceId, outcome }
    : null;
}

/** Whether the reserved hosted review has produced a verdict, with the evidence for that reading. */
export interface HostedReservationDischarge {
  terminalPolicyState?: ReviewResolveEnvelope["state"];
  nextPassContext?: ReviewNextPassContext;
  discharged: boolean;
  detail: string;
  nextSource: string | null;
  applicability?: ReviewContributionApplicabilityResult;
  equivalentApplicabilities?: readonly ReviewContributionApplicabilityResult[];
  applicabilityAuthority?: "decision-required" | "blocked";
  responsePlan?: HostedFindingsResponsePlan;
  awaitAction?: HostedAwaitEnvelope;
  localResumeAction?: { readonly schemaVersion: 1; readonly operationId: string; readonly operationRef?: string };
  requestAttempts?: readonly HostedReservationRequestAttempt[];
  /** Verified terminal producer whose stored extra-pass judgment opened the next request. */
  terminalAttempt?: ReviewPolicyCommandRequest["attempts"][number];
  /** Existing admitted source choice carried into a native request continuation. */
  invocation?: HostedRequestEnvelope["invocation"];
  completedPasses?: number;
  requestCoverage?: HostedReviewCoverage;
  correctionScope?: IncrementalReviewScope;
  coverageSelectionAction?: ReviewCoverageSelectionAction;
}

/** Exact inputs shared by discharge projection and evidence-bound applicability re-entry. */
export interface HostedReservationDischargeReaderArgs {
  workUnitId?: string;
  reservation: StandardReviewReservationV1 | null;
  baseRevision: string;
  approvedHead: string;
  changeRequest: { repository: string; pullRequest: number } | null;
  vehicle?: DeliveryReviewMemberVehicle;
  candidate?: CandidateManagedRecordV1;
  invocation?: HostedRequestEnvelope["invocation"];
}

/** Discharge projection plus its fresh predecessor-applicability boundary. */
export interface HostedReservationDischargeReader {
  confirmCurrentIncrementalApplicability(
    args: HostedReservationDischargeReaderArgs,
    predecessor: ReviewResult,
  ): Promise<IncrementalPredecessorApplicability>;
  (args: HostedReservationDischargeReaderArgs): Promise<HostedReservationDischarge>;
  confirmIncrementalApplicability(
    args: HostedReservationDischargeReaderArgs,
    predecessor: ReviewResult,
    current: ReviewResult,
  ): Promise<IncrementalPredecessorApplicability>;
}

export function coverageSelectionChoices(
  sourceIds: readonly string[],
  correctionScope?: IncrementalReviewScope,
): ReviewCoverageSelectionChoice[] {
  return sourceIds.flatMap((sourceId) => {
    const complete: ReviewCoverageSelectionChoice = { sourceId, coverage: "complete" };
    if (sourceId === "delegated-agent") {
      return correctionScope === undefined
        ? [complete]
        : [{ sourceId, coverage: "incremental" }, complete];
    }
    return [complete];
  });
}

export function oneRequestedCoverage(
  values: readonly (HostedReviewCoverage | undefined)[],
): HostedReviewCoverage | null | "conflict" {
  const coverages = new Set(values.filter(
    (value): value is HostedReviewCoverage => value !== undefined,
  ));
  if (coverages.size > 1) return "conflict";
  return coverages.values().next().value ?? null;
}

export function requestedCoverageOf(
  attempts: readonly ProjectedLaneAttempt[],
): HostedReviewCoverage | null | "conflict" {
  return oneRequestedCoverage(attempts.map((attempt) => (
    attempt.local?.requestedCoverage ?? attempt.hosted?.requestedCoverage
  )));
}

export function applicabilityEquivalenceKey(
  projection: ReviewContributionApplicabilityResult,
): string | null {
  if (projection.state !== "decision-required") return null;
  const selector = projection.selector;
  const currentVehicle = selector.currentVehicle;
  return canonicalize({
    member: currentVehicle === undefined
      ? { repository: selector.repository, pullRequest: selector.pullRequest }
      : {
          planId: currentVehicle.planId,
          deliverableId: currentVehicle.deliverableId,
          workUnitId: currentVehicle.workUnitId,
        },
    sourceId: selector.sourceId,
    currentHead: selector.currentHead,
    residual: {
      verdict: projection.verdict,
      paths: projection.paths,
      before: {
        predecessorTree: projection.projection.before.predecessor.tree,
        memberTree: projection.projection.before.member.tree,
      },
      after: {
        predecessorTree: projection.projection.after.predecessor.tree,
        memberTree: projection.projection.after.member.tree,
      },
    },
  });
}

/** Decide the work-unit obligation from its ordered member discharges. */
export function allHostedReservationTargetsDischarged(
  discharges: readonly { readonly discharged: boolean }[],
): boolean {
  return discharges.every(({ discharged }) => discharged);
}

/** One exact hosted target and its contribution span base. */
export interface HostedReservationTarget {
  readonly repository: string;
  readonly pullRequest: number;
  readonly headSha: string;
  readonly baseRevision: string;
  readonly position?: number;
  readonly memberCount?: number;
  readonly chunkKey?: string;
  readonly title?: string;
  readonly vehicle?: DeliveryReviewMemberVehicle;
}

/** Contained target derivation for singleton and delivery review obligations. */
export type HostedReservationTargetResolution =
  | {
    readonly status: "resolved";
    readonly kind: "singleton" | "delivery";
    readonly targets: readonly HostedReservationTarget[];
  }
  | { readonly status: "unavailable"; readonly targets: readonly [] };

interface ResolveTargetsInput {
  readonly workUnitId: string;
  readonly reservation: StandardReviewReservationV1 | null;
  readonly singleton: HostedReservationTarget;
  readonly delivery: DeliveryDischargeTargetLookup;
  readonly host: Pick<DeliveryHostPort, "readRequest">;
  readonly terminalAdvance?: { readonly stateHead: string; readonly currentHead: string };
  readonly preparedTerminal?: { readonly deliverableId: string; readonly stateHead: string };
}

interface ObservedHostedTarget {
  readonly binding: DeliveryDischargeTargetBinding;
  readonly index: number;
  readonly pullRequest: number;
  readonly request: DeliveryHostChangeRequest;
  readonly targetHead: string;
}

function observedRequestIdentityMatches(
  input: ResolveTargetsInput,
  binding: DeliveryDischargeTargetBinding,
  request: DeliveryHostChangeRequest,
): boolean {
  const expectedHeadRef = binding.ref?.replace(/^refs\/heads\//u, "") ?? null;
  return request.binding.providerId === binding.providerId
    && request.binding.changeRequestId === binding.changeRequestId
    && request.repository.toLowerCase() === input.singleton.repository.toLowerCase()
    && request.headRepository.toLowerCase() === input.singleton.repository.toLowerCase()
    && request.state !== "closed"
    && (expectedHeadRef === null || request.headRef === expectedHeadRef);
}

function observedRequestHeadMatches(
  input: ResolveTargetsInput,
  binding: DeliveryDischargeTargetBinding,
  request: DeliveryHostChangeRequest,
  index: number,
  lastIndex: number,
): { readonly matches: boolean; readonly preparedTerminal: boolean } {
  const terminal = binding.position === binding.memberCount && index === lastIndex;
  const advanced = input.terminalAdvance !== undefined && terminal
    && binding.head === input.terminalAdvance.stateHead
    && request.headSha === input.terminalAdvance.currentHead;
  const prepared = input.preparedTerminal !== undefined && terminal
    && binding.deliverableId === input.preparedTerminal.deliverableId
    && binding.head === input.preparedTerminal.stateHead
    && request.state === "open";
  return {
    matches: request.state !== "open" || request.headSha === binding.head || advanced || prepared,
    preparedTerminal: prepared,
  };
}

async function observeHostedMember(
  input: ResolveTargetsInput,
  binding: DeliveryDischargeTargetBinding,
  index: number,
  lastIndex: number,
  marker: StandardReviewReservationV1["target"] | undefined,
  requestIds: Set<string>,
): Promise<ObservedHostedTarget | null> {
  if (marker?.kind === "delivery"
    && (binding.planId !== marker.planId || binding.workUnitId !== marker.workUnitId)) return null;
  if (!/^[1-9][0-9]*$/u.test(binding.changeRequestId)) return null;
  const pullRequest = Number(binding.changeRequestId);
  if (!Number.isSafeInteger(pullRequest)) return null;
  const requestKey = `${binding.providerId}:${binding.changeRequestId}`;
  if (requestIds.has(requestKey)) return null;
  requestIds.add(requestKey);
  const observed = await input.host.readRequest(input.singleton.repository, {
    providerId: binding.providerId,
    changeRequestId: binding.changeRequestId,
  });
  if (observed.status !== "observed") return null;
  const { request } = observed;
  if (!observedRequestIdentityMatches(input, binding, request)) return null;
  const head = observedRequestHeadMatches(input, binding, request, index, lastIndex);
  if (!head.matches) return null;
  return {
    binding,
    index,
    pullRequest,
    request,
    targetHead: head.preparedTerminal ? binding.head : request.headSha,
  };
}

async function observeHostedMembers(
  input: ResolveTargetsInput,
  bindings: readonly DeliveryDischargeTargetBinding[],
  marker: StandardReviewReservationV1["target"] | undefined,
): Promise<ObservedHostedTarget[] | null> {
  const observedTargets: ObservedHostedTarget[] = [];
  const requestIds = new Set<string>();
  for (const [index, binding] of bindings.entries()) {
    const observed = await observeHostedMember(
      input, binding, index, bindings.length - 1, marker, requestIds,
    );
    if (observed === null) return null;
    observedTargets.push(observed);
  }
  return observedTargets;
}

function composeHostedMemberTargets(
  input: ResolveTargetsInput,
  bindings: readonly DeliveryDischargeTargetBinding[],
  observedTargets: readonly ObservedHostedTarget[],
): HostedReservationTarget[] {
  const retainedAuthoredMergedChain = observedTargets
    .filter(({ request }) => request.state === "merged")
    .every(({ binding, index, request }) => {
      const priorBinding = bindings[index - 1];
      return request.headSha === binding.head
        && (priorBinding === undefined || binding.base === priorBinding.head);
    });
  const targets: HostedReservationTarget[] = [];
  let landedBaseRevision = input.singleton.baseRevision;
  for (const { binding, pullRequest, request, targetHead } of observedTargets) {
    const retainsAuthoredCoordinates = request.state === "merged" && retainedAuthoredMergedChain;
    targets.push({
      repository: input.singleton.repository,
      pullRequest,
      headSha: targetHead,
      baseRevision: request.state === "open" || retainsAuthoredCoordinates
        ? binding.base
        : landedBaseRevision,
      position: binding.position,
      memberCount: binding.memberCount,
      chunkKey: binding.chunkKey,
      title: binding.title,
      vehicle: DeliveryReviewMemberVehicleSchema.parse({
        kind: "delivery-member",
        planId: binding.planId,
        deliverableId: binding.deliverableId,
        workUnitId: binding.workUnitId,
        head: targetHead,
      }),
    });
    landedBaseRevision = targetHead;
  }
  return targets;
}

/** Derive the current hosted-review targets without persisting a target list. */
export async function resolveHostedReservationTargets(input: ResolveTargetsInput): Promise<HostedReservationTargetResolution> {
  try {
    const marker = input.reservation?.target;
    if (marker !== undefined
      && marker.repository.toLowerCase() !== input.singleton.repository.toLowerCase()) {
      return { status: "unavailable", targets: [] };
    }
    if (marker?.kind === "pinned-head") {
      return { status: "resolved", kind: "singleton", targets: [input.singleton] };
    }
    if (marker?.kind === "delivery" && marker.workUnitId !== input.workUnitId) {
      return { status: "unavailable", targets: [] };
    }
    const resolved = await input.delivery.resolveDischargeTargets(input.workUnitId);
    if (resolved.status === "unbound" && marker === undefined) {
      return { status: "resolved", kind: "singleton", targets: [input.singleton] };
    }
    if (resolved.status !== "resolved" || resolved.targets.length === 0) {
      return { status: "unavailable", targets: [] };
    }
    const observed = await observeHostedMembers(input, resolved.targets, marker);
    if (observed === null) return { status: "unavailable", targets: [] };
    return {
      status: "resolved",
      kind: "delivery",
      targets: composeHostedMemberTargets(input, resolved.targets, observed),
    };
  } catch {
    return { status: "unavailable", targets: [] };
  }
}
