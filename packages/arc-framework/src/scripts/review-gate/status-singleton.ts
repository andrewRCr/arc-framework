/** Compose the actionable review status of one published singleton Candidate. */
import { recordedHostedScope } from "./runtime/hosted-request-input.js";
import { readReviewStatusPassFailure } from "./status-pass-failure.js";

import { selectReviewSources } from "./policy/review-source-eligibility.js";
import { projectLaterReviewStatus, projectSingletonLocalCoverageRefusal, projectReviewSourceRefusal } from "./status-driver-refusal.js";
import type { ReviewStatusRoute } from "./status-route.js";
import { readGitCandidateTargetBase } from "../../lib/work-unit/git-candidate-effective-target.js";
import type { SingletonPublicationBoundary } from "../../lib/store/kinds/review/integration-boundary/singleton.js";
import { createHostedReservationDischargeReader } from "./policy/hosted-reservation-discharge.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { resolveReviewInvocation, type ReviewInvocationContext, type ReviewInvocationInput } from "./runtime/invocation.js";
import { createReviewCompositionContext } from "./runtime/composition-context.js";
import type { CandidateManagedRecordV1 } from "../../lib/work-unit/candidate-attestation.js";
import { createRepositoryReviewResultReader } from "./hosts/local/review-result-reader-composition.js";
import { readLaneProgressOwner, readLaneResponsePerformance, type LanePolicyAttempt } from "./lane-progress.js";
import { resolveConfiguredLanePolicy } from "./policy/lane-policy-config.js";
import {
  resolveEvidenceBoundSingletonHostedReservationPolicy,
} from "./policy/hosted-reservation-admission.js";
import type { HostedReservationDischarge, HostedReservationDischargeReader } from
  "./policy/hosted-reservation-discharge.js";
import { createSingletonStandardReviewReservation, type StandardReviewReservationV1 } from "./policy/integration-boundary-locus.js";
import { isOwedCompletePassBlocker, readOwedCompletePass, type OwedCompletePass } from "./runtime/owed-complete-pass.js";
import { composeSingletonReviewObligation, type RoutedReviewObligation } from "./status.js";
import { settledReviewDetail, type ReviewStatusPolicyJudgment } from "./status-judgment.js";
import { readHeldAdditionalPass } from "../../lib/store/kinds/review/decision/held-additional-pass.js";
import { composeNativePublishedStatusGrants } from "./runtime/native-published-status-grants.js";
import { projectAcceptedStopStatus, readAcceptedStopComparison } from "./runtime/accepted-stop-policy.js";
import { compareStandingReview } from "./runtime/standing-review-comparison.js";
import { laterCodeReadBasis, owesLaterReadOnPullRequest, readReviewClosure } from "./runtime/review-closure.js";
import { completePassContext } from "./policy/review-next-pass-schema.js";
import type { OwedPullRequestRead } from "./runtime/owed-hosted-read-request.js";
import { workUnitPathTreatmentContext } from "../../lib/base-drift/current-adapters.js";
import { readLocalReviewBaseTip } from "./hosts/local/repository-target.js";
import { singletonPublicationLineage } from "./runtime/singleton-publication.js";
import { createReviewOutcomePort } from "../../lib/store/kinds/review/outcome/access.js";
import { OpenCodeLookSchema, type ReviewClosure } from "./review-closure-schema.js";
import type { OwnerIdentity } from "../../lib/store/identity.js";
import { resolveNativeStatusPassJudgment } from "./runtime/native-status-pass-judgments.js";
import { deriveHostedReviewTarget } from "./policy/hosted-review-target.js";
import { readHeldSingletonPass } from "./runtime/hosted-invocation.js";
import { spineRemedy } from "../integration/spine-refusal.js";
import { reviewAttemptLaunchRequestId } from "../../lib/store/kinds/review/launch/request-id.js";
import { bindNativeReviewOperationReference } from "./core/review-operation-reference.js";
import { bindReviewSourceReference } from "./core/review-source-reference.js";
import { hostedAwaitAction, hostedRequestHandleMatchesProgress } from "./hosted/request.js";
import { projectHostedFinding } from "./hosted/await.js";

