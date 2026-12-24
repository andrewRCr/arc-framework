/** Production assembly for approved review dispositions. */
import { countVerifiedMaterialFindings } from "../core/review-convergence.js";
import { currentApprovedDispositionNode } from "../core/advisory-records.js";
import { readRunnableCompleteSources } from "./hosted-request-observation.js";
import { selectLaterReviewSource } from "../policy/review-source-eligibility.js";

import { readReviewLaneHistory } from "./lane-history.js";
import { deriveNextPassFacts } from "../policy/next-pass-facts.js";
import { readSubmissionBoundaryVersioned } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import { resolveIncrementalCoverageBasis } from "../policy/incremental-coverage-basis.js";
import { readIncrementalPredecessorResponseEvidence } from "../policy/review-policy-evidence.js";
import { readStandardPassCounts } from "./lane-pass-counts.js";
import { confirmReviewCorrectionLeg, deriveReviewNextPassContext } from "../policy/review-next-pass.js";
import type { EvidenceBoundReviewPolicyDependencies } from "../policy/review-policy-evidence.js";
import type { ReviewPolicyCommandRequest } from "../policy/review-policy-driver.js";


import { createCandidateResponseHeadContinuationReader, confirmCandidateResponseHeadContinuation } from "./candidate-response-head-continuation.js";
import { readFile } from "node:fs/promises";

import { canonicalize } from "../../../lib/kernel/canonical/canonical-json.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { exportWorkUnitSpec } from "../../../lib/work-unit/design-export.js";
import { resolveCommitInterlock, resolvePushInterlock } from "../../../lib/config/resolved-settings.js";
import {
  projectTransientInFlightRead,
  readTransientInFlightIndexes,
} from "../../../lib/errand/record.js";
import type { GitExec } from "../../../lib/git/exec.js";
import type { ApprovedDispositionRecordReader } from "../core/ports.js";
import { parseReviewSourceReferenceForOwner } from "../core/review-source-reference.js";
import { reviewSourceProducer, selectedSourceOwner } from "./source-invocation.js";
import { ReviewContinuationReferenceError } from "./continuation-invocation.js";
import type { RawGitExec } from "../../../lib/git/exec.js";
import { RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import type { DeliveryReviewMemberVehicle } from "../../../lib/delivery/review-vehicle.js";
import { getFrameworkVersion } from "../../../lib/version.js";
import {
  readCandidateRecordVersioned,
  writeCandidateRecord,
} from "../../../lib/store/kinds/review/candidate/access.js";
import { resolveCandidateRecordRelativePath } from "../../../lib/store/kinds/review/paths.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { responseLaunchReaders } from "./response-look-facts.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationContext } from "./invocation.js";
import {
  CandidateManagedRecordV1Schema,
  type CandidateManagedRecordV1,
} from "../../../lib/work-unit/candidate-attestation.js";
import {
  projectGitCandidateEffectiveTarget,
  readGitCandidateTargetBase,
} from "../../../lib/work-unit/git-candidate-effective-target.js";
import {
  CandidateSubjectUncollectableError,
  collectGitCandidateSubject,
  collectUnstagedReviewablePaths,
} from "../../../lib/work-unit/git-candidate-subject.js";
import { confirmCurrentDispositionSet } from "../hosts/local/disposition-record-store.js";
import { NativeApprovedDispositionRecordStore } from "./native-disposition-store.js";
import {
  bindHostedAttemptDisposition,
  captureConditionalNextPassAuthorization,
  HostedDispositionSupersessionError,
  inspectConditionalNextPassInvalidation,
  inspectHostedAttemptDispositionSupersession,
  invalidateConditionalNextPassAuthorization,
  recordLaneResponsePerformance,
  readLaneResponsePerformance,
  settleLaneAttempt,
  supersedeHostedAttemptDisposition,
  withdrawConditionalNextPassAuthorization,
} from "../lane-progress.js";
import { createRepositoryReviewResultReader } from
  "../hosts/local/review-result-reader-composition.js";
import { readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { LocalReviewAuthorityError } from "../hosts/local/review-authority.js";
import { ReviewVehicleUnresolvedError } from "../../../lib/store/kinds/review/errors.js";
import { RepositoryDeliveryMemberLookup } from "../hosts/local/delivery-member-lookup.js";
import {
  composeDeliveryMemberTarget,
  confirmLocalReviewCorrectionTarget,
  deriveLocalReviewTarget,
  deriveLocalReviewTargetFromCoordinates,
  LocalTargetDerivationError,
  readLocalReviewBaseTip,
} from "../hosts/local/repository-target.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import { readLiveReviewVehicle } from "../../../lib/store/kinds/review/live-vehicle.js";
import { readStopsWithFixWithdrawals, stopNamesCodeFixSet } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { readLifecycleMetaFields, readWorkUnit } from "../../../lib/store/lifecycle-write.js";
import { projectLaneRejections } from "../lane-read.js";
import { RespondCommandError, type RespondCommandDependencies } from "./respond-command.js";
import { createLocalPrepareDependencies } from "./local-prepare-composition.js";
import { createLocalReviewCandidateReader } from "./local-review-candidate-reader.js";
import {
  resolveCandidateMutationOwner,
  resolveCompletedCandidateOwners,
} from "../../../handlers/candidate-mutation-owner.js";
import { ownsBoundCandidate, readRespondCandidate, selectRespondCandidateWorkUnits } from "./respond-candidate-selection.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { resolveEvidenceBoundReviewPolicyContinuation } from
  "../policy/review-policy-evidence.js";
import {
  confirmDeliveryMemberIncrementalApplicability,
  confirmNonDeliveryIncrementalApplicability,
} from
  "../policy/local-review-coverage-selection.js";
import {
  confirmNoPullRequestCandidatePriorProducer,
  createPreBindingDeliveryReviewTargetDependencies,
} from
  "../policy/pre-publication-composition.js";
import { composePreBindingDeliveryReviewTargets } from
  "../policy/pre-publication-delivery-targets.js";
import type { ReviewResult } from "../core/review-result.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { resolveChangeRequest } from "../change-request.js";
import { confirmIncrementalPredecessorApplicability } from
  "../policy/hosted-reservation-support.js";
import type { IncrementalPredecessorApplicability } from
  "../policy/incremental-coverage-basis.js";
import { stageSingletonPublicationResponse } from "./singleton-publication-response.js";
import { usesLaunchedReviewAuthority } from "./accepted-stop-policy.js";
import { requireCandidateReviewVehicle } from "./singleton-publication.js";
import { rethrowNativeRefusal } from "../../../lib/store/native-refusal.js";

/**
 * Report a subject the branch and its base leave uncollectable under the boundary's own precondition type.
 *
 * The projection raises this condition rather than returning it, so a caller awaiting it beside the
 * collection never reaches the collection's own arm. Naming it here keeps the reader told which repository
 * condition stopped the derivation instead of that something failed.
 */
function rethrowUncollectableSubject(error: unknown): never {
  if (error instanceof CandidateSubjectUncollectableError) {
    throw new LocalTargetDerivationError("ambiguous-merge-base", error.message);
  }
  throw error;
}

/** Bind local policy coordinates to the live branch and change request, as local admission does. */
export async function resolveRespondPolicyTarget(
  input: ReviewInvocationInput,
  current: ReviewResult,
  baseRef: string,
): Promise<{ repository: string; pullRequest: number | null } | null> {
  if (current.kind === "hosted") return current.hostedTarget;
  return resolveRespondLocalPolicyTarget(input, current.repositoryId, current.target.headSha, baseRef);
}

/** observe the current branch's pull request for a checkout-bound response */
export async function resolveRespondLocalPolicyTarget(input: ReviewInvocationInput, repositoryId: string,
  headSha: string, baseRef: string): Promise<{ repository: string; pullRequest: number | null } | null> {
  const branch = (await input.exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: input.cwd,
  })).stdout.trim();
  if (branch === "" || branch === "HEAD") return null;
  const changeRequest = await resolveChangeRequest({
    headRef: branch,
    headSha,
    baseRef,
  }, createGhChangeRequestResolutionPort(input.exec, input.cwd));
  if (changeRequest.state === "blocked" || changeRequest.state === "ambiguous") return null;
  if (changeRequest.state === "none") {
    return { repository: `local/${repositoryId}`, pullRequest: null };
  }
  return {
    repository: changeRequest.targetRef.repository,
    pullRequest: changeRequest.state === "open" ? changeRequest.candidate.number : null,
  };
}

