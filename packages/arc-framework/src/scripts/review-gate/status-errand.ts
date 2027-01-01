/** Positive Errand identity and exact-head lane progress for review status. */

import { attemptsObligationLevel, boundObligationLevel, type ObligationLevelBind } from "./status-obligation-level.js";
import { sameOwner } from "../../lib/store/identity.js";
import { matchingOrdinaryErrand, projectErrandHostedAwait, readFirstErrandStatus, readStoredStatusErrandSelection,
  type ErrandStatusSelection } from "./status-errand-selection.js";
import { rethrowNativeRefusal } from "../../lib/store/native-refusal.js";
import { FrontlineReviewWorkError } from "../../lib/store/kinds/review/stored-frontline.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationContext } from "./runtime/invocation.js";
import { readLanePolicy } from "./runtime/review-run.js";
import { createReviewCompositionContext } from "./runtime/composition-context.js";
import { currentErrandDiffBase } from "./runtime/errand-review-target.js";
import { errandPolicyGrants, readErrandStatusPassGrants, type NativeAutomaticGrants } from "./runtime/native-errand-grants.js";
import { projectHostedSettlementRefusal, projectReviewDriverRefusal } from "./status-driver-refusal.js";
import { readReviewStatusPassFailure } from "./status-pass-failure.js";
import { pendingHostedSettlement } from "./hosted-response-completion.js";
import { readTransientIdentitySnapshot } from "../../lib/errand/identity-snapshot.js";
import { getArcConfigField } from "../../lib/config/schema.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { resolveChangeRequestLifecycleConfiguration } from "../../lib/errand/change-request-lifecycle.js";
import type { TransientIdentityRecord } from "../../lib/errand/identity-record.js";
import { isErrandBranchType } from "../../lib/errand/branch-type.js";
import { RepositoryGitCommonStatePublisher } from "../../lib/git-common-state.js";
import { analyzeRevisionOverlap, resolveSoleMergeBase } from "../../lib/git/base-overlap.js";
import type { GitExec, RawGitExec } from "../../lib/git/exec.js";
import { isGitProcessError } from "../../lib/git/process-error.js";
import { observeGitMergeFeasibility, resolveIdentity } from "../../lib/git/index.js";
import { canonicalize } from "../../lib/kernel/index.js";
import type { ReviewResultReader, ReviewOperationStateStore, ApprovedDispositionRecordReader } from "./core/ports.js";
import { createRepositoryReviewResultReader } from "./hosts/local/review-result-reader-composition.js";
import { LocalReviewResultReaderError } from "./hosts/local/review-result-reader.js";
import { resolveRepositoryIdentity } from "./hosts/local/git-common-state.js";
import {
  readLaneProgress,
  countCompleteLogicalPasses,
  readLaneProgressOwner,
  readLaneResponsePerformance,
  type LanePolicyAttempt,
} from "./lane-progress.js";
import { createReviewTarget } from "./core/gate-contract-v2.js";
import { confirmReviewCorrectionLeg, deriveReviewNextPassContext } from "./policy/review-next-pass.js";
import { GitObjectIdSchema, type ReviewTarget } from "./core/gate-contract-v2-schema.js";
import type { ReviewResult } from "./core/review-result.js";
import type { LaneProgressState } from "./core/operation-state-schema.js";
import type { LaunchedReviewPassProgress } from "./core/review-pass-allocation.js";
import type { ChangeRequestCandidate } from "./change-request.js";
import { errandHostedRequestObligation, errandReviewContinuationDecision, projectStandardReview } from "./errand-review-continuation.js";
import type { ReviewNextPassContext } from "./policy/review-next-pass-schema.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "./policy/standard-review.js";
import { parseReviewSourceIds, resolveConfiguredLanePolicy } from "./policy/lane-policy-config.js";
import { projectReviewPolicyAttempt } from "./policy/review-policy-driver.js";
import { compareStandingReviewEvidence } from "./runtime/standing-review-comparison.js";
import { projectAcceptedStopStatus, readAcceptedStopComparison } from "./runtime/accepted-stop-policy.js";
import { errandReviewBranchAtHead as branchAtHead, readErrandDifferenceRoute, readOpenErrandLook } from "./runtime/errand-act-closure.js";
import { projectStatusClosure, readAcceptedStopStatus, readStatusClosure } from "./status-singleton.js";
import { producerReviewTerms } from "./runtime/owed-complete-pass.js";
import type { ReviewAdditionalPassAuthorization, ReviewCeilingOverride, ReviewResolveEnvelope } from "./policy/review-policy-driver.js";
import { projectGitReviewContributionApplicability } from "./policy/git-review-contribution-applicability.js";
import { ReviewContributionApplicabilitySelectorSchema } from "./policy/review-contribution-applicability.js";
import {
  readIncrementalPredecessorResponseEvidence,
  resolveEvidenceBoundReviewPolicyContinuation,
} from "./policy/review-policy-evidence.js";
import { confirmErrandFixResponseApplicability } from "./policy/local-review-coverage-selection.js";
import {
  type IncrementalPredecessorApplicability,
} from "./policy/incremental-coverage-basis.js";
import { blockedStatusRead, type RoutedReviewObligation } from "./status.js";
import {
  BaseMovementObservationSchema, classifyPathTreatment, composeEvidenceDelta, reduceEvidenceApplicability,
  type BaseMovementObservation,
} from "../../lib/evidence-applicability/index.js";

interface ExactErrandStatusTarget {
  readonly repository: string;
  readonly headRef: string;
  readonly headSha: string;
}

type OrdinaryErrand = Extract<TransientIdentityRecord, { kind: "errand"; purpose: "errand" }>;
type ErrandStatusCandidate = Pick<ChangeRequestCandidate, "baseRefName" | "url">
  & Partial<Pick<ChangeRequestCandidate, "headRefOid">>;
/** The identity fields that bind review producers to one Errand claim. */
interface ErrandClaim {
  readonly slug: string;
  readonly claimId: string;
  readonly branch: string;
}
type LaneAttempt = LaneProgressState["attempts"][number];

interface ErrandPolicyTarget {
  readonly repository: string;
  readonly pullRequest: number;
  readonly headSha: string;
}

function blocked(detail: string): RoutedReviewObligation {
  return { state: "blocked", detail };
}

async function isAncestor(exec: GitExec, ancestor: string, descendant: string): Promise<boolean> {
  try {
    await exec("git", ["merge-base", "--is-ancestor", ancestor, descendant]);
    return true;
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return false;
    throw error;
  }
}

async function reviewCoversCurrentBase(
  exec: GitExec,
  reviewed: Pick<ReviewTarget, "baseRef" | "diffBaseSha" | "headSha">,
  currentBaseOid: string | undefined,
  currentBaseRef: string | undefined,
  context: {
    readonly target: ExactErrandStatusTarget;
    readonly pullRequest: number;
    readonly baseMovement?: BaseMovementObservation | null;
  },
): Promise<boolean> {
  if (currentBaseOid === undefined || !GitObjectIdSchema.safeParse(currentBaseOid).success
    || (currentBaseRef !== undefined && reviewed.baseRef !== currentBaseRef)) return false;
  if (!await isAncestor(exec, reviewed.diffBaseSha, currentBaseOid)) return false;
  if (await isAncestor(exec, currentBaseOid, reviewed.headSha)) return true;
  if (!await isAncestor(exec, reviewed.diffBaseSha, reviewed.headSha)) return false;
  const movement = BaseMovementObservationSchema.safeParse(context.baseMovement);
  if (!movement.success) return false;
  const coordinates = movement.data.coordinates;
  if (coordinates.repository.toLowerCase() !== context.target.repository.toLowerCase()
    || coordinates.changeRequest !== context.pullRequest
    || coordinates.base !== currentBaseOid
    || coordinates.head !== reviewed.headSha) return false;
  return reduceEvidenceApplicability(
    composeEvidenceDelta({ cause: "base-movement", observation: movement.data }),
    "review-clearance",
  ).verdict === "carries";
}

