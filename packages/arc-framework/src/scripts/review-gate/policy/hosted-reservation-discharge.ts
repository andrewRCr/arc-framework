/** Discharge evidence for a hosted-review reservation carried across publication. */
import { latestCompletedLaneAttempt } from "./review-next-pass.js";
import { readAcceptedStopComparison, readAttestedLocalFailure } from "../runtime/accepted-stop-policy.js";
import type { NativeReviewFactPorts } from "../core/ports.js";
import { createHostedTerminalDischargeProjection } from "./hosted-terminal-discharge.js";
import { resolveHostedTerminalPolicy, type HostedTerminalProducer } from "../runtime/hosted-terminal-policy.js";
import { bindNativeReviewOperationReference } from "../core/review-operation-reference.js";
import { createReviewCompositionContext } from "../runtime/composition-context.js";
import type { ReviewInvocationInput } from "../runtime/invocation.js";
import { composeHostedCorrectionProof, confirmHostedCurrentCorrection } from "./hosted-correction-proof.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { createHostedApplicabilityContext } from "./hosted-applicability-context.js";
import { compareSingletonReviewProducer } from "../runtime/standing-review-comparison.js";
import { deriveHostedReviewTarget } from "./hosted-review-target.js";
import { deriveHostedNextPassContext } from "./hosted-next-pass-context.js";
import { groundHostedCoverageOffer } from "./hosted-next-pass-facts.js";
import { readReviewClosure } from "../runtime/review-closure.js";
import { readLaunchedPolicyOwner } from "../runtime/hosted-launch-admission.js";

import type { DeliveryReviewMemberVehicle } from "../../../lib/delivery/review-vehicle.js";
import { canonicalize } from "../../../lib/kernel/canonical/canonical-json.js";
import type { DeliveryHostPort } from "../../../lib/delivery/host.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import type { RawGitExec } from "../../../lib/git/exec.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import type { DeliveryDischargeTargetLookup } from "../core/delivery-member-lookup.js";
import { resolveRepositoryIdentity } from "../hosts/local/git-common-state.js";
import { createRepositoryReviewResultReader } from
  "../hosts/local/review-result-reader-composition.js";
import {
  laneProgressOperationId,
  readLaneResponsePerformance,
  readLaneProgressAcrossLineage,
  type LaneProgressProjection,
} from "../lane-progress.js";
import { NO_HOSTED_REVIEW_RESERVATION_DETAIL, type StandardReviewReservationV1 } from "./integration-boundary-locus.js";
import type { EarlierHostedAttemptApplicabilityRead } from "./earlier-review-applicability.js";
import type { ReviewResult } from "../core/review-result.js";
import { projectHostedFinding } from "../hosted/await.js";
import type { HostedRequestEnvelope, HostedReviewCoverage } from "../hosted/request.js";
import { configuredSourceSuffix } from "./hosted-reservation-admission.js";
import { bindReviewSourceReference } from "../core/review-source-reference.js";
import {
  candidateExpectsEarlierReviewAttempt,
} from "./earlier-review-applicability.js";
import type { ReviewResolveEnvelope } from "./review-policy-driver.js";
import {
  readIncrementalPredecessorResponseEvidence,
} from "./review-policy-evidence.js";
import type { IncrementalReviewScope } from "../core/incremental-review-scope.js";
import {
  resolveIncrementalCorrectionScope as resolveVerifiedIncrementalCorrectionScope,
  type IncrementalPredecessorApplicability,
} from "./incremental-coverage-basis.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import { readStandardPassCounts } from "../runtime/lane-pass-counts.js";
import { projectHostedConvergedComplete, projectHostedCorrectionCoverageSelection, projectHostedCorrectionDefault, projectHostedDeltaCheck, projectHostedLaterRead } from "./hosted-coverage-selection.js";
import type { ReviewNextPassContext } from "./review-next-pass-schema.js";
import { hasHeadBoundLaterReads } from "./review-source-eligibility.js";
import { resolveConfiguredLanePolicy } from "./lane-policy-config.js";

import {
  ProjectedLaneAttempt,
  EarlierApplicableAttempt,
  IncrementalCorrectionScopeCandidate,
  confirmIncrementalPredecessorApplicability,
  isCompleteStandardVerdict,
  terminalPolicyOutcome,
  currentCorrectionScopeCandidate,
  attemptMatchesTarget,
  HostedReservationRequestAttempt,
  PendingFindingRoute,
  projectPendingFindings,
  projectConflictingHostedTerminalPass,
  projectSelectedOwnerDischarge,
  selectedOwnerCleanAttempt,
  retainedOwnerCleanAttempt,
  pendingHostedReservationReview,
  retainedSafeUnavailableAttempt,
  HostedReservationDischarge,
  HostedReservationDischargeReaderArgs,
  HostedReservationDischargeReader,
  oneRequestedCoverage,
  requestedCoverageOf,
  applicabilityEquivalenceKey,
  allHostedReservationTargetsDischarged,
  resolveHostedReservationTargets,
  predecessorMatchesHostedReservationPolicy,
  selectRetainedCoverageAttempts,
} from "./hosted-reservation-support.js";
import { rethrowNativeRefusal } from "../../../lib/store/native-refusal.js";
export * from "./hosted-reservation-support.js";

function uncheckedMaterialFixDetail(nextSource: string | null): string {
  const review = nextSource === "delegated-agent" ? "a local complete review"
    : "a complete review" + (nextSource === null ? "" : ` by hosted source \`${nextSource}\``);
  return `The unchecked material fix requires ${review} at the current base.`;
}

type CurrentFindingReferences = Pick<Parameters<typeof projectHostedReservationDischarge>[0],
  "bindCurrentAttemptRef" | "bindCurrentOperationRef">;

function currentFindingRoute(attempt: ProjectedLaneAttempt, sourceId: string,
  references: CurrentFindingReferences): PendingFindingRoute {
  if (attempt.local !== undefined) {
    const operationRef = references.bindCurrentOperationRef?.(attempt.attemptId);
    return { sourceId, localResumeAction: { schemaVersion: 1, operationId: attempt.attemptId,
      ...(operationRef === undefined ? {} : { operationRef }) } };
  }
  if (attempt.hosted === undefined || attempt.hosted.sealedResult?.outcome !== "findings"
    || references.bindCurrentAttemptRef === undefined) return { sourceId };
  return { sourceId, responsePlan: { schemaVersion: 1, target: attempt.hosted.reviewTarget,
    source: { kind: "hosted", attemptRef: references.bindCurrentAttemptRef(attempt.attemptId) },
    findings: attempt.hosted.sealedResult.findings.map(projectHostedFinding) } };
}