/** disclose the applicable stop on an exact singleton status target */
export async function readSingletonAcceptedStopStatus(input: ReviewInvocationInput & {
  headSha: string; baseTipSha?: string; baseRef?: string;
}): Promise<RoutedReviewObligation | undefined> {
  const { store, workItem: owner, projectId } = resolveReviewInvocation(input);
  if (!store.capabilities.stateOffBranch || owner === undefined) return undefined;
  const coordinates = { ...input, store, owner, repositoryId: await projectId() };
  if (await readHeldAdditionalPass(coordinates) !== undefined) return undefined;
  const stopComparison = await readAcceptedStopComparison(coordinates);
  return readAcceptedStopStatus(coordinates, stopComparison, "singleton");
}

/** state an accepted stop on an open pull request, with whatever the merge still waits for under it */
export async function readAcceptedStopStatus(input: Parameters<typeof projectAcceptedStopStatus>[0]
  & Omit<Parameters<typeof readStatusClosure>[0], "hasPullRequest">,
stopComparison: Awaited<ReturnType<typeof readAcceptedStopComparison>>, route: "singleton" | "errand") {
  const accepted = await projectAcceptedStopStatus(input, stopComparison);
  if (accepted?.state !== "settled") return accepted;
  const closure = await readStatusClosure({ ...input, stopComparison, ownerAccepted: true, hasPullRequest: true, dropsEarlierReads: route === "errand" });
  return projectStatusClosure(closure.blockers[0], accepted, route);
}

