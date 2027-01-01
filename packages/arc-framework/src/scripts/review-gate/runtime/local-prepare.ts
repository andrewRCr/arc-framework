/** Prepare exact local review operations and enforce lane admission. */

import { countCompleteLogicalPasses } from "../lane-progress.js";
import { assertReservedLocalObligation, confirmReservedLocalReplay } from "./local-reserved-obligation.js";
import type { ConfirmResponseHeadContinuation } from "../core/response-head-continuation.js";
import type { FixedFindingPointer } from "../core/fixed-finding-pointers.js";
import type { OrderedLocalRead } from "../../../lib/git/review-read-input.js";
import { z } from "zod";
import { requireNativeReviewDecisionReferences } from "../policy/review-grant-references.js";

import { canonicalize } from "../../../lib/kernel/index.js";

import { LocalTargetDerivationError, type LocalTargetConfirmation } from "../hosts/local/repository-target.js";
import { bindLocalPrepareObservation } from "./local-prepare-observation.js";
import type { LocalReviewPolicyBinding, LocalReviewPolicyBindingResolution } from "../policy/local-review-policy.js";
import type { NextPassFacts } from "../policy/next-pass-facts-schema.js";
import type { LocalReviewGuidance } from "../policy/local-review-guidance.js";
import type { ReviewMethodActivity, ReviewAssuranceInput } from "../policy/assurance-schema.js";
import { resolveReviewRouting } from "../policy/routing.js";
import { projectStandardReviewObligation } from "../policy/standard-review-projection.js";
import type { StandardReviewObligationProjection } from
  "../policy/standard-review-projection-schema.js";
import {
  projectReviewPolicyAttempt,
  type ReviewLaneJudgment,
  type ReviewPolicyCommandRequest,
  type ReviewPolicyRequest,
} from "../policy/review-policy-driver.js";
import { createReviewRequirement } from "../core/gate-contract-v2.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import {
  createLocalReviewAdmission,
  resolveLocalReviewAdmission,
  type LocalReviewAdmissionInput,
  type LocalReviewAdmissionResolution,
} from "../core/local-operation.js";
import {
  createLocalReviewSourcePayload,
  describeLocalReview,
  publishLocalReviewPreparation,
  type LocalReviewPreparation,
} from "../core/local-prepare.js";
import { LocalPrepareEnvelopeSchema } from "../core/review-command-envelope.js";
import { LocalReviewSourceSchema, type LocalReviewSource } from "../core/local-review-source.js";
import type {
  LocalReviewAuthority,
  LocalReviewAuthorityResolution,
  LocalReviewMemberCoordinates,
} from "../core/local-review-authority.js";
import { LocalReviewStateSchema, type LocalReviewState } from "../core/operation-state-schema.js";
import type {
  ForwardReceiptLedger,
  LocalReviewSourceStore,
  ReviewOperationStateStore,
  ReviewOutcomePort,
} from "../core/ports.js";
import { isReviewVersionConflict, REVIEW_VERSION_RETRY_ATTEMPTS } from "../core/version-conflict.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import { requireSettledErrandPredecessor } from "../hosted-settlement-stop.js";
import { selectErrandCorrectionPredecessor } from "../status-errand.js";
import type { CandidateSupersessionAncestor } from "../../../lib/work-unit/candidate-attestation.js";
import {
  readLaneProgressOwner,
  readLaneProgressOwnerVersioned,
  recordLocalReceiptConclusion,
  recordLocalPendingAttempt,
  readCandidateInheritedLaneProgress,
} from "../lane-progress.js";
import type { DeliveryLocalReviewAdmission } from "../policy/delivery-local-review-admission.js";
import type { ReviewScopeMode } from "../core/review-primitives.js";
import {
  type LocalReviewCoverageSelectionAction,
  type LocalReviewCoverageAdmission,
} from "../core/local-review-coverage.js";
import {
  localAttemptCoverageAdmission,
  selectPendingLocalReplayAttempt,
  coverageBindingAttempts,
  sharedLogicalPassCoverageMatches,
} from "../policy/local-review-coverage-selection.js";
import { cleanupExpired, retryLaneOwnerConflicts } from "./local-prepare-retry.js";
import { LocalPrepareCommandError, localPrepareDiagnostics as diagnostics, unavailableLocalPreparation } from "./local-prepare-error.js";
import { ReviewDriverAdmissionError } from "../policy/review-execution-admission.js";
import { completedReplayAttemptMatches, localReplayAdmissionMatches, localRequestScope, matchesLocalLaunchReplay, replayAttemptCoverage, resolveStableLocalReplay,
  type StablePendingReplayContext } from "./local-pending-replay.js";
import { replayCompletedNativeLocalAdmission, replayEndedLocalLaunch } from "./local-completed-replay.js";
import { LocalPrepareRequestSchema, type LocalPrepareRequest } from "./local-prepare-request.js";
import type { LaunchedReviewPassProgress } from "../core/review-pass-allocation.js";
import type { ReviewActPort } from "./review-act.js";
import { bindLocalLaunchReplay, localLaunchProgress, readLocalAttemptLaunch, readLocalReviewerDesign, type LocalLaunchAdmissionPort, type LocalLaunchReplay } from "./local-launch-admission.js";
import { bindOrderedLocalRead, confirmLocalComparisonSelection, type LocalComparisonOrder } from "./local-ordered-read.js";
export { LocalPrepareRequestSchema, type LocalPrepareRequest } from "./local-prepare-request.js";
export { LocalPrepareCommandError } from "./local-prepare-error.js";

const DEFAULT_LOCAL_REVIEW_FRESHNESS_MS = 24 * 60 * 60 * 1_000;

type AssuranceComposition =
  | {
      status: "resolved";
      assurance: ReviewAssuranceInput;
      activity: ReviewMethodActivity;
      guidance: LocalReviewGuidance;
      diagnostics: readonly string[];
    }
  | { status: "refused"; diagnostics: readonly string[] };

