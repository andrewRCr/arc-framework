/** Compose the actionable review status of one published singleton Candidate. */

import { selectReviewSources } from "./policy/review-source-eligibility.js";
import { projectSingletonLocalCoverageRefusal, projectReviewSourceRefusal } from "./status-driver-refusal.js";
import type { ReviewStatusRoute } from "./status-route.js";
import { readGitCandidateTargetBase } from "../../lib/work-unit/git-candidate-effective-target.js";
import type { SingletonPublicationBoundary } from "../../lib/store/kinds/review/integration-boundary/singleton.js";
import { createHostedReservationDischargeReader } from "./policy/hosted-reservation-discharge.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./runtime/invocation.js";
import { createReviewCompositionContext } from "./runtime/composition-context.js";
import type { CandidateManagedRecordV1 } from "../../lib/work-unit/candidate-attestation.js";
import { createRepositoryReviewResultReader } from "./hosts/local/review-result-reader-composition.js";
import { readLaneResponsePerformance } from "./lane-progress.js";
import { resolveConfiguredLanePolicy } from "./policy/lane-policy-config.js";
import {
  resolveEvidenceBoundSingletonHostedReservationPolicy,
} from "./policy/hosted-reservation-admission.js";
import type { HostedReservationDischarge, HostedReservationDischargeReader } from
  "./policy/hosted-reservation-discharge.js";
import type { StandardReviewReservationV1 } from "./policy/integration-boundary-locus.js";
import { composeSingletonReviewObligation, type RoutedReviewObligation } from "./status.js";
import type { ReviewStatusPolicyJudgment } from "./status-judgment.js";
import { readHeldAdditionalPass } from "../../lib/store/kinds/review/decision/held-additional-pass.js";
import { composeNativePublishedStatusGrants } from "./runtime/native-published-status-grants.js";
import { projectAcceptedStopStatus, readAcceptedStopComparison } from "./runtime/accepted-stop-policy.js";

/** disclose the applicable stop on an exact singleton status target */
export async function readSingletonAcceptedStopStatus(input: ReviewInvocationInput & {
  headSha: string; baseTipSha?: string; baseRef?: string;
}): Promise<RoutedReviewObligation | undefined> {
  const { store, workItem: owner, projectId } = resolveReviewInvocation(input);
  if (!store.capabilities.stateOffBranch || owner === undefined) return undefined;
  const coordinates = { ...input, store, owner, repositoryId: await projectId() };
  if (await readHeldAdditionalPass(coordinates) !== undefined) return undefined;
  return projectAcceptedStopStatus(coordinates, await readAcceptedStopComparison(coordinates));
}

interface PublishedSingletonInput extends ReviewInvocationInput {
  statusRoute: ReviewStatusRoute;
  settings: Awaited<ReturnType<typeof readConfigSettings>>["settings"];
  reservation: StandardReviewReservationV1;
  record: CandidateManagedRecordV1;
  recordVersion: string;
  candidateSubjectDigest?: string;
  baseRevision: string;
  workUnit: string;
  target: { repository: string; pullRequest: number; headSha: string };
  judgment?: ReviewStatusPolicyJudgment;
  readDischarge: HostedReservationDischargeReader;
}

/**
 * Resolve the carried reservation only after an exact open PR has been bound to the Candidate.
 *
 * @param input - Current Candidate, reservation, exact PR, and repository-backed discharge reader.
 * @returns The status obligation and any fully composed hosted request action.
 */