/** assess the live review before replacing an older singleton publication boundary */
export async function readOlderSingletonStatus(input: ReviewInvocationInput & ReviewInvocationContext & {
  owner: OwnerIdentity; headSha: string; baseTipSha?: string; baseRef: string;
}): Promise<RoutedReviewObligation> {
  const { owner } = input;
  const workUnit = owner.name;
  const comparison = await compareStandingReview({
    ...input, owner, outcomes: createReviewOutcomePort(input.store, owner),
    repositoryId: await input.projectId(), currentHeadSha: input.headSha,
    readBaseTip: () => readLocalReviewBaseTip(input), treatmentContext: workUnitPathTreatmentContext(workUnit),
  });
  const command = `arc review pre-publication ${workUnit}`;
  const prepare = `Run ${command} from the linked checkout.`;
  const continuation = { state: "review-required" as const, comparison,
    prePublicationAction: { kind: "continue-review" as const, command, interactionText: prepare } };
  switch (comparison.kind) {
    case "carries":
      return { ...continuation, detail: `The last read carries. ${prepare}` };
    case "none":
      return { ...continuation, detail: `No standing read covers the current head. ${prepare}` };
    case "difference":
    case "conflicted-reapplication":
      return { ...continuation, detail: `The difference from the last read needs review. ${prepare}` };
    case "reconcile-first":
      return { state: "blocked", comparison, detail: `${comparison.detail} ${comparison.remedy} ${prepare}` };
    case "could-not-run":
      return { state: "blocked", comparison, detail: `${comparison.detail} ${comparison.recovery.remedy} ${prepare}` };
  }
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

async function projectHeldSingletonDischarge(input: ReviewInvocationInput & Pick<PublishedSingletonInput, "reservation" | "judgment">,
  discharge: HostedReservationDischarge):
Promise<HostedReservationDischarge> {
  const grant = input.judgment?.additionalPassAuthorization;
  if (grant === undefined || discharge.awaitAction !== undefined || discharge.localResumeAction !== undefined
    || discharge.responsePlan !== undefined) return discharge;
  const configured = input.reservation.sources;
  const store = createReviewCompositionContext(input).family.ports.inFlight;
  const progress = await store.nativeFacts?.readLaunchedPassProgress?.();
  return { ...projectCompletePass(discharge, progress?.completePasses ?? 0), discharged: false,
    detail: "The Owner's complete pass is still owed.", nextSource: discharge.nextSource ?? configured[0] ?? null,
    completedPasses: grant.completedPasses, passNumbers: { next: grant.nextPass },
    requestAttempts: discharge.requestAttempts ?? [], applicabilityAuthority: undefined,
  };
}

/** a discharge whose next look is a complete pass of its own, with no fix check offered and no earlier look's reader rule */
function projectCompletePass(discharge: HostedReservationDischarge, completePasses: number): HostedReservationDischarge {
  return { ...discharge, requestCoverage: "complete", correctionScope: undefined, coverageSelectionAction: undefined,
    nextPassContext: completePassContext(completePasses) };
}

async function resolveSingletonRequest(
  input: Omit<PublishedSingletonInput, "record" | "recordVersion">,
  discharge: HostedReservationDischarge,
  dischargeInput: Parameters<HostedReservationDischargeReader>[0],
): Promise<NonNullable<Parameters<typeof composeSingletonReviewObligation>[0]["request"]>> {
  if (discharge.nextSource === null) throw new Error("The singleton review source is unavailable.");
  const { publisher, family, projectId } = createReviewCompositionContext(input);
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
  const launches = family.mode === "stored" && input.workItem !== undefined;
  return {
    launches,
    wholeTarget: launches && (input.judgment?.additionalPassAuthorization?.basis !== undefined
      || await recordedHostedScope(input, await projectId())),
    localCodeReaderUnavailable: input.judgment?.localCodeReaderUnavailable,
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
    const detail = `Run arc review pre-publication ${boundary.workUnit} to establish publication at this head.`;
    return { state: "blocked", scope: "singleton", detail, publicationRemedy: spineRemedy("Status reads review at the head publication was settled for.",
      "Settle publication at this head", ["arc", "review", "pre-publication", boundary.workUnit]) };
  }
  if (boundary.locus === "review-pending") return { state: "review-required",
    detail: "Pre-publication review is in progress.", prePublicationAction: boundary.nextAction };
  if (input.judgment?.ceilingOverride !== undefined || input.judgment?.additionalPassAuthorization !== undefined) {
    input = { ...input, judgment: await readSingletonStatusGrants(input) };
  }
  const failure = await readHeadBoundSingletonPassFailure(input);
  if (failure !== null) return failure;
  const accepted = input.judgment?.additionalPassAuthorization === undefined
    ? await readSingletonAcceptedStopStatus({ ...input, headSha: target.headSha }) : undefined;
  if (accepted !== undefined) return accepted;
  const { later, ...closureStatus } = await readSingletonLaterStatus(input);
  if (later !== undefined) return later;
  const { owedPass, heldPass, blocker } = closureStatus;
  const reservation = boundary.reservation ?? reserveOwedPass(input, heldPass ?? owedPass);
  if (reservation === null) {
    return await readSingletonClosureIntervention(input, blocker)
      ?? projectStatusClosure(blocker, { state: "settled", detail: settledReviewDetail("No hosted review was reserved across publication.",
        closureStatus.creditedSource, input.judgment?.sourceId) }, "singleton");
  }
  return readReservedHeadStatus(input, reservation, closureStatus);
}

async function readReservedHeadStatus(input: Parameters<typeof readHeadBoundSingletonStatus>[0],
  reservation: StandardReviewReservationV1, { owedRead, owesLaterRead, owedPass, blocker }: SingletonLaterStatus): Promise<RoutedReviewObligation> {
  const { boundary, target } = input;
  const { settings } = await readConfigSettings(input.cwd);
  const base = await readGitCandidateTargetBase({ ...input, revision: target.headSha,
    baseBranch: settings["branch.base"], baseRevision: input.baseTipSha });
  if (base.status !== "resolved") return { state: "blocked", detail: base.detail };
  const readDischarge = createHostedReservationDischargeReader({ ...input, observedBaseTipSha: input.baseTipSha,
    localCodeReaderUnavailable: input.judgment?.localCodeReaderUnavailable });
  const dischargeInput = { reservation, baseRevision: base.base, approvedHead: target.headSha, changeRequest: target,
    singletonOwnerUid: boundary.ownerUid };
  const read = await readDischarge(dischargeInput);
  const observed = owedPass !== undefined ? projectOwedPassDischarge(read, reservation)
    : owesLaterRead === true ? projectOwedReadDischarge(read, reservation, owedRead) : read;
  const judgment = await readSingletonStatusGrants(input, { baseRevision: base.base, coverage: observed.requestCoverage });
  const discharge = judgment?.additionalPassAuthorization?.basis === undefined ? observed
    : await projectHeldSingletonDischarge({ ...input, reservation, judgment }, observed);
  const request = !discharge.discharged && discharge.nextSource !== null
    ? await resolveSingletonRequest({ ...input, judgment, reservation, readDischarge, settings, workUnit: boundary.workUnit,
      baseRevision: base.base }, discharge, dischargeInput)
    : undefined;
  const obligation = composeSingletonReviewObligation({
    statusRoute: input.statusRoute, namedSource: input.judgment?.sourceId, discharge, request,
    owedRead,
    publication: { workUnitId: boundary.workUnit, ownerUid: boundary.ownerUid, headSha: boundary.headSha },
  });
  return obligation.state === "settled" ? projectStatusClosure(blocker, obligation, "singleton") : obligation;
}

async function readHeadBoundSingletonPassFailure(input: Parameters<typeof readHeadBoundSingletonStatus>[0]) {
  const context = createReviewCompositionContext(input);
  if (context.family.mode !== "stored" || context.workItem === undefined) return null;
  const { headSha } = input.target;
  return readReviewStatusPassFailure({ ...input, ...context, route: input.statusRoute, headSha,
    repositoryId: await context.projectId(), operationStore: context.family.ports.inFlight,
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: input.boundary.ownerUid, headSha } });
}