function currentFindingReferences(input: ReviewInvocationInput, repositoryId: string, headSha: string,
  lineage?: LaneSubjectLineage): CurrentFindingReferences {
  const sourceOwner = input.store?.capabilities.stateOffBranch === true && input.workItem !== undefined
    ? { repositoryId, workItem: input.workItem } : undefined;
  return {
    bindCurrentAttemptRef: attemptId => bindReviewSourceReference({ ...sourceOwner, kind: "hosted",
      operationId: laneProgressOperationId({ lane: "standard", repositoryId, headSha, ...(lineage === undefined ? {} : { lineage }) }),
      durableRef: attemptId }),
    bindCurrentOperationRef: sourceOwner === undefined ? undefined
      : operationId => bindNativeReviewOperationReference({ ...sourceOwner, operationId }),
  };
}

/**
 * Decide whether a carried hosted-review reservation has been discharged.
 *
 * Discharge is a complete `clean` attempt by the first ordered source that
 * was not safely unavailable on the standard lane anywhere in the Candidate span, or by a complete
 * exact-member attempt whose admitted request retained an explicit Owner source selection.
 * It is read rather than written because a discharge
 * write needs a caller who remembers to make it, and a reservation nobody cleared is the realized
 * failure this replaces. The span rather than the approved head alone: a review that ran before a
 * later fix landed still discharged the obligation, and gating on the head would replace the
 * workflow's own review-applicability judgment with a CLI gate.
 *
 * @param input - The carried reservation, the Candidate span, and the lane-progress read.
 * @returns The discharge verdict and the evidence sentence naming what settled it.
 */