export async function composePublishedSingletonReview(options: PublishedSingletonInput): Promise<RoutedReviewObligation> {
  const { input, dischargeInput, discharge: initialDischarge } = await readSingletonStatusDischarge(options);
  const { reservation } = input;
  let discharge = initialDischarge;
  if (!discharge.discharged && discharge.terminalPolicyState === "coverage-required") {
    const invocation = input.judgment?.sourceId === undefined ? discharge.invocation
      : { mode: "force" as const, sourceId: input.judgment.sourceId };
    const selection = selectReviewSources({ sources: reservation.sources,
      nextPassContext: discharge.nextPassContext, ...(invocation === undefined ? {} : { invocation }) });
    const refusal = projectReviewSourceRefusal({ diagnostic: selection.refusal, route: input.statusRoute });
    if (refusal !== null) return refusal;
    if (discharge.nextSource === null) discharge = { ...discharge, nextSource: selection.sources[0] ?? null };
  }
  const applicabilityContext = {
    workUnitId: input.workUnit,
    expectedRecordVersion: input.recordVersion,
    candidateId: input.record.attestation.candidateId,
  };
  const request = !discharge.discharged && discharge.nextSource !== null
    ? await resolveSingletonRequest(input, discharge, dischargeInput)
    : undefined;
  const coverageRefusal = projectSingletonLocalCoverageRefusal({ route: input.statusRoute,
    coverage: input.judgment?.coverage, request, terminalPolicyState: discharge.terminalPolicyState });
  if (coverageRefusal !== null) return coverageRefusal;
  return composeSingletonReviewObligation({
    statusRoute: input.statusRoute,
    discharge,
    applicabilityContext,
    ...(request === undefined ? {} : { request }),
  });
}

async function readSingletonStatusDischarge(options: PublishedSingletonInput) {
  const input = { ...options, ...resolveReviewInvocation(options) };
  if (input.judgment?.ceilingOverride !== undefined || input.judgment?.additionalPassAuthorization !== undefined) {
    input.judgment = await composeNativePublishedStatusGrants(input);
  }
  const { target, reservation, readDischarge } = input;
  const dischargeInput = {
    reservation,
    baseRevision: input.baseRevision,
    approvedHead: target.headSha,
    changeRequest: { repository: target.repository, pullRequest: target.pullRequest },
    candidate: input.record,
    ...(input.judgment?.sourceId === undefined ? {}
      : { invocation: { mode: "force" as const, sourceId: input.judgment.sourceId } }),
  };
  const discharge = await readDischarge(dischargeInput);
  input.judgment = await composeNativePublishedStatusGrants({ ...input, requestedCoverage: discharge.requestCoverage });
  const held = input.store.capabilities.stateOffBranch && input.judgment?.additionalPassAuthorization?.basis !== undefined;
  return { input, dischargeInput, discharge: held ? await projectHeldSingletonDischarge(input, discharge) : discharge };
}

async function projectHeldSingletonDischarge(input: PublishedSingletonInput, discharge: HostedReservationDischarge):
Promise<HostedReservationDischarge> {
  const grant = input.judgment?.additionalPassAuthorization;
  if (grant === undefined || discharge.awaitAction !== undefined || discharge.localResumeAction !== undefined
    || discharge.responsePlan !== undefined) return discharge;
  const configured = input.reservation.sources;
  const store = createReviewCompositionContext(input).family.ports.inFlight;
  const progress = await store.nativeFacts?.readLaunchedPassProgress?.();
  return { ...discharge, discharged: false, detail: "The Owner's complete pass is still owed.",
    nextSource: discharge.nextSource ?? configured[0] ?? null,
    completedPasses: grant.completedPasses, passNumbers: { next: grant.nextPass },
    requestAttempts: discharge.requestAttempts ?? [], requestCoverage: "complete", correctionScope: undefined,
    coverageSelectionAction: undefined, applicabilityAuthority: undefined,
    nextPassContext: { completePasses: progress?.completePasses ?? 0, convergence: "none", responseDue: false, incremental: null },
  };
}

