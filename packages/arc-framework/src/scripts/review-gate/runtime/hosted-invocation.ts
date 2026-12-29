/** Select native hosted owners and publish their locators outside provider and result identities. */
import type { z } from "zod";
import { sameOwner, type OwnerIdentity } from "../../../lib/store/identity.js";
import { bindReviewSourceReference, parseReviewSourceReference } from "../core/review-source-reference.js";
import { bindNativeReviewOperationReference } from "../core/review-operation-reference.js";
import { HostedRequestResultSchema, hostedAwaitAction, type HostedRequestEnvelope,
  type HostedRequestResult } from "../hosted/request.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { laneProgressOperationId } from "../lane-progress.js";
import { HostedAwaitCommandResultSchema, type HostedAwaitEnvelope } from "../hosted/await.js";
import type { HostedRequestOwnerIndexRecord } from "../hosts/local/hosted-request-owner-index.js";
import { readLocalReviewLiveContext, corroborateLocalReviewOwner } from "../hosts/local/live-context.js";
import { resolveNamedReviewWorkUnitInvocation } from "./review-work-unit.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationOptions } from "./invocation.js";
import { resolveReviewOperationInvocation, ReviewContinuationReferenceError } from "./continuation-invocation.js";
import { requireReviewWorkItem } from "../../../lib/store/kinds/review/access-shared.js";
import { ReviewVehicleUnresolvedError } from "../../../lib/store/kinds/review/errors.js";
import { readReviewCopyInDiff } from "./review-launch-earlier-code.js";
import { laterCodeReadBasis, readReviewClosure } from "./review-closure.js";
import { producerReviewTerms, readOwedCompletePass, type OwedCompletePass } from "./owed-complete-pass.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { completePassContext } from "../policy/review-next-pass-schema.js";
import type { ReviewInvocationContext } from "./invocation.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewClosure } from "../review-closure-schema.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
import type { StandardReviewObligationProjection } from "../policy/standard-review-projection-schema.js";
import { projectReviewPolicyAttempt } from "../policy/review-policy-attempt.js";
import { assertEvidenceBoundReviewExecutionAdmission, type EvidenceBoundReviewPolicyDependencies } from "../policy/review-policy-evidence.js";
import { createSingletonStandardReviewReservation } from "../policy/integration-boundary-locus.js";
import type { SingletonPublicationBoundary } from "../../../lib/store/kinds/review/integration-boundary/singleton.js";
import { readLatestReviewStartingPointEvidence } from "../../../lib/store/kinds/review/launch/starting-point.js";
import type { ReviewRequirementV2 } from "../core/gate-contract-v2-schema.js";
import { hasHeadBoundLaterReads } from "../policy/review-source-eligibility.js";
import { readAcceptedStopComparison } from "./accepted-stop-policy.js";

/** admit one whole-target complete pass against the owning lane's fresh pass count, as a later read or as the pass the bar still owes */
export async function authorizeLaterHostedCapacity(input: {
  request: HostedRequestEnvelope; standardReview: StandardReviewObligationProjection; logicalPass: number;
  completedPasses: number; completePasses: number; laterRead?: "fix" | "difference"; progress: LaneProgressState | null;
  localCodeReaderUnavailable?: true; evidence: EvidenceBoundReviewPolicyDependencies;
}): Promise<number> {
  const { request, logicalPass, completedPasses, completePasses, laterRead } = input;
  const active = input.progress?.attempts.filter(attempt => attempt.headSha === request.target.headSha
    && attempt.logicalPass === logicalPass) ?? [];
  if (active.some(attempt => attempt.outcome === "pending")) throw new Error("Finish the pending review before requesting another pass.");
  const result = await assertEvidenceBoundReviewExecutionAdmission({
    schemaVersion: 1, lane: "standard", target: request.target, completedPasses, standardReview: input.standardReview,
    attempts: active.filter(attempt => attempt.outcome !== "pending").map(projectReviewPolicyAttempt),
    ...(request.ceilingOverride === undefined ? {} : { ceilingOverride: request.ceilingOverride }),
    ...(laterRead !== undefined || request.invocation === undefined ? {} : { invocation: request.invocation }),
  }, { terminalResponsePerformed: false }, { sourceId: request.provider, nextAction: "hosted-request" }, {
    ...input.evidence, chosenCoverage: "complete", passNumbers: { next: logicalPass },
    ...(laterRead === undefined ? {} : { laterReadSource: request.provider }),
    localCodeReaderUnavailable: input.localCodeReaderUnavailable,
    nextPassContext: { ...completePassContext(completePasses), ...(laterRead === undefined ? {} : { laterRead }) },
  });
  if (result.payload.pass !== logicalPass) throw new Error("Hosted review capacity changed before durable admission.");
  return completedPasses;
}

