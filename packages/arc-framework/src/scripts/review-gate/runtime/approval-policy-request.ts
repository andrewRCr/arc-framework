/**
 * the lane request an approved response submits, composed from its findings producer's own stored records.
 *
 * the approval must name the exact producer, and a design unit's session never holds the routed terms or the attempt
 * that name it, so the ask prints the whole request and the session adds only what the Owner chooses.
 *
 * @module
 */
import { z } from "zod";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { createRepositoryReviewResultReader } from "../hosts/local/review-result-reader-composition.js";
import type { RespondCriteriaEnvelope, RespondWriteUpsEnvelope } from "../review-respond-envelope.js";
import { RespondEnvelopeSchema } from "../core/review-command-envelope.js";
import type { ReviewResult } from "../core/review-result.js";
import { responseStopOfferReference } from "../core/review-stop-offer-reference.js";
import type { ApprovalPolicyBinding } from "../policy/approval-policy-binding.js";
import { StandardReviewPolicyCommandRequestSchema } from "../policy/review-policy-driver.js";
import { responseApproval, type OfferedLaneRequest } from "../review-respond-continuations.js";
import { createReviewCompositionContext, type ReviewCompositionContext } from "./composition-context.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { holdsAnsweredPass } from "./native-extra-pass.js";
import { requirementTerms } from "./owed-complete-pass.js";

type OfferPayload = Extract<z.infer<typeof RespondEnvelopeSchema>, { state: "awaiting-approval" }>["payload"];
type Proposal = Readonly<Record<string, unknown>>;

/** the configured source a producer read as: a hosted result names it, and a local one's stored state holds it */
async function producerSource({ family }: ReviewCompositionContext, result: ReviewResult): Promise<string | undefined> {
  if (result.kind === "hosted") return result.sourceIdentity;
  if (family.mode === "stored") {
    const response = await family.ports.responses.read(result.producerId, "producer-result");
    return response.status === "missing-producer" || response.outcome.value.source.kind === "frontline" ? undefined
      : response.outcome.value.source.sourceId;
  }
  const { state } = await family.ports.inFlight.readOperation(result.producerId);
  return state?.kind === "local-review" ? state.laneSourceId : undefined;
}

/** the producer's own repository, or the checkout's where it read before any pull request */
function policyRepository(input: ReviewInvocationInput, binding: ApprovalPolicyBinding, repositoryId: string): Promise<string> {
  return binding.repository !== undefined ? Promise.resolve(binding.repository)
    : createGhChangeRequestResolutionPort(input.exec, input.cwd).resolveRepository().catch(() => `local/${repositoryId}`);
}

/** the request the binding describes, or nothing for a stack member, whose own route composes it */
async function composeLaneRequest(input: ReviewInvocationInput, binding: ApprovalPolicyBinding, result: ReviewResult, unavailable: boolean) {
  const context = createReviewCompositionContext(input);
  const { reviewOperationId } = binding.finalAttempt;
  if (result.admission.lineage.kind === "delivery-member") return undefined;
  const sourceId = await producerSource(context, result);
  if (sourceId === undefined) return undefined;
  const { headSha, pullRequest, scopeMode, completedPasses, lane } = binding;
  const target = { repository: await policyRepository(input, binding, result.repositoryId), pullRequest, headSha };
  return StandardReviewPolicyCommandRequestSchema.parse({ schemaVersion: 1, target, lane, frontlineActive: false,
    standardReview: requirementTerms(result.requirement), completedPasses,
    ...(result.kind === "hosted" ? {} : { scopeSelection: { mode: scopeMode, target } }),
    attempts: [{ sourceId, outcome: "findings", reviewOperationId, ...(scopeMode === "chunked" ? { chunkSeriesComplete: true } : {}) }],
    ...(unavailable ? { localCodeReaderUnavailable: true } : {}) });
}

/**
 * the complete pass the Owner may take with the approval, where a fix would use it and none is owed already.
 *
 * within the ceiling the choice is only held for the change, so it is offered where the change can hold one.
 */
async function offeredPass(input: ReviewInvocationInput, payload: OfferPayload, result: ReviewResult,
  policyTarget: OfferedLaneRequest["policyRequest"]["target"]): Promise<OfferedLaneRequest["pass"]> {
  const completePass = payload.provisionalPassAssessment.laneOffer?.completePass;
  if (completePass == null || !payload.proposal.dispositionSet.findings.some(finding => finding.disposition === "fix")) return undefined;
  const { completedPasses, finalAttempt } = payload.approvalPolicyBinding;
  const { store, workItem: owner, projectId, family } = createReviewCompositionContext(input);
  if (family.mode === "stored" && owner !== undefined
    && await readHeldAdditionalPass({ store, owner, repositoryId: await projectId() }) !== undefined) return undefined;
  const launched = await family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.(finalAttempt.reviewOperationId);
  const pass = { exhaustedPassCount: completedPasses, nextPass: launched?.next ?? completedPasses + 1 };
  if (completePass.ceilingOverrideRequired) return { ...pass, pastCeiling: true };
  return await holdsAnsweredPass(input, result, policyTarget, pass) ? { ...pass, pastCeiling: false } : undefined;
}

/**
 * name the approval an offered response waits for, with its whole lane request.
 *
 * @param input - The invocation that holds the producer's records.
 * @param request - The proposal the ask answers.
 * @param result - The response's result; any but an ask over a code read passes through unchanged.
 */
export async function withApprovalRequest(input: ReviewInvocationInput, request: unknown, result: z.infer<typeof RespondEnvelopeSchema> | Extract<RespondCriteriaEnvelope, { state: "ready-to-fix" }>
  | RespondWriteUpsEnvelope):
Promise<unknown> {
  if (result.state !== "awaiting-approval") return result;
  const { payload } = result;
  const proposal = request as Proposal;
  const { approvalPolicyBinding: binding } = payload;
  const read = await createRepositoryReviewResultReader(createReviewCompositionContext(input).publisher, input)
    .readResult(binding.finalAttempt.reviewOperationId);
  const policyRequest = await composeLaneRequest(input, binding, read, proposal.localCodeReaderUnavailable === true);
  if (policyRequest === undefined) return result;
  const pass = await offeredPass(input, payload, read, policyRequest.target);
  return { ...result, continuation: responseApproval(proposal, payload.ask, false, payload.postPublicationFixQuestions,
    { policyRequest, ...(pass === undefined ? {} : { pass }) }, responseStopOfferReference(payload)) };
}