/** read the ordinary Errand claim from the selected status backend */
export async function selectErrandStatus(input: ReviewInvocationInput, identity: string, exec: GitExec,
  target: ExactErrandStatusTarget): Promise<ErrandStatusSelection> {
  if (input.store?.capabilities.stateOffBranch === true) return readStoredStatusErrandSelection(input.store, identity, target);
  const snapshot = await readTransientIdentitySnapshot({ exec, identity });
  if (snapshot.kind === "absent") return { kind: "none" };
  if (snapshot.kind === "error" || snapshot.diagnostics.length > 0) {
    return { kind: "blocked", detail: "The transient identity needed to select the review vehicle is unreadable." };
  }
  return matchingOrdinaryErrand([...snapshot.records.values()], target);
}

async function matchesAwaitingErrandStatus(input: {
  readonly exec: GitExec;
  readonly record: Extract<OrdinaryErrand, { state: "awaiting-merge" }>;
  readonly target: ExactErrandStatusTarget;
  readonly changeRequestCandidate?: ErrandStatusCandidate;
  readonly remote?: string;
}): Promise<boolean> {
  const { exec, record, target, changeRequestCandidate: candidate } = input;
  if (candidate === undefined) return false;
  const configured = await resolveChangeRequestLifecycleConfiguration(exec, candidate.baseRefName, input.remote ?? "origin");
  const retained = record.changeRequest;
  return configured !== null && retained.baseRef === candidate.baseRefName
    && retained.hostRef.toLowerCase() === configured.hostRef.toLowerCase()
    && retained.hostRef.toLowerCase() === new URL(candidate.url).hostname.toLowerCase()
    && retained.repositoryRef.toLowerCase() === configured.repositoryRef.toLowerCase()
    && (retained.headSha === target.headSha || (candidate.headRefOid === target.headSha
      && await isAncestor((command, args, options) => exec(command, args, { ...options, objectAccess: "local-only" }),
        retained.headSha, target.headSha)));
}

function localProducerBelongsToErrand(result: Extract<ReviewResult, { kind: "attested-local" }>, errand: ErrandClaim): boolean {
  return result.vehicle.kind === "errand"
    && result.vehicle.identity === errand.slug
    && result.vehicle.claimId === errand.claimId
    && result.request.carrier.kind === "local-change-set"
    && result.request.carrier.errandClaimId === errand.claimId;
}

function hasErrandLineage(result: ReviewResult, errand: ErrandClaim): boolean {
  const lineage = result.admission.lineage;
  return lineage.kind === "head-bound" && lineage.vehicleKind === "errand"
    && lineage.vehicleIdentity === errand.claimId && lineage.headSha === result.target.headSha;
}

/** Check the exact producer's Errand binding, including hosted history omitted from normalized results. */
async function producerBelongsToErrand(
  result: ReviewResult,
  store: Pick<ReviewOperationStateStore, "readOperation">,
  errand: ErrandClaim,
): Promise<boolean> {
  const lineage = result.admission.lineage;
  if (!hasErrandLineage(result, errand)) return false;
  if (result.kind === "attested-local") {
    return localProducerBelongsToErrand(result, errand);
  }
  const owner = await readLaneProgressOwner(store, {
    lane: "standard",
    repositoryId: result.repositoryId,
    headSha: result.target.headSha,
    lineage,
  });
  const matching = owner?.attempts.filter(({ attemptId }) => attemptId === result.producerId) ?? [];
  const vehicle = matching.length === 1 ? matching[0]?.hosted?.handle?.vehicle : undefined;
  return vehicle?.kind === "errand"
    && vehicle.key === errand.slug
    && vehicle.claimId === errand.claimId
    && vehicle.branch === errand.branch;
}

function sharesCorrectionBase(predecessor: ReviewResult, current: ReviewResult): boolean {
  return predecessor.originalOutcome === "findings"
    && predecessor.target.kind === "change-set" && current.target.kind === "change-set"
    && predecessor.target.baseRef === current.target.baseRef
    && predecessor.target.diffBaseSha === current.target.diffBaseSha
    && predecessor.target.diffBaseTree === current.target.diffBaseTree;
}

async function confirmChangedErrandResponse(input: {
  predecessor: ReviewResult;
  current: ReviewResult;
  store: Pick<ReviewOperationStateStore, "readOperation">;
  dispositionStore: ApprovedDispositionRecordReader;
  errand: ErrandClaim;
}): Promise<IncrementalPredecessorApplicability> {
  const { predecessor, current, store, dispositionStore, errand } = input;
  const readPerformance = (result: ReviewResult) => readLaneResponsePerformance(store, result);
  if (predecessor.kind === "attested-local" && current.kind === "attested-local") {
    return confirmErrandFixResponseApplicability({
      predecessor,
      currentTarget: current.target,
      currentLineage: current.admission.lineage,
      currentClaimId: errand.claimId,
      currentResult: current,
      // Historical producer validation never uses this live read; fail closed if that changes.
      observeTarget: () => Promise.reject(new Error("historical Errand correction has no live checkout target")),
      dispositionStore,
      readResponsePerformance: readPerformance,
    });
  }
  return fixProducedHead({ predecessor, producedHeadSha: current.target.headSha, store, dispositionStore });
}

/** Whether the predecessor's approved fix was performed and produced exactly the given head. */
async function fixProducedHead(input: {
  predecessor: ReviewResult;
  producedHeadSha: string;
  store: Pick<ReviewOperationStateStore, "readOperation">;
  dispositionStore: ApprovedDispositionRecordReader;
}): Promise<IncrementalPredecessorApplicability> {
  const { predecessor } = input;
  const readPerformance = (result: ReviewResult) => readLaneResponsePerformance(input.store, result);
  const performance = await readPerformance(predecessor);
  if (performance?.producerId !== predecessor.producerId
    || performance.originatingHeadSha !== predecessor.target.headSha
    || performance.producedHeadSha !== input.producedHeadSha) return "unavailable";
  const response = await readIncrementalPredecessorResponseEvidence(
    predecessor, input.dispositionStore, readPerformance,
  );
  return response.status === "performed" ? "applicable" : "unavailable";
}

/** Prove each changed-head Errand correction leg before the shared coverage-chain validator accepts it. */
async function confirmErrandCorrectionPredecessor(input: {
  cwd: string;
  exec: GitExec;
  predecessor: ReviewResult;
  current: ReviewResult;
  store: Pick<ReviewOperationStateStore, "readOperation">;
  dispositionStore: ApprovedDispositionRecordReader;
  errand: ErrandClaim;
}): Promise<IncrementalPredecessorApplicability> {
  const { predecessor, current, store, errand } = input;
  if (!await producerBelongsToErrand(predecessor, store, errand)
    || !await producerBelongsToErrand(current, store, errand)
    || predecessor.repositoryId !== current.repositoryId) return "unavailable";
  if (canonicalize(predecessor.target) === canonicalize(current.target)) return "applicable";
  return confirmReviewCorrectionLeg({ predecessor, currentTarget: current.target,
    currentLineage: current.admission.lineage, currentResult: current, dispositionStore: input.dispositionStore,
    readResponsePerformance: producer => readLaneResponsePerformance(store, producer),
    rangeProof: { cwd: input.cwd, exec: input.exec },
    confirmGrounds: () => sharesCorrectionBase(predecessor, current)
      ? confirmChangedErrandResponse(input) : Promise.resolve("unavailable"),
  });
}