/** read the next act's closure at the head already bound by status */
export function readStatusClosure(input: Parameters<typeof readReviewClosure>[0] & {
  headSha: string; hasPullRequest: boolean;
}): Promise<ReviewClosure> {
  return readReviewClosure({ ...input, act: input.hasPullRequest ? "merge" : "publish",
    expectedHeadSha: input.headSha, readHead: () => Promise.resolve(input.headSha), readOnly: true });
}

/** give the first closure blocker precedence over settlement, retaining any standing stop */
export function projectStatusClosure(blocker: ReviewClosure["blockers"][number] | undefined,
  settled: RoutedReviewObligation, route: "singleton" | "ahead" | "errand"): RoutedReviewObligation {
  if (blocker === undefined) return settled;
  const state = "blocked" as const;
  const detail = blocker.remedy;
  const risk = "acceptedStop" in settled ? { acceptedStop: settled.acceptedStop, comparison: settled.comparison } : {};
  const reading = { state, detail: "acceptedStop" in risk ? settled.detail + " " + detail : detail, ...risk };
  if (route === "ahead") {
    const laterRead = "laterRead" in blocker ? blocker.laterRead : undefined;
    if (laterRead?.kind === "local") return { ...reading, state: "review-required", laterRead };
    if (laterRead?.kind === "hosted") return { ...reading, laterRead,
      detail: "The current checkout head must be published on the pull request first. " + reading.detail };
  }
  const open = OpenCodeLookSchema.safeParse(blocker);
  if (route === "errand" && open.success) return { ...reading, scope: "errand", openLook: open.data };
  if ("acceptedStop" in risk) return reading;
  return route === "singleton" ? { state, detail, scope: "singleton", closureBlocker: blocker } : { state, detail };
}