export async function projectHostedReservationDischarge(input: {
  reservation: StandardReviewReservationV1 | null;
  onlyLaunched?: boolean;
  singleton?: boolean;
  ownerAccepted?: boolean;
  nextPassContext?: ReviewNextPassContext;
  laterSources?: readonly string[];
  localCodeReaderUnavailable?: true;
  invocation?: HostedRequestEnvelope["invocation"];
  span: readonly string[];
  target: {
    repository: string;
    pullRequest: number;
    headSha: string;
    baseRevision?: string;
    vehicle?: DeliveryReviewMemberVehicle;
  } | null;
  readLaunchedPassProgress?: NativeReviewFactPorts["readLaunchedPassProgress"];
  readStandingCodeBar?: () => Promise<boolean>;
  readLaneProgress: (headSha: string) => Promise<LaneProgressProjection>;
  readEarlierAttemptApplicability?: (
    sourceId: string,
  ) => Promise<EarlierHostedAttemptApplicabilityRead>;
  requireEarlierApplicabilityEvidence?: boolean | ((sourceId: string) => boolean);
  bindCurrentAttemptRef?: (attemptId: string) => string;
  bindCurrentOperationRef?: (operationId: string) => string;
  nativePassGrants?: true;
  resolveTerminalPolicy: (attempt: ProjectedLaneAttempt) => Promise<ReviewResolveEnvelope>;
  resolveEarlierTerminalPolicy: (attempt: EarlierApplicableAttempt) => Promise<ReviewResolveEnvelope>;
  resolveIncrementalCorrectionScope?: (
    attempt: IncrementalCorrectionScopeCandidate,
    currentHeadSha: string,
  ) => Promise<IncrementalReviewScope | null>;
}): Promise<HostedReservationDischarge> {
  const { reservation } = input;
  if (reservation === null) {
    return { discharged: true, detail: NO_HOSTED_REVIEW_RESERVATION_DETAIL, nextSource: null };
  }
  // The selected suffix governs request traversal; the full reservation governs evidence and settlement.
  let requestInvocation = input.invocation;
  let requestSources = input.invocation === undefined
    ? reservation.sources
    : configuredSourceSuffix(reservation.sources, input.invocation.sourceId);
  if (input.target === null) {
    if (input.ownerAccepted === true) return acceptedReservationDischarge();
    return {
      discharged: false,
      detail: "The reserved hosted review has no exact open change-request target.",
      nextSource: requestSources[0] ?? null,
    };
  }
  const target = input.target;
  const spanDescription = input.singleton === true ? "reviewed range" : "Candidate span";
  const attemptsByHead = new Map<string, ProjectedLaneAttempt[]>();
  const completedPassesByHead = new Map<string, number>();
  for (const headSha of input.span) {
    const progress = await input.readLaneProgress(headSha);
    if (progress.status !== "recorded") continue;
    completedPassesByHead.set(headSha, progress.completedPasses);
    attemptsByHead.set(headSha, progress.attempts.filter((attempt) => (
      attemptMatchesTarget(attempt, headSha, attempt.hosted?.sealedResult?.completion?.kind === "refused-completion"
        ? { ...target, baseRevision: undefined } : target)
    )));
  }
  const allAttempts = [...attemptsByHead.values()].flat();
  const evidenceSources = input.onlyLaunched === true && input.singleton === true
    ? [...new Set([...reservation.sources, ...allAttempts.map(attempt => attempt.sourceId)])] : reservation.sources;
  const currentAttemptHistory = attemptsByHead.get(target.headSha) ?? [];
  const currentAttempts = currentAttemptHistory;
  const producer = latestCompletedLaneAttempt(allAttempts);
  const launched = producer === undefined || target.vehicle !== undefined ? undefined
    : await input.readLaunchedPassProgress?.(producer.attemptId);
  const completedPasses = launched?.completedPasses ?? Math.max(0, ...completedPassesByHead.values());
  const activeLogicalPass = launched?.next ?? completedPasses + 1;
  const activeCurrentAttempts = currentAttemptHistory.filter((attempt) => (
    attempt.logicalPass === activeLogicalPass
  ));
  const currentRequestCoverage = requestedCoverageOf(activeCurrentAttempts);
  if (currentRequestCoverage === "conflict") {
    return {
      discharged: false,
      detail: "The active review pass contains conflicting requested coverage.",
      nextSource: null,
    };
  }
  let requestCoverage: HostedReviewCoverage | null = currentRequestCoverage;
  const requestAttempts: HostedReservationRequestAttempt[] = [];
  let retainedTerminalLogicalPass = 0;
  const requestContext = () => ({
    requestAttempts, completedPasses: launched?.completedPasses ?? Math.max(completedPasses, retainedTerminalLogicalPass),
    ...(launched === undefined ? {} : { passNumbers: { next: launched.next, terminal: launched.terminal } }),
    ...(requestInvocation === undefined ? {} : { invocation: requestInvocation }),
    ...(requestCoverage === null ? {} : { requestCoverage }),
  });
  const currentFindingRoutes = evidenceSources.flatMap((sourceId) => (
    currentAttempts
      .filter((attempt) => attempt.sourceId === sourceId && attempt.outcome === "findings")
      .map(attempt => currentFindingRoute(attempt, sourceId, input))
  ));
  const currentFindings = projectPendingFindings(currentFindingRoutes, "current");
  if (currentFindings !== null) return currentFindings;
  const pending = pendingHostedReservationReview(currentAttempts, { ...reservation, sources: evidenceSources },
    "current", input.bindCurrentOperationRef);
  if (pending !== null) return pending;
  if (input.ownerAccepted === true) return acceptedReservationDischarge();
  const earlierReader = input.readEarlierAttemptApplicability;
  const activeEarlierBySource = earlierReader === undefined ? null : new Map(await Promise.all(
    reservation.sources.map(async (sourceId) => [sourceId, await earlierReader(sourceId)] as const),
  ));
  const readActiveEarlier = (sourceId: string): Promise<EarlierHostedAttemptApplicabilityRead | null> =>
    Promise.resolve(activeEarlierBySource?.get(sourceId) ?? null);
  const retainedAttempts = [...(activeEarlierBySource?.values() ?? [])]
    .flatMap((earlier) => earlier.status === "complete" ? earlier.attempts : []);
  const selectedRetained = input.invocation === undefined
    ? retainedOwnerCleanAttempt(retainedAttempts, currentAttempts, reservation) : undefined;
  requestInvocation ??= selectedRetained?.hosted?.handle.invocation;
  if (requestInvocation !== undefined) {
    requestSources = configuredSourceSuffix(reservation.sources, requestInvocation.sourceId);
  }
  let retainedTerminals: EarlierApplicableAttempt[] = [];
  if (input.readEarlierAttemptApplicability !== undefined) {
    retainedTerminals = reservation.sources.flatMap((sourceId) => {
      const earlier = activeEarlierBySource?.get(sourceId);
      return earlier?.status === "complete" ? earlier.attempts.filter((attempt) =>
        attempt.sourceId === sourceId && (attempt.outcome === "clean" || attempt.outcome === "settled-findings") && attempt.applicability === "retain-prior-attempt") : [];
    });
    retainedTerminalLogicalPass = Math.max(0, ...retainedTerminals.map((attempt) => attempt.logicalPass));
    const latestTerminalKeys = new Set(retainedTerminals.filter((attempt) => attempt.logicalPass === retainedTerminalLogicalPass)
      .map((attempt) => `${attempt.operationId}:${attempt.attemptId}:${attempt.outcome}`));
    if (latestTerminalKeys.size > 1) return {
      detail: "The latest retained logical pass contains conflicting terminal review evidence.",
      discharged: false, nextSource: null,
    };
  }
  const latestTerminal = currentAttempts.reduce<ProjectedLaneAttempt | undefined>((latest, attempt) => (
    reservation.sources.includes(attempt.sourceId)
      && (attempt.outcome === "clean" || attempt.outcome === "settled-findings")
      && (latest === undefined || attempt.logicalPass >= latest.logicalPass)
      ? attempt
      : latest
  ), undefined);
  const earlierHistoryReady = input.readEarlierAttemptApplicability === undefined || reservation.sources.every((sourceId) => {
    const earlier = activeEarlierBySource?.get(sourceId);
    const required = typeof input.requireEarlierApplicabilityEvidence === "function"
      ? input.requireEarlierApplicabilityEvidence(sourceId)
      : input.requireEarlierApplicabilityEvidence === true;
    return earlier?.status === "complete" ? earlier.attempts.length > 0 : earlier?.status === "not-found" && !required;
  });
  const terminalConflict = projectConflictingHostedTerminalPass(latestTerminal, retainedTerminals);
  if (terminalConflict !== null) return terminalConflict;
  const retainedFindingsBeforeRequest = async (): Promise<HostedReservationDischarge | null> => {
    if (input.readEarlierAttemptApplicability === undefined) return null;
    const routes: PendingFindingRoute[] = [];
    for (const sourceId of reservation.sources) {
      const earlier = await readActiveEarlier(sourceId);
      const evidenceRequired = typeof input.requireEarlierApplicabilityEvidence === "function"
        ? input.requireEarlierApplicabilityEvidence(sourceId)
        : input.requireEarlierApplicabilityEvidence === true;
      if (earlier === null || earlier.status === "unavailable") {
        return {
          discharged: false,
          detail: earlier?.status === "unavailable"
            ? earlier.detail
            : "Earlier review applicability evidence is incomplete.",
          nextSource: null,
        };
      }
      if ((earlier.status === "not-found" && evidenceRequired)
        || (earlier.status === "complete" && earlier.attempts.length === 0)) {
        return {
          discharged: false,
          detail: "Earlier review applicability evidence is incomplete.",
          nextSource: null,
        };
      }
      if (earlier.status !== "complete") continue;
      routes.push(...earlier.attempts
        .filter((attempt) => attempt.sourceId === sourceId && attempt.outcome === "findings")
        .map((attempt) => ({
          sourceId,
          ...(attempt.responsePlan === undefined ? {} : { responsePlan: attempt.responsePlan }),
          ...(attempt.localResumeAction === undefined
            ? {}
            : { localResumeAction: attempt.localResumeAction }),
        })));
    }
    return projectPendingFindings(routes, "retained") ?? retainedPendingReview(input, retainedAttempts, reservation);
  };
  const terminalDischarge = createHostedTerminalDischargeProjection({
    nativePassGrants: input.nativePassGrants, sources: reservation.sources, nextPassContext: input.nextPassContext,
    retainedFindingsBeforeRequest, requestContext, correctionContext: () => correctionContext(),
  });
  const dischargeAfterRetained = async (detail: string): Promise<HostedReservationDischarge> =>
    await retainedFindingsBeforeRequest() ?? { discharged: true, detail, nextSource: null };
  if (producer?.local?.effectiveCoverage === "incremental" && await input.readStandingCodeBar?.() === true) {
    return { discharged: true, nextSource: null, detail: "The complete pass and its concluded code reads meet the review bar." };
  }
  const later = input.laterSources === undefined || activeCurrentAttempts.some(attempt =>
    attempt.outcome === "terminal-failure" || attempt.outcome === "ambiguous-delivery") ? null
    : projectHostedLaterRead({ sources: input.laterSources, target, nextPassContext: input.nextPassContext,
      invocation: input.invocation, localCodeReaderUnavailable: input.localCodeReaderUnavailable });
  if (later !== null) return await retainedFindingsBeforeRequest() ?? { ...requestContext(), ...later };
  const completion = producer?.hosted?.sealedResult?.completion;
  if (completion?.kind === "refused-completion") {
    return await retainedFindingsBeforeRequest() ?? {
      ...requestContext(), discharged: false, detail: completion.detail,
      nextSource: requestSources[0] ?? null, requestCoverage: "complete",
    };
  }
  const currentTerminalIsLatest = latestTerminal !== undefined && earlierHistoryReady
    && latestTerminal.logicalPass >= retainedTerminalLogicalPass;
  const selectedClean = latestTerminal && selectedOwnerCleanAttempt([latestTerminal], reservation);
  let selectedCleanValidated = false;
  let latestCurrentCorrectionCandidate: IncrementalCorrectionScopeCandidate | null = null;
  if (currentTerminalIsLatest) {
    const admittedLocalTerminal = [...currentAttemptHistory].reverse().find((attempt) => (
      attempt.logicalPass === latestTerminal.logicalPass
      && (attempt.outcome === "clean" || attempt.outcome === "settled-findings")
      && attempt.local !== undefined
      && (attempt.local.deliveryAdmission !== undefined
        || (target.vehicle === undefined && attempt.local.vehicle.kind === "work-unit"))
    ));
    for (const sourceId of selectedClean === undefined ? evidenceSources : [selectedClean.sourceId]) {
      const sourceAttempts = currentAttemptHistory.filter((attempt) => (
        attempt.sourceId === sourceId && attempt.logicalPass === latestTerminal.logicalPass
      ));
      const currentTerminal = [...sourceAttempts].reverse().find((attempt) => (
        attempt.outcome === "clean" || attempt.outcome === "settled-findings"
      ));
      if (currentTerminal !== undefined) {
        const policy = await input.resolveTerminalPolicy(currentTerminal);
        const nativeReady = await terminalDischarge.ready(policy, currentTerminal);
        if (nativeReady !== null) return nativeReady;
        if (policy.state === "pass-complete" && selectedClean !== undefined) {
          selectedCleanValidated = true;
          break;
        }
        if (policy.state === "pass-complete") {
          return dischargeAfterRetained(currentTerminal.outcome === "clean"
              ? `${sourceId === "delegated-agent" ? "Standard" : "Hosted"} source \`${sourceId}\`.`
              : `${sourceId === "delegated-agent" ? "Standard" : "Hosted"} source \`${sourceId}\` converged with `
                + "no verified material findings.");
        }
        if (currentTerminal.outcome === "clean" || policy.state !== "findings") {
          const correctionCandidate = currentCorrectionScopeCandidate(currentTerminal);
          const correctionScope = policy.state === "coverage-required"
            && correctionCandidate !== null
            && input.resolveIncrementalCorrectionScope !== undefined
            ? await input.resolveIncrementalCorrectionScope(correctionCandidate, target.headSha)
            : null;
          const coverageSelectionAction = correctionCandidate === null ? undefined
            : projectHostedCorrectionCoverageSelection({ sources: reservation.sources,
              nextPassContext: input.nextPassContext, scope: correctionScope ?? undefined,
              predecessor: correctionCandidate, completedPasses, vehicle: target.vehicle });
          return {
            discharged: false,
            detail: `The terminal review producer did not establish convergence (${policy.state}/${policy.nextAction}).`,
            terminalPolicyState: policy.state,
            nextSource: null,
            ...requestContext(),
            ...projectHostedCorrectionDefault({ sources: reservation.sources,
              nextPassContext: input.nextPassContext, selection: coverageSelectionAction }),
            ...projectHostedConvergedComplete({ sources: reservation.sources,
              nextPassContext: input.nextPassContext, policyState: policy.state }),
            ...(correctionScope === null ? {} : { correctionScope }),
            ...(coverageSelectionAction === undefined ? {} : { coverageSelectionAction }),
          };
        }
        latestCurrentCorrectionCandidate = currentCorrectionScopeCandidate(currentTerminal);
        break;
      }
      if (admittedLocalTerminal !== undefined) continue;
      if (retainedSafeUnavailableAttempt(sourceId, sourceAttempts) === null) break;
    }
  }
  const correctionContext = async (): Promise<Partial<Pick<HostedReservationDischarge,
    "correctionScope" | "coverageSelectionAction" | "nextSource" | "requestCoverage">>> => {
    const defaultCoverage = (selection?: HostedReservationDischarge["coverageSelectionAction"]) =>
      projectHostedCorrectionDefault({ sources: reservation.sources, nextPassContext: input.nextPassContext, selection });
    if (input.resolveIncrementalCorrectionScope === undefined) return defaultCoverage();
    let candidate = latestCurrentCorrectionCandidate;
    if (candidate === null) {
      const candidates = reservation.sources.flatMap((sourceId) => {
        const earlier = activeEarlierBySource?.get(sourceId);
        return earlier?.status === "complete"
          ? earlier.attempts.filter((attempt) => (
              attempt.hosted?.completionRefused !== true
              && (attempt.outcome === "clean" || attempt.outcome === "settled-findings")
              && (attempt.applicability === "request-review"
                || attempt.applicability === "retain-prior-attempt")
            ))
          : [];
      }).sort((left, right) => right.logicalPass - left.logicalPass
        || right.updatedAt.localeCompare(left.updatedAt)
        || left.attemptId.localeCompare(right.attemptId));
      candidate = candidates[0] ?? null;
    }
    if (candidate === null) return defaultCoverage();
    const correctionScope = await input.resolveIncrementalCorrectionScope(candidate, target.headSha);
    if (correctionScope === null) return defaultCoverage();
    const coverageSelectionAction = projectHostedCorrectionCoverageSelection({ sources: reservation.sources,
      nextPassContext: input.nextPassContext, scope: correctionScope, predecessor: candidate,
      completedPasses, vehicle: target.vehicle });
    return { correctionScope, ...(coverageSelectionAction === undefined ? {} : { coverageSelectionAction }),
      ...defaultCoverage(coverageSelectionAction) };
  };
  if (currentTerminalIsLatest && selectedClean !== undefined && selectedCleanValidated) {
    return projectSelectedOwnerDischarge(selectedClean, await retainedFindingsBeforeRequest());
  }
  const delta = projectHostedDeltaCheck({ sources: reservation.sources, retrigger: reservation.obligation.retrigger,
    nextPassContext: input.nextPassContext, currentHeadSha: target.headSha, vehicle: target.vehicle });
  if (delta !== null) return await retainedFindingsBeforeRequest() ?? { ...delta, completedPasses, requestAttempts: [],
    ...(input.invocation === undefined ? {} : { invocation: input.invocation }) };
  const orderedLogicalPass = Math.max(latestTerminal?.logicalPass ?? 0, retainedTerminalLogicalPass) || activeLogicalPass;
  for (const sourceId of requestSources) {
    const orderedSourceAttempts = currentAttemptHistory.filter((attempt) => (
      attempt.sourceId === sourceId && attempt.logicalPass === orderedLogicalPass
    ));
    if (input.readEarlierAttemptApplicability === undefined
      && allAttempts.some((attempt) => attempt.sourceId === sourceId
        && isCompleteStandardVerdict(attempt)
        && attempt.outcome === "clean")) {
      return {
        discharged: false,
        detail: "Earlier review applicability evidence is incomplete.",
        nextSource: null,
      };
    }
    const safelyUnavailable = retainedSafeUnavailableAttempt(
      sourceId,
      orderedSourceAttempts,
    );
    if (safelyUnavailable !== null) {
      if (orderedLogicalPass === activeLogicalPass) requestAttempts.push(safelyUnavailable);
      continue;
    }
    if (input.readEarlierAttemptApplicability !== undefined) {
      const earlier = await readActiveEarlier(sourceId);
      if (earlier === null) throw new Error("earlier applicability reader disappeared");
      const evidenceRequired = typeof input.requireEarlierApplicabilityEvidence === "function"
        ? input.requireEarlierApplicabilityEvidence(sourceId)
        : input.requireEarlierApplicabilityEvidence === true;
      if (earlier.status === "not-found" && !evidenceRequired) {
        const retainedFindings = await retainedFindingsBeforeRequest();
        if (retainedFindings !== null) return retainedFindings;
        return {
          discharged: false,
          detail: `The reserved standard-review source order beginning at \`${requestSources[0]}\` has not produced `
            + `a settled review across the ${spanDescription}.`,
          nextSource: sourceId,
          ...requestContext(),
          ...await correctionContext(),
        };
      }
      if (earlier.status !== "complete" || earlier.attempts.length === 0) {
        return {
          discharged: false,
          detail: earlier.status === "unavailable"
            ? earlier.detail
            : "Earlier review applicability evidence is incomplete.",
          nextSource: null,
        };
      }
      const selected = earlier.attempts.filter((attempt) => attempt.sourceId === sourceId);
      const coverageAttempts = await selectRetainedCoverageAttempts(selected, input.resolveEarlierTerminalPolicy);
      const standardAttempts = coverageAttempts.filter(({ requestedCoverage, effectiveCoverage, outcome }) => (
        requestedCoverage === "complete"
        || effectiveCoverage === "complete"
        || outcome === "clean"
        || outcome === "settled-findings"
      ));
      const stoppedAttempts = standardAttempts.filter(({ applicability }) => applicability === "stop");
      const stopped = stoppedAttempts[0];
      if (stopped !== undefined) {
        const completeCorrection = projectHostedCorrectionDefault({ sources: reservation.sources,
          nextPassContext: input.nextPassContext });
        if (input.nextPassContext?.incremental === null && completeCorrection.nextSource !== undefined) {
          return await retainedFindingsBeforeRequest() ?? { discharged: false,
            detail: uncheckedMaterialFixDetail(completeCorrection.nextSource),
            ...requestContext(), ...completeCorrection, nextSource: completeCorrection.nextSource };
        }
        const equivalenceKey = stopped.projection === undefined
          ? null
          : applicabilityEquivalenceKey(stopped.projection);
        const equivalentApplicabilities = equivalenceKey === null
          ? []
          : stoppedAttempts.flatMap(({ projection, authorityState }) => (
              projection !== undefined
                && authorityState === "decision-required"
                && applicabilityEquivalenceKey(projection) === equivalenceKey
                ? [projection]
                : []
            ));
        return {
          discharged: false,
          detail: `Hosted source \`${sourceId}\` has an unresolved contribution-applicability decision.`,
          nextSource: null,
          ...(stopped.projection === undefined ? {} : { applicability: stopped.projection }),
          ...(equivalentApplicabilities.length < 2 ? {} : { equivalentApplicabilities }),
          ...(stopped.authorityState === undefined
            ? {}
            : { applicabilityAuthority: stopped.authorityState }),
        };
      }
      if (standardAttempts.some(({ applicability }) => applicability === "request-review")) {
        const retainedFindings = await retainedFindingsBeforeRequest();
        if (retainedFindings !== null) return retainedFindings;
        return {
          discharged: false,
          detail: `Hosted source \`${sourceId}\` requires a new review by Owner selection.`,
          nextSource: sourceId,
          ...requestContext(),
          ...await correctionContext(),
        };
      }
      const applicable = retainedTerminalEvidence(input.onlyLaunched, standardAttempts.filter(({ applicability, logicalPass }) =>
        applicability === "retain-prior-attempt" && logicalPass === orderedLogicalPass));
      const cleanApplicable = applicable.find(({ outcome }) => outcome === "clean");
      if (cleanApplicable !== undefined) {
        const policy = await input.resolveEarlierTerminalPolicy(cleanApplicable);
        if (policy.state !== "pass-complete") {
          return terminalDischarge.retained(policy, cleanApplicable);
        }
        return dischargeAfterRetained(`${sourceId === "delegated-agent" ? "Standard" : "Hosted"} source `
          + `\`${sourceId}\` through contribution applicability.`);
      }
      const settledApplicable = applicable.find(({ outcome }) => outcome === "settled-findings");
      if (settledApplicable !== undefined) {
        const policy = await input.resolveEarlierTerminalPolicy(settledApplicable);
        if (policy.state === "pass-complete") {
          return dischargeAfterRetained(`${sourceId === "delegated-agent" ? "Standard" : "Hosted"} source `
            + `\`${sourceId}\` through contribution applicability with no verified material findings.`);
        }
        if (policy.state !== "findings") return terminalDischarge.retained(policy, settledApplicable);
      }
      const orderedApplicable = selected.filter(({ applicability, logicalPass }) => (
        applicability === "retain-prior-attempt" && logicalPass === orderedLogicalPass
      ));
      const earlierSafelyUnavailable = retainedSafeUnavailableAttempt(
        sourceId,
        orderedApplicable,
      );
      if (earlierSafelyUnavailable !== null) {
        const earlierCoverage = oneRequestedCoverage(orderedApplicable.map(({ requestedCoverage }) => (
          requestedCoverage
        )));
        if (earlierCoverage === "conflict"
          || (orderedLogicalPass === activeLogicalPass
            && requestCoverage !== null
            && earlierCoverage !== null
            && requestCoverage !== earlierCoverage)) {
          return {
            discharged: false,
            detail: "The active review pass contains conflicting requested coverage.",
            nextSource: null,
          };
        }
        if (orderedLogicalPass === activeLogicalPass) {
          requestCoverage ??= earlierCoverage;
          requestAttempts.push(earlierSafelyUnavailable);
        }
        continue;
      }
    }
    const retainedFindings = await retainedFindingsBeforeRequest();
    if (retainedFindings !== null) return retainedFindings;
    return {
      discharged: false,
      detail: `The reserved standard-review source order beginning at \`${requestSources[0]}\` has not produced `
        + `a settled review across the ${spanDescription}.`,
      nextSource: sourceId,
      ...requestContext(),
      ...await correctionContext(),
    };
  }
  return {
    discharged: false,
    detail: `The reserved standard-review source order beginning at \`${requestSources[0]}\` has not produced `
      + `a settled review across the ${spanDescription}.`,
    nextSource: null,
  };
}

