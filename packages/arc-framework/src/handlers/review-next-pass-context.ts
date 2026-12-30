/** Repository-owned next-pass facts for the ordinary review resolve command. */
import { readSingletonPublicationLineage, type SingletonPublicationLineage } from "../scripts/review-gate/runtime/singleton-publication.js";
import type { GitExec } from "../lib/git/exec.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { RepositoryGitCommonStatePublisher } from "../lib/git-common-state.js";
import { readCandidateRecord } from "../lib/store/kinds/review/candidate/access.js";
import { readRepositoryCandidateSupersessionChain } from "../lib/store/kinds/review/candidate/history.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationOptions } from "../scripts/review-gate/runtime/invocation.js";
import { readLocalReviewLiveContext } from "../scripts/review-gate/hosts/local/live-context.js";
import { resolveRepositoryIdentity } from "../scripts/review-gate/hosts/local/git-common-state.js";
import { deriveLocalReviewTarget } from "../scripts/review-gate/hosts/local/repository-target.js";
import { countCompleteLogicalPasses, readLaneProgressOwner, readCandidateInheritedLaneProgress, readLaneResponsePerformance } from "../scripts/review-gate/lane-progress.js";
import type { LaunchedReviewPassProgress } from "../scripts/review-gate/core/review-pass-allocation.js";
import type { LaneProgressState } from "../scripts/review-gate/core/operation-state-schema.js";
import type { ReviewTarget } from "../scripts/review-gate/core/gate-contract-v2-schema.js";
import type { StandardReviewObligationProjection } from "../scripts/review-gate/policy/standard-review-projection-schema.js";
import { projectReviewPolicyAttempt } from "../scripts/review-gate/policy/review-policy-driver.js";
import type { ApprovedDispositionRecordReader, ReviewOperationStateStore, ReviewResultReader } from "../scripts/review-gate/core/ports.js";
import type { LaneSubjectLineage } from "../scripts/review-gate/core/lane-admission.js";
import type { ReviewPolicyCommandRequest } from "../scripts/review-gate/policy/review-policy-driver.js";
import { deriveReviewNextPassContext, deriveReviewNextPassContextFromAttempts } from "../scripts/review-gate/policy/review-next-pass.js";
import type { IncrementalPredecessorApplicability } from "../scripts/review-gate/policy/incremental-coverage-basis.js";
import type { ReviewResult } from "../scripts/review-gate/core/review-result.js";
import { completePassContext, type ReviewNextPassContext } from "../scripts/review-gate/policy/review-next-pass-schema.js";
import { selectErrandCorrectionPredecessor } from "../scripts/review-gate/status-errand.js";
import { requireSettledErrandPredecessor } from "../scripts/review-gate/hosted-settlement-stop.js";
import { readCarriedErrandPredecessor } from "../scripts/review-gate/runtime/standing-review-comparison.js";
import { readRunnableCompleteSources } from "../scripts/review-gate/runtime/hosted-request-observation.js";
import type { ReviewOutcomePort } from "../scripts/review-gate/core/ports.js";
import { laterCodeReadBasis, owesLaterReadOnPullRequest } from "../scripts/review-gate/runtime/review-closure.js";
import type { ReviewClosure } from "../scripts/review-gate/review-closure-schema.js";
import { hasHeadBoundLaterReads } from "../scripts/review-gate/policy/review-source-eligibility.js";

async function readCandidateContext(input: ReviewInvocationInput, workUnit: string | undefined) {
  if (workUnit === undefined) return { candidate: null, ancestors: [] };
  const { store } = resolveReviewInvocation(input);
  const candidate = await readCandidateRecord(input.cwd, workUnit, { store, exec: input.exec, owner: input.workItem });
  if (candidate === null || candidate.attestation.supersedes === undefined) return { candidate, ancestors: [] };
  return { candidate, ancestors: await readRepositoryCandidateSupersessionChain({
    ...input, store, workUnit, record: candidate,
  }) };
}

