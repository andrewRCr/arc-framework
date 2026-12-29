/** Native pending admissions cite immutable approved-fix authority without rewriting the decision. */
import { cancelledLocalOutcome } from "../../../lib/store/kinds/review/decision/local-cancellation.js";
import { reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import type { ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import { laneSubjectOwnerMatches } from "../core/lane-admission.js";
import { requireConsumedReviewRetryAttempts, localReviewRetryActorContract, requireCompleteConditionalCoverage } from "../core/conditional-retry-contract.js";
import type { NativeReviewFactPorts, ReviewOperationStateStore, ReviewOperationStateSnapshotIndex,
  ReviewOperationStateSnapshot } from "../core/ports.js";
import { LaneProgressStateSchema, type LaneProgressState, type LaneResponsePerformance } from "../core/operation-state-schema.js";
import type { ConditionalPendingAdmission } from "../lane-progress-conditional.js";

type CompleteSnapshot = Extract<ReviewOperationStateSnapshot, { status: "complete" }>;
type ApprovedFixPrecondition = Extract<Extract<ReviewDecision["choice"], { kind: "extra-pass" }>["precondition"], { kind: "approved-fix" }>;

async function readBoundConditionalPass(facts: NativeReviewFactPorts, input: ConditionalPendingAdmission) {
  const projectId = await facts.readProjectId();
  if (input.repositoryId !== projectId) throw new Error("Restore the admission's project identity before retrying its conditional pass.");
  const decision = await facts.decisions.read(input.authorizationId);
  if (decision === null) throw new Error("Restore the approved-fix decision before retrying its pending admission.");
  const choice = decision.value.choice;
  if (choice.kind !== "extra-pass" || choice.precondition.kind !== "approved-fix") {
    throw new Error("Choose the approved-fix decision for this pending admission, then retry.");
  }
  const precondition = choice.precondition;
  const withdrawal = await facts.decisions.read(reviewDecisionKey({ ...decision.value,
    choice: { kind: "withdrawal", decisionKey: input.authorizationId }, decidedAt: null }));
  if (withdrawal !== null) throw new Error("This conditional pass was withdrawn; obtain a new approved pass before retrying.");
  const response = await facts.responses.read(precondition.producerId, "authority");
  const approval = response.status === "found"
    ? response.evidence.find(record => record.value.dispositionSet.dispositionSetId === precondition.dispositionSetId) : undefined;
  if (approval === undefined) throw new Error("Restore the approved response in the selected branch before retrying its conditional admission.");
  if (approval.value.successorDispositionSetId !== null
    || !await input.confirmDispositionSetCurrent(precondition.producerId, precondition.dispositionSetId)) {
    throw new Error("This conditional pass was superseded; use the current approved response before retrying.");
  }
  const performance = approval.value.performance;
  if (performance === undefined) {
    throw new Error("The approved fix is not performed; record its verified performance before retrying the conditional admission.");
  }
  return { decision, precondition, passCount: choice.passCount, performance };
}

function assertNamedAdmission(expected: Pick<ConditionalPendingAdmission, "repositoryId" | "lane" | "lineage" | "nextPass">,
  input: ConditionalPendingAdmission, next: LaneProgressState): void {
  if (expected.lane !== input.lane || expected.repositoryId !== input.repositoryId
    || !laneSubjectOwnerMatches(expected.lineage, input.lineage) || expected.nextPass !== input.nextPass
    || next.lane !== input.lane || next.repositoryId !== input.repositoryId || !laneSubjectOwnerMatches(next.lineage, input.lineage)) {
    throw new Error("Conditional pass authority does not match the named admission; restore its lane, lineage, and next pass, then retry.");
  }
}

async function assertProducedHead(input: ConditionalPendingAdmission, performance: LaneResponsePerformance,
  precondition: ApprovedFixPrecondition): Promise<void> {
  if (performance.producedHeadSha !== input.producedHeadSha && !await input.confirmResponseHeadContinuation?.({
    repositoryId: input.repositoryId, lineage: input.lineage, producerId: precondition.producerId,
    dispositionSetId: precondition.dispositionSetId, originatingHeadSha: precondition.originatingHeadSha,
    fromHeadSha: performance.producedHeadSha, toHeadSha: input.producedHeadSha })) {
    throw new Error("Conditional pass authority does not match the produced head; restore the verified head or prove its continuation, then retry.");
  }
}

async function observeNativeAdmission(store: Partial<ReviewOperationStateSnapshotIndex>, ownerVersion: number,
  next: LaneProgressState): Promise<{ snapshot: CompleteSnapshot; owner: LaneProgressState }> {
  if (store.readOperationSnapshot === undefined) throw new Error("Bind the native execution snapshot reader before retrying conditional admission.");
  const snapshot = await store.readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error(`Restore the complete conditional admission snapshot and retry: ${snapshot.reason}`);
  const current = snapshot.records.find(record => record.state.operationId === next.operationId);
  if (current?.version !== ownerVersion || current.state.kind !== "lane-progress") {
    throw Object.assign(new Error("version-conflict"), { code: "version-conflict" });
  }
  return { snapshot, owner: current.state };
}

/** read all durable admissions cited by one approved-fix decision, in retry order */
export async function readConditionalAdmissions(facts: Pick<NativeReviewFactPorts, "outcomes">, authorizationId: string) {
  const listing = await facts.outcomes.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  return listing.records.map(record => record.value).filter(outcome => outcome.admittedBy === authorizationId)
    .sort((a, b) => a.retryGeneration - b.retryGeneration);
}

/** tell whether the original approval has already had its cancelled replacement */
export async function conditionalCancellationExhausted(facts: Pick<NativeReviewFactPorts, "decisions">,
  outcomes: Awaited<ReturnType<typeof readConditionalAdmissions>>): Promise<boolean> {
  const latest = outcomes.at(-1);
  if (latest === undefined || !await cancelledLocalOutcome(facts.decisions, latest)) return false;
  for (const prior of outcomes.slice(0, -1)) {
    if (await cancelledLocalOutcome(facts.decisions, prior)) return true;
  }
  return false;
}

function assertNativeConsumedRetry(original: Awaited<ReturnType<typeof readConditionalAdmissions>>[number] | undefined,
  view: { snapshot: CompleteSnapshot; owner: LaneProgressState }, input: ConditionalPendingAdmission, next: LaneProgressState): void {
  if (original === undefined) return;
  const { replacement } = requireConsumedReviewRetryAttempts(view.owner, original.attemptId, input, next);
  if (original.local === undefined) return;
  const current = view.snapshot.records.find(record => record.state.kind === "local-review"
    && record.state.operationId === replacement.attemptId)?.state;
  if (current?.kind !== "local-review"
    || canonicalize(localReviewRetryActorContract(original.local)) !== canonicalize(localReviewRetryActorContract(current))) {
    throw new Error("Conditional pass retry must retain its original admission's actors and policy; restore the original contract and retry.");
  }
}

/** Bind a pending attempt to its original approval-gated extra pass. */
export async function bindNativeConditionalAdmission(facts: NativeReviewFactPorts,
  store: ReviewOperationStateStore & Partial<ReviewOperationStateSnapshotIndex>, input: ConditionalPendingAdmission,
  ownerVersion: number, next: LaneProgressState): Promise<LaneProgressState> {
  const bound = await readBoundConditionalPass(facts, input);
  const attempts = await readConditionalAdmissions(facts, input.authorizationId);
  // a hosted request's launch and reservation take its pass before this binding, and local admissions hold neither
  const projected = input.lineage.kind === "delivery-member" ? undefined
    : await facts.readLaunchedPassProgress?.(bound.precondition.producerId, reviewLaunchRequestId({ kind: "hosted",
      hostedAdmissionId: input.admissionId, logicalPass: input.nextPass, retryGeneration: 0 }));
  if (await conditionalCancellationExhausted(facts, attempts)) {
    throw new Error("The approval's one replacement was also cancelled. Take an Owner-accepted stop at this head with "
      + "arc review stop, or move to a new head (the next fix commit or a base merge), obtain a fresh approval with "
      + "arc review respond and launch a fresh review.");
  }
  const authorizedPass = attempts[0]?.logicalPass ?? projected?.next ?? bound.passCount + 1;
  assertNamedAdmission({ lane: bound.decision.value.lane, repositoryId: bound.precondition.repositoryId,
    lineage: bound.decision.value.subject.lineage, nextPass: authorizedPass }, input, next);
  await assertProducedHead(input, bound.performance, bound.precondition);
  const pending = next.attempts.find(attempt => attempt.attemptId === input.admissionId && attempt.outcome === "pending"
    && attempt.logicalPass === input.nextPass && attempt.headSha === input.producedHeadSha);
  if (pending === undefined) throw new Error("Restore the pending admission for this produced head and logical pass, then retry.");
  requireCompleteConditionalCoverage(input.lane, pending);
  const view = await observeNativeAdmission(store, ownerVersion, next);
  if (view.owner.attempts.some(attempt => attempt.logicalPass === input.nextPass && attempt.terminalProducer)) {
    throw new Error("The conditional pass is already complete; obtain a new approved pass for further review.");
  }
  assertNativeConsumedRetry(attempts[0], view, input, next);
  return LaneProgressStateSchema.parse({ ...next, attempts: next.attempts.map(attempt =>
    attempt.attemptId === input.admissionId ? { ...attempt, admittedBy: input.authorizationId } : attempt) });
}