/**
 * Select the claim's latest completed review at an earlier head: the pass a correction review of this head follows.
 *
 * @returns That attempt, or null when this head already has a completed review or no earlier one exists.
 */
export function selectErrandCorrectionPredecessor(attempts: readonly LaneAttempt[], headSha: string): LaneAttempt | null {
  const completed = attempts.filter((attempt) => attempt.terminalProducer
    && (attempt.outcome === "clean" || attempt.outcome === "findings" || attempt.outcome === "settled-findings"));
  if (completed.some((attempt) => attempt.headSha === headSha)) return null;
  return [...completed].sort((left, right) => right.logicalPass - left.logicalPass)[0] ?? null;
}

/** Preserve the claim-wide ceiling when an older producer has no readable result artifact. */
function missingHistoricalResultObligation(input: {
  readonly policyTarget: { readonly repository: string; readonly pullRequest: number; readonly headSha: string };
  readonly completedPasses: number;
  readonly completePasses: number;
  readonly maxPasses: number;
  readonly ceilingOverride?: ReviewCeilingOverride;
}): RoutedReviewObligation {
  if (input.completePasses < input.maxPasses) {
    return { state: "review-required", detail: "The exact Errand standard-review lane is not settled." };
  }
  const consequence = {
    target: input.policyTarget, lane: "standard" as const,
    exhaustedPassCount: input.completedPasses, nextPass: input.completedPasses + 1,
  };
  const override = input.ceilingOverride;
  if (override === undefined) {
    return { state: "approval-required", scope: "errand",
      detail: "The Errand claim has exhausted its complete standard-review pass ceiling; the historical "
        + "producer result is unavailable, and another complete pass needs an exact one-pass Owner override.",
      consequence };
  }
  if (canonicalize(override.target) !== canonicalize(consequence.target)
    || override.lane !== consequence.lane
    || override.exhaustedPassCount !== consequence.exhaustedPassCount
    || override.nextPass !== consequence.nextPass) {
    return blocked("The Errand's standard-review ceiling override does not match this claim and head.");
  }
  return { state: "review-required",
    detail: "The exact ceiling override was supplied, but the historical review producer is unavailable; "
      + "execution admission must verify the next complete pass." };
}

/** Whether one attempt completed the current standard-review rubric for the exact change request. */
function completesCurrentRubric(attempt: LanePolicyAttempt, pullRequest: number): boolean {
  const rubric = STANDARD_REVIEW_RUBRIC_IDENTITY;
  const hosted = attempt.hosted;
  if (hosted !== undefined) {
    const vehicle = hosted.handle?.vehicle;
    return vehicle?.kind === "errand"
      && hosted.handle?.target.pullRequest === pullRequest
      && hosted.effectiveCoverage !== null
      && vehicle.standardReview.rubricVersion === rubric.version
      && vehicle.standardReview.rubricDigest === rubric.digest
      && hosted.requirement.rubricVersion === rubric.version
      && hosted.requirement.rubricDigest === rubric.digest;
  }
  return attempt.local !== undefined
    && attempt.chunkSeriesComplete !== false
    && attempt.local.rubricIdentity?.version === rubric.version
    && attempt.local.rubricIdentity.digest === rubric.digest;
}

/** Resolve one exact Errand head's standard lane from that head's terminal attempt and its result. */
async function resolveErrandLaneAtHead(input: {
  readonly dispositionStore: ApprovedDispositionRecordReader;
  readonly cwd: string;
  readonly exec: GitExec;
  readonly publisher: RepositoryGitCommonStatePublisher;
  readonly store: Pick<ReviewOperationStateStore, "readOperation" | "nativeFacts">;
  readonly resultReader: ReviewResultReader;
  readonly errand: OrdinaryErrand;
  readonly policyTarget: ErrandPolicyTarget;
  readonly completedPasses: number;
  readonly completePasses: number;
  readonly invocation: ReviewInvocationInput;
  readonly terminal: LanePolicyAttempt;
  readonly result: ReviewResult;
  readonly ceilingOverride?: ReviewCeilingOverride;
  readonly additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
  readonly sourceId?: string;
  readonly automaticGrants?: NativeAutomaticGrants;
  readonly progressThroughRefusal?: LaunchedReviewPassProgress;
}): Promise<{ policy: ReviewResolveEnvelope; completePasses: number; ceiling: number }> {
  const { store, terminal, result, policyTarget } = input;
  const settings = (await readConfigSettings(input.cwd)).settings;
  const configured = await readLanePolicy(input.invocation, { lane: "standard", settings });
  const requirement = result.requirement;
  const dispositionStore = input.dispositionStore;
  const launched = input.progressThroughRefusal ?? await store.nativeFacts?.readLaunchedPassProgress?.(result.producerId);
  const completedPasses = launched?.completedPasses ?? input.completedPasses;
  const nextPassContext = await deriveReviewNextPassContext({
    completePasses: launched?.completePasses ?? input.completePasses, completedPasses,
    predecessorLogicalPass: launched === undefined ? undefined : terminal.logicalPass,
    predecessor: result, currentTarget: result.target, currentLineage: result.admission.lineage,
    rangeProof: { cwd: input.cwd, exec: input.exec },
    deltaAdmission: { sources: configured.sources, surface: "open-pr-errand" },
    standardReview: projectStandardReview(result), resultReader: input.resultReader, dispositionStore,
    readResponsePerformance: producer => readLaneResponsePerformance(store, producer),
    confirmApplicability: (predecessor, current) => confirmErrandCorrectionPredecessor({
      cwd: input.cwd, exec: input.exec, predecessor, current, store, dispositionStore, errand: input.errand,
    }),
  });
  const policy = await resolveEvidenceBoundReviewPolicyContinuation({
    ...(input.sourceId === undefined ? {} : { invocation: { mode: "force" as const, sourceId: input.sourceId } }),
    schemaVersion: 1,
    target: policyTarget,
    lane: "standard",
    frontlineActive: false,
    standardReview: {
      obligation: requirement.obligation,
      reasons: requirement.reasons,
      rubricVersion: requirement.rubricVersion,
      rubricDigest: requirement.rubricDigest,
      retrigger: requirement.retrigger,
      count: requirement.count,
    },
    completedPasses,
    attempts: [projectReviewPolicyAttempt(terminal)],
    // with review off there is no further pass for a grant to authorize
    ...(configured.sources.length === 0 ? {} : errandPolicyGrants(input, nextPassContext.incremental !== null)),
    ...(result.admission.scopeMode === "whole-target" ? {} : {
      scopeSelection: { mode: result.admission.scopeMode, target: policyTarget },
    }),
  }, { terminalResponsePerformed: terminal.outcome === "settled-findings" }, {
    sources: [terminal.sourceId, ...configured.sources.filter((source) => source !== terminal.sourceId)],
    selectionSources: configured.sources,
    maxPasses: configured.maxPasses,
    ...(input.additionalPassAuthorization?.basis === undefined ? {} : { heldAdditionalPass: true as const }),
    nextPassContext,
    passNumbers: launched === undefined ? undefined : { next: launched.next, terminal: terminal.logicalPass },
    completedTerminalPasses: launched?.completedPasses,
    resultReader: input.resultReader,
    dispositionStore,
    readResponsePerformance: (producer) => readLaneResponsePerformance(store, producer),
    confirmIncrementalApplicability: (predecessor, current) => confirmErrandCorrectionPredecessor({
      cwd: input.cwd, exec: input.exec, predecessor, current, store, dispositionStore, errand: input.errand,
    }),
    confirmTarget: (target) => Promise.resolve(target),
  });
  return { policy, completePasses: nextPassContext.completePasses, ceiling: configured.maxPasses };
}