function readPolicyLaunchProgress(store: Pick<ReviewOperationStateStore, "nativeFacts">, lineage: LaneSubjectLineage,
  predecessor: ReviewResult | null, submitted: ReviewResult | null, captured?: LaunchedReviewPassProgress) {
  if (lineage.kind === "delivery-member") return undefined;
  if (predecessor?.producerId === submitted?.producerId && captured !== undefined) return captured;
  return store.nativeFacts?.readLaunchedPassProgress?.(predecessor?.producerId);
}

/** Read the command's exact producer lineage, including Candidate supersession owners. */
export async function readResolveNextPassContext(input: ReviewInvocationOptions & {
  readonly readObservedBaseTip?: () => Promise<string>;
  readonly request: ReviewPolicyCommandRequest;
  readonly singletonLineage?: SingletonPublicationLineage;
  readonly launchedProgress?: LaunchedReviewPassProgress;
  readonly captureCompletePasses?: (completePasses: number) => void;
  readonly closure?: ReviewClosure;
  readonly outcomes?: ReviewOutcomePort;
  readonly localCodeReaderUnavailable?: true;
  readonly configuredSources: readonly string[];
  readonly confirmApplicability?: (predecessor: ReviewResult, current: ReviewResult) => Promise<IncrementalPredecessorApplicability>;
  readonly root: string;
  readonly exec: GitExec;
  readonly operationStore: Pick<ReviewOperationStateStore, "readOperation" | "nativeFacts">;
  readonly resultReader: ReviewResultReader;
  readonly dispositionStore: ApprovedDispositionRecordReader;
}): Promise<ReviewNextPassContext> {
  const { request, root, exec, operationStore, resultReader, dispositionStore } = input;
  const invocation = { cwd: root, ...resolveReviewInvocation({ ...input, cwd: root }) };
  const terminal = request.attempts.at(-1);
  const terminalResult = terminal?.outcome === "clean" || terminal?.outcome === "findings"
    ? await resultReader.readResult(terminal.reviewOperationId) : null;
  const publisher = invocation.reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
  const repositoryId = invocation.store.capabilities.stateOffBranch
    ? await resolveRepositoryIdentity(publisher, undefined, invocation)
    : terminalResult?.repositoryId
      ?? await resolveRepositoryIdentity(publisher, undefined, invocation);
  const settings = (await readConfigSettings(root)).settings;
  const observedBaseTipSha = await input.readObservedBaseTip?.();
  const target = await deriveLocalReviewTarget({ exec, cwd: root, repositoryId, baseRef: settings["branch.base"], observedBaseTipSha });
  const live = await readLocalReviewLiveContext(invocation);
  const workUnit = live.context.workUnit?.identity;
  const singletonLineage = input.singletonLineage ?? (workUnit === undefined || live.context.errand !== null
    ? undefined : await readSingletonPublicationLineage(invocation, target));
  const { candidate, ancestors } = singletonLineage === undefined
    ? await readCandidateContext(invocation, workUnit) : { candidate: null, ancestors: [] };
  const lineage: LaneSubjectLineage = singletonLineage ?? terminalResult?.admission.lineage ?? (candidate !== null
    ? { kind: "candidate", candidateId: candidate.attestation.candidateId }
    : { kind: "head-bound", vehicleKind: live.context.errand === null ? "review-target" : "errand",
        vehicleIdentity: live.context.errand?.claimId ?? target.targetId, headSha: target.headSha });
  const owner = await readLaneProgressOwner(operationStore, { lane: "standard", repositoryId,
    headSha: target.headSha, lineage });
  const inherited = candidate === null || workUnit === undefined ? null
    : await readCandidateInheritedLaneProgress(operationStore, { lane: "standard", repositoryId,
      headSha: target.headSha,
      ancestors: ancestors.filter(ancestor => lineage.kind !== "candidate" || ancestor.candidateId !== lineage.candidateId) });
  const inheritedOwner = inherited?.ancestorOwners.find(({ owner: ancestor }) =>
    ancestor?.attempts.some(attempt => attempt.terminalProducer
      && (attempt.outcome === "clean" || attempt.outcome === "findings" || attempt.outcome === "settled-findings")) === true)?.owner;
  const inheritedTerminal = inheritedOwner?.attempts.filter(attempt => attempt.terminalProducer
    && (attempt.outcome === "clean" || attempt.outcome === "findings" || attempt.outcome === "settled-findings"))
    .sort((left, right) => right.logicalPass - left.logicalPass)[0];
  const ownerEarlier = selectErrandCorrectionPredecessor(owner?.attempts ?? [], target.headSha);
  requireSettledErrandPredecessor(lineage, ownerEarlier);
  const earlier = ownerEarlier ?? inheritedTerminal;
  const carried = terminalResult === null ? await readCarriedErrandPredecessor({
    ...invocation, target, lineage, policyTarget: request.target, resultReader, baseTipSha: observedBaseTipSha,
  }) : null;
  const predecessor = terminalResult ?? carried ?? (earlier === undefined
    ? null : await resultReader.readResult(earlier.attemptId));
  const headBoundLaterReads = hasHeadBoundLaterReads(lineage, invocation.store.capabilities.stateOffBranch,
    settings["branch.protection"] === "full");
  const launched = await readPolicyLaunchProgress(operationStore, lineage, predecessor, terminalResult, input.launchedProgress);
  const completePasses = launched?.completePasses
    ?? countCompleteLogicalPasses(owner?.attempts ?? []) + (inherited?.inheritedCompletePasses ?? 0);
  input.captureCompletePasses?.(headBoundLaterReads ? launched?.completePasses ?? 0 : completePasses);
  const context = await deriveReviewNextPassContext({ predecessor, completedPasses: request.completedPasses,
    headBoundLaterReads,
    predecessorLogicalPass: carried?.admission.logicalPass ?? launched?.terminal,
    ...(carried === null ? {} : { predecessorCarries: true }),
    completePasses,
    currentTarget: target, currentLineage: lineage,
    standardReview: request.standardReview, resultReader, dispositionStore, rangeProof: { cwd: root, exec },
    deltaAdmission: { sources: input.configuredSources, surface: live.context.errand !== null
      && request.target.pullRequest !== null ? "open-pr-errand" : "ordinary" },
    confirmApplicability: input.confirmApplicability,
    readResponsePerformance: result => readLaneResponsePerformance(operationStore, result),
    candidateProof: { candidate, cwd: root, baseRef: settings["branch.base"], exec,
      readObservedBaseTip: input.readObservedBaseTip, observeTarget: () => Promise.resolve(target) } });
  return resolveNextReaderFacts({ ...input, ...invocation, cwd: root, repositoryId, lineage, terminalResult,
    context: composeLaterReadBasis(context, target.headSha, input.closure), launched, baseRef: settings["branch.base"] });
}