function acceptedReservationDischarge(): HostedReservationDischarge {
  return { discharged: true, detail: "The Owner's accepted review risk still holds.", nextSource: null };
}

/**
 * Bind the repository's durable lane progress and Candidate span to the discharge projection.
 *
 * @param options - The repository root, its Git boundary, and an optional byte-level executor to share.
 * @returns A reader resolving discharge and fresh incremental applicability for one Candidate target.
 */
export function createHostedReservationDischargeReader(options: ReviewInvocationInput & {
  rawExec?: RawGitExec;
  observedDeliveryTargets?: readonly ReviewResult["target"][];
  /** Selected remote for singleton base freshness; defaults to origin. */
  remote?: string;
  observedBaseTipSha?: string;
  localCodeReaderUnavailable?: true;
  delivery?: DeliveryDischargeTargetLookup;
  host?: Pick<DeliveryHostPort, "readRequest">;
  selectLaunchOwner?: NonNullable<Parameters<typeof readLaneProgressAcrossLineage>[1]["selectOwner"]>;
}): HostedReservationDischargeReader {
  const context = createReviewCompositionContext(options);
  const input = { ...options, ...context };
  const publisher = context.publisher;
  const store = context.family.ports.inFlight;
  const dispositions = context.family.ports.dispositions;
  const resultReader = createRepositoryReviewResultReader(publisher, input);
  let maxPassesPromise: Promise<number> | null = null;
  const maxPasses = () => {
    maxPassesPromise ??= readConfigSettings(input.cwd).then(({ settings }) => (
      Number(settings["review.standard_max_passes"])
    ));
    return maxPassesPromise;
  };
  let repositoryIdPromise: Promise<string> | null = null;
  const repositoryId = () => {
    repositoryIdPromise ??= resolveRepositoryIdentity(publisher, undefined, input);
    return repositoryIdPromise;
  };
  const rawExec = input.rawExec ?? createRawGitExec(input.cwd);
  const readObservedBaseTip = async () => input.observedBaseTipSha
    ?? readLocalReviewBaseTip({ ...input, baseRef: (await readConfigSettings(input.cwd)).settings["branch.base"] });

  const createApplicabilityContext = (args: Omit<HostedReservationDischargeReaderArgs, "workUnitId" | "reservation">) => {
    const owner = context.family.mode === "stored" ? input.workItem : undefined;
    const family = context.family;
    return createHostedApplicabilityContext({ ...input, store, dispositions, repositoryId, rawExec, args, nativeWorkItem: owner,
      compareEarlierReview: owner === undefined || family.mode !== "stored" || args.vehicle !== undefined ? undefined
        : (repositoryId, currentHeadSha) => compareSingletonReviewProducer({
          ...input, store: context.store, owner, repositoryId, currentHeadSha, outcomes: family.ports.outcomes,
          readBaseTip: readObservedBaseTip,
        }),
    });
  };

  const correctionProof = (args: Pick<HostedReservationDischargeReaderArgs,
    "candidate" | "approvedHead" | "baseRevision" | "vehicle">, target: ReviewResult["target"]) =>
    composeHostedCorrectionProof({ ...input, dispositionStore: dispositions, readObservedBaseTip,
      readResponsePerformance: result => readLaneResponsePerformance(store, result) }, args, target);

  const readTarget = async ({
    reservation,
    invocation,
    baseRevision,
    approvedHead,
    changeRequest,
    vehicle,
    candidate,
    singletonOwnerUid,
  }: Omit<HostedReservationDischargeReaderArgs, "workUnitId">): Promise<HostedReservationDischarge> => {
    if (reservation === null) {
      const unreachableTerminalPolicy = (): Promise<ReviewResolveEnvelope> => Promise.reject(
        new Error("A reservation-free discharge has no terminal review policy."),
      );
      return projectHostedReservationDischarge({
        reservation,
        span: [],
        target: null,
        readLaneProgress: () => Promise.resolve({ status: "unrecorded" }),
        resolveTerminalPolicy: unreachableTerminalPolicy,
        resolveEarlierTerminalPolicy: unreachableTerminalPolicy,
      });
    }
    let stdout: string;
    try {
      ({ stdout } = await input.exec("git", ["rev-list", `${baseRevision}..${approvedHead}`], {
        cwd: input.cwd,
        objectAccess: "local-only",
      }));
    } catch {
      return {
        discharged: false,
        detail: "The reserved hosted-review target span is unavailable.",
        nextSource: null,
      };
    }
    const span = [baseRevision, ...stdout.trim().split("\n").filter((line) => line !== "")];
    const { currentRepositoryId, lineage, readEarlierAttemptApplicability } =
      await createApplicabilityContext({
        baseRevision,
        approvedHead,
        changeRequest,
        vehicle,
        candidate,
        singletonOwnerUid,
      });
    const confirmIncrementalApplicability = async (
      predecessor: ReviewResult,
      current: ReviewResult,
    ): Promise<IncrementalPredecessorApplicability> => confirmIncrementalPredecessorApplicability({
      predecessor,
      current,
      readEarlierAttemptApplicability,
      ...correctionProof({ baseRevision, approvedHead, vehicle, candidate }, current.target),
    });
    const observeCurrentTarget = () => deriveHostedReviewTarget({ ...input, currentRepositoryId,
      approvedHeadSha: approvedHead, baseRevision, vehicle });
    const currentTarget = (vehicle === undefined ? undefined : input.observedDeliveryTargets?.find(target =>
      target.headSha === approvedHead && target.diffBaseSha === baseRevision)) ?? await observeCurrentTarget();
    const readResponsePerformance = (predecessor: ReviewResult) => readLaneResponsePerformance(store, predecessor);
    const resolveTerminalPolicy = (terminal: HostedTerminalProducer) => resolveHostedTerminalPolicy({
      terminal, operationStore: store, repositoryId: currentRepositoryId, lineage, currentTarget, changeRequest,
      launchedOnly: context.family.mode === "stored" && vehicle === undefined,
      sources: reservation.sources, standardReview: reservation.obligation, maxPasses,
      nextPassContext: launched => deriveHostedNextPassContext({ ...nextPassInputs,
        predecessorId: terminal.attemptId, completedPasses: launched?.completedPasses ?? terminal.logicalPass,
        target: terminal.producerTarget }),
      evidence: { resultReader, dispositionStore: dispositions, readResponsePerformance,
        confirmIncrementalApplicability },
    });
    const headBoundLaterReads = hasHeadBoundLaterReads(lineage, context.family.mode === "stored", false);
    const resolveIncrementalCorrectionScope = async (
      attempt: IncrementalCorrectionScopeCandidate,
      currentHeadSha: string,
    ): Promise<IncrementalReviewScope | null> => {
      if (attempt.producerTarget === undefined) return null;
      const predecessor = await resultReader.readResult(attempt.attemptId)
        .catch((error: unknown) => { rethrowNativeRefusal(error); return null; });
      if (predecessor === null
        || (predecessor.kind === "hosted"
          ? predecessor.sourceIdentity !== attempt.sourceId
          : attempt.sourceId !== "delegated-agent")
        || canonicalize(predecessor.target) !== canonicalize(attempt.producerTarget)) return null;
      if (!predecessorMatchesHostedReservationPolicy(predecessor, reservation)) return null;
      return resolveVerifiedIncrementalCorrectionScope({
        predecessor,
        currentHeadSha,
      }, {
        resultReader,
        boundedFindings: headBoundLaterReads,
        readResponseEvidence: (candidate) => readIncrementalPredecessorResponseEvidence(
          candidate,
          dispositions,
          (result) => readLaneResponsePerformance(store, result),
          headBoundLaterReads,
        ),
        confirmApplicability: confirmIncrementalApplicability,
        confirmCurrentApplicability: (predecessor, currentHeadSha) => confirmHostedCurrentCorrection({
          predecessor, currentHeadSha, approvedHeadSha: approvedHead, baseRevision,
          currentRepositoryId, currentLineage: lineage, vehicle, ...input, readEarlierAttemptApplicability,
          ...correctionProof({ baseRevision, approvedHead, vehicle, candidate }, currentTarget),
        }),
      });
    };
    const selectOwner = vehicle === undefined
      ? input.selectLaunchOwner ?? await readLaunchedPolicyOwner(input, currentRepositoryId) : undefined;
    const nextPassInputs = {
      headBoundLaterReads,
      readLaunchedPassProgress: store.nativeFacts?.readLaunchedPassProgress,
      readPassCounts: async (currentLineage: LaneSubjectLineage) => selectOwner !== undefined
        ? await store.nativeFacts?.readLaunchedPassProgress?.() ?? { completePasses: 0, completedPasses: 0 }
        : readStandardPassCounts({ ...input, store, reviewRecordStore: input.store, workItem: input.workItem,
          repositoryId: currentRepositoryId, headSha: approvedHead, lineage: currentLineage, candidate }),
      target: currentTarget, lineage, standardReview: reservation.obligation,
      configuredSources: reservation.sources,
      evidence: { resultReader, dispositionStore: dispositions, readResponsePerformance, confirmIncrementalApplicability },
      candidate, cwd: input.cwd, exec: input.exec, observeTarget: observeCurrentTarget, readObservedBaseTip,
      confirmCurrentApplicability: (predecessor: ReviewResult, target: ReviewResult["target"]) => confirmHostedCurrentCorrection({
        predecessor, currentHeadSha: target.headSha, approvedHeadSha: approvedHead, baseRevision,
        currentRepositoryId, currentLineage: lineage, vehicle, ...input, readEarlierAttemptApplicability,
        ...correctionProof({ baseRevision, approvedHead, vehicle, candidate }, target),
      }) };
    const progressByHead = new Map<string, Promise<LaneProgressProjection>>();
    const readProgress = (headSha: string) => {
      let progress = progressByHead.get(headSha);
      progress ??= readLaneProgressAcrossLineage(store, { lane: "standard", repositoryId: currentRepositoryId,
        headSha, lineageHeadShas: [], ...(lineage === undefined ? {} : {
          lineage: lineage.kind === "head-bound" ? { ...lineage, headSha } : lineage,
        }),
        selectOwner });
      progressByHead.set(headSha, progress);
      return progress;
    };
    const nextPassContext = await deriveHostedNextPassContext({ ...nextPassInputs,
      progress: await Promise.all(span.map(readProgress)) });
    const discharge = await projectHostedReservationDischarge({
      readStandingCodeBar: () => readReservationCodeBar({ ...input, repositoryId: currentRepositoryId, approvedHead, singletonOwnerUid, vehicle }),
      reservation, nextPassContext,
      ...(nextPassContext.laterRead === undefined ? {} : {
        laterSources: resolveConfiguredLanePolicy({ lane: "standard", settings: (await readConfigSettings(input.cwd)).settings }).sources,
        localCodeReaderUnavailable: input.localCodeReaderUnavailable,
      }),
      singleton: singletonOwnerUid !== undefined,
      onlyLaunched: context.family.mode === "stored" && vehicle === undefined,
      ownerAccepted: vehicle === undefined && await hasAcceptedReservationStop({ ...input, repositoryId: currentRepositoryId,
        headSha: approvedHead, readObservedBaseTip }),
      ...(store.stateOffBranch === true ? { nativePassGrants: true as const } : {}),
      ...(invocation === undefined ? {} : { invocation }),
      span,
      target: changeRequest === null
        ? null
        : {
            ...changeRequest, headSha: approvedHead, baseRevision,
            ...(vehicle === undefined ? {} : { vehicle }),
          },
      readLaneProgress: readProgress,
      readLaunchedPassProgress: store.nativeFacts?.readLaunchedPassProgress,
      ...currentFindingReferences(input, currentRepositoryId, approvedHead, lineage),
      resolveTerminalPolicy: (attempt) => {
        const producerTarget = attempt.local?.target ?? attempt.hosted?.reviewTarget;
        if (producerTarget === undefined) {
          throw new Error("Terminal review progress has no immutable producer target.");
        }
        return resolveTerminalPolicy({
          attemptId: attempt.attemptId,
          logicalPass: attempt.logicalPass,
          sourceId: attempt.sourceId,
          outcome: terminalPolicyOutcome(attempt.outcome),
          producerTarget,
          ...(attempt.local === undefined
            ? {}
            : { scopeMode: attempt.local.scopeMode }),
          ...(attempt.chunkSeriesComplete === undefined
            ? {}
            : { chunkSeriesComplete: attempt.chunkSeriesComplete }),
        });
      },
      resolveEarlierTerminalPolicy: (attempt) => {
        if (attempt.producerTarget === undefined) {
          throw new Error("Earlier review applicability has no immutable producer target.");
        }
        return resolveTerminalPolicy({
          attemptId: attempt.attemptId,
          logicalPass: attempt.logicalPass,
          sourceId: attempt.sourceId,
          outcome: terminalPolicyOutcome(attempt.outcome),
          producerTarget: attempt.producerTarget,
          scopeMode: attempt.scopeMode,
          ...(attempt.chunkSeriesComplete === undefined
            ? {}
            : { chunkSeriesComplete: attempt.chunkSeriesComplete }),
        });
      },
      resolveIncrementalCorrectionScope,
      ...(readEarlierAttemptApplicability === undefined ? {} : { readEarlierAttemptApplicability }),
      ...(changeRequest === null
        || candidate === undefined
        || lineage === undefined
        ? {}
        : {
            requireEarlierApplicabilityEvidence: (sourceId: string) => (
              candidateExpectsEarlierReviewAttempt(candidate, {
                schemaVersion: 1,
                repositoryId: currentRepositoryId,
                repository: changeRequest.repository,
                pullRequest: changeRequest.pullRequest,
                currentHead: approvedHead,
                lane: "standard",
                sourceId,
                lineage,
                ...(vehicle === undefined ? {} : { currentVehicle: vehicle }),
              })
            ),
          }),
    });
    return groundHostedCoverageOffer({ ...discharge, nextPassContext }, { lineage, target: currentTarget, store,
      dispositionStore: dispositions, nextPassContext, ceiling: await maxPasses(), exec: rawExec,
      retrigger: reservation.obligation.retrigger });
  };

  const reader = async ({ workUnitId, ...target }: HostedReservationDischargeReaderArgs) => {
    if (workUnitId === undefined) return readTarget(target);
    if (input.delivery === undefined || input.host === undefined) {
      return {
        discharged: false,
        detail: "The retained delivery-member review targets are unavailable.",
        nextSource: null,
      };
    }
    if (target.reservation === null || target.changeRequest === null) return readTarget(target);
    const resolution = await resolveHostedReservationTargets({
      workUnitId,
      reservation: target.reservation,
      singleton: {
        ...target.changeRequest,
        headSha: target.approvedHead,
        baseRevision: target.baseRevision,
      },
      delivery: input.delivery,
      host: input.host,
    });
    if (resolution.status === "unavailable") {
      return {
        discharged: false,
        detail: "The reserved hosted-review targets are unavailable.",
        nextSource: null,
      };
    }
    const discharges = await Promise.all(resolution.targets.map((resolvedTarget) => readTarget({
      reservation: target.reservation,
      baseRevision: resolvedTarget.baseRevision,
      approvedHead: resolvedTarget.headSha,
      changeRequest: {
        repository: resolvedTarget.repository,
        pullRequest: resolvedTarget.pullRequest,
      },
      ...(resolvedTarget.vehicle === undefined ? {} : { vehicle: resolvedTarget.vehicle }),
      ...(target.candidate === undefined ? {} : { candidate: target.candidate }),
    })));
    if (!allHostedReservationTargetsDischarged(discharges)) {
      const index = discharges.findIndex(({ discharged }) => !discharged);
      const discharge = discharges[index];
      if (discharge === undefined) {
        return {
          discharged: false,
          detail: "The reserved hosted-review target is unavailable.",
          nextSource: null,
        };
      }
      return resolution.kind === "delivery"
        ? { ...discharge, detail: `Delivery member ${index + 1}: ${discharge.detail}` }
        : discharge;
    }
    const details = discharges.map(({ detail }) => detail);
    return resolution.kind === "delivery"
      ? {
          discharged: true,
          detail: `All ${resolution.targets.length} delivery members are discharged (${details.join(" ")})`,
          nextSource: null,
        }
      : details.length === 1
        ? { discharged: true, detail: details[0] ?? "Hosted review discharged.", nextSource: null }
        : {
            discharged: false,
            detail: "The reserved hosted-review target is unavailable.",
            nextSource: null,
          };
  };
  return Object.assign(reader, {
    confirmCurrentIncrementalApplicability: async (args: HostedReservationDischargeReaderArgs, predecessor: ReviewResult) => {
      const { currentRepositoryId, lineage, readEarlierAttemptApplicability } = await createApplicabilityContext(args);
      const target = await deriveHostedReviewTarget({ ...input, currentRepositoryId,
        approvedHeadSha: args.approvedHead, baseRevision: args.baseRevision, vehicle: args.vehicle });
      return confirmHostedCurrentCorrection({ ...correctionProof(args, target), ...input, predecessor, currentHeadSha: args.approvedHead,
        approvedHeadSha: args.approvedHead, baseRevision: args.baseRevision, currentRepositoryId,
        currentLineage: lineage, vehicle: args.vehicle, readEarlierAttemptApplicability });
    },
    confirmIncrementalApplicability: async (
      args: HostedReservationDischargeReaderArgs,
      predecessor: ReviewResult,
      current: ReviewResult,
    ) => {
      const target = {
        baseRevision: args.baseRevision,
        approvedHead: args.approvedHead,
        changeRequest: args.changeRequest,
        ...(args.vehicle === undefined ? {} : { vehicle: args.vehicle }),
        ...(args.candidate === undefined ? {} : { candidate: args.candidate }),
      };
      const { readEarlierAttemptApplicability } = await createApplicabilityContext(target);
      return confirmIncrementalPredecessorApplicability({
        predecessor,
        current,
        readEarlierAttemptApplicability,
        ...correctionProof(args, current.target),
      });
    },
  });
}