/** read the launched obligations that can supersede the first code source's reservation */
export async function readHostedLaterClosure(input: ReviewInvocationInput & ReviewInvocationContext & {
  repositoryId: string; lineage: LaneSubjectLineage; headSha: string; baseTipSha?: string; fullErrand: boolean;
}): Promise<ReviewClosure | undefined> {
  const { workItem: owner, lineage } = input;
  if (owner === undefined || !hasHeadBoundLaterReads(lineage, input.store.capabilities.stateOffBranch, input.fullErrand)) return undefined;
  const stopComparison = await readAcceptedStopComparison({ ...input, owner });
  return readReviewClosure({ ...input, owner, expectedHeadSha: input.headSha, compareForSelection: true, readOnly: true,
    stopComparison, ownerAccepted: stopComparison?.acceptedStop.kind === "holds" });
}

/** recover published singleton terms for a later hosted pass even when the first pass was local */
export async function readSingletonHostedTerms(input: ReviewInvocationInput & ReviewInvocationContext & {
  boundary: SingletonPublicationBoundary; target: HostedRequestEnvelope["target"]; provider: HostedRequestEnvelope["provider"];
  repositoryId: string; lineage: LaneSubjectLineage; baseTipSha?: string;
  admitCapacity: boolean; replayRequirement?: ReviewRequirementV2;
}) {
  const { boundary, target, provider, workItem: owner } = input;
  const carried = { reservation: boundary.reservation, laterRead: false };
  if (boundary.locus !== "publication-claimed" || owner === undefined || boundary.headSha !== target.headSha) return carried;
  const closure = input.admitCapacity ? await readHostedLaterClosure({ ...input, headSha: target.headSha, fullErrand: false }) : undefined;
  const later = laterCodeReadBasis(closure) !== undefined;
  if (boundary.reservation !== null) return { reservation: boundary.reservation, laterRead: later };
  const coordinates = closure === undefined ? undefined : { ...input, owner, closure, headSha: target.headSha };
  const held = coordinates === undefined ? undefined : await readHeldSingletonPass(coordinates);
  const owedPass = later || coordinates === undefined ? undefined : await readOwedCompletePass(coordinates);
  if (!later && input.replayRequirement === undefined && owedPass === undefined && held === undefined) return carried;
  const terms = input.replayRequirement ?? held?.terms ?? owedPass?.terms ?? await readHostedPredecessorTerms({ ...input, owner });
  if (terms === undefined) return carried;
  const { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } = terms;
  // capacity still verifies the held pass's predecessor when its source differs from the requested reader
  const sources = held === undefined || held.producerSource === provider ? [provider] : [provider, held.producerSource];
  return { laterRead: later || held !== undefined, reservation: createSingletonStandardReviewReservation({
    ownerUid: boundary.ownerUid, repository: target.repository, headSha: target.headSha, sourceId: provider, sources,
    obligation: { obligation, reasons, count, retrigger, rubricVersion, rubricDigest },
  }) };
}

/** recover the held pass's producer terms and the reader named by closure */
export async function readHeldSingletonPass(input: Parameters<typeof readOwedCompletePass>[0]):
Promise<(OwedCompletePass & { producerSource: string }) | undefined> {
  const blocker = input.closure.blockers[0];
  if (blocker?.kind !== "additional-pass-owed" || blocker.producerId === undefined) return undefined;
  const reader = blocker.laterRead;
  if (reader === undefined || reader.kind === "accepted-stop") return undefined;
  const producer = await createReviewOutcomePort(input.store, input.owner).read(blocker.producerId);
  if (producer === null) return undefined;
  const terms = producerReviewTerms(producer.value);
  return terms === undefined ? undefined : { terms, producerSource: producer.value.source.sourceId,
    sources: reader.kind === "local" ? [reader.source] : reader.sources };
}

async function readHostedPredecessorTerms(input: ReviewInvocationInput & ReviewInvocationContext & {
  owner: OwnerIdentity; repositoryId: string;
}): Promise<ReviewRequirementV2 | undefined> {
  const { family } = createReviewCompositionContext(input);
  if (family.mode !== "stored") return undefined;
  const standing = await readLatestReviewStartingPointEvidence({ ...input, outcomes: family.ports.outcomes });
  return standing.kind === "read" && standing.startingPoint !== null ? standing.outcome.requirement : undefined;
}

/** The refusal a hosted review takes when neither its checkout nor its request names what it reviews. */
export function hostedVehicleUnresolved(): ReviewVehicleUnresolvedError {
  return new ReviewVehicleUnresolvedError(
    "Hosted review progress needs one active work item, or a delivery member named as its vehicle.");
}