async function resolveSingletonRequest(
  input: Omit<PublishedSingletonInput, "record" | "recordVersion">,
  discharge: HostedReservationDischarge,
  dischargeInput: Parameters<HostedReservationDischargeReader>[0],
): Promise<NonNullable<Parameters<typeof composeSingletonReviewObligation>[0]["request"]>> {
  if (discharge.nextSource === null) throw new Error("The singleton review source is unavailable.");
  const { publisher, family } = createReviewCompositionContext(input);
  const store = family.ports.inFlight;
  const policy = resolveConfiguredLanePolicy({
    lane: "standard",
    settings: input.settings,
  });
  const invocation = input.judgment?.sourceId === undefined
    ? discharge.invocation : { mode: "force" as const, sourceId: input.judgment.sourceId };
  const admission = await resolveEvidenceBoundSingletonHostedReservationPolicy({
    reservation: input.reservation,
    discharge,
    target: input.target,
    maxPasses: policy.maxPasses,
    coverageSelected: input.judgment?.coverage !== undefined,
    chosenCoverage: input.judgment?.coverage,
    ceilingOverride: input.judgment?.ceilingOverride,
    additionalPassAuthorization: input.judgment?.additionalPassAuthorization,
    ...(invocation === undefined ? {} : { invocation }),
  }, {
    ...(family.mode === "stored" && input.judgment?.additionalPassAuthorization?.basis !== undefined
      ? { heldAdditionalPass: true as const } : {}),
    resultReader: createRepositoryReviewResultReader(publisher, input),
    dispositionStore: family.ports.dispositions,
    readResponsePerformance: (predecessor) => readLaneResponsePerformance(store, predecessor),
    confirmTarget: (attemptedTarget) => Promise.resolve(attemptedTarget),
    confirmIncrementalApplicability: (predecessor, current) => (
      input.readDischarge.confirmIncrementalApplicability(dischargeInput, predecessor, current)
    ),
  });
  const sourceId = admission.state === "ready" ? admission.payload.sourceId : discharge.nextSource;
  return {
    target: input.target,
    standardReview: input.reservation.obligation,
    admission,
    sourceId,
    coverage: input.judgment?.additionalPassAuthorization?.basis === undefined
      ? input.judgment?.coverage ?? discharge.requestCoverage ?? "complete" : "complete",
    correctionScope: discharge.correctionScope,
    ceilingOverride: input.judgment?.ceilingOverride,
    additionalPassAuthorization: input.judgment?.additionalPassAuthorization,
    ...(invocation === undefined ? {} : { invocation: { ...invocation, sourceId } }),
  };
}

/** compose status from the exact singleton publication and its hosted reservation */
export async function readHeadBoundSingletonStatus(input: ReviewInvocationInput & {
  boundary: SingletonPublicationBoundary; target: PublishedSingletonInput["target"];
  statusRoute: ReviewStatusRoute; baseTipSha?: string; judgment?: ReviewStatusPolicyJudgment;
}): Promise<RoutedReviewObligation> {
  const { boundary, target } = input;
  if (boundary.headSha !== target.headSha) {
    return { state: "blocked", detail: `Run arc review pre-publication ${boundary.workUnit} to establish publication at this head.` };
  }
  if (boundary.locus === "review-pending") return { state: "review-required",
    detail: "Pre-publication review is in progress.", prePublicationAction: boundary.nextAction };
  const accepted = await readSingletonAcceptedStopStatus({ ...input, headSha: target.headSha });
  if (accepted !== undefined) return accepted;
  const { reservation } = boundary;
  if (reservation === null) return { state: "settled", detail: "No hosted review is reserved at the published head." };
  const { settings } = await readConfigSettings(input.cwd);
  const base = await readGitCandidateTargetBase({ ...input, revision: target.headSha,
    baseBranch: settings["branch.base"], baseRevision: input.baseTipSha });
  if (base.status !== "resolved") return { state: "blocked", detail: base.detail };
  const readDischarge = createHostedReservationDischargeReader({ ...input, observedBaseTipSha: input.baseTipSha });
  const dischargeInput = { reservation, baseRevision: base.base, approvedHead: target.headSha, changeRequest: target,
    singletonOwnerUid: boundary.ownerUid };
  const discharge = await readDischarge(dischargeInput);
  const request = !discharge.discharged && discharge.nextSource !== null
    ? await resolveSingletonRequest({ ...input, reservation, readDischarge, settings, workUnit: boundary.workUnit,
      baseRevision: base.base }, discharge, dischargeInput)
    : undefined;
  return composeSingletonReviewObligation({
    statusRoute: input.statusRoute, discharge, request,
    publication: { workUnitId: boundary.workUnit, ownerUid: boundary.ownerUid, headSha: boundary.headSha },
  });
}