export interface LocalPrepareDependencies {
  launches?: LocalLaunchAdmissionPort;
  /** the run this look is part of, which releases it and logs it. a caller that leaves it out launches under no grant */
  act?: ReviewActPort;
  resolvePassJudgments?: (request: LocalPrepareRequest, deriveTarget?: LocalPrepareDependencies["deriveTarget"]) => Promise<LocalPrepareRequest>;
  sweep(): Promise<void>;
  withLocalReviewLock<T>(action: () => Promise<T>): Promise<T>;
  withLaneOperationLock<T>(input: {
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage: LaneSubjectLineage;
  }, action: () => Promise<T>): Promise<T>;
  resolveRepositoryId(): Promise<string>;
  readCurrentHeadSha(): Promise<string>;
  /** Configured review-policy source represented by this local carrier. */
  laneSourceId: string;
  readBaseTip?: (baseRef: string) => Promise<string>;
  readComparisonOrder?: (target: ReviewTarget, readBaseTip?: () => Promise<string>) => Promise<LocalComparisonOrder | undefined>;
  ensureOrderedObjects?(target: ReviewTarget, baseTipSha: string, read: OrderedLocalRead): Promise<void>;
  deriveTarget(
    repositoryId: string,
    member?: LocalReviewMemberCoordinates,
    readObservedBaseTip?: (baseRef: string) => Promise<string>,
  ): Promise<ReviewTarget>;
  confirmTarget(target: ReviewTarget, confirmed?: ReviewTarget): Promise<LocalTargetConfirmation>;
  resolveAuthority(
    evaluatorIdentity: string,
    memberHeadObjectId?: string,
    deliveryAdmission?: DeliveryLocalReviewAdmission,
  ): Promise<LocalReviewAuthorityResolution>;
  resolveVehicle(
    memberHeadObjectId?: string,
    deliveryAdmission?: DeliveryLocalReviewAdmission,
  ): Promise<{
    vehicle: LocalReviewAuthority["vehicle"];
    authorIdentity: string;
    member: LocalReviewMemberCoordinates | null;
  }>;
  resolveLineage(
    vehicle: LocalReviewAuthority["vehicle"],
    headSha: string,
    deliveryAdmission?: DeliveryLocalReviewAdmission,
    member?: LocalReviewMemberCoordinates,
  ): Promise<LaneSubjectLineage>;
  resolveSupersessionAncestors(
    workUnitId: string,
    candidateId: string,
  ): Promise<readonly CandidateSupersessionAncestor[]>;
  composeAssurance(authority: LocalReviewAuthority): Promise<AssuranceComposition>;
  resolvePolicy(): LocalReviewPolicyBindingResolution;
  validatePolicySelection(
    binding: LocalReviewPolicyBinding,
    authority: LocalReviewAuthority,
  ): void;
  validatePolicyAdmission(input: {
    repositoryId: string;
    target: ReviewTarget;
    readObservedBaseTip?: () => Promise<string>;
    lineage: LaneSubjectLineage;
    workUnitId?: string;
    hasStoredReservation?: boolean;
    standardReview: StandardReviewObligationProjection;
    completedPasses: number;
    completePasses: number;
    passNumbers?: ReviewPolicyRequest["passNumbers"];
    attempts: ReviewPolicyCommandRequest["attempts"];
    terminalResponsePerformed: boolean;
    predecessorOperationId?: string;
    predecessorLogicalPass?: number;
    launchedLooks?: LaunchedReviewPassProgress["looks"];
    coverageAdmission?: LocalReviewCoverageAdmission;
    judgment?: ReviewLaneJudgment;
    order?: LocalComparisonOrder;
    localCodeReaderUnavailable?: true;
  }): Promise<
    | { readonly state: "ready"; readonly pass: number; readonly coverageAdmission: LocalReviewCoverageAdmission;
        readonly incrementalBasis?: "fix-check" | "delta-check" | "ordered-read"; readonly boundedFixRead?: boolean }
    | {
        readonly state: "coverage-required";
        readonly action: LocalReviewCoverageSelectionAction;
        readonly nextPassFacts?: NextPassFacts;
      }
  >;
  readReservedWorkUnitObligation(
    vehicle: LocalReviewAuthority["vehicle"],
    lineage: LaneSubjectLineage,
  ): Promise<StandardReviewObligationProjection | undefined>;
  validateDeliveryAdmission(
    admission: DeliveryLocalReviewAdmission,
  ): Promise<StandardReviewObligationProjection | undefined>;
  confirmResponseHeadContinuation?: ConfirmResponseHeadContinuation;
  confirmDispositionSetCurrent: (
    producerId: string,
    dispositionSetId: string,
  ) => Promise<boolean>;
  operationStore: ReviewOperationStateStore;
  outcomes?: ReviewOutcomePort;
  readFixedFindingPointers(input: {
    repositoryId: string; headSha: string; lineage: LaneSubjectLineage; workUnitId?: string;
  }): Promise<readonly FixedFindingPointer[]>;
  sourceStore: LocalReviewSourceStore;
  readReceipts(targetId: string): Promise<ForwardReceiptLedger>;
  describeSource(
    operationId: string,
    target: ReviewTarget,
    coverageAdmission: LocalReviewCoverageAdmission,
  ): Promise<LocalReviewSource>;
  materialize(source: LocalReviewSource): Promise<{ reviewRoot: string }>;
  now(): string;
}

type PendingLocalReplayInput = StablePendingReplayContext & {
  dependencies: LocalPrepareDependencies;
};

function requireSharedLogicalPassCoverage(
  attempts: readonly LocalLaneAttempt[],
  headSha: string,
  logicalPass: number | undefined,
  coverageAdmission: LocalReviewCoverageAdmission,
): void {
  if (logicalPass !== undefined
    && !sharedLogicalPassCoverageMatches(coverageBindingAttempts(attempts, headSha), logicalPass, coverageAdmission)) {
    throw new LocalPrepareCommandError("local review coverage differs from the shared logical pass");
  }
}