/** Observe the exact planned or bound member while D4 reads both contribution endpoints. */
async function confirmRespondDeliveryMemberApplicability(input: {
  readonly repository: ReviewInvocationInput;
  readonly predecessor: ReviewResult;
  readonly current: ReviewResult;
  readonly lineage: Extract<ReviewResult["admission"]["lineage"], { kind: "delivery-member" }>;
  readonly pullRequest: number | null;
  readonly baseRef: string;
  readonly rawGit: RawGitExec;
  readonly deliveryMembers: RepositoryDeliveryMemberLookup;
  readonly privateDeliveryTargets: ReturnType<typeof createPreBindingDeliveryReviewTargetDependencies>;
}): Promise<IncrementalPredecessorApplicability> {
  const observeTarget = async () => {
    const { lineage } = input;
    if (input.pullRequest === null) {
      // Private members have no PR selector; verify their current planned member directly.
      const read = await composePreBindingDeliveryReviewTargets({
        workUnitId: lineage.workUnitId,
        baseRef: input.baseRef,
      }, input.privateDeliveryTargets);
      const matches = read.status === "composed" ? read.targets.filter(({ vehicle }) => (
        vehicle.planId === lineage.planId
        && vehicle.deliverableId === lineage.deliverableId
        && vehicle.workUnitId === lineage.workUnitId
      )) : [];
      const match = matches.length === 1 ? matches[0] : undefined;
      if (match === undefined) throw new Error("The private delivery member moved.");
      return match.target;
    }
    const read = await input.deliveryMembers.resolveDischargeTargets(lineage.workUnitId);
    const matches = read.status === "resolved" ? read.targets.filter((member) => (
      member.planId === lineage.planId
      && member.deliverableId === lineage.deliverableId
      && member.workUnitId === lineage.workUnitId
      && member.changeRequestId === String(input.pullRequest)
    )) : [];
    const match = matches.length === 1 ? matches[0] : undefined;
    if (match === undefined) throw new Error("The hosted delivery member moved.");
    return composeDeliveryMemberTarget({
      exec: input.repository.exec,
      cwd: input.repository.cwd,
      baseRef: input.baseRef,
      repositoryId: input.current.target.repositoryId,
      member: match,
    });
  };
  return confirmDeliveryMemberIncrementalApplicability({
    predecessor: input.predecessor,
    currentTarget: input.current.target,
    currentLineage: input.lineage,
    exec: input.rawGit,
    observeTarget,
  });
}

function samePinnedMember(
  member: { planId: string; deliverableId: string; workUnitId: string; head: string },
  vehicle: DeliveryReviewMemberVehicle,
): boolean {
  return member.planId === vehicle.planId
    && member.deliverableId === vehicle.deliverableId
    && member.workUnitId === vehicle.workUnitId
    && member.head === vehicle.head;
}

async function observePublicPinnedMember(input: {
  result: ReviewResult;
  vehicle: DeliveryReviewMemberVehicle;
  pullRequest: number;
  exec: GitExec;
  cwd: string;
  deliveryMembers: RepositoryDeliveryMemberLookup;
}): Promise<ReviewResult["target"] | null> {
  const read = await input.deliveryMembers.resolveDischargeTargets(input.vehicle.workUnitId);
  const matches = read.status === "resolved" ? read.targets.filter((member) =>
    samePinnedMember(member, input.vehicle)
    && member.changeRequestId === String(input.pullRequest)) : [];
  if (matches.length !== 1 || matches[0] === undefined) return null;
  return await composeDeliveryMemberTarget({
    exec: input.exec,
    cwd: input.cwd,
    baseRef: input.result.target.baseRef,
    repositoryId: input.result.target.repositoryId,
    member: matches[0],
  });
}

function pinnedCorrectionMember(result: ReviewResult): {
  vehicle: DeliveryReviewMemberVehicle; pullRequest: number;
} | null {
  const lineage = result.admission.lineage;
  if (result.target.kind !== "delivery-member" || lineage.kind !== "delivery-member") return null;
  const coordinates = result.kind === "hosted" ? { vehicle: result.vehicle, target: result.hostedTarget } : result.deliveryAdmission;
  const vehicle = coordinates?.vehicle;
  return vehicle !== undefined
    && vehicle.planId === lineage.planId
    && vehicle.deliverableId === lineage.deliverableId
    && vehicle.workUnitId === lineage.workUnitId
    && vehicle.head === result.target.headSha && coordinates !== undefined
    ? { vehicle, pullRequest: coordinates.target.pullRequest } : null;
}