/**
 * carry a settled earlier head's standard review onto a head that reconciled it with its base
 *
 * The off-branch store supplies a positive standing comparison. Repository-file state supplies its contribution
 * and base proof. The earlier result keeps its own head.
 *
 * @returns A settled obligation naming the carried head and proof, or null when any fact is unproved.
 */
async function readCarriedErrandReview(input: {
  readonly invocation: ReviewInvocationInput;
  readonly dispositionStore: ApprovedDispositionRecordReader;
  readonly cwd: string;
  readonly exec: GitExec;
  readonly rawExec: RawGitExec;
  readonly publisher: RepositoryGitCommonStatePublisher;
  readonly store: Pick<ReviewOperationStateStore, "readOperation">;
  readonly resultReader: ReviewResultReader;
  readonly repositoryId: string;
  readonly errand: OrdinaryErrand;
  readonly target: ExactErrandStatusTarget;
  readonly pullRequest: number;
  readonly completedPasses: number;
  readonly completePasses: number;
  readonly prior: { readonly attemptId: string; readonly headSha: string };
  readonly result: ReviewResult;
  readonly currentBaseOid: string;
  readonly currentBaseRef: string | undefined;
  readonly baseMovement: BaseMovementObservation | null | undefined;
  readonly proofKind: "comparison" | "in-repo";
}): Promise<RoutedReviewObligation | null> {
  const { result, target, pullRequest } = input;
  const priorHead = input.prior.headSha;
  const priorProgress = await readLaneProgress(input.store, {
    lane: "standard", repositoryId: input.repositoryId, headSha: priorHead,
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: input.errand.claimId, headSha: priorHead },
  });
  const terminal = priorProgress.status !== "recorded" ? undefined
    : input.proofKind === "comparison" ? priorProgress.attempts.find(attempt => attempt.attemptId === input.prior.attemptId)
      : priorProgress.attempts.at(-1);
  if (terminal?.attemptId !== input.prior.attemptId
    || (terminal.outcome !== "clean" && terminal.outcome !== "settled-findings")
    || !completesCurrentRubric(terminal, pullRequest)) return null;
  const proof = input.proofKind === "comparison" ? "comparison" : await readLegacyCarryProof(input, terminal.sourceId);
  if (proof === null) return null;
  const { policy } = await resolveErrandLaneAtHead({
    invocation: input.invocation,
    cwd: input.cwd, exec: input.exec, publisher: input.publisher, store: input.store, resultReader: input.resultReader,
    dispositionStore: input.dispositionStore,
    errand: input.errand, policyTarget: { repository: target.repository, pullRequest, headSha: priorHead },
    completedPasses: input.completedPasses, completePasses: input.completePasses, terminal, result,
  });
  return policy.state !== "pass-complete" ? null : {
    state: "settled",
    detail: `The standard review of ${priorHead} carries to this head by ${proof}.`,
    ...(input.proofKind === "comparison" ? { comparison: { kind: "carries" as const } } : {}),
  };
}

async function readLegacyCarryProof(input: Parameters<typeof readCarriedErrandReview>[0], sourceId: string): Promise<string | null> {
  const { exec, result, target, pullRequest } = input;
  const priorHead = input.prior.headSha;
  const diffBase = await resolveSoleMergeBase({
    exec, leftRevision: target.headSha, rightRevision: input.currentBaseOid,
  });
  if (diffBase.status !== "resolved") return null;
  const selector = ReviewContributionApplicabilitySelectorSchema.safeParse({
    schemaVersion: 1, repositoryId: input.repositoryId,
    // Origin preserves the host's owner casing; selectors carry the canonical lowercase form.
    repository: target.repository.toLowerCase(), pullRequest, lane: "standard",
    // The lane's source, not a local evaluator's identity, which admits a wider grammar.
    sourceId, priorAttemptId: result.producerId,
    priorHead, currentHead: target.headSha,
    priorBase: result.target.diffBaseSha, currentBase: diffBase.mergeBase,
  });
  if (!selector.success) return null;
  const contribution = await projectGitReviewContributionApplicability({
    selector: selector.data,
    exec: input.rawExec,
    // Both endpoints are pinned commits; the caller re-reads the branch before reporting.
    observeEndpoints: () => Promise.resolve({ head: target.headSha, base: diffBase.mergeBase }),
  });
  if (contribution.state !== "applicable") return null;
  const absorbed = await analyzeRevisionOverlap({
    exec, leftRevision: priorHead, rightRevision: diffBase.mergeBase, treatmentContext: {},
  });
  const absorbedMovement = absorbed.status !== "available" ? null : BaseMovementObservationSchema.parse({
    coordinates: {
      repository: target.repository, changeRequest: pullRequest, base: diffBase.mergeBase, head: priorHead,
    },
    overlap: absorbed.overlap,
    merge: await observeGitMergeFeasibility({
      exec: input.rawExec, base: diffBase.mergeBase, head: priorHead,
      classify: (path) => classifyPathTreatment(path),
    }),
  });
  const context = { target, pullRequest };
  if (!await reviewCoversCurrentBase(exec, result.target, diffBase.mergeBase, input.currentBaseRef,
    { ...context, baseMovement: absorbedMovement })
    || !await reviewCoversCurrentBase(exec,
      { baseRef: result.target.baseRef, diffBaseSha: diffBase.mergeBase, headSha: target.headSha },
      input.currentBaseOid, input.currentBaseRef, { ...context, baseMovement: input.baseMovement ?? null })) {
    return null;
  }
  return contribution.proof;
}

type ErrandStandingReview = Awaited<ReturnType<typeof compareStandingReviewEvidence>>;

function errandCarryProofKind(invocation: ReviewInvocationContext, standing?: ErrandStandingReview) {
  if (standing?.comparison.kind === "carries") return "comparison";
  return invocation.store.capabilities.stateOffBranch ? undefined : "in-repo";
}