async function selectLocalReplayAttempt(input: PendingLocalReplayInput) {
  const owner = await readLaneProgressOwner(input.dependencies.operationStore, {
    lane: "standard", repositoryId: input.repositoryId, headSha: input.target.headSha, lineage: input.lineage,
  });
  const attempts = owner?.attempts.filter(attempt => attempt.local?.target.targetId === input.target.targetId
    && matchesLocalLaunchReplay(input.request, attempt)) ?? [];
  const pendingCoverage = replayAttemptCoverage(input, attempts.find(attempt => attempt.outcome === "pending"));
  const pending = selectPendingLocalReplayAttempt(attempts, input.scopeMode, pendingCoverage);
  if (pending.error !== null) throw new LocalPrepareCommandError(pending.error);
  const completed = attempts.filter(attempt => completedReplayAttemptMatches(attempt,
    { ...input, coverageAdmission: replayAttemptCoverage(input, attempt) }))
    .sort((left, right) => right.logicalPass - left.logicalPass);
  const attempt = pending.attempt ?? completed[0];
  if (attempt === undefined) return null;
  if (pending.attempt === null && input.request.launchReplay === undefined
    && await input.dependencies.readComparisonOrder?.(input.target) !== undefined) return null;
  const coverageAdmission = replayAttemptCoverage(input, attempt);
  requireSharedLogicalPassCoverage(owner?.attempts ?? [], input.target.headSha, attempt.logicalPass, coverageAdmission);
  return { attempt, coverageAdmission };
}

async function replayPendingLocalAdmission(supplied: PendingLocalReplayInput): Promise<z.infer<typeof LocalPrepareEnvelopeSchema> | null> {
  const selected = await selectLocalReplayAttempt(supplied);
  if (selected === null) return null;
  const { attempt } = selected;
  const input = { ...supplied, coverageAdmission: selected.coverageAdmission };
  const binding = attempt.local;
  if (binding === undefined) {
    throw new LocalPrepareCommandError("local pending admission is incomplete");
  }
  const persisted = await input.dependencies.operationStore.readOperation(binding.operationId);
  if (attempt.outcome !== "pending" && input.dependencies.outcomes !== undefined) {
    return replayCompletedNativeLocalAdmission({ ...input, outcomes: input.dependencies.outcomes,
      persistedVersion: persisted.version }, attempt);
  }
  const state = persisted.state;
  if (state === null || state.kind !== "local-review"
    || !localReplayAdmissionMatches(state, attempt, binding, input)) {
    throw new LocalPrepareCommandError("local pending admission does not match its operation");
  }
  await confirmReservedLocalReplay({ request: input.request, state, lineage: input.lineage,
    dependencies: input.dependencies });
  const launch = await readLocalAttemptLaunch(input, attempt), codeRead = launch?.codeRead;
  const receipts = (await input.dependencies.readReceipts(state.targetId)).receipts
    .filter((receipt) => receipt.requestId === state.requestId);
  if (receipts.length > 1) {
    throw new LocalPrepareCommandError("local review operation has multiple terminal receipts");
  }
  const receipt = receipts[0];
  if (receipt !== undefined) {
    await recordLocalReceiptConclusion(input.dependencies.operationStore, {
      state,
      receipt,
      now: input.dependencies.now(),
    });
    if (codeRead?.orderedRead == null && receipt.result === "clean" && state.requirement.retrigger === "full-final"
      && state.coverageAdmission.requestedCoverage === "incremental"
      && input.request.coverageAdmission === undefined && input.request.deliveryAdmission === undefined) return null;
    await input.dependencies.act?.enter(launch?.id);
    return LocalPrepareEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-prepare",
      diagnostics: [],
      state: "review-complete",
      nextAction: "reduce",
      payload: {
        operationId: state.operationId,
        persistedVersion: persisted.version,
        target: state.target,
        ...(codeRead?.orderedRead == null ? {} : { readInput: codeRead.orderedRead.input }),
      },
    });
  }
  await input.dependencies.act?.enter(launch?.id);
  return replayReadyLocalAdmission(input, state, persisted.version, codeRead);
}

function replayAuthorityMatches(
  resolved: LocalReviewAuthorityResolution,
  state: LocalReviewState,
): boolean {
  const authority = resolved.authority;
  return canonicalize(authority.vehicle) === canonicalize(state.vehicle)
    && authority.authorIdentity === state.request.authorIdentity
    && authority.evaluatorIdentity === state.request.evaluatorIdentity
    && authority.attestationRuntimeKind === state.attestationRuntimeKind
    && authority.attestationMechanism === state.attestation.mechanism;
}