/** Re-observe the planned member itself; a successor checkout may have a different HEAD. */
async function observePinnedCorrectionMember(input: {
  readonly result: ReviewResult;
  readonly exec: GitExec;
  readonly cwd: string;
  readonly deliveryMembers: RepositoryDeliveryMemberLookup;
}): Promise<ReviewResult["target"] | null> {
  const member = pinnedCorrectionMember(input.result);
  if (member === null) return null;
  try {
    return await observePublicPinnedMember({ ...input, ...member });
  } catch (error) {
    rethrowNativeRefusal(error);
    return null;
  }
}

/** Bind the existing contribution grounds used by response policy. */
function createRespondPolicyConfirmation(context: {
  repository: ReviewInvocationInput;
  request: Pick<ReviewPolicyCommandRequest, "target">;
  currentSettings: Awaited<ReturnType<typeof readConfigSettings>>["settings"];
  rawGit: RawGitExec;
  dispositionStore: ApprovedDispositionRecordReader;
  readResponsePerformance: NonNullable<EvidenceBoundReviewPolicyDependencies["readResponsePerformance"]>;
  deliveryMembers: RepositoryDeliveryMemberLookup;
  privateDeliveryTargets: ReturnType<typeof createPreBindingDeliveryReviewTargetDependencies>;
  readObservedBaseTip: () => Promise<string>;
}): NonNullable<EvidenceBoundReviewPolicyDependencies["confirmIncrementalApplicability"]> {
  const { repository: input, request, currentSettings, rawGit, deliveryMembers, privateDeliveryTargets } = context;
  return async (predecessor, current) => {
    if (current.target.kind === "delivery-member"
      && canonicalize(predecessor.target) === canonicalize(current.target)) {
      return confirmIncrementalPredecessorApplicability({ predecessor, current,
        dispositionStore: context.dispositionStore, readResponsePerformance: context.readResponsePerformance });
    }
    const policyTarget = await resolveRespondPolicyTarget(
      input, current, currentSettings["branch.base"],
    );
    const targetMatches = policyTarget !== null
      && policyTarget.repository.toLowerCase() === request.target.repository.toLowerCase()
      && policyTarget.pullRequest === request.target.pullRequest;
    const lineage = current.admission.lineage;
    if (current.target.kind === "delivery-member" && lineage.kind === "delivery-member") {
      return confirmReviewCorrectionLeg({ predecessor, currentTarget: current.target,
        currentLineage: lineage, currentResult: current, dispositionStore: context.dispositionStore,
        readResponsePerformance: context.readResponsePerformance,
        confirmGrounds: () => !targetMatches ? Promise.resolve("unavailable" as const) : confirmRespondDeliveryMemberApplicability({
        repository: input,
        predecessor,
        current,
        lineage,
        pullRequest: policyTarget.pullRequest,
        baseRef: currentSettings["branch.base"],
        rawGit,
        deliveryMembers,
        privateDeliveryTargets,
      }) });
    }
    const selected = await readLiveRespondCandidate(input, current, currentSettings["branch.base"]);
    const observeTarget = (observedBaseTipSha?: string) => deriveLocalReviewTarget({
      exec: input.exec,
      cwd: input.cwd,
      baseRef: currentSettings["branch.base"],
      repositoryId: current.target.repositoryId,
      observedBaseTipSha,
      readObservedBaseTip: context.readObservedBaseTip,
    });
    const confirmGrounds = async () => {
      if (!targetMatches) return "unavailable" as const;
      if (policyTarget.pullRequest === null && selected !== null) {
        return confirmNoPullRequestCandidatePriorProducer({
          cwd: input.cwd,
          workUnit: selected.workUnit,
          baseBranch: currentSettings["branch.base"],
          candidate: selected.record,
          predecessor,
          currentTarget: current.target,
          currentLineage: lineage,
          exec: input.exec,
          rawExec: rawGit,
          observeTarget,
        });
      }
      return confirmNonDeliveryIncrementalApplicability({
        stateOffBranch: input.store?.capabilities.stateOffBranch,
        predecessor,
        currentTarget: current.target,
        currentLineage: lineage,
        repository: policyTarget.repository,
        pullRequest: policyTarget.pullRequest,
        candidate: selected?.record ?? null,
        exec: rawGit,
        observeTarget,
      });
    };
    return confirmReviewCorrectionLeg({ predecessor, currentTarget: current.target, currentLineage: lineage,
      currentResult: current, dispositionStore: context.dispositionStore,
      readResponsePerformance: context.readResponsePerformance,
      rangeProof: input,
      candidateProof: { candidate: selected?.record ?? null, ...input,
        baseRef: currentSettings["branch.base"], observeTarget, readObservedBaseTip: context.readObservedBaseTip }, confirmGrounds });
  };
}

async function readRespondPolicyNextPassContext(context: {
  input: ReviewInvocationInput;
  request: ReviewPolicyCommandRequest;
  confirmedProducerTarget: ReviewResult["target"];
  prepare: Pick<ReturnType<typeof createLocalPrepareDependencies>, "operationStore">;
  policyDependencies: EvidenceBoundReviewPolicyDependencies;
  configured: { sources: readonly string[] };
  currentSettings: Awaited<ReturnType<typeof readConfigSettings>>["settings"];
  readObservedBaseTip: () => Promise<string>;
  launched?: Awaited<ReturnType<NonNullable<RespondCommandDependencies["readLaunchedPassProgress"]>>>;
}) {
  const { input, request, confirmedProducerTarget, prepare, policyDependencies, configured, currentSettings } = context;
  const terminal = request.attempts.at(-1);
  const predecessor = terminal?.outcome === "clean" || terminal?.outcome === "findings"
    ? await policyDependencies.resultReader.readResult(terminal.reviewOperationId) : null;
  const selected = predecessor === null ? null : await readLiveRespondCandidate(input, predecessor, currentSettings["branch.base"]);
  const lineage = predecessor?.admission.lineage ?? { kind: "head-bound" as const, vehicleKind: "review-target" as const,
    vehicleIdentity: confirmedProducerTarget.targetId, headSha: confirmedProducerTarget.headSha };
  const { completePasses } = await readStandardPassCounts({ ...input, store: prepare.operationStore, reviewRecordStore: input.store, workItem: input.workItem,
    repositoryId: confirmedProducerTarget.repositoryId, headSha: confirmedProducerTarget.headSha,
    lineage, candidate: selected?.record });
  return deriveReviewNextPassContext({ predecessor, completePasses: context.launched?.completePasses ?? completePasses,
    headBoundLaterReads: context.launched === undefined ? undefined : true,
    completedPasses: request.completedPasses, predecessorLogicalPass: context.launched?.terminal,
    currentTarget: confirmedProducerTarget,
    currentLineage: lineage,
    standardReview: request.standardReview, resultReader: policyDependencies.resultReader,
    dispositionStore: policyDependencies.dispositionStore,
    readResponsePerformance: producer => readLaneResponsePerformance(prepare.operationStore, producer),
    confirmApplicability: policyDependencies.confirmIncrementalApplicability,
    rangeProof: input,
    deltaAdmission: { sources: configured.sources, surface: predecessor?.admission.lineage.kind === "head-bound"
      && predecessor.admission.lineage.vehicleKind === "errand" && request.target.pullRequest !== null
      ? "open-pr-errand" : "ordinary" },
    candidateProof: { candidate: selected?.record ?? null, ...input, baseRef: currentSettings["branch.base"],
      readObservedBaseTip: context.readObservedBaseTip,
      observeTarget: observedBaseTipSha => deriveLocalReviewTarget({ ...input, baseRef: currentSettings["branch.base"],
        repositoryId: confirmedProducerTarget.repositoryId, observedBaseTipSha }) },
  });
}