/** Carry one claim's spent passes into the status of a new, unreviewed head. */
async function readUnreviewedErrandHead(input: ErrandHostedLaunchRoute & {
  readonly invocation: ReviewInvocationContext;
  readonly selectOwner?: NonNullable<Awaited<ReturnType<typeof readErrandStatusPassGrants>>["selectOwner"]>;
  readonly dispositionStore: ApprovedDispositionRecordReader;
  cwd: string;
  exec: GitExec;
  rawExec: RawGitExec;
  publisher: RepositoryGitCommonStatePublisher;
  store: Pick<ReviewOperationStateStore, "readOperation">;
  repositoryId: string;
  errand: OrdinaryErrand;
  target: ExactErrandStatusTarget;
  pullRequest: number;
  completedPasses: number;
  currentBaseOid?: string;
  currentBaseRef?: string;
  baseMovement?: BaseMovementObservation | null;
  ceilingOverride?: ReviewCeilingOverride;
  additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
  readonly sourceId?: string;
  readonly automaticGrants?: NativeAutomaticGrants;
  readonly standing?: ErrandStandingReview;
}): Promise<RoutedReviewObligation> {
  const { store, repositoryId, errand, target, completedPasses } = input;
  const raw = await readLaneProgressOwner(store, {
    lane: "standard", repositoryId, headSha: target.headSha,
    lineage: { kind: "head-bound", vehicleKind: "errand",
      vehicleIdentity: errand.claimId, headSha: target.headSha },
  });
  const owner = raw === null ? null : input.selectOwner?.(raw) ?? raw;
  if (owner === null || owner.completedPasses !== completedPasses) {
    return blocked("The Errand's cumulative review progress is unavailable.");
  }
  const credited = input.standing?.credited;
  const historical = credited !== undefined && input.standing?.comparison.kind === "carries"
    ? owner.attempts.find(attempt => attempt.attemptId === credited.attemptId) ?? null
    : selectErrandCorrectionPredecessor(owner.attempts, target.headSha);
  if (historical === null) return blocked("The Errand's completed review producer is unavailable.");
  const pendingSettlement = pendingHostedSettlement(historical);
  if (pendingSettlement !== null) return projectHostedSettlementRefusal(pendingSettlement);
  const settings = (await readConfigSettings(input.cwd)).settings;
  const configured = await readLanePolicy(input.invocation, { lane: "standard", settings });
  const policyTarget = { repository: target.repository, pullRequest: input.pullRequest,
    headSha: target.headSha };
  const resultReader = createRepositoryReviewResultReader(input.publisher, input.invocation);
  const result = await resultReader.readResult(historical.attemptId).catch((error: unknown) => {
    if (error instanceof LocalReviewResultReaderError
      && (error.code === "missing-producer" || error.code === "missing-result")) return null;
    throw error;
  });
  if (result === null) {
    return missingHistoricalResultObligation({ policyTarget, completedPasses,
      completePasses: countCompleteLogicalPasses(owner.attempts),
      maxPasses: configured.maxPasses, ceilingOverride: input.ceilingOverride });
  }
  if (result.repositoryId !== repositoryId
    || result.target.headSha !== historical.headSha
    || !await producerBelongsToErrand(result, store, errand)) {
    return blocked("The Errand's completed review producer does not match its claim.");
  }
  // an additional pass needs the current head's own read
  const proofKind = errandCarryProofKind(input.invocation, input.standing);
  if (input.currentBaseOid !== undefined && input.additionalPassAuthorization === undefined && proofKind !== undefined) {
    const carried = await readCarriedErrandReview({
      invocation: input.invocation, dispositionStore: input.dispositionStore,
      cwd: input.cwd, exec: input.exec, rawExec: input.rawExec, publisher: input.publisher, store, resultReader,
      repositoryId, errand, target, pullRequest: input.pullRequest, completedPasses,
      completePasses: countCompleteLogicalPasses(owner.attempts), prior: historical, result,
      currentBaseOid: input.currentBaseOid, currentBaseRef: input.currentBaseRef, baseMovement: input.baseMovement,
      proofKind,
    });
    if (carried !== null) return carried;
  }
  return nextErrandPassObligation({
    invocation: input.invocation, localCodeReaderUnavailable: input.localCodeReaderUnavailable,
    automaticGrants: input.automaticGrants,
    dispositionStore: input.dispositionStore,
    cwd: input.cwd, exec: input.exec, publisher: input.publisher, store, resultReader, errand, policyTarget, configured, result, completedPasses,
    completePasses: countCompleteLogicalPasses(owner.attempts), statusTarget: target, sourceId: input.sourceId,
    currentBase: await currentErrandDiffBase(input.exec, target.headSha, input.currentBaseOid, input.currentBaseRef),
    ...(input.ceilingOverride === undefined ? {} : { ceilingOverride: input.ceilingOverride }),
    ...(input.additionalPassAuthorization === undefined ? {}
      : { additionalPassAuthorization: input.additionalPassAuthorization }),
  });
}

function projectUnreviewedErrandComparison(continuation: RoutedReviewObligation, selectCorrectionSource: boolean,
  comparison: ErrandStandingReview["comparison"] | undefined): RoutedReviewObligation {
  if (selectCorrectionSource && continuation.state === "approval-required" && "scope" in continuation && continuation.scope === "errand") {
    return { ...continuation, comparison };
  }
  return continuation.state === "review-required" && (selectCorrectionSource || comparison?.kind === "none")
    ? { ...continuation, comparison } : continuation;
}

async function currentErrandReadCarries(input: ReviewInvocationContext & Parameters<typeof reviewCoversCurrentBase>[4] & {
  currentBaseOid?: string; changeRequestCandidate?: ErrandStatusCandidate;
}, exec: GitExec, reviewed: Parameters<typeof reviewCoversCurrentBase>[1],
  comparison: ErrandStandingReview["comparison"] | undefined): Promise<boolean> {
  if (comparison?.kind === "carries") return true;
  return !input.store.capabilities.stateOffBranch
    && reviewCoversCurrentBase(exec, reviewed, input.currentBaseOid, input.changeRequestCandidate?.baseRefName, input);
}

/** Report the next standard-review pass an unreviewed Errand head needs within the claim's pass ceiling. */
async function nextErrandPassObligation(input: ErrandHostedLaunchRoute & {
  readonly dispositionStore: ApprovedDispositionRecordReader;
  readonly cwd: string;
  readonly exec: GitExec;
  readonly publisher: RepositoryGitCommonStatePublisher;
  readonly store: Pick<ReviewOperationStateStore, "readOperation" | "nativeFacts">;
  readonly resultReader: ReviewResultReader;
  readonly errand: ErrandClaim;
  readonly policyTarget: ErrandPolicyTarget;
  readonly configured: { readonly sources: readonly string[]; readonly maxPasses: number };
  readonly result: ReviewResult;
  readonly completedPasses: number;
  readonly completePasses: number;
  readonly currentBase: Awaited<ReturnType<typeof currentErrandDiffBase>>;
  readonly ceilingOverride?: ReviewCeilingOverride;
  readonly additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
  readonly sourceId?: string;
  readonly statusTarget: ExactErrandStatusTarget;
  readonly automaticGrants?: NativeAutomaticGrants;
}): Promise<RoutedReviewObligation> {
  const { store, configured } = input;
  const launched = await store.nativeFacts?.readLaunchedPassProgress?.(input.result.producerId);
  const completedPasses = launched?.completedPasses ?? input.completedPasses;
  const completePasses = launched?.completePasses ?? input.completePasses;
  const dispositionStore = input.dispositionStore;
  const currentTarget = input.currentBase === null ? null : createReviewTarget({
    schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: input.result.repositoryId, ...input.currentBase,
  });
  const nextPassContext = await deriveReviewNextPassContext({
    completePasses, completedPasses, predecessorLogicalPass: launched?.terminal,
    predecessor: input.result, currentTarget, currentLineage: input.result.admission.lineage,
    rangeProof: { cwd: input.cwd, exec: input.exec },
    deltaAdmission: { sources: configured.sources, surface: "open-pr-errand" },
    standardReview: projectStandardReview(input.result), resultReader: input.resultReader, dispositionStore,
    readResponsePerformance: producer => readLaneResponsePerformance(store, producer),
    confirmApplicability: (predecessor, current) => confirmErrandCorrectionPredecessor({
      cwd: input.cwd, exec: input.exec, predecessor, current, store, dispositionStore, errand: input.errand,
    }),
  });
  const resolvePolicy = (chosenCoverage?: "complete") => resolveEvidenceBoundReviewPolicyContinuation({
    ...(input.sourceId === undefined ? {} : { invocation: { mode: "force" as const, sourceId: input.sourceId } }),
    schemaVersion: 1, target: input.policyTarget, lane: "standard", frontlineActive: false,
    standardReview: projectStandardReview(input.result),
    completedPasses, attempts: [],
    ...errandPolicyGrants(input, chosenCoverage !== "complete" && nextPassContext.incremental !== null),
  }, { terminalResponsePerformed: false }, {
    sources: configured.sources,
    maxPasses: configured.maxPasses, nextPassContext, chosenCoverage,
    ...(input.additionalPassAuthorization?.basis === undefined ? {} : { heldAdditionalPass: true as const }),
    passNumbers: launched === undefined ? undefined : { next: launched.next }, resultReader: input.resultReader,
    completedTerminalPasses: launched?.completedPasses,
    dispositionStore,
    readResponsePerformance: (producer) => readLaneResponsePerformance(store, producer),
    confirmTarget: (current) => Promise.resolve(current),
  });
  let policy = await resolvePolicy();
  if (policy.state === "ready" && policy.nextAction === "hosted-request") policy = await resolvePolicy("complete");
  const refusal = projectReviewDriverRefusal({ policy, route: { kind: "target", target: input.statusTarget },
    allowOwnerStop: true });
  if (refusal !== null) return refusal;
  const count = `${completePasses} of ${configured.maxPasses} configured complete standard-review passes`;
  if (policy.state === "approval-required") {
    return { state: "approval-required", scope: "errand",
      detail: `This Errand claim has used ${count}; another complete pass needs an exact one-pass Owner override.`,
      consequence: policy.payload.consequence };
  }
  if (policy.state === "invalid-override" || policy.state === "blocked"
    || policy.state === "unavailable") {
    return blocked(`The Errand's next standard-review pass is ${policy.state}/${policy.nextAction}.`);
  }
  const detail = `This Errand claim has used ${count}; the new head still requires review.`;
  if (policy.state === "ready" && policy.nextAction === "hosted-request") {
    const { sourceId } = policy.payload;
    const obligation = await errandHostedRequestObligation({ ...input, sourceId, detail });
    return !("action" in obligation) || !await headMovedPastSettledReview(input, nextPassContext.convergence)
      ? obligation
      : errandContinuationObligation({ detail, reviewedHeadSha: input.result.target.headSha,
        completePasses, maxPasses: configured.maxPasses, hostedAction: obligation.action });
  }
  return policy.state === "ready" && policy.nextAction === "local-prepare"
    ? errandLocalReviewObligation(detail)
    : { state: "review-required", detail };
}