async function replayReadyLocalAdmission(
  input: PendingLocalReplayInput,
  state: LocalReviewState,
  persistedVersion: number,
  codeRead: LocalLaunchReplay["codeRead"] | undefined,
): Promise<z.infer<typeof LocalPrepareEnvelopeSchema>> {
  const source = await input.dependencies.sourceStore.readSource(state.sourceRef);
  if (source === null
    || source.sourceDigest !== state.sourceDigest
    || source.targetId !== state.targetId) {
    throw new LocalPrepareCommandError("local review source reference mismatch");
  }
  const confirmation = await input.dependencies.confirmTarget(state.target);
  if (confirmation.state === "stale-target") {
    return LocalPrepareEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-prepare",
      diagnostics: [],
      state: "stale-target",
      nextAction: "prepare-current-target",
      payload: {
        attemptedTarget: confirmation.attemptedTarget,
        currentTarget: confirmation.currentTarget,
      },
    });
  }
  const memberHead = state.vehicle.kind === "delivery-member" ? state.target.headSha : undefined;
  const authority = state.deliveryAdmission === undefined
    ? await input.dependencies.resolveAuthority(state.request.evaluatorIdentity, memberHead)
    : await input.dependencies.resolveAuthority(
        state.request.evaluatorIdentity,
        memberHead,
        state.deliveryAdmission,
      );
  if (!replayAuthorityMatches(authority, state)) {
    throw new LocalPrepareCommandError("local pending admission authority mismatch");
  }
  let replayState = state;
  let replayVersion = persistedVersion;
  const refreshLiveness = cleanupExpired(state, input.dependencies.now());
  if (refreshLiveness || authority.authority.runtimeIdentity !== state.attestation.runtimeIdentity) {
    replayState = LocalReviewStateSchema.parse({
      ...state,
      ...(refreshLiveness
        ? { updatedAt: input.dependencies.now(), cleanupTtlMs: input.cleanupTtlMs }
        : {}),
      attestation: {
        ...state.attestation,
        runtimeIdentity: authority.authority.runtimeIdentity,
      },
    });
    replayVersion = (await input.dependencies.operationStore.publishOperation(
      replayState,
      persistedVersion,
    )).version;
  }
  const materialized = await input.dependencies.materialize(source);
  const readInput = codeRead?.orderedRead?.input;
  if (codeRead?.orderedRead != null) {
    await input.dependencies.ensureOrderedObjects?.(state.target, codeRead.baseTipSha, codeRead.orderedRead);
  }
  return LocalPrepareEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-local-prepare",
    diagnostics: [],
    state: "ready",
    nextAction: "launch-review",
    payload: {
      operationId: replayState.operationId,
      persistedVersion: replayVersion,
      target: replayState.target,
      request: replayState.request,
      reviewerPayload: {
        schemaVersion: 1,
        reviewRoot: materialized.reviewRoot,
        diffBaseSha: replayState.target.diffBaseSha,
        headSha: replayState.target.headSha,
        sourceRef: replayState.sourceRef,
        sourceDigest: replayState.sourceDigest,
        ...(replayState.coverageAdmission.correctionScope === undefined
          ? {}
          : { correctionScope: replayState.coverageAdmission.correctionScope }),
        guidance: replayState.guidance,
        guidanceDigest: replayState.guidanceDigest,
        reviewerInstructions: describeLocalReview(readInput, replayState),
        ...(readInput === undefined ? {} : { readInput }), ...await readLocalReviewerDesign(input.dependencies.launches, replayState),
      },
      sourceRef: replayState.sourceRef,
      sourceDigest: replayState.sourceDigest,
    },
  });
}

interface LocalAdmissionSettlementInput {
  incrementalBasis?: "fix-check" | "delta-check" | "ordered-read";
  boundedFixRead?: boolean;
  request: LocalPrepareRequest;
  dependencies: LocalPrepareDependencies;
  repositoryId: string;
  target: ReviewTarget;
  lineage: LaneSubjectLineage;
  scopeMode: ReviewScopeMode;
  coverageAdmission: LocalReviewCoverageAdmission;
  cleanupTtlMs: number;
  admittedProjection: StandardReviewObligationProjection | undefined;
  projection: StandardReviewObligationProjection;
  requirement: NonNullable<ReturnType<typeof createReviewRequirement>>;
  policy: Extract<LocalReviewPolicyBindingResolution, { status: "resolved" }>;
  authority: LocalReviewAuthority;
  assurance: Extract<AssuranceComposition, { status: "resolved" }>;
}

type LocalLaneOwner = NonNullable<Awaited<ReturnType<typeof readLaneProgressOwnerVersioned>>["state"]>;
type LocalLaneAttempt = LocalLaneOwner["attempts"][number];

function retryingLocalAttemptFor(
  attempts: LocalLaneAttempt[],
  input: LocalAdmissionSettlementInput,
): LocalLaneAttempt | undefined {
  const last = attempts.at(-1);
  return (last?.outcome === "terminal-failure" || last?.outcome === "stale-target")
    && last.local !== undefined
    && last.sourceId === input.dependencies.laneSourceId
    && last.local.scopeMode === input.scopeMode
    && canonicalize(localAttemptCoverageAdmission(last.local)) === canonicalize(input.coverageAdmission)
    ? last
    : undefined;
}

function localPassAttempts(current: LocalLaneAttempt[], retrying: LocalLaneAttempt | undefined, sourceId: string) {
  const eligible = current.filter(attempt => retrying === undefined || attempt.outcome !== "terminal-failure"
    || attempt.local === undefined || attempt.sourceId !== sourceId || attempt.logicalPass !== retrying.logicalPass);
  // fallback order belongs to one logical pass while counts retain all history
  const pass = eligible.at(-1)?.logicalPass;
  return eligible.filter(attempt => attempt.logicalPass === pass).map(projectReviewPolicyAttempt);
}

async function resolveSettlementPolicyAdmission(
  input: LocalAdmissionSettlementInput,
  facts: { owner: LocalLaneOwner | null; currentAttempts: LocalLaneAttempt[]; retryingLocalAttempt?: LocalLaneAttempt;
    hasStoredReservation: boolean; allocatedPass?: number; launchedCounts?: LaunchedReviewPassProgress; order?: LocalComparisonOrder },
): ReturnType<LocalPrepareDependencies["validatePolicyAdmission"]> {
  const { owner, currentAttempts, retryingLocalAttempt, hasStoredReservation, allocatedPass, launchedCounts, order } = facts;
  const { request, dependencies, repositoryId, target, lineage, projection } = input;
  if (request.deliveryAdmission !== undefined) {
    return { state: "ready" as const, pass: request.deliveryAdmission.pass,
      coverageAdmission: input.coverageAdmission, incrementalBasis: undefined };
  }
  if (order === undefined) requireSettledErrandPredecessor(lineage, selectErrandCorrectionPredecessor(owner?.attempts ?? [], target.headSha));
  const predecessor = [...(owner?.attempts ?? [])].reverse().find((attempt) => (
    attempt.terminalProducer
    && (attempt.outcome === "clean" || attempt.outcome === "settled-findings")
    && attempt.headSha !== target.headSha
  ));
  const ancestors = lineage.kind === "candidate" && input.authority.vehicle.kind === "work-unit"
    ? await dependencies.resolveSupersessionAncestors(
      input.authority.vehicle.identity,
      lineage.candidateId,
    )
    : [];
  const inherited = await readCandidateInheritedLaneProgress(dependencies.operationStore, {
    lane: "standard",
    repositoryId,
    headSha: target.headSha,
    ancestors,
  });
  const terminal = order === undefined ? currentAttempts.at(-1) : undefined;
  return dependencies.validatePolicyAdmission({
    repositoryId,
    target,
    lineage,
    ...(input.authority.vehicle.kind === "work-unit"
      ? { workUnitId: input.authority.vehicle.identity }
      : {}),
    hasStoredReservation,
    standardReview: projection,
    launchedLooks: launchedCounts?.looks,
    completePasses: launchedCounts?.completePasses ?? (allocatedPass === undefined ? inherited.inheritedCompletePasses : 0)
      + countCompleteLogicalPasses(owner?.attempts ?? []),
    completedPasses: launchedCounts?.completedPasses ?? (allocatedPass === undefined ? inherited.inheritedCompletedPasses : 0) + (owner?.completedPasses ?? 0),
    ...(allocatedPass === undefined ? {} : { passNumbers: { next: allocatedPass,
      ...(terminal?.terminalProducer === true ? { terminal: terminal.logicalPass } : {}) } }),
    attempts: order === undefined ? localPassAttempts(currentAttempts, retryingLocalAttempt, dependencies.laneSourceId) : [],
    terminalResponsePerformed: currentAttempts.at(-1)?.outcome === "settled-findings",
    predecessorOperationId: predecessor?.attemptId,
    predecessorLogicalPass: allocatedPass === undefined ? undefined
      : terminal?.terminalProducer === true ? terminal.logicalPass : predecessor?.logicalPass,
    coverageAdmission: request.coverageAdmission,
    judgment: request.policyJudgment,
    order,
    localCodeReaderUnavailable: request.localCodeReaderUnavailable ?? request.launch?.localCodeReaderUnavailable,
  });
}