interface RespondPolicyContext {
  input: ReviewInvocationInput & ReviewInvocationContext;
  publisher: RepositoryGitCommonStatePublisher;
  family: ReturnType<typeof createReviewCompositionContext>["family"];
  prepare: Pick<ReturnType<typeof createLocalPrepareDependencies>, "operationStore">;
  settings: () => Promise<Awaited<ReturnType<typeof readConfigSettings>>["settings"]>;
  readObservedBaseTip: () => Promise<string>;
  readConfiguredLanePolicy: RespondCommandDependencies["readConfiguredLanePolicy"];
  rawGit: RawGitExec;
  deliveryMembers: RepositoryDeliveryMemberLookup;
  privateDeliveryTargets: ReturnType<typeof createPreBindingDeliveryReviewTargetDependencies>;
}

async function resolveRespondPolicy(context: RespondPolicyContext,
  request: ReviewPolicyCommandRequest, confirmedProducerTarget: ReviewResult["target"]) {
  const { input, publisher, family, prepare, settings, readConfiguredLanePolicy, rawGit, deliveryMembers,
    privateDeliveryTargets } = context;
  if (request.lane !== "standard") {
    throw new RespondCommandError("invalid-input", "Response policy requires the standard lane.");
  }
  const configured = await readConfiguredLanePolicy(request.lane);
  const currentSettings = await settings();
  const dispositions = family.ports.dispositions;
  const retainedSources = configured.sources.length === 0
    ? [...new Set(request.attempts.map(({ sourceId }) => sourceId))]
    : configured.sources;
  const confirmIncrementalApplicability = createRespondPolicyConfirmation({
    repository: input, request, currentSettings, rawGit, deliveryMembers, privateDeliveryTargets,
    readObservedBaseTip: context.readObservedBaseTip,
    dispositionStore: dispositions,
    readResponsePerformance: producer => readLaneResponsePerformance(prepare.operationStore, producer),
  });
  const policyDependencies: EvidenceBoundReviewPolicyDependencies = {
    ...configured,
    ...(prepare.operationStore.stateOffBranch === true ? { stateOffBranch: true } : {}),
    sources: retainedSources,
    resultReader: createRepositoryReviewResultReader(publisher, input),
    dispositionStore: dispositions,
    readResponsePerformance: (predecessor) => readLaneResponsePerformance(
      prepare.operationStore,
      predecessor,
    ),
    confirmIncrementalApplicability,
    confirmTarget: (attemptedTarget) => {
      if (canonicalize(attemptedTarget) !== canonicalize(confirmedProducerTarget)) {
        throw new Error("review producer target does not match the confirmed response target");
      }
      return Promise.resolve(confirmedProducerTarget);
    },
  };
  const terminal = request.attempts.at(-1);
  const producerId = terminal !== undefined && "reviewOperationId" in terminal ? terminal.reviewOperationId : undefined;
  const launched = producerId === undefined ? undefined
    : await prepare.operationStore.nativeFacts?.readLaunchedPassProgress?.(producerId);
  const nextPassContext = await readRespondPolicyNextPassContext({ input, request, confirmedProducerTarget,
    prepare, policyDependencies, configured, currentSettings, readObservedBaseTip: context.readObservedBaseTip, launched });
  return resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: false },
    { ...policyDependencies, selectionSources: configured.sources,
      nextPassContext,
      ...(launched === undefined ? {} : { completedTerminalPasses: launched.completedPasses,
        passNumbers: { next: launched.next, terminal: launched.terminal } }) });
}