async function hasAcceptedReservationStop(input: ReviewInvocationInput & {
  store: NonNullable<ReviewInvocationInput["store"]>; repositoryId: string; headSha: string; readObservedBaseTip(): Promise<string>;
}): Promise<boolean> {
  const { workItem: owner, store, headSha } = input;
  if (owner === undefined || !store.capabilities.stateOffBranch) return false;
  const stop = await readAcceptedStopComparison({ ...input, owner });
  return stop?.acceptedStop.kind === "holds" && await readAttestedLocalFailure({ ...input, owner, headSha }) === undefined;
}
async function readReservationCodeBar(input: ReviewInvocationInput & {
  store: NonNullable<ReviewInvocationInput["store"]>; repositoryId: string; approvedHead: string;
  singletonOwnerUid?: string; vehicle?: DeliveryReviewMemberVehicle; observedBaseTipSha?: string;
}): Promise<boolean> {
  const { workItem: owner } = input;
  if (owner === undefined || !input.store.capabilities.stateOffBranch
    || input.singletonOwnerUid === undefined || input.vehicle !== undefined) return false;
  const closure = await readReviewClosure({ ...input, owner, expectedHeadSha: input.approvedHead,
    compareForSelection: true, hasPullRequest: true, readOnly: true, baseTipSha: input.observedBaseTipSha });
  const bar = closure.codeBar;
  return closure.blockers.length === 0 && closure.owedOnPullRequest === undefined
    && bar !== undefined && bar.throughProducerId !== bar.completeProducerId && bar.critical + bar.major === 0;
}

function retainedTerminalEvidence(onlyLaunched: boolean | undefined, attempts: EarlierApplicableAttempt[]): EarlierApplicableAttempt[] {
  return onlyLaunched === true ? [] : attempts;
}

function retainedPendingReview(input: Pick<Parameters<typeof projectHostedReservationDischarge>[0],
  "onlyLaunched" | "bindCurrentOperationRef">, attempts: readonly EarlierApplicableAttempt[],
  reservation: StandardReviewReservationV1): HostedReservationDischarge | null {
  return input.onlyLaunched === true ? null
    : pendingHostedReservationReview(attempts, reservation, "retained", input.bindCurrentOperationRef);
}
