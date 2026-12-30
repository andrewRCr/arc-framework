/** Compose ordinary native pass authority from exact subjects before pure policy runs. */
import { projectAdditionalPassBasis } from "../policy/review-additional-pass.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import { readSubmissionBoundary } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import { readSingletonPublicationLineage, requireCandidateReviewVehicle, requireCurrentReviewPublication, type SingletonPublicationLineage } from "./singleton-publication.js";
import { readCandidateRecord } from "../../../lib/store/kinds/review/candidate/access.js";
import { readRepositoryCandidateSupersessionChain } from "../../../lib/store/kinds/review/candidate/history.js";
import { projectGitCandidateEffectiveTarget } from "../../../lib/work-unit/git-candidate-effective-target.js";
import type { ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import type { CandidateManagedRecordV1 } from "../../../lib/work-unit/candidate-attestation.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewInFlightPort, ReviewResultReader } from "../core/ports.js";
import { deriveLocalReviewTarget } from "../hosts/local/repository-target.js";
import { readLocalReviewLiveContext, corroborateLocalReviewOwner } from "../hosts/local/live-context.js";
import { readLaneProgress, readCandidateInheritedLaneProgress } from "../lane-progress.js";
import type { ReviewPolicyCommandRequest, ReviewPolicyBoundRequest } from "../policy/review-policy-driver.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { resolveNativeInvocationExtraPassJudgment } from "./native-extra-pass.js";
import { nativeBoundaryTerminusReference, resolveNativeReviewTerminus } from "./native-terminus.js";
import { hasDeliveryReviewPlan, readCancelledPolicyFailure, readStandingAcceptedStop } from "./accepted-stop-policy.js";
import type { NativeExtraPassResolution } from "./native-extra-pass.js";
import { requestedExtraPasses } from "./native-extra-pass-input.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";

/** Bind resolved targetless projections at use while leaving explicit incremental grants subject to policy refusal. */
export function projectNativePolicyGrants<Request extends Pick<ReviewPolicyCommandRequest,
  "target" | "lane" | "ceilingOverride" | "additionalPassAuthorization">>(request: Request, resolved: NativeExtraPassResolution,
  incremental: boolean): Request {
  const ceiling = resolved.judgment?.ceilingOverride, additional = resolved.judgment?.additionalPassAuthorization;
  return { ...request,
    ...(additional === undefined && request.additionalPassAuthorization !== undefined ? { additionalPassAuthorization: undefined } : {}),
    ...(ceiling === undefined || (incremental && request.ceilingOverride === undefined) ? {} : {
      ceilingOverride: { ...ceiling, target: request.target, lane: request.lane } }),
    ...(additional === undefined || (additional.basis === undefined && incremental && request.additionalPassAuthorization === undefined) ? {} : {
      additionalPassAuthorization: { target: { ...request.target, headSha: additional.headSha }, lane: "standard",
        ...projectAdditionalPassBasis(additional), completedPasses: additional.completedPasses,
        nextPass: additional.nextPass, decisionKey: additional.decisionKey } }) };
}

/** Observe the current Candidate subject rather than substituting its durable baseline or review target digest. */
export async function readNativeDecisionSubject(input: ReviewInvocationInput & {
  target: ReviewTarget; lineage: LaneSubjectLineage; baseBranch: string;
  workUnit?: string; candidate?: Awaited<ReturnType<typeof readCandidateRecord>>;
}): Promise<ReviewDecision["subject"]> {
  if (input.lineage.kind !== "candidate") return { lineage: input.lineage,
    headSha: input.target.headSha, subjectDigest: input.target.targetId };
  await requireCandidateReviewVehicle(input, input.baseBranch);
  const name = input.workUnit ?? input.workItem?.name;
  const candidate = input.candidate ?? (name === undefined ? null : await readCandidateRecord(input.cwd, name,
    { ...input, owner: input.workItem }));
  if (name === undefined || candidate === null || candidate.attestation.candidateId !== input.lineage.candidateId) {
    throw new Error("Restore the selected Candidate record before resolving its extra-pass judgment, then retry.");
  }
  const effective = await projectGitCandidateEffectiveTarget({ ...input, name, record: candidate,
    rawExec: createRawGitExec(input.cwd), target: { revision: input.target.headSha, currentBase: input.target.diffBaseSha } });
  if (effective.state !== "current") {
    throw new Error(`The Candidate does not attest the review head ${input.target.headSha}. `
      + `Attest it with \`arc attest ${name}\`, then retry the extra-pass judgment.`);
  }
  return { lineage: input.lineage, headSha: input.target.headSha,
    subjectDigest: effective.recognizedTarget.subject.subjectDigest };
}

// With no terminal result to name it, the subject is the held Candidate, else the live Errand's or the target's head.
function fallbackLineage(candidate: CandidateManagedRecordV1 | null, errand: { claimId: string } | null,
  target: { targetId: string; headSha: string }): LaneSubjectLineage {
  return candidate !== null ? { kind: "candidate", candidateId: candidate.attestation.candidateId }
    : { kind: "head-bound", vehicleKind: errand === null ? "review-target" : "errand",
      vehicleIdentity: errand?.claimId ?? target.targetId, headSha: target.headSha };
}

// A carried ceiling or additional-pass judgment, or an ordinary extra-pass decision stored for the request's lane.
function carriesNativeJudgment(request: ReviewPolicyCommandRequest, records: readonly { value: ReviewDecision }[]): boolean {
  return request.ceilingOverride !== undefined || request.additionalPassAuthorization !== undefined
    || records.some(({ value }) => value.lane === request.lane && (value.choice.kind === "held-additional-pass"
      || (value.choice.kind === "extra-pass" && value.choice.precondition.kind !== "approved-fix")));
}

/** Persist carried judgments and project live grants for the generic resolver's already bound work item. */
export async function composeNativePolicyGrants(input: ReviewInvocationInput & {
  request: ReviewPolicyCommandRequest; operationStore: ReviewInFlightPort;
  resultReader: ReviewResultReader; baseBranch: string; incremental: boolean;
  singletonLineage?: SingletonPublicationLineage;
  readObservedBaseTip?: () => Promise<string>;
}): Promise<ReviewPolicyBoundRequest> {
  const facts = input.operationStore.nativeFacts;
  if (input.operationStore.stateOffBranch !== true) return input.request;
  if (facts === undefined) throw new Error("Restore the selected native review facts and retry the policy request.");
  const listing = await facts.decisions.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const { request, terminus, legacyTerminus } = await readPolicyTerminusContext(input, listing.records);
  if (!legacyTerminus && !carriesNativeJudgment(request, listing.records)) return { ...request, terminus };
  const repositoryId = await facts.readProjectId();
  const target = await deriveLocalReviewTarget({ ...input, repositoryId, baseRef: input.baseBranch,
    observedBaseTipSha: await input.readObservedBaseTip?.() });
  if (target.headSha !== request.target.headSha) throw new Error("Restore the requested review head in the owning checkout and retry.");
  const live = await readLocalReviewLiveContext(input);
  input = { ...input, workItem: corroborateLocalReviewOwner(input.workItem, live) };
  const { errand } = live.context;
  const singletonLineage = await readPolicySingletonLineage(input, target, live.context);
  const { workUnit, candidate } = await readPolicyCandidate(input, live.context, singletonLineage);
  const terminal = request.attempts.at(-1);
  const result = terminal?.outcome === "clean" || terminal?.outcome === "findings"
    ? await input.resultReader.readResult(terminal.reviewOperationId) : null;
  const lineage = errand === null
    ? singletonLineage ?? result?.admission.lineage ?? fallbackLineage(candidate, null, target)
    : fallbackLineage(null, errand, target);
  const progress = await readLaneProgress(input.operationStore, { lane: request.lane, repositoryId, headSha: target.headSha, lineage });
  const ancestors = candidate === null || workUnit === undefined ? [] : await readRepositoryCandidateSupersessionChain({
    ...input, workUnit, record: candidate });
  const inherited = await readCandidateInheritedLaneProgress(input.operationStore, {
    lane: request.lane, repositoryId, headSha: target.headSha,
    ancestors: ancestors.filter(ancestor => lineage.kind !== "candidate" || ancestor.candidateId !== lineage.candidateId) });
  const launched = lineage.kind === "delivery-member" ? undefined : await facts.readLaunchedPassProgress?.(result?.producerId);
  const completedPasses = launched?.completedPasses ?? (progress.status === "recorded" ? progress.completedPasses : 0) + inherited.inheritedCompletedPasses;
  const value = { repositoryId, lane: request.lane, completedPasses, nextLogicalPass: launched?.next,
    terminalLogicalPass: launched?.terminal, refusedAfter: launched?.refusedAfter, policyTarget: request.target,
    ceilingOverride: request.ceilingOverride, additionalPassAuthorization: request.additionalPassAuthorization,
    subject: { lineage, headSha: target.headSha, subjectDigest: lineage.kind === "candidate" ? null : target.targetId } };
  // the observed Candidate subject is needed to authorize a new grant
  const needsSubject = legacyTerminus || requiresExactGrantSubject({ ...value, facts });
  const subject = needsSubject ? await readNativeDecisionSubject({ ...input, target, lineage, workUnit, candidate }) : value.subject;
  const resolved = await resolveNativeInvocationExtraPassJudgment(input, facts, { ...value, subject });
  const accepted = legacyTerminus ? await resolveDeliveryPolicyTerminus(input, facts, subject, workUnit) : terminus;
  return { ...projectNativePolicyGrants(request, resolved, input.incremental),
    ...(accepted === undefined ? {} : { terminus: accepted }) };
}

async function readPolicyCandidate(input: ReviewInvocationInput,
  context: Awaited<ReturnType<typeof readLocalReviewLiveContext>>["context"], singletonLineage?: SingletonPublicationLineage) {
  const workUnit = context.errand === null ? context.workUnit?.identity ?? input.workItem?.name : undefined;
  const candidate = workUnit === undefined || singletonLineage !== undefined ? null
    : await readCandidateRecord(input.cwd, workUnit, { ...input, owner: input.workItem });
  return { workUnit, candidate };
}

async function readPolicySingletonLineage(input: Parameters<typeof composeNativePolicyGrants>[0],
  target: Parameters<typeof readSingletonPublicationLineage>[1], context: Awaited<ReturnType<typeof readLocalReviewLiveContext>>["context"]) {
  if (input.singletonLineage !== undefined || context.workUnit === null || context.errand !== null) return input.singletonLineage;
  return readSingletonPublicationLineage({ ...input, ...resolveReviewInvocation(input) }, target);
}

function requiresExactGrantSubject(input: Parameters<typeof requestedExtraPasses>[0]): boolean {
  return input.additionalPassAuthorization?.basis === undefined
    && requestedExtraPasses(input).some(choice => choice.decisionKey === undefined);
}

async function readPolicyTerminusContext(input: Parameters<typeof composeNativePolicyGrants>[0],
  records: readonly { value: ReviewDecision }[]) {
  if (input.singletonLineage === undefined) {
    await requireCurrentReviewPublication({ ...input, ...resolveReviewInvocation(input) }, input.baseBranch);
  }
  const hasLegacyTerminus = records.some(({ value }) => value.choice.kind === "terminus");
  const delivery = (hasLegacyTerminus || input.request.terminus !== undefined) && input.workItem !== undefined
    && await hasDeliveryReviewPlan({ ...input, owner: input.workItem, baseRef: input.baseBranch.trim() });
  if (delivery) return { request: input.request, legacyTerminus: hasLegacyTerminus, terminus: input.request.terminus };
  const terminus = await resolvePolicyStop(input, records);
  const request = records.some(({ value }) => value.choice.kind === "local-dispatch-cancelled")
    ? await omitCancelledPolicyAttempt(input) : input.request;
  return { request: { ...request, terminus: undefined }, legacyTerminus: false, terminus };
}

async function omitCancelledPolicyAttempt(input: Parameters<typeof composeNativePolicyGrants>[0]): Promise<ReviewPolicyCommandRequest> {
  const { request, store, workItem: owner } = input;
  if (store === undefined || owner === undefined || request.attempts.at(-1)?.outcome !== "terminal-failure") return request;
  const repositoryId = await input.operationStore.nativeFacts?.readProjectId();
  if (repositoryId === undefined) return request;
  const cancelled = await readCancelledPolicyFailure({ store, owner, repositoryId }, request);
  return cancelled === undefined ? request : { ...request, attempts: request.attempts.slice(0, -1) };
}

async function resolveDeliveryPolicyTerminus(input: Parameters<typeof composeNativePolicyGrants>[0],
  facts: NonNullable<ReviewInFlightPort["nativeFacts"]>, subject: ReviewDecision["subject"], workUnit?: string) {
  const boundary = subject.lineage.kind !== "candidate" || workUnit === undefined ? null
    : await readSubmissionBoundary(input.cwd, workUnit, { store: input.store, owner: input.workItem });
  return resolveNativeReviewTerminus({ facts, subject, ...nativeBoundaryTerminusReference(boundary, subject) });
}

async function resolvePolicyStop(input: Parameters<typeof composeNativePolicyGrants>[0], records: readonly { value: ReviewDecision }[]) {
  if (input.request.lane !== "standard" || input.store === undefined || input.workItem === undefined
    || input.request.standardReview.obligation === "exempt" || !records.some(({ value }) => value.choice.kind === "accepted-stop")) return undefined;
  const { store, workItem: owner, request } = input;
  const repositoryId = await input.operationStore.nativeFacts?.readProjectId();
  if (repositoryId === undefined) return undefined;
  return readStandingAcceptedStop({ ...input, store, owner, repositoryId, headSha: request.target.headSha, baseRef: input.baseBranch,
    readObservedBaseTip: input.readObservedBaseTip });
}