async function readRespondProvisionalPassFacts(context: RespondPolicyContext,
  assessment: Parameters<RespondCommandDependencies["readProvisionalPassFacts"]>[0]) {
  const { input, publisher, family, prepare, settings, rawGit, deliveryMembers, privateDeliveryTargets } = context;
  const { result, proposal, configuredSources, configuredMaxPasses, localCodeReaderUnavailable } = assessment;
  const currentSettings = await settings();
  const selected = await readLiveRespondCandidate(input, result, currentSettings["branch.base"]);
  const dispositionStore = family.ports.dispositions;
  const resultReader = createRepositoryReviewResultReader(publisher, input);
  const readResponsePerformance = (producer: ReviewResult) => readLaneResponsePerformance(prepare.operationStore, producer);
  const policyTarget = result.kind === "attested-local" && result.deliveryAdmission !== undefined
    ? result.deliveryAdmission.target : await resolveRespondPolicyTarget(input, result, currentSettings["branch.base"]);
  const confirmApplicability = createRespondPolicyConfirmation({ repository: input,
    request: { target: { ...(policyTarget ?? { repository: `local/${result.repositoryId}`, pullRequest: null }), headSha: result.target.headSha } },
    currentSettings, rawGit, deliveryMembers, privateDeliveryTargets, dispositionStore, readResponsePerformance,
    readObservedBaseTip: context.readObservedBaseTip });
  const history = await readReviewLaneHistory({ store: prepare.operationStore, dispositionStore,
    resolveSupersessionAncestors: createLocalReviewCandidateReader(input).readSupersessionAncestors,
    repositoryId: result.repositoryId, headSha: result.target.headSha, lineage: result.admission.lineage,
    workUnitId: selected?.workUnit });
  const launched = result.admission.lineage.kind === "delivery-member" ? undefined
    : await prepare.operationStore.nativeFacts?.readLaunchedPassProgress?.(result.producerId);
  const boundedFindings = launched === undefined ? undefined : true;
  const counts = launched ?? await readStandardPassCounts({ ...input, store: prepare.operationStore, reviewRecordStore: input.store, workItem: input.workItem,
    repositoryId: result.repositoryId, headSha: result.target.headSha, lineage: result.admission.lineage, candidate: selected?.record });
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = result.requirement;
  const nextPassContext = await deriveReviewNextPassContext({ ...counts, predecessor: result, predecessorLogicalPass: launched?.terminal,
    headBoundLaterReads: boundedFindings,
    currentTarget: result.target, currentLineage: result.admission.lineage,
    standardReview: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count }, resultReader, dispositionStore,
    readResponsePerformance, confirmApplicability });
  const facts = await deriveNextPassFacts({ ...history, proposed: proposal, nextPassContext, launchedLooks: launched?.looks,
    target: result.target, ceiling: configuredMaxPasses, exec: rawGit });
  const workUnit = selected?.workUnit ?? (result.admission.lineage.kind === "delivery-member" ? result.admission.lineage.workUnitId : undefined);
  const boundary = workUnit === undefined ? null : (await readSubmissionBoundaryVersioned(input.cwd, workUnit, { store: input.store, exec: input.exec, owner: input.workItem })).boundary;
  const reservation = boundary?.reservation;
  const routeSources = reservation?.sources ?? configuredSources;
  const basis = await resolveIncrementalCoverageBasis(result, { resultReader, confirmApplicability, boundedFindings,
    readResponseEvidence: predecessor => readIncrementalPredecessorResponseEvidence(
      predecessor, dispositionStore, readResponsePerformance, boundedFindings) });
  const route = launched === undefined ? {} : await provisionalReaderFacts(context, {
    result, policyTarget, configuredSources, baseRef: currentSettings["branch.base"], localCodeReaderUnavailable,
  });
  const earlierFindings = launched === undefined || basis.status !== "adequate" ? [] : history.dispositions
    .filter(record => record.operationId !== result.producerId && basis.producerIds.includes(record.operationId))
    .flatMap(record => currentApprovedDispositionNode(record).approvedDisposition.dispositionSet.findings);
  // the lane read's own projection, over the looks before this one
  const { rejections: earlierRejections } = projectLaneRejections({ ...history, lineage: result.admission.lineage,
    launchedLooks: launched?.looks, dispositions: history.dispositions.filter(record => record.operationId !== result.producerId) });
  return { facts, ...route, earlierRejections, earlierMaterialFindings: countVerifiedMaterialFindings(earlierFindings),
    chainAdequate: basis.status === "adequate",
    standardReviewOff: configuredSources.length === 0 && reservation == null,
    delegatedAgentSelectable: (configuredSources.length === 0 || configuredSources.includes("delegated-agent"))
      && (routeSources.length === 0 || routeSources.includes("delegated-agent")) };
}

async function provisionalReaderFacts(context: RespondPolicyContext, facts: {
  result: ReviewResult; policyTarget: { repository: string; pullRequest: number | null } | null;
  configuredSources: readonly string[]; baseRef: string; localCodeReaderUnavailable?: true;
}) {
  const { input, family } = context;
  if (family.mode !== "stored") return {};
  const { result, configuredSources, baseRef, policyTarget, localCodeReaderUnavailable } = facts;
  const target = { ...(policyTarget ?? { repository: "", pullRequest: null }), headSha: result.target.headSha };
  const completePassSources = await readRunnableCompleteSources({ ...input, target, baseRef,
    readBaseTip: context.readObservedBaseTip, repositoryId: result.repositoryId, outcomes: family.ports.outcomes,
    sources: configuredSources, localCodeReaderUnavailable, singleton: result.admission.lineage.kind === "head-bound"
      && result.admission.lineage.vehicleKind === "singleton" });
  const hasPullRequest = target.pullRequest !== null;
  return { completePassSources, hasPullRequest, fixReader: selectLaterReviewSource({ sources: completePassSources, hasPullRequest }) };
}

async function readLiveRespondCandidate(input: ReviewInvocationInput, result: ReviewResult, baseBranch: string) {
  if (result.admission.lineage.kind !== "candidate") return null;
  await requireCandidateReviewVehicle(input, baseBranch);
  return readRespondCandidate(input, result.admission.lineage);
}

/** Bind respond to the selected backend's review records and trusted local/runtime identities. */
export function createRespondDependencies(input: ReviewInvocationInput & { rawGit?: RawGitExec }): RespondCommandDependencies {
  return createBoundRespondDependencies({ ...input, ...resolveReviewInvocation(input) });
}

function responseDispositionDependencies(input: ReviewInvocationInput & ReviewInvocationContext,
  context: Pick<ReturnType<typeof createReviewCompositionContext>, "family">,
  operationStore: ReturnType<typeof createLocalPrepareDependencies>["operationStore"]) {
  const { family } = context;
  const confirmResponseHeadContinuation = createCandidateResponseHeadContinuationReader({ ...input, dispositionStore: family.ports.dispositions, operationStore: operationStore });
  const owner = input.workItem;
  const dispositionStore = family.mode === "stored" ? new NativeApprovedDispositionRecordStore({
    store: input.store,
    readVehicle: owner === undefined ? undefined : () => readLiveReviewVehicle(input.reads?.live ?? input.store, owner),
    inFlight: operationStore, outcomes: family.ports.outcomes, evidence: family.ports.evidence,
    responses: family.ports.responses,
    readProjectId: input.projectId, now: () => new Date().toISOString(), confirmResponseHeadContinuation,
  }) : family.ports.dispositions;
  return { dispositionStore, confirmResponseHeadContinuation };
}

function codeFixWithdrawalReader(input: ReviewInvocationContext): RespondCommandDependencies["isCodeFixWithdrawn"] {
  if (!input.store.capabilities.stateOffBranch) return undefined;
  return async (result, set) => {
    const owner = result.workItem ?? input.workItem;
    if (owner === undefined || result.target.kind !== "change-set" || result.admission.lineage.kind === "delivery-member") return false;
    const stops = await readStopsWithFixWithdrawals({ store: input.store, owner, repositoryId: result.repositoryId });
    const ids = set.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
    return stops.some(stop => stopNamesCodeFixSet(stop, "withdrawals", set.dispositionSetId, ids));
  };
}