function nextLocalRetryGeneration(
  owner: LocalLaneOwner | null,
  logicalPass: number,
  input: LocalAdmissionSettlementInput,
): number {
  const prior = owner?.attempts
    .filter((attempt) => attempt.logicalPass === logicalPass
      && attempt.sourceId === input.dependencies.laneSourceId
      && attempt.local?.scopeMode === input.scopeMode
      && canonicalize(localAttemptCoverageAdmission(attempt.local)) === canonicalize(input.coverageAdmission))
    .map(({ retryGeneration }) => retryGeneration) ?? [];
  return prior.length === 0 ? 0 : Math.max(...prior) + 1;
}

interface ExistingLocalVerification {
  value?: { source: LocalReviewSource; reviewRoot: string };
  renewal?: { source: LocalReviewSource; refreshLiveness: boolean };
  completed?: true;
}

async function verifyExistingLocalAdmission(
  state: LocalReviewState,
  input: LocalAdmissionSettlementInput,
  existingVerification: ExistingLocalVerification,
): Promise<void> {
  const { dependencies, authority } = input;
          const source = await dependencies.sourceStore.readSource(state.sourceRef);
          if (source === null
            || source.sourceDigest !== state.sourceDigest
            || source.targetId !== state.targetId) {
            throw new LocalPrepareCommandError("local review source reference mismatch");
          }
          const ledger = await dependencies.readReceipts(state.targetId);
          const receipts = ledger.receipts.filter((receipt) => receipt.requestId === state.requestId);
          if (receipts.length > 1) {
            throw new LocalPrepareCommandError(
              "local review operation has multiple terminal receipts",
            );
          }
          if (receipts.length === 1) {
            existingVerification.completed = true;
            return;
          }
          const refreshLiveness = cleanupExpired(state, dependencies.now());
          if (refreshLiveness
            || state.attestation.runtimeIdentity !== authority.runtimeIdentity) {
            existingVerification.renewal = { source, refreshLiveness };
            return;
          }
          const materialized = await dependencies.materialize(source);
          existingVerification.value = { source, reviewRoot: materialized.reviewRoot };
}

type LocalAdmitted =
  | { state: "prepared"; resolution: LocalReviewAdmissionResolution; preparation: LocalReviewPreparation }
  | { state: "completed"; operationId: string; persistedVersion: number };

function readLocalPreparationPointers(input: LocalAdmissionSettlementInput): Promise<readonly FixedFindingPointer[]> {
  if (input.coverageAdmission.requestedCoverage !== "complete") return Promise.resolve([]);
  return input.dependencies.readFixedFindingPointers({ repositoryId: input.repositoryId,
    headSha: input.target.headSha, lineage: input.lineage,
    ...(input.authority.vehicle.kind === "work-unit" ? { workUnitId: input.authority.vehicle.identity } : {}) });
}

async function admitLocalPreparation(
  input: LocalAdmissionSettlementInput,
  admissionInput: LocalReviewAdmissionInput,
): Promise<LocalAdmitted | null> {
  const { dependencies, target, coverageAdmission, cleanupTtlMs, authority, assurance } = input;
  let admitted: LocalAdmitted | null = null;
    for (let attempt = 0; attempt < REVIEW_VERSION_RETRY_ATTEMPTS; attempt += 1) {
      const existingVerification: ExistingLocalVerification = {};
      const resolution = await resolveLocalReviewAdmission(admissionInput, {
        store: dependencies.operationStore,
        verifyExisting: (state) => verifyExistingLocalAdmission(state, input, existingVerification),
      });
      if (resolution.state === "existing") {
        if (existingVerification.completed === true) {
          admitted = {
            state: "completed",
            operationId: resolution.operationId,
            persistedVersion: resolution.persistedVersion,
          };
          break;
        }
        const renewal = existingVerification.renewal;
        if (renewal !== undefined) {
          const renewedState = LocalReviewStateSchema.parse({
            ...resolution.persistedState,
            ...(renewal.refreshLiveness
              ? {
                  updatedAt: dependencies.now(),
                  cleanupTtlMs,
                }
              : {}),
            attestation: {
              ...resolution.persistedState.attestation,
              runtimeIdentity: authority.runtimeIdentity,
            },
          });
          const published = await dependencies.operationStore.publishOperation(
            renewedState,
            resolution.persistedVersion,
          );
          const materialized = await dependencies.materialize(renewal.source);
          admitted = {
            state: "prepared",
            resolution,
            preparation: {
              persistedVersion: published.version,
              state: renewedState,
              sourceRef: renewedState.sourceRef,
              sourceDigest: renewal.source.sourceDigest,
              reviewRoot: materialized.reviewRoot,
            },
          };
          break;
        }
        const verified = existingVerification.value;
        if (verified === undefined) throw new Error("existing local review was not verified");
        admitted = {
          state: "prepared",
          resolution,
          preparation: {
            persistedVersion: resolution.persistedVersion,
            state: resolution.persistedState,
            sourceRef: resolution.persistedState.sourceRef,
            sourceDigest: verified.source.sourceDigest,
            reviewRoot: verified.reviewRoot,
          },
        };
        break;
      }
      const source = LocalReviewSourceSchema.parse(
        await dependencies.describeSource(resolution.operationId, target, coverageAdmission),
      );
      try {
        const preparation = await publishLocalReviewPreparation(
          createLocalReviewAdmission(admissionInput),
          source,
          {
            sourceStore: dependencies.sourceStore,
            operationStore: dependencies.operationStore,
            materialize: (candidate) => dependencies.materialize(candidate),
            now: () => dependencies.now(),
            cleanupTtlMs,
            guidance: assurance.guidance, incrementalBasis: input.incrementalBasis, boundedFixRead: input.boundedFixRead,
            fixedFindingPointers: await readLocalPreparationPointers(input),
          },
        );
        admitted = { state: "prepared", resolution, preparation };
        break;
      } catch (error) {
        if (!isReviewVersionConflict(error)) throw error;
      }
    }
  return admitted;
}