async function resolveNextReaderFacts(input: ReviewInvocationInput & {
  store: NonNullable<ReviewInvocationInput["store"]>; repositoryId: string; lineage: LaneSubjectLineage;
  launched?: LaunchedReviewPassProgress; terminalResult: ReviewResult | null; context: ReviewNextPassContext;
  configuredSources: readonly string[]; request: ReviewPolicyCommandRequest; readObservedBaseTip?: () => Promise<string>;
  outcomes?: ReviewOutcomePort; baseRef: string; localCodeReaderUnavailable?: true;
}): Promise<ReviewNextPassContext> {
  const { terminalResult, context, outcomes, readObservedBaseTip } = input;
  if (outcomes === undefined || input.launched === undefined || terminalResult === null || readObservedBaseTip === undefined
    || (context.laterRead === undefined && terminalResult.originalOutcome !== "findings"
      && !(terminalResult.kind === "hosted" && terminalResult.refusedCompletion === true))) return context;
  const completePassSources = await readRunnableCompleteSources({ ...input, outcomes, target: input.request.target,
    sources: input.configuredSources, readBaseTip: readObservedBaseTip,
    singleton: input.lineage.kind === "head-bound" && input.lineage.vehicleKind === "singleton" });
  return { ...context, completePassSources };
}