function publicationReader(input: ReviewInvocationContext): RespondCommandDependencies["awaitsPublication"] {
  const { store } = input;
  if (!store.capabilities.stateOffBranch) return undefined;
  return async result => {
    const { lineage } = result.admission;
    const owner = result.workItem ?? input.workItem;
    if (lineage.kind !== "head-bound" || lineage.vehicleKind !== "singleton" || owner === undefined) return false;
    // the unit's own record decides, as at pre-publication, since a pull request lookup misses a published unit whose head is unpushed
    const primary = unwrapReviewRecordResult(store, await readWorkUnit(store, owner.name, owner));
    return unwrapReviewRecordResult(store, readLifecycleMetaFields(primary)).state === "Active";
  };
}

function fixHeadLaunchReader(input: ReviewInvocationContext): RespondCommandDependencies["readLaunchedAt"] {
  if (!input.store.capabilities.stateOffBranch) return undefined;
  return async (result, headSha) => {
    const owner = result.workItem ?? input.workItem;
    if (owner === undefined) return false;
    return (await listReviewLaunches(input.store, owner)).some(({ value }) => value.repositoryId === result.repositoryId
      && (value.binding.kind === "singleton" ? value.binding.singleton.headSha : value.binding.headSha) === headSha);
  };
}

/** Share the response invocation's operational store with prepare, policy, and publication. */
function createBoundRespondDependencies(input: ReviewInvocationInput & ReviewInvocationContext & { rawGit?: RawGitExec }): RespondCommandDependencies {
  const { publisher, family } = createReviewCompositionContext(input);
  const rawGit = input.reads?.rawExec(input.rawGit) ?? input.rawGit ?? createRawGitExec(input.cwd);
  const prepare = createLocalPrepareDependencies(input);
  const { dispositionStore, confirmResponseHeadContinuation } = responseDispositionDependencies(
    input, { family }, prepare.operationStore);
  const deliveryMembers = new RepositoryDeliveryMemberLookup(input);
  const privateDeliveryTargets = createPreBindingDeliveryReviewTargetDependencies(input);
  let settingsPromise: ReturnType<typeof readConfigSettings> | null = null;
  const settings = async () => {
    settingsPromise ??= readConfigSettings(input.cwd);
    return (await settingsPromise).settings;
  };
  const readObservedBaseTip = async () =>
    readLocalReviewBaseTip({ ...input, baseRef: (await settings())["branch.base"] });
  const readConfiguredLanePolicy: RespondCommandDependencies["readConfiguredLanePolicy"] = async (lane) => {
    return resolveConfiguredLanePolicy({ lane, settings: await settings() });
  };
  const transitionPrefixes = (record: CandidateManagedRecordV1): CandidateManagedRecordV1[] =>
    Array.from({ length: record.transitions.length + 1 }, (_, length) =>
      CandidateManagedRecordV1Schema.parse({
        ...record,
        transitions: record.transitions.slice(0, length),
        lineageAttestations: [],
      }));
  const completedOwners = () => resolveCompletedCandidateOwners(input.cwd, input.store);
  const candidateMutationOwner = () => resolveCandidateMutationOwner(input);
  const requireCandidateMutationOwner = async (workUnit: string): Promise<void> => {
    const owner = await candidateMutationOwner();
    if (await ownsBoundCandidate(input, owner, workUnit)) return;
    if (owner.status === "unowned" && (await completedOwners()).some(({ name }) => name === workUnit)) return;
    throw new Error("Candidate mutation is not owned by the entering checkout.");
  };
  const policyContext = { input, publisher, family, prepare, settings, readConfiguredLanePolicy, rawGit, deliveryMembers,
    privateDeliveryTargets, readObservedBaseTip };
  return {
    ...(prepare.operationStore.stateOffBranch === true ? { stateOffBranch: true as const,
      extraPassFacts: prepare.operationStore.nativeFacts,
    } : {}),
    bindSingletonResponse: result => {
      const { workItem } = input;
      const lineage = result.admission.lineage;
      if (workItem?.type !== "work-item" || workItem.uid === undefined || lineage.kind !== "head-bound"
        || lineage.vehicleKind !== "singleton" || lineage.vehicleIdentity !== workItem.uid || lineage.headSha !== result.target.headSha) {
        throw new Error("The review producer does not belong to the selected singleton generation and head.");
      }
      return { workUnit: workItem.name, uid: workItem.uid, headSha: result.target.headSha };
    },
    usesLaunchedAuthority: result => usesLaunchedReviewAuthority(input, result.admission.lineage),
    readLaunchedPassProgress: result => result.admission.lineage.kind === "delivery-member" ? Promise.resolve(undefined)
      : prepare.operationStore.nativeFacts?.readLaunchedPassProgress?.(result.producerId) ?? Promise.resolve(undefined),
    ...responseLaunchReaders(input, family),
    isCodeFixWithdrawn: codeFixWithdrawalReader(input),
    readLaunchedAt: fixHeadLaunchReader(input),
    awaitsPublication: publicationReader(input),
    parseSourceReference: async (value, kind) => {
      const owner = await selectedSourceOwner(input);
      if (owner === undefined) return parseReviewSourceReferenceForOwner(value, kind);
      try { return parseReviewSourceReferenceForOwner(value, kind, owner); }
      catch (error) {
        throw new ReviewContinuationReferenceError(error instanceof Error ? error.message : "malformed review source reference",
          reviewSourceProducer(kind));
      }
    },
    withOperationLock: (operationId, action) => withRepositoryReviewOperationLock(
      input.exec,
      input.cwd,
      operationId,
      10_000,
      action, input.reads,
    ),
    resultReader: createRepositoryReviewResultReader(publisher, input),
    dispositionStore,
    confirmTarget: async (attemptedTarget) => {
      if (attemptedTarget.kind === "delivery-member") return prepare.confirmTarget(attemptedTarget);
      // response approval and fix settlement still require the reviewed base context
      const baseRef = attemptedTarget.baseRef;
      const currentTarget = await deriveLocalReviewTarget({ ...input, baseRef, repositoryId: attemptedTarget.repositoryId,
        readObservedBaseTip: baseRef === (await settings())["branch.base"] ? readObservedBaseTip : undefined });
      return currentTarget.targetId === attemptedTarget.targetId
        ? { state: "current", target: attemptedTarget }
        : { state: "stale-target", attemptedTarget, currentTarget };
    },
    confirmCorrectionTarget: (target, expectedFixPaths) => confirmLocalReviewCorrectionTarget({
      exec: input.exec,
      cwd: input.cwd,
      attemptedTarget: target,
      expectedFixPaths,
    }),
    confirmPinnedDeliveryMemberTarget: (result) => observePinnedCorrectionMember({
      result,
      exec: input.exec,
      cwd: input.cwd,
      deliveryMembers,
    }),
    resolveLocalActors: async (evaluatorIdentity, admittedAuthorIdentity) => {
      try {
        const { authority } = await prepare.resolveAuthority(evaluatorIdentity);
        return {
          approverIdentity: authority.authorIdentity,
          proposerIdentity: authority.runtimeIdentity,
        };
      } catch (error) {
        if (!(error instanceof ReviewVehicleUnresolvedError) || admittedAuthorIdentity === undefined) throw error;
        const live = await readLocalReviewLiveContext(input);
        if (live.context.activeIdentity !== admittedAuthorIdentity) {
          throw new LocalReviewAuthorityError("active-identity-owner-mismatch");
        }
        return {
          approverIdentity: admittedAuthorIdentity,
          proposerIdentity: `arc-cli/${getFrameworkVersion()}`,
        };
      }
    },
    resolveHostedActors: async () => {
      const live = await readLocalReviewLiveContext(input);
      if (live.context.activeIdentity === null) throw new Error("active-identity-missing");
      return {
        approverIdentity: live.context.activeIdentity,
        proposerIdentity: `arc-cli/${getFrameworkVersion()}`,
      };
    },
    resolveActiveErrand: async () => {
      const live = await readLocalReviewLiveContext(input);
      if (live.context.activeIdentity === null || live.context.errand === null) return null;
      const branch = (await input.exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
        cwd: input.cwd,
      })).stdout.trim();
      if (input.store.capabilities.stateOffBranch) {
        const record = live.errandRecord;
        return record?.state === "open" && record.branch === branch
          ? { key: record.slug, claimId: record.claimId, branch: record.branch } : null;
      }
      const projected = projectTransientInFlightRead(await readTransientInFlightIndexes({
        exec: input.exec,
        identity: live.context.activeIdentity,
      }));
      if (!projected.complete) throw new Error(projected.degraded ?? "Transient identity authority is incomplete.");
      const matching = projected.indexes.records.filter((record) => (
        record.kind === "errand"
        && record.purpose === "errand"
        && record.state === "open"
        && record.slug === live.context.errand?.identity
        && record.branch === branch
      ));
      const record = matching.length === 1 ? matching[0] : undefined;
      return record?.kind === "errand" && record.purpose === "errand"
        ? { key: record.slug, claimId: record.claimId, branch: record.branch }
        : null;
    },
    resolveDeliveryMemberFixTarget: async ({ vehicle, originatingTarget, hostedTarget }) => {
      try {
        if (originatingTarget.kind !== "delivery-member"
          || originatingTarget.headSha !== vehicle.head
          || hostedTarget.headSha !== vehicle.head) return null;
        const resolution = await deliveryMembers.resolveDischargeTargets(vehicle.workUnitId);
        if (resolution.status !== "resolved") return null;
        const matching = resolution.targets.filter((target) => (
          target.planId === vehicle.planId
          && target.deliverableId === vehicle.deliverableId
          && target.workUnitId === vehicle.workUnitId
          && target.changeRequestId === String(hostedTarget.pullRequest)
        ));
        const member = matching.length === 1 ? matching[0] : undefined;
        if (member === undefined) return null;
        const currentTarget = await composeDeliveryMemberTarget({
          exec: input.exec,
          cwd: input.cwd,
          baseRef: originatingTarget.baseRef,
          repositoryId: originatingTarget.repositoryId,
          member,
        });
        return {
          currentTarget,
          hostedFixTarget: { ...hostedTarget, headSha: member.head },
        };
      } catch {
        return null;
      }
    },
    now: () => new Date().toISOString(),
    readCandidateLineage: async (target) => {
      await requireCandidateReviewVehicle(input, (await settings())["branch.base"]);
      const candidates = await selectRespondCandidateWorkUnits(input, await candidateMutationOwner(), completedOwners);
      const matching = [] as Array<{
        workUnit: string;
        record: NonNullable<Awaited<ReturnType<typeof readCandidateRecordVersioned>>["record"]>;
        version: string;
        reviewed: Awaited<ReturnType<typeof projectGitCandidateEffectiveTarget>> & { state: "current" };
      }>;
      const baseBranch = (await settings())["branch.base"];
      const reviewedBase = await readGitCandidateTargetBase({
        cwd: input.cwd,
        revision: target.headSha,
        baseBranch,
        exec: input.exec,
      });
      if (reviewedBase.status !== "resolved") {
        // Under the boundary's own precondition type, not an anonymous failure: a history leaving two equally
        // good ancestors is a fact about the repository the operator can act on, and reporting it as an
        // unexplained error tells them the respond failed and nothing about what stopped it.
        throw new LocalTargetDerivationError(
          "ambiguous-merge-base",
          "The reviewed Candidate target's base is not a single coordinate.",
        );
      }
      for (const workUnit of candidates) {
        const { record, version } = await readCandidateRecordVersioned(input.cwd, workUnit, { store: input.store, owner: input.workItem });
        if (record === null || version === null) continue;
        const projections = await Promise.all(transitionPrefixes(record).map(async (prefix) =>
          projectGitCandidateEffectiveTarget({
            cwd: input.cwd,
            name: workUnit,
            baseBranch,
            record: prefix,
            exec: input.exec,
            rawExec: rawGit,
            target: { revision: target.headSha, currentBase: reviewedBase.base },
          })));
        const reviewed = [...projections].reverse().find((projection) =>
          projection.state === "current" && projection.recognizedTarget.revision === target.headSha);
        if (reviewed?.state === "current") {
          matching.push({ workUnit, record, version, reviewed });
        }
      }
      if (matching.length !== 1) return null;
      const selected = matching[0];
      if (selected === undefined) return null;
      const currentSettings = await settings();
      const [effective, collected, unstagedReviewablePaths] = await Promise.all([
        projectGitCandidateEffectiveTarget({
          cwd: input.cwd,
          name: selected.workUnit,
          baseBranch: currentSettings["branch.base"],
          record: selected.record,
          exec: input.exec,
          rawExec: rawGit,
        }),
        collectGitCandidateSubject({
          cwd: input.cwd,
          name: selected.workUnit,
          baseBranch: currentSettings["branch.base"],
          exec: input.exec,
        }),
        collectUnstagedReviewablePaths({
          cwd: input.cwd,
          name: selected.workUnit,
          exec: input.exec,
        }),
      ]).catch(rethrowUncollectableSubject);
      if (collected.status !== "collected") {
        throw new LocalTargetDerivationError(
          "ambiguous-merge-base",
          "The Candidate fix target's subject could not be collected.",
        );
      }
      const current = collected.target;
      const candidateFixTarget = await deriveLocalReviewTargetFromCoordinates({
        exec: input.exec,
        cwd: input.cwd,
        repositoryId: target.repositoryId,
        coordinates: {
          kind: target.kind,
          baseRef: target.baseRef,
          diffBaseSha: target.diffBaseSha,
          headSha: current.revision,
        },
      });
      return {
        workUnit: selected.workUnit,
        record: selected.record,
        recordVersion: selected.version,
        reviewed: selected.reviewed,
        effective,
        current,
        candidateFixTarget,
        unstagedReviewablePaths,
      };
    },
    readCandidateResponseTarget: async ({ workUnit, revision }) => {
      const collected = await collectGitCandidateSubject({
        cwd: input.cwd, name: workUnit, revision,
        baseBranch: (await settings())["branch.base"], exec: input.exec,
      });
      if (collected.status !== "collected") {
        throw new LocalTargetDerivationError(
          "ambiguous-merge-base",
          "The verified Candidate response target's subject could not be collected.",
        );
      }
      return collected.target;
    },
    // Repository records share attestation's staging protocol; native writes finish in the store.
    appendCandidateResponse: async ({ workUnit, record, expectedRecordVersion }) => {
      await requireCandidateMutationOwner(workUnit);
      const recordPath = await writeCandidateRecord(input.cwd, workUnit, record, expectedRecordVersion, { store: input.store, owner: input.workItem });
      if (recordPath === null) return {};
      await input.exec("git", ["add", "--", recordPath], { cwd: input.cwd });
      return { recordPath };
    },
    stageCandidateResponse: async (workUnit) => {
      await requireCandidateMutationOwner(workUnit);
      if (input.store.capabilities.stateOffBranch) return {};
      const recordPath = resolveCandidateRecordRelativePath(workUnit);
      await input.exec("git", ["add", "--", recordPath], { cwd: input.cwd });
      return { recordPath };
    },
    exportCandidateDesign: async workUnit => exportWorkUnitSpec({
      ...input, workUnit, owner: input.workItem, trackDesignDocs: (await settings())["storage.track_design_docs"],
    }),
    rebindSingletonPublicationResponse: async ({ workUnit, response, requirePublished }) => {
      await requireCandidateMutationOwner(workUnit);
      await stageSingletonPublicationResponse({
        ...input,
        workUnit,
        response,
        requirePublished,
      });
    },
    confirmCandidateResponseCommit: ({ workUnit, response, fromHeadSha, toHeadSha }) =>
      confirmCandidateResponseHeadContinuation({ ...input, workUnit, candidateId: response.candidateId,
        dispositionSetId: response.dispositionId, expectedResponseId: response.responseId,
        originatingHeadSha: response.oldTarget.revision, verifiedHeadSha: fromHeadSha, fromHeadSha, toHeadSha,
        approvedBy: response.approvedBy, appliedBy: response.appliedBy, stateOffBranch: input.store.capabilities.stateOffBranch }),
    settleLaneFindings: async (settlement) => {
      await settleLaneAttempt(prepare.operationStore, {
        ...settlement,
        now: new Date().toISOString(),
      });
    },
    recordResponsePerformance: async (performance) => {
      await recordLaneResponsePerformance(prepare.operationStore, {
        ...performance,
        confirmResponseHeadContinuation,
        now: new Date().toISOString(),
      });
    },
    readResponsePerformance: (result) => readLaneResponsePerformance(prepare.operationStore, result),
    bindHostedDisposition: async (binding) => {
      await bindHostedAttemptDisposition(prepare.operationStore, {
        ...binding,
        confirmResponseHeadContinuation,
        now: new Date().toISOString(),
      });
    },
    readConfiguredLanePolicy,
    readReleaseInterlocks: async () => {
      const options = { exec: input.exec, cwd: input.cwd, readFile: (path: string) => readFile(path, "utf8") };
      const [commit, push] = await Promise.all([resolveCommitInterlock(options), resolvePushInterlock(options)]);
      return { commit: commit.value, push: push.value };
    },
    resolvePolicy: (request, target) => resolveRespondPolicy(policyContext, request, target),
    readProvisionalPassFacts: assessment => readRespondProvisionalPassFacts(policyContext, assessment),
    captureConditionalNextPass: async (authorization) => {
      const captured = await captureConditionalNextPassAuthorization(prepare.operationStore, {
        ...authorization,
        now: new Date().toISOString(),
      });
      return { authorizationId: captured.authorizationId };
    },
    withdrawConditionalNextPass: async (withdrawal) => {
      const result = await withdrawConditionalNextPassAuthorization(
        prepare.operationStore,
        { ...withdrawal, now: new Date().toISOString() },
        (producerId, dispositionSetId) => confirmCurrentDispositionSet(
          family.ports.dispositions,
          producerId,
          dispositionSetId,
        ),
      );
      if (result.state === "refused") return result;
      return {
        state: result.state,
        authorizationId: result.authorizationId,
        dispositionSetId: result.dispositionSetId,
      };
    },
    invalidateConditionalNextPass: async (authorization) => {
      await invalidateConditionalNextPassAuthorization(prepare.operationStore, {
        ...authorization,
        now: new Date().toISOString(),
      });
    },
    preflightConditionalNextPassInvalidation: async (authorization) =>
      inspectConditionalNextPassInvalidation(prepare.operationStore, authorization),
    preflightHostedDisposition: async (supersession) => {
      try {
        await inspectHostedAttemptDispositionSupersession(prepare.operationStore, {
          ...supersession,
          now: new Date().toISOString(),
        });
        return { state: "ready" as const };
      } catch (error) {
        if (error instanceof HostedDispositionSupersessionError) {
          return {
            state: "refused" as const,
            reason: "hosted-settlement-conflict" as const,
            detail: error.message,
          };
        }
        throw error;
      }
    },
    supersedeHostedDisposition: async (supersession) => {
      try {
        const result = await supersedeHostedAttemptDisposition(prepare.operationStore, {
          ...supersession,
          confirmResponseHeadContinuation,
          now: new Date().toISOString(),
        });
        return {
          state: "advanced" as const,
          carriedFindingIds: result.carriedFindingIds,
          reopenedFindingIds: result.reopenedFindingIds,
        };
      } catch (error) {
        if (error instanceof HostedDispositionSupersessionError) {
          return {
            state: "refused" as const,
            reason: "hosted-settlement-conflict" as const,
            detail: error.message,
          };
        }
        throw error;
      }
    },
  };
}