async function recordPreparedLocalAdmission(
  input: LocalAdmissionSettlementInput,
  admitted: LocalAdmitted | null,
  ownerVersion: number,
): Promise<void> {
  const { request, dependencies, repositoryId, target, lineage } = input;
    if (admitted?.state === "prepared") {
      const conditionalPassAuthorizationId = request.policyJudgment?.ceilingOverride
        ?.conditionalPassAuthorizationId;
      await recordLocalPendingAttempt(dependencies.operationStore, {
        state: admitted.preparation.state,
        ownerVersion,
        now: dependencies.now(),
        ...(conditionalPassAuthorizationId === undefined ? {} : {
          conditionalPendingAdmission: {
            authorizationId: conditionalPassAuthorizationId,
            repositoryId,
            lane: "standard" as const,
            lineage,
            producedHeadSha: target.headSha,
            nextPass: admitted.preparation.state.logicalPass,
            admissionId: admitted.preparation.state.operationId,
            now: dependencies.now(),
            confirmDispositionSetCurrent: dependencies.confirmDispositionSetCurrent,
            confirmResponseHeadContinuation: dependencies.confirmResponseHeadContinuation,
          },
        }),
      });
    }
}

function currentLocalPolicyAttempts(owner: LocalLaneOwner | null, target: ReviewTarget): LocalLaneAttempt[] {
  return owner?.attempts.filter((attempt) => attempt.headSha === target.headSha && attempt.outcome !== "pending"
    && !(attempt.outcome === "stale-target" && attempt.local !== undefined && !attempt.terminalProducer)) ?? [];
}

async function confirmSettlementObligation(input: LocalAdmissionSettlementInput): Promise<boolean> {
  const { request, dependencies, authority, lineage, admittedProjection, projection } = input;
  const currentProjection = request.deliveryAdmission === undefined
    ? await dependencies.readReservedWorkUnitObligation(authority.vehicle, lineage)
    : await dependencies.validateDeliveryAdmission(request.deliveryAdmission);
  if ((admittedProjection !== undefined && currentProjection === undefined)
    || (currentProjection !== undefined && canonicalize(currentProjection) !== canonicalize(projection))) {
    throw new LocalPrepareCommandError(request.deliveryAdmission === undefined
      ? "reserved design-unit review policy changed before preparation"
        : "local delivery review policy changed before preparation");
  }
  return currentProjection !== undefined;
}

async function settleLocalPreparation(input: LocalAdmissionSettlementInput) {
  const {
    request, dependencies, repositoryId, target, lineage, scopeMode,
    cleanupTtlMs, requirement, policy, authority,
  } = input;
    const ended = await replayEndedLocalLaunch(request, dependencies);
    if (ended !== null) return { state: "replayed" as const, envelope: ended };
    const concurrentReplay = request.launch === undefined ? await replayPendingLocalAdmission({
      request,
      dependencies,
      repositoryId,
      target,
      lineage,
      scopeMode,
      coverageAdmission: input.coverageAdmission,
      cleanupTtlMs,
    }) : null;
    if (concurrentReplay !== null) {
      return { state: "replayed" as const, envelope: concurrentReplay };
    }
    const { version: ownerVersion, state: owner } = await readLaneProgressOwnerVersioned(
      dependencies.operationStore,
      {
        lane: "standard",
        repositoryId,
        headSha: target.headSha,
        lineage,
      },
    );
    const hasStoredReservation = await confirmSettlementObligation(input);
    const order = request.deliveryAdmission === undefined ? await dependencies.readComparisonOrder?.(target) : undefined;
    confirmLocalComparisonSelection(request, order);
    const launch = await localLaunchProgress(input, owner, order !== undefined);
    const currentAttempts = currentLocalPolicyAttempts(launch.owner, target)
      .filter(attempt => launch.retry !== undefined ? attempt.logicalPass === launch.retry.logicalPass
        : launch.allocation === undefined || attempt.outcome !== "terminal-failure");
    const retryingLocalAttempt = launch.allocation === undefined ? retryingLocalAttemptFor(owner?.attempts ?? [], input) : launch.retry;
    const policyAdmission = await resolveSettlementPolicyAdmission(input, {
      owner: launch.owner, currentAttempts, retryingLocalAttempt, hasStoredReservation,
      allocatedPass: launch.allocation?.logicalPass, launchedCounts: launch.counts, order,
    });
    if (policyAdmission.state === "coverage-required") return policyAdmission;
    const coverageAdmission = policyAdmission.coverageAdmission;
    const orderedRead = order === undefined ? undefined : bindOrderedLocalRead(target, order, coverageAdmission);
    const selectedInput = { ...input, coverageAdmission, incrementalBasis: policyAdmission.incrementalBasis,
      boundedFixRead: policyAdmission.boundedFixRead };
    const logicalPass = policyAdmission.pass;
    requireSharedLogicalPassCoverage(owner?.attempts ?? [], target.headSha, logicalPass, coverageAdmission);
    if (retryingLocalAttempt !== undefined
      && logicalPass !== retryingLocalAttempt.logicalPass) {
      throw new LocalPrepareCommandError("local review retry changed its admitted logical pass");
    }
    const retryGeneration = launch.allocation?.retryGeneration ?? nextLocalRetryGeneration(owner, logicalPass, selectedInput);
    const admissionInput = {
      target,
      requirement,
      authority,
      laneSourceId: dependencies.laneSourceId,
      scopeMode,
      policyBindingDigest: policy.binding.bindingDigest,
      requestMechanism: policy.binding.requestMechanism,
      coverageAdmission,
      lineage,
      logicalPass,
      retryGeneration,
      ...(request.deliveryAdmission === undefined
        ? {}
        : { deliveryAdmission: request.deliveryAdmission }),
    };
    if (orderedRead !== undefined && dependencies.readBaseTip !== undefined) {
      await dependencies.ensureOrderedObjects?.(target, await dependencies.readBaseTip(target.baseRef), orderedRead);
    }
    const launchId = await launch.publish?.(admissionInput, orderedRead);
    await dependencies.act?.enter(launchId);
    const admitted = await admitLocalPreparation(selectedInput, admissionInput);
    await recordPreparedLocalAdmission(selectedInput, admitted, ownerVersion);
    return admitted === null ? null : { ...admitted, readInput: orderedRead?.input };
}