function composeLaterReadBasis(context: ReviewNextPassContext, headSha: string, closure?: ReviewClosure): ReviewNextPassContext {
  const laterRead = laterCodeReadBasis(closure);
  const routed = closure !== undefined && owesLaterReadOnPullRequest(closure, headSha)
    ? completePassContext(context.completePasses) : context;
  return { ...routed, ...(laterRead === undefined ? {} : { laterRead }),
    ...(closure?.codeBar === undefined ? {} : { codeBar: closure.codeBar }) };
}

/** Derive hosted Errand admission from its same-head attempts or its claim-wide earlier producer. */
export async function readHostedErrandNextPassContext(input: {
  readonly cwd: string;
  readonly exec: GitExec;
  readonly configuredSources: readonly string[];
  readonly progress: LaneProgressState | null;
  readonly launchedProgress?: LaunchedReviewPassProgress;
  readonly target: ReviewTarget;
  readonly lineage: LaneSubjectLineage;
  readonly standardReview: StandardReviewObligationProjection;
  readonly operationStore: Pick<ReviewOperationStateStore, "readOperation">;
  readonly resultReader: ReviewResultReader;
  readonly dispositionStore: ApprovedDispositionRecordReader;
  readonly policyTarget?: ReviewPolicyCommandRequest["target"];
  readonly baseTipSha?: string;
  readonly closure?: ReviewClosure;
} & ReviewInvocationOptions): Promise<ReviewNextPassContext> {
  const attempts = input.progress?.attempts.filter(attempt => attempt.headSha === input.target.headSha
    && attempt.outcome !== "pending") ?? [];
  const earlier = selectErrandCorrectionPredecessor(input.progress?.attempts ?? [], input.target.headSha);
  requireSettledErrandPredecessor(input.lineage, earlier);
  const carried = input.policyTarget === undefined ? null
    : await readCarriedErrandPredecessor({ ...input, policyTarget: input.policyTarget });
  const latestCurrent = attempts.filter(attempt => attempt.terminalProducer
    && attempt.hosted?.sealedResult?.completion?.kind !== "refused-completion").at(-1);
  const context = {
    completedPasses: input.launchedProgress?.completedPasses ?? input.progress?.completedPasses ?? 0,
    completePasses: input.launchedProgress?.completePasses ?? countCompleteLogicalPasses(input.progress?.attempts ?? []),
    predecessorLogicalPass: input.launchedProgress?.terminal,
    rangeProof: { cwd: input.cwd, exec: input.exec },
    deltaAdmission: { sources: input.configuredSources, surface: "open-pr-errand" as const },
    currentTarget: input.target, currentLineage: input.lineage,
    standardReview: input.standardReview, resultReader: input.resultReader, dispositionStore: input.dispositionStore,
    readResponsePerformance: (producer: ReviewResult) => readLaneResponsePerformance(input.operationStore, producer),
  };
  // the launch that owes this read chose its reader, so no rule for a fix's read sends it back to a local one
  if (input.closure !== undefined && owesLaterReadOnPullRequest(input.closure, input.target.headSha)) {
    return completePassContext(context.completePasses);
  }
  return carried === null || (latestCurrent !== undefined && latestCurrent.logicalPass >= carried.admission.logicalPass)
    ? deriveReviewNextPassContextFromAttempts({ ...context,
    attempts: attempts.map(projectReviewPolicyAttempt), predecessorOperationId: earlier?.attemptId })
    : deriveReviewNextPassContext({ ...context, predecessor: carried, predecessorCarries: true,
      predecessorLogicalPass: carried.admission.logicalPass });
}