/** Use the indexed request owner for replay, otherwise retain the existing fresh vehicle selection. */
export async function resolveHostedRequestInvocation(options: ReviewInvocationInput,
  request: HostedRequestEnvelope, indexed: HostedRequestOwnerIndexRecord | null): Promise<ReviewInvocationInput> {
  const input = { ...options, ...resolveReviewInvocation(options, request) };
  if (!input.store.capabilities.stateOffBranch) return input;
  // An entry naming no owner was written before the flip, so native selection passes over it.
  if (indexed?.workItem !== undefined) {
    if (input.workItem !== undefined && !sameOwner(input.workItem, indexed.workItem)) {
      throw new ReviewContinuationReferenceError("hosted request index names another work item", "arc review hosted request");
    }
    return { ...input, workItem: input.workItem ?? indexed.workItem };
  }
  if (request.vehicle?.kind === "delivery-member") {
    const workUnitId = request.vehicle.workUnitId;
    const selected = await resolveNamedReviewWorkUnitInvocation({ ...input, workItem: undefined }, workUnitId);
    if (selected.workItem === undefined)
      throw Object.assign(new Error(`The delivery member's design unit \`${workUnitId}\` `
      + "is not stored. Name the member's stored design unit, then retry arc review hosted request -."),
        { code: "invalid-input" });
    if (input.workItem !== undefined && !sameOwner(input.workItem, selected.workItem)) {
      throw Object.assign(new Error("The bound review work item does not match the delivery member's stored owner. "
        + "Select the member's current design unit and retry arc review hosted request -."), { code: "invalid-input" });
    }
    return selected;
  }
  const live = await readLocalReviewLiveContext(input);
  const workItem = corroborateLocalReviewOwner(input.workItem, live);
  if (workItem === undefined) throw hostedVehicleUnresolved();
  return { ...input, workItem };
}

/** Bind await from the acknowledged admission locator before inspecting pending state or opening review ports. */
export async function resolveHostedAwaitInvocation(options: ReviewInvocationInput,
  request: HostedAwaitEnvelope): Promise<ReviewInvocationInput> {
  const admission = request.handle.admission;
  const input = await resolveReviewOperationInvocation(options,
    { operationId: admission.admissionId, operationRef: request.operationRef }, "arc review hosted request");
  if (!input.store?.capabilities.stateOffBranch || (options.workItem !== undefined && request.operationRef === undefined)) return input;
  const operations = createReviewCompositionContext(input).family.ports.inFlight;
  const { state } = await operations.readOperation(laneProgressOperationId({ lane: "standard", repositoryId: admission.repositoryId,
    headSha: admission.reviewTarget.headSha, lineage: admission.lineage }));
  if (state !== null && state.kind !== "lane-progress") throw new Error(
    "Hosted pending state is not lane progress. Restore the admitted working-state record, then retry.");
  return input;
}

/** Keep native index metadata absent from the repository arm. */
export function hostedRequestIndexWorkItem(input: ReviewInvocationOptions): OwnerIdentity | undefined {
  return input.store?.capabilities.stateOffBranch === true ? input.workItem : undefined;
}

/** Add the selected owner's locator after request acknowledgement without changing the hashed handle. */
export async function retainHostedRequestReference(options: ReviewInvocationInput,
  resultInput: unknown): Promise<HostedRequestResult> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const result = HostedRequestResultSchema.parse(resultInput);
  if (!input.store.capabilities.stateOffBranch || result.state !== "requested") return result;
  const workItem = requireReviewWorkItem(input.workItem, "A native hosted reference");
  const operationRef = bindNativeReviewOperationReference({ repositoryId: await input.projectId(),
    workItem, operationId: result.handle.admission.admissionId });
  return { ...result, operationRef, action: hostedAwaitAction(result.handle, operationRef) };
}

/** Publish continuation coordinates only after the hosted result has been sealed under its existing identity. */
export async function retainHostedAwaitReference(options: ReviewInvocationInput,
  resultInput: unknown): Promise<z.infer<typeof HostedAwaitCommandResultSchema>> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const result = HostedAwaitCommandResultSchema.parse(resultInput);
  if (!input.store.capabilities.stateOffBranch) return result;
  const workItem = requireReviewWorkItem(input.workItem, "A native hosted reference");
  const operationRef = bindNativeReviewOperationReference({ repositoryId: await input.projectId(),
    workItem, operationId: result.handle.admission.admissionId });
  const source = "responseSourceRef" in result && result.responseSourceRef !== undefined
    ? parseReviewSourceReference(result.responseSourceRef, "hosted", true) : undefined;
  const responseSourceRef = source === undefined ? undefined
    : bindReviewSourceReference({ ...source, repositoryId: await input.projectId(), workItem });
  const reviewCopyInDiff = (result.state === "clean" || result.state === "findings") && result.completion !== undefined
    && result.handle.vehicle?.kind !== "delivery-member"
    ? await readReviewCopyInDiff({ cwd: options.cwd, exec: input.exec }, workItem.name, result.handle.admission.reviewTarget)
    : undefined;
  return HostedAwaitCommandResultSchema.parse({ ...result, operationRef,
    ...(responseSourceRef === undefined ? {} : { responseSourceRef }),
    ...(reviewCopyInDiff === undefined ? {} : { reviewCopyInDiff }),
    ...("action" in result ? { action: hostedAwaitAction(result.handle, operationRef, result.action.deadline) } : {}) });
}