async function presentLocalPreparationResult(input: {
  settled: Awaited<ReturnType<typeof settleLocalPreparation>> | null;
  allDiagnostics: readonly string[];
  target: ReviewTarget;
  guidance: LocalReviewGuidance; launches: LocalPrepareDependencies["launches"];
}): Promise<z.infer<typeof LocalPrepareEnvelopeSchema>> {
  const { settled } = input;
  if (settled === null) throw new Error("local review preparation exceeded version-conflict retry attempts");
  if (settled.state === "replayed") return settled.envelope;
  if (settled.state === "coverage-required") {
    return LocalPrepareEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-prepare",
      diagnostics: diagnostics(input.allDiagnostics),
      state: "coverage-required",
      nextAction: "select-coverage",
      payload: { coverageSelectionAction: settled.action,
        ...(settled.nextPassFacts === undefined ? {} : { nextPassFacts: settled.nextPassFacts }) },
    });
  }
  if (settled.state === "completed") {
    return LocalPrepareEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-prepare",
      diagnostics: diagnostics(input.allDiagnostics),
      state: "review-complete",
      nextAction: "reduce",
      payload: {
        operationId: settled.operationId,
        persistedVersion: settled.persistedVersion,
        target: input.target,
        ...(settled.readInput === undefined ? {} : { readInput: settled.readInput }),
      },
    });
  }
  const { resolution, preparation, readInput } = settled;
  const sourcePayload = createLocalReviewSourcePayload(resolution, preparation);
  return LocalPrepareEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-local-prepare",
    diagnostics: diagnostics(input.allDiagnostics),
    state: "ready",
    nextAction: "launch-review",
    payload: {
      operationId: resolution.operationId,
      persistedVersion: preparation.persistedVersion,
      target: input.target,
      request: resolution.carrier.request,
      reviewerPayload: {
        schemaVersion: 1,
        ...sourcePayload,
        guidance: input.guidance.projection,
        guidanceDigest: input.guidance.guidanceDigest,
        reviewerInstructions: describeLocalReview(readInput, preparation.state),
        ...(readInput === undefined ? {} : { readInput }), ...await readLocalReviewerDesign(input.launches, preparation.state),
      },
      sourceRef: preparation.sourceRef,
      sourceDigest: preparation.sourceDigest,
    },
  });
}

async function resolveLocalPreparationContext(
  request: LocalPrepareRequest,
  dependencies: LocalPrepareDependencies,
) {
  const repositoryId = await dependencies.resolveRepositoryId();
  // Authority resolves first: derivation needs the member coordinates it records,
  // and a named member's target is those coordinates rather than the checkout's.
  const authorityResolution = request.deliveryAdmission === undefined
    ? await dependencies.resolveAuthority(request.evaluatorIdentity, request.memberHeadObjectId)
    : await dependencies.resolveAuthority(
        request.evaluatorIdentity,
        request.deliveryAdmission.vehicle.head,
        request.deliveryAdmission,
      );
  const { authority, member } = authorityResolution;
  const target = await dependencies.deriveTarget(repositoryId, member ?? undefined);
  const cleanupTtlMs = request.freshnessMs ?? DEFAULT_LOCAL_REVIEW_FRESHNESS_MS;
  const lineage = await dependencies.resolveLineage(
    authority.vehicle,
    target.headSha,
    request.deliveryAdmission,
    member ?? undefined,
  );
  const { scopeMode, coverageAdmission } = localRequestScope(request);
  if (coverageAdmission.correctionScope !== undefined
    && coverageAdmission.correctionScope.headSha !== target.headSha) {
    throw new LocalPrepareCommandError("local review correction scope does not match its target");
  }
  return { repositoryId, authority, target, cleanupTtlMs, lineage, scopeMode, coverageAdmission };
}