/**
 * Whether the head moved past a converged review by changes no approved response made, with no pass the Owner
 * already authorized. An approved fix's next look at the head that fix produced, a ceiling override, and an additional
 * pass were each decided when approved, so they are not asked again; any later commit or base merge is.
 */
async function headMovedPastSettledReview(input: {
  readonly result: ReviewResult;
  readonly policyTarget: ErrandPolicyTarget;
  readonly dispositionStore: ApprovedDispositionRecordReader;
  readonly store: Pick<ReviewOperationStateStore, "readOperation">;
  readonly ceilingOverride?: ReviewCeilingOverride;
  readonly additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
}, convergence: ReviewNextPassContext["convergence"]): Promise<boolean> {
  if (convergence !== "converged" || input.ceilingOverride !== undefined
    || input.additionalPassAuthorization !== undefined) return false;
  return await fixProducedHead({ predecessor: input.result, producedHeadSha: input.policyTarget.headSha,
    store: input.store, dispositionStore: input.dispositionStore }) !== "applicable";
}

/** Hold a complete hosted pass after a converged review for the Owner, who may take the Errand stop instead. */
function errandContinuationObligation(input: Parameters<typeof errandReviewContinuationDecision>[0] & {
  readonly detail: string;
}): RoutedReviewObligation {
  const { detail, ...decision } = input;
  return { state: "review-required", scope: "errand",
    detail: `${detail} The last review converged, so another complete hosted pass waits for the Owner's decision.`,
    continuationDecision: errandReviewContinuationDecision(decision) };
}

/** Name ordinary local prepare, whose coverage selection uses the shared next-pass context. */
function errandLocalReviewObligation(detail: string): RoutedReviewObligation {
  return { state: "review-required", detail: `${detail} Run the next pass on delegated-agent with `
    + "arc review local prepare -; local prepare offers the admissible coverage." };
}

type ErrandHostedLaunchRoute = {
  readonly invocation: ReviewInvocationInput;
  readonly localCodeReaderUnavailable?: true;
};

type ErrandRoutedObligationInput = ReviewInvocationInput & {
  readonly rawExec: RawGitExec;
  readonly target: ExactErrandStatusTarget;
  readonly pullRequest: number;
  readonly remote?: string;
  readonly changeRequestCandidate?: ErrandStatusCandidate;
  readonly currentBaseOid?: string;
  readonly baseMovement?: BaseMovementObservation | null;
} & Pick<Parameters<typeof readErrandStatusPassGrants>[0], "ceilingOverride" | "additionalPassAuthorization">
  // the bind receives the level the terms of the Errand's recorded review set, where they owe review
  & { readonly sourceId?: string; readonly localCodeReaderUnavailable?: true; readonly bindObligationLevel?: ObligationLevelBind };

/**
 * read an Errand's standard-review obligation once a strict identity matches the target branch, or null when none claims
 * it; with review off, one that is merely owed reads settled
 */
export async function readErrandRoutedObligation(options: ErrandRoutedObligationInput): Promise<RoutedReviewObligation | null> {
  const obligation = await readClaimedErrandObligation(options);
  if (obligation?.state !== "review-required" && obligation?.state !== "approval-required") return obligation;
  if ("awaitAction" in obligation) return obligation;
  // a malformed list is not an off value, so it leaves the obligation standing
  const sources = getArcConfigField("review.standard_sources").schema.safeParse(
    (await readConfigSettings(options.cwd)).settings["review.standard_sources"]);
  if (!sources.success || parseReviewSourceIds(sources.data).length !== 0) return obligation;
  return { state: "settled", detail: "Standard review is off because review.standard_sources is empty." };
}