async function readSingletonClosureIntervention(input: Parameters<typeof readHeadBoundSingletonStatus>[0],
  blocker: ReviewClosure["blockers"][number] | undefined): Promise<RoutedReviewObligation | undefined> {
  const { workItem, target, boundary } = input;
  if (workItem === undefined || blocker?.headSha !== target.headSha
    || (blocker.kind !== "code-read-pending" && blocker.kind !== "findings-undisposed")) return undefined;
  const { family, projectId } = createReviewCompositionContext(input);
  const repositoryId = await projectId();
  const progress = await readLaneProgressOwner(family.ports.inFlight, { repositoryId, headSha: target.headSha, lane: "standard",
    lineage: singletonPublicationLineage(boundary.ownerUid, target.headSha) });
  const attempt = progress?.attempts.find(candidate => blocker.kind === "code-read-pending"
    ? reviewAttemptLaunchRequestId(candidate) === blocker.requestId : candidate.attemptId === blocker.producerId);
  if (blocker.kind === "code-read-pending") {
    return projectHostedStatusAwait(attempt, { repositoryId, workItem, target, scope: "singleton", detail: blocker.remedy });
  }
  const hosted = attempt?.hosted;
  if (hosted?.sealedResult?.outcome !== "findings" || progress === null) return undefined;
  const obligation = { state: "review-required" as const, scope: "singleton" as const, detail: blocker.remedy };
  const attemptRef = bindReviewSourceReference({ repositoryId, workItem, operationId: progress.operationId,
    kind: "hosted", durableRef: blocker.producerId });
  return { ...obligation, responsePlan: { schemaVersion: 1, target: hosted.reviewTarget, source: { kind: "hosted", attemptRef },
    findings: hosted.sealedResult.findings.map(projectHostedFinding) } };
}

/** carry the acknowledged await only if the pending attempt and the observed pull request bind the same request */
export function projectHostedStatusAwait(attempt: Pick<LanePolicyAttempt, "outcome" | "hosted"> | undefined, input: {
  repositoryId: string; workItem?: OwnerIdentity; target: PublishedSingletonInput["target"];
  scope: "singleton" | "errand"; detail: string;
}): RoutedReviewObligation | undefined {
  if (attempt?.outcome !== "pending" || attempt.hosted === undefined) return undefined;
  const { handle } = attempt.hosted;
  if (handle === undefined || !hostedRequestHandleMatchesProgress(handle, attempt.hosted)) return undefined;
  const { target, repositoryId, workItem, scope, detail } = input;
  if (handle.target.headSha !== target.headSha || handle.target.pullRequest !== target.pullRequest
    || handle.target.repository.toLowerCase() !== target.repository.toLowerCase()) return undefined;
  const ref = workItem === undefined ? undefined
    : bindNativeReviewOperationReference({ repositoryId, workItem, operationId: handle.admission.admissionId });
  return { state: "review-required", scope, detail, awaitAction: hostedAwaitAction(handle, ref) };
}

/** the later read status names first, else the read the closure owes on the pull request, which its request runs */
async function readSingletonLaterStatus(input: Parameters<typeof readHeadBoundSingletonStatus>[0]): Promise<SingletonLaterStatus> {
  if (input.workItem === undefined) return {};
  const bound = resolveReviewInvocation(input);
  const headSha = input.target.headSha;
  const repositoryId = await bound.projectId();
  const closure = await readStatusClosure({ ...input, ...bound, owner: input.workItem, repositoryId, headSha, hasPullRequest: true,
    baseTipSha: input.baseTipSha, localCodeReaderUnavailable: input.judgment?.localCodeReaderUnavailable });
  const { settings } = await readConfigSettings(input.cwd);
  const { sources, maxPasses } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const outstanding = input.judgment?.additionalPassAuthorization === undefined ? laterCodeReadBasis(closure) : undefined;
  // with review off an unread difference owes nothing, while an approved fix keeps the read it was given
  const laterRead = outstanding === "difference" && sources.length === 0 ? undefined : outstanding;
  // a code read ordered first by the closure keeps its route, including when fresh marks follow it
  const blocker = closure.blockers.find(candidate => !isOwedCompletePassBlocker(candidate, headSha));
  const otherwiseBlocked = blocker !== undefined && blocker.kind !== "code-fix-read-owed"
    && !(blocker.kind === "code-read-owed" && (blocker.laterRead !== undefined || closure.owedOnPullRequest !== undefined));
  if (laterRead === undefined || otherwiseBlocked) {
    const coordinates = { cwd: input.cwd, store: bound.store, owner: input.workItem, closure, headSha };
    const owedPass = await readOwedCompletePass(coordinates);
    const heldPass = input.boundary.reservation === null ? await readHeldSingletonPass(coordinates) : undefined;
    return { creditedSource: closure.creditedLook?.sourceId, owedPass, heldPass, blocker: blocker ?? closure.blockers[0],
      owedRead: closure.owedOnPullRequest,
      owesLaterRead: !otherwiseBlocked && owesLaterReadOnPullRequest(closure, headSha) };
  }
  const passes = await createReviewCompositionContext(input).family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.();
  const published = { scope: "singleton" as const, passes, maxPasses, wholeTarget: await recordedHostedScope({ ...bound, workItem: input.workItem }, repositoryId) };
  const judgment = await readSingletonStatusGrants(input);
  return { later: projectLaterReviewStatus({ ...judgment, sources, target: input.target, laterRead, route: input.statusRoute,
    published }) };
}