async function replayFreshPendingAdmission(
  request: LocalPrepareRequest,
  dependencies: LocalPrepareDependencies,
  context: Awaited<ReturnType<typeof resolveLocalPreparationContext>>,
) {
  const { repositoryId, target, lineage } = context;
  const laneLock = { lane: "standard" as const, repositoryId, headSha: target.headSha, lineage };
  const ownerLock = request.launch === undefined && request.launchId === undefined && dependencies.readComparisonOrder === undefined
    ? undefined : dependencies.operationStore.withReviewAdmissionLock;
  const withAdmissionLocks = <T>(action: () => Promise<T>): Promise<T> =>
    dependencies.withLaneOperationLock(laneLock, () => ownerLock === undefined
      ? dependencies.withLocalReviewLock(action) : ownerLock(() => dependencies.withLocalReviewLock(action)));
  const pendingReplay = request.launch === undefined ? await withAdmissionLocks(async () => replayPendingLocalAdmission({
    request: await bindLocalLaunchReplay(request, dependencies.launches),
    dependencies,
    ...context,
  })) : null;
  return { pendingReplay, withAdmissionLocks };
}

/** Derive, admit, optionally renew liveness, and prove one local review operation. */
export async function prepareLocalReview(
  requestInput: unknown,
  dependencies: LocalPrepareDependencies,
): Promise<z.infer<typeof LocalPrepareEnvelopeSchema>> {
  const { autonomyGeneration, ...request } = LocalPrepareRequestSchema.parse(requestInput);
  // the run answers before any launch is looked for, so a look found again needs its release too
  await dependencies.act?.check(autonomyGeneration);
  requireNativeReviewDecisionReferences(() => dependencies.operationStore.stateOffBranch === true, request.policyJudgment, request.deliveryAdmission);
  try {
    const observed = bindLocalPrepareObservation(dependencies);
    const ended = request.launchId === undefined ? null : await observed.withLocalReviewLock(async () =>
      replayEndedLocalLaunch(await bindLocalLaunchReplay(request, observed.launches), observed));
    return ended ?? await prepareLocalReviewRequest(request, observed);
  } catch (error) {
    if (error instanceof ReviewDriverAdmissionError && error.laterRead !== undefined && error.laterRead.kind !== "local") {
      return unavailableLocalPreparation(error.diagnostics.map(({ message }) => message), error.laterRead);
    }
    if (error instanceof LocalTargetDerivationError
      && (error.reason === "unavailable-base-tip" || error.reason === "merge-base-unavailable")) {
      return unavailableLocalPreparation([error.message]);
    }
    throw error;
  }
}

async function prepareLocalReviewRequest(
  request: LocalPrepareRequest,
  dependencies: LocalPrepareDependencies,
): Promise<z.infer<typeof LocalPrepareEnvelopeSchema>> {
  request = await dependencies.resolvePassJudgments?.(request) ?? request;
  const stableReplay = request.launch === undefined || request.launchId !== undefined ? await retryLaneOwnerConflicts(() => resolveStableLocalReplay(
    request, dependencies, DEFAULT_LOCAL_REVIEW_FRESHNESS_MS, (context) => replayPendingLocalAdmission({ ...context, dependencies }),
  )) : null;
  if (stableReplay !== null) return stableReplay;
  const { repositoryId, authority, target, cleanupTtlMs, lineage, scopeMode, coverageAdmission } =
    await resolveLocalPreparationContext(request, dependencies);
  const { pendingReplay, withAdmissionLocks } = await replayFreshPendingAdmission(request, dependencies, {
    repositoryId, authority, target, cleanupTtlMs, lineage, scopeMode, coverageAdmission,
  });
  if (pendingReplay !== null) return pendingReplay;
  await dependencies.sweep();
  const assurance = await dependencies.composeAssurance(authority);
  if (assurance.status === "refused") {
    return unavailableLocalPreparation(assurance.diagnostics);
  }
  const routing = resolveReviewRouting({
    schemaVersion: 1,
    ...request.routingFacts,
    changeSetState: "known",
    assurance: assurance.assurance,
    activity: assurance.activity,
  });
  const routedProjection = projectStandardReviewObligation(routing.decision);
  const admittedProjection = request.deliveryAdmission === undefined
    ? await dependencies.readReservedWorkUnitObligation(authority.vehicle, lineage)
    : await dependencies.validateDeliveryAdmission(request.deliveryAdmission);
  if (request.deliveryAdmission === undefined && admittedProjection !== undefined) {
    assertReservedLocalObligation(admittedProjection, routedProjection);
  }
  const projection = admittedProjection ?? routedProjection;
  const allDiagnostics = [...assurance.diagnostics, ...routing.diagnostics];
  if (projection.obligation === "exempt") {
    return LocalPrepareEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-prepare",
      diagnostics: diagnostics(allDiagnostics),
      state: "exempt",
      nextAction: "none",
      payload: {},
    });
  }
  const policy = dependencies.resolvePolicy();
  if (policy.status === "unavailable") {
    return unavailableLocalPreparation([...allDiagnostics, ...policy.diagnostics]);
  }
  dependencies.validatePolicySelection(policy.binding, authority);
  const requirement = createReviewRequirement({
    target,
    projection,
    acceptableSources: policy.binding.acceptableSources,
    initialAdmission: policy.binding.initialAdmission,
  });
  if (requirement === null) throw new Error("non-exempt local review produced no requirement");
  const confirmation = await dependencies.confirmTarget(target);
  if (confirmation.state === "stale-target") {
    return LocalPrepareEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-prepare",
      diagnostics: diagnostics(allDiagnostics),
      state: "stale-target",
      nextAction: "prepare-current-target",
      payload: {
        attemptedTarget: confirmation.attemptedTarget,
        currentTarget: confirmation.currentTarget,
      },
    });
  }
  if (request.deliveryAdmission !== undefined) {
    if (target.kind !== "delivery-member"
      || target.headSha !== request.deliveryAdmission.vehicle.head) {
      throw new LocalPrepareCommandError("local review target does not match its delivery admission");
    }
  }
  const settled = await retryLaneOwnerConflicts(() => withAdmissionLocks(async () => settleLocalPreparation({
    request: await bindLocalLaunchReplay(request, dependencies.launches),
    dependencies,
    repositoryId,
    target,
    lineage,
    scopeMode,
    coverageAdmission,
    cleanupTtlMs,
    admittedProjection,
    projection,
    requirement,
    policy,
    authority,
    assurance,
  })));
  return presentLocalPreparationResult({ settled, allDiagnostics, target, guidance: assurance.guidance, launches: dependencies.launches });
}