async function readClaimedErrandObligation(options: ErrandRoutedObligationInput): Promise<RoutedReviewObligation | null> {
  const input = { ...options, ...resolveReviewInvocation(options, options) };
  // The branch vocabulary only avoids an impossible identity read; the record still grants authority.
  if (!isErrandBranchType(input.target.headRef.split("/", 1)[0] ?? "")) return null;
  const exec: GitExec = (command, args, options) => input.exec(command, args, { ...options, cwd: input.cwd });
  let errandSelected = false;
  try {
    const identity = await (input.reads?.identity() ?? resolveIdentity({ exec }));
    if (identity === null) return null;
    const selected = await selectErrandStatus(input, identity, exec, input.target);
    if (selected.kind === "none") return null;
    if (selected.kind === "blocked") return blockedStatusRead(selected.detail, input);
    errandSelected = true;
    if (selected.record.state === "awaiting-merge" && !await matchesAwaitingErrandStatus({ ...input, exec, record: selected.record })) {
      return blocked("The Errand identity's change request does not match the exact target.");
    }
    if (!await branchAtHead(exec, input.target.headRef, input.remote ?? "origin", input.target.headSha)) {
      return blocked("The Errand identity's branch does not match the exact review head.");
    }

    if (input.workItem !== undefined && selected.workItem !== undefined && !sameOwner(input.workItem, selected.workItem)) {
      return blocked("The injected Errand generation differs from the selected claim. Resolve the selected Errand owner, then retry.");
    }
    if (selected.workItem !== undefined) input.workItem = selected.workItem;
    const { publisher, family } = createReviewCompositionContext({ ...input, exec });
    const repositoryId = await resolveRepositoryIdentity(publisher, undefined, input);
    const store = family.ports.inFlight;
    const dispositionStore = family.ports.dispositions;
    const failure = await readReviewStatusPassFailure({ ...input, operationStore: store, repositoryId,
      headSha: input.target.headSha, baseTipSha: input.currentBaseOid, route: { kind: "target", target: input.target },
      lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: selected.record.claimId, headSha: input.target.headSha } });
    if (failure !== null) return failure;
    const open = await readUnconfiguredErrandStatus({ ...input, exec, repositoryId });
    if (open !== undefined && !("openLook" in open && open.openLook.kind === "code-read-pending")) return open;
    const { progress, grants, selectOwner } = await readErrandStatusPassGrants({ ...input, exec,
      operationStore: store, repositoryId, claimId: selected.record.claimId });
    if (progress.status === "recorded") input.bindObligationLevel?.(attemptsObligationLevel(progress.attempts));
    const intervention = projectErrandHostedAwait(input, repositoryId, selected.record, progress) ?? open;
    if (intervention !== undefined) return intervention;
    const stop = await readErrandAcceptedStopStatus({ ...input, exec, owner: selected.workItem, repositoryId });
    const stopStands = stop !== undefined && grants.additionalPassAuthorization?.basis === undefined;
    // an ended stop asks for a review, which may already be running
    if (stopStands && stop.state !== "review-required") return stop;
    const look = await readOpenErrandLook({ ...input, exec, owner: selected.workItem, repositoryId, baseTipSha: input.currentBaseOid });
    if (look !== undefined) return projectStatusClosure(look, { state: "settled", detail: look.remedy }, "errand");
    if (stopStands) return stop;
    const standing = family.mode === "stored" && selected.workItem !== undefined
      ? await compareStandingReviewEvidence({ ...input, exec, store: input.store, owner: selected.workItem, repositoryId,
        outcomes: family.ports.outcomes, currentHeadSha: input.target.headSha, baseTipSha: input.currentBaseOid, treatmentContext: {} })
      : undefined;
    const comparison = standing?.comparison;
    const actComparison = grants.additionalPassAuthorization === undefined ? comparison : undefined;
    const selectCorrectionSource = (actComparison?.kind === "difference" || actComparison?.kind === "conflicted-reapplication")
      && input.sourceId !== undefined && progress.status === "recorded" && progress.attempts.length === 0
      && progress.completedPasses > 0;
    const comparisonRoute = await routeErrandComparison({ ...input, ...grants, exec, comparison: actComparison, selectCorrectionSource,
      standardReview: standing?.credited === undefined ? undefined : producerReviewTerms(standing.credited) });
    if (comparisonRoute !== undefined) return comparisonRoute;
    if (progress.status === "unrecorded") return await readFirstErrandStatus(input, comparison);
    if ((progress.attempts.length === 0 && progress.completedPasses > 0)
      || (actComparison?.kind === "carries" && standing?.credited?.target.headSha !== input.target.headSha)) {
      const continuation = await readUnreviewedErrandHead({
        automaticGrants: grants.automaticGrants,
        selectOwner,
        invocation: input,
        dispositionStore,
        cwd: input.cwd, exec, rawExec: input.rawExec, publisher, store, repositoryId, errand: selected.record,
        target: input.target, pullRequest: input.pullRequest, sourceId: input.sourceId,
        localCodeReaderUnavailable: input.localCodeReaderUnavailable,
        completedPasses: progress.completedPasses,
        standing,
        ...(input.currentBaseOid === undefined ? {} : { currentBaseOid: input.currentBaseOid }),
        ...(input.changeRequestCandidate === undefined ? {}
          : { currentBaseRef: input.changeRequestCandidate.baseRefName }),
        ...(input.baseMovement === undefined ? {} : { baseMovement: input.baseMovement }),
        ...(grants.ceilingOverride === undefined ? {} : { ceilingOverride: grants.ceilingOverride }),
        ...(grants.additionalPassAuthorization === undefined ? {}
          : { additionalPassAuthorization: grants.additionalPassAuthorization }),
      });
      const obligation = projectUnreviewedErrandComparison(continuation, selectCorrectionSource, comparison);
      return await branchAtHead(exec, input.target.headRef, input.remote ?? "origin", input.target.headSha)
        ? obligation
        : blocked("The Errand identity's branch moved during review status composition.");
    }
    let latest: { readonly attempt: LanePolicyAttempt; readonly complete: boolean } | null = null;
    let currentClaimAttempt = false;
    let obsoleteClaimDetail: string | null = null;
    for (const attempt of progress.attempts) {
      const hosted = attempt.hosted;
      if (hosted?.handle !== undefined) {
        const handle = hosted.handle;
        const vehicle = handle.vehicle;
        if (vehicle?.kind !== "errand"
          || vehicle.key !== selected.record.slug
          || vehicle.branch !== selected.record.branch) {
          return blocked("Recorded review progress does not match the exact Errand identity and change request.");
        }
        if (vehicle.claimId !== selected.record.claimId) {
          obsoleteClaimDetail = "Recorded review progress does not match the exact Errand identity and change request.";
          continue;
        }
        if (handle.target.repository.toLowerCase() !== input.target.repository.toLowerCase()
          || handle.target.headSha !== input.target.headSha) {
          return blocked("Recorded review progress does not match the exact Errand identity and change request.");
        }
        if (handle.target.pullRequest !== input.pullRequest) continue;
        currentClaimAttempt = true;
        latest = {
          attempt,
          complete: completesCurrentRubric(attempt, input.pullRequest)
            && await currentErrandReadCarries(input, exec, hosted.reviewTarget, comparison),
        };
      } else if (hosted !== undefined) {
        if (attempt.outcome === "clean" || attempt.outcome === "findings"
          || attempt.outcome === "settled-findings") {
          return blocked("Recorded hosted review has no exact Errand request binding.");
        }
        latest = { attempt, complete: false };
      } else if (attempt.local !== undefined) {
        if (attempt.local.vehicle.kind !== "errand"
          || attempt.local.vehicle.identity !== selected.record.slug
          || attempt.local.target.headSha !== input.target.headSha) {
          return blocked("Recorded local review does not match the exact Errand target.");
        }
        if (attempt.local.vehicle.claimId !== selected.record.claimId) {
          obsoleteClaimDetail = "Recorded local review does not match the exact Errand target.";
          continue;
        }
        currentClaimAttempt = true;
        latest = {
          attempt,
          complete: completesCurrentRubric(attempt, input.pullRequest)
            && await currentErrandReadCarries(input, exec, attempt.local.target, comparison),
        };
      } else {
        latest = { attempt, complete: false };
      }
    }
    if (!currentClaimAttempt && obsoleteClaimDetail !== null) return blocked(obsoleteClaimDetail);
    const refused = latest?.attempt.hosted?.sealedResult?.completion?.kind === "refused-completion";
    if (latest === null || progress.completedPasses === 0
      || (!refused && (!latest.complete || (latest.attempt.outcome !== "clean" && latest.attempt.outcome !== "settled-findings")))) {
      return { state: "review-required", detail: "The exact Errand standard-review lane is not settled.", comparison };
    }
    const basis = grants.additionalPassAuthorization?.basis;
    const heldPredecessor = refused && grants.additionalPassAuthorization !== undefined
      ? progress.attempts.find(attempt => attempt.attemptId === (basis?.kind === "producer" ? basis.producerId
        : grants.additionalPassAuthorization?.precedingProducerId))
      : undefined;
    const terminal = heldPredecessor ?? latest.attempt;
    const resultReader = createRepositoryReviewResultReader(publisher, input);
    const result = await resultReader.readResult(terminal.attemptId);
    if (result.admission.lineage.kind !== "head-bound"
      || result.admission.lineage.vehicleKind !== "errand"
      || result.admission.lineage.vehicleIdentity !== selected.record.claimId
      || result.target.headSha !== input.target.headSha) {
      return blocked("The terminal review producer does not match the exact Errand claim and head.");
    }
    input.bindObligationLevel?.(boundObligationLevel(result.requirement.obligation));
    if (refused && heldPredecessor === undefined) {
      const settlement = pendingHostedSettlement(terminal);
      if (settlement !== null) return projectHostedSettlementRefusal(settlement);
      const settings = (await readConfigSettings(input.cwd)).settings;
      const baseRef = input.changeRequestCandidate?.baseRefName;
      return await nextErrandPassObligation({ ...input, ...grants, invocation: input, store, resultReader, dispositionStore, result, publisher,
        errand: selected.record, policyTarget: { repository: input.target.repository, pullRequest: input.pullRequest,
          headSha: input.target.headSha }, statusTarget: input.target,
        configured: await readLanePolicy(input, { lane: "standard", settings }),
        completedPasses: progress.completedPasses, completePasses: progress.completePasses,
        currentBase: await currentErrandDiffBase(exec, input.target.headSha, input.currentBaseOid, baseRef),
      });
    }
    const { policy, completePasses, ceiling } = await resolveErrandLaneAtHead({
      invocation: input,
      automaticGrants: grants.automaticGrants,
      dispositionStore,
      cwd: input.cwd, exec, publisher, store, resultReader, errand: selected.record, sourceId: input.sourceId,
      policyTarget: { repository: input.target.repository, pullRequest: input.pullRequest,
        headSha: input.target.headSha },
      completedPasses: progress.completedPasses, completePasses: progress.completePasses, terminal, result,
      progressThroughRefusal: heldPredecessor === undefined ? undefined
        : await store.nativeFacts?.readLaunchedPassProgress?.(latest.attempt.attemptId),
      ...(grants.ceilingOverride === undefined ? {} : { ceilingOverride: grants.ceilingOverride }),
      ...(grants.additionalPassAuthorization === undefined ? {}
        : { additionalPassAuthorization: grants.additionalPassAuthorization }),
    });
    if (!await branchAtHead(exec, input.target.headRef, input.remote ?? "origin", input.target.headSha)) {
      return blocked("The Errand identity's branch moved during review status composition.");
    }
    const refusal = projectReviewDriverRefusal({ policy, route: { kind: "target", target: input.target },
      allowOwnerStop: true });
    if (refusal !== null) return refusal;
    if (policy.state === "approval-required") {
      const count = `This Errand claim has used ${completePasses} of ${ceiling} complete standard-review passes. `;
      return { state: "approval-required", scope: "errand",
        detail: `${count}Another complete pass needs an exact one-pass Owner override.`,
        consequence: policy.payload.consequence };
    }
    if (policy.state === "invalid-override") {
      return blocked(`The Errand's standard-review override is invalid: ${policy.payload.reason}.`);
    }
    const detail = `The exact Errand standard-review lane requires ${policy.state}/${policy.nextAction}.`;
    if (policy.state === "ready" && policy.nextAction === "hosted-request") {
      const { sourceId } = policy.payload;
      return await errandHostedRequestObligation({ sourceId, detail, result, invocation: input,
        localCodeReaderUnavailable: input.localCodeReaderUnavailable,
        policyTarget: { repository: input.target.repository, pullRequest: input.pullRequest, headSha: input.target.headSha },
        ceilingOverride: grants.ceilingOverride, additionalPassAuthorization: grants.additionalPassAuthorization });
    }
    if (policy.state === "ready" && policy.nextAction === "local-prepare") return errandLocalReviewObligation(detail);
    return policy.state === "pass-complete"
      ? { state: "settled", detail: "The exact Errand standard-review lane is settled by verified convergence.",
        ...(comparison?.kind === "carries" ? { comparison } : {}) }
      : { state: "review-required", detail };
  } catch (error) {
    if (errandSelected && error instanceof FrontlineReviewWorkError) error.vehicle ??= "Errand";
    rethrowNativeRefusal(error);
    return blockedStatusRead(error, input);
  }
}