type SingletonLaterStatus = {
  creditedSource?: string;
  later?: RoutedReviewObligation; owedRead?: OwedPullRequestRead; owesLaterRead?: boolean; owedPass?: OwedCompletePass;
  heldPass?: OwedCompletePass; blocker?: ReviewClosure["blockers"][number];
};

/** the reservation a complete pass still owed at the published head takes, where publication reserved none */
function reserveOwedPass(input: Pick<Parameters<typeof readHeadBoundSingletonStatus>[0], "boundary" | "target">,
  owed: OwedCompletePass | undefined): StandardReviewReservationV1 | null {
  const first = owed?.sources[0];
  return owed === undefined || first === undefined ? null : createSingletonStandardReviewReservation({
    ownerUid: input.boundary.ownerUid, repository: input.target.repository, headSha: input.target.headSha,
    sourceId: first, sources: owed.sources, obligation: owed.terms });
}

/** a reservation whose lane still owes a complete pass, unless a review it has under way or a response comes first */
function projectOwedPassDischarge(read: HostedReservationDischarge, reservation: StandardReviewReservationV1): HostedReservationDischarge {
  if (read.awaitAction !== undefined || read.localResumeAction !== undefined || read.responsePlan !== undefined) return read;
  return { ...projectCompletePass(read, read.nextPassContext?.completePasses ?? 0), discharged: false,
    detail: "The last complete pass found something critical or major, so the lane takes another.",
    nextSource: read.nextSource ?? reservation.sources[0] ?? null };
}

/** a reservation at a head whose launch left a changed head's read to the pull request, where its first listed reviewer takes it */
function projectOwedReadDischarge(read: HostedReservationDischarge, reservation: StandardReviewReservationV1,
  owedRead: OwedPullRequestRead | undefined): HostedReservationDischarge {
  const complete = projectCompletePass(read, read.nextPassContext?.completePasses ?? 0);
  if (read.discharged || read.awaitAction !== undefined || read.localResumeAction !== undefined || read.responsePlan !== undefined) return complete;
  return { ...complete, detail: "The launch at this head left its code read to the pull request, where it runs as a complete review.",
    nextSource: read.nextSource ?? owedRead?.sources[0] ?? reservation.sources[0] ?? null };
}

async function readSingletonStatusGrants(input: Parameters<typeof readHeadBoundSingletonStatus>[0],
  observed?: { baseRevision: string; coverage?: "complete" | "incremental" }) {
  const { target, boundary } = input;
  const context = createReviewCompositionContext(input);
  return resolveNativeStatusPassJudgment(input, context.family.ports.inFlight, input.judgment, async () => {
    const repositoryId = await context.projectId();
    const baseRevision = observed?.baseRevision ?? await readSingletonStatusBase(input);
    const reviewTarget = await deriveHostedReviewTarget({ ...input, currentRepositoryId: repositoryId,
      approvedHeadSha: target.headSha, baseRevision });
    return { repositoryId, reviewTarget, decisionSubjectDigest: reviewTarget.targetId, candidateRecord: null,
      lineage: singletonPublicationLineage(boundary.ownerUid, target.headSha), policyTarget: target,
      requestedCoverage: observed?.coverage };
  });
}

async function readSingletonStatusBase(input: Parameters<typeof readHeadBoundSingletonStatus>[0]) {
  const { settings } = await readConfigSettings(input.cwd);
  const base = await readGitCandidateTargetBase({ ...input, revision: input.target.headSha,
    baseBranch: settings["branch.base"], baseRevision: input.baseTipSha });
  if (base.status !== "resolved") throw new Error(base.detail);
  return base.base;
}