async function readUnconfiguredErrandStatus(input: ErrandRoutedObligationInput & ReviewInvocationContext & {
  repositoryId: string;
}): Promise<RoutedReviewObligation | undefined> {
  const { workItem: owner, target: { headSha, headRef }, store, repositoryId } = input;
  if (owner === undefined || !store.capabilities.stateOffBranch) return undefined;
  const { settings } = await readConfigSettings(input.cwd);
  if (settings["branch.protection"] !== "full" || resolveConfiguredLanePolicy({ lane: "standard", settings }).sources.length > 0) return undefined;
  const stopComparison = await readAcceptedStopComparison({ ...input, owner, headSha, baseTipSha: input.currentBaseOid });
  const closure = await readStatusClosure({ ...input, owner, headSha, baseTipSha: input.currentBaseOid, stopComparison,
    hasPullRequest: true, dropsEarlierReads: true, ownerAccepted: stopComparison?.acceptedStop.kind === "holds" });
  const [blocker] = closure.blockers;
  if (blocker === undefined) return undefined;
  const confirm = () => branchAtHead(input.exec, headRef, input.remote ?? "origin", headSha);
  if (!await (input.reads?.withLiveObjects(confirm) ?? confirm())) return blocked("The Errand identity's branch moved during review status composition.");
  const accepted = await projectAcceptedStopStatus({ ...input, owner, repositoryId }, stopComparison);
  return projectStatusClosure(blocker, accepted ?? { state: "settled", detail: "Standard review is off." }, "errand");
}

async function readErrandAcceptedStopStatus(input: ReviewInvocationInput & {
  store: NonNullable<ReviewInvocationInput["store"]>;
  owner?: ReviewInvocationInput["workItem"]; repositoryId: string; target: ExactErrandStatusTarget;
  currentBaseOid?: string; changeRequestCandidate?: ErrandStatusCandidate; remote?: string;
}): Promise<RoutedReviewObligation | undefined> {
  if (input.owner === undefined || !input.store.capabilities.stateOffBranch) return undefined;
  const { target, owner } = input, bound = { ...input, owner, headSha: target.headSha, baseTipSha: input.currentBaseOid };
  const stop = await readAcceptedStopComparison({ ...bound, baseRef: input.changeRequestCandidate?.baseRefName });
  if (stop === undefined) return undefined;
  if (!await branchAtHead(input.exec, target.headRef, input.remote ?? "origin", target.headSha)) {
    return blocked("The Errand identity's branch moved during review status composition.");
  }
  const { acceptedStop, comparison } = stop;
  if (comparison.kind === "carries") return readAcceptedStopStatus(bound, stop, "errand");
  return projectErrandComparisonRefusal(comparison, acceptedStop);
}

function projectErrandComparisonRefusal(
  comparison: Exclude<Awaited<ReturnType<typeof compareStandingReviewEvidence>>["comparison"], { kind: "carries" | "none" }>,
  acceptedStop?: NonNullable<Awaited<ReturnType<typeof readAcceptedStopComparison>>>["acceptedStop"],
): RoutedReviewObligation {
  if (comparison.kind === "could-not-run") return {
    state: "blocked", detail: `${comparison.detail} ${comparison.recovery.remedy}`, comparison, acceptedStop,
  };
  if (comparison.kind === "reconcile-first") return {
    state: "blocked", detail: `${comparison.detail} ${comparison.remedy}`, comparison, acceptedStop,
  };
  return { state: "review-required", comparison, acceptedStop, detail: acceptedStop?.kind === "ended"
    ? "The difference from the accepted stop needs review." : "The difference from the last read needs review." };
}

async function routeErrandComparison(input: ReviewInvocationInput & ReviewInvocationContext & {
  comparison?: ErrandStandingReview["comparison"]; target: ExactErrandStatusTarget; pullRequest: number;
  standardReview?: Parameters<typeof readErrandDifferenceRoute>[0]["standardReview"];
  ceilingOverride?: ReviewCeilingOverride;
  selectCorrectionSource: boolean; remote?: string; sourceId?: string; localCodeReaderUnavailable?: true;
}): Promise<RoutedReviewObligation | undefined> {
  const { comparison } = input;
  if (comparison === undefined || comparison.kind === "carries" || comparison.kind === "none") return undefined;
  const route = await readErrandDifferenceRoute({ ...input, comparison });
  if (route === undefined && input.selectCorrectionSource) return undefined;
  return await branchAtHead(input.exec, input.target.headRef, input.remote ?? "origin", input.target.headSha)
    ? route ?? projectErrandComparisonRefusal(comparison) : blocked("The Errand identity's branch moved during review status composition.");
}
