/** Initial native approvals and their policy projection are persisted as producer-bound evidence. */
import { canonicalize } from "../../../lib/kernel/index.js";
import { StoredReviewResultReader } from "../hosts/local/stored-result-reader.js";
import { validateApprovedDispositionRecordForResult } from "../core/review-result-disposition.js";
import { currentApprovedDispositionNode, pendingHeldPassRemedy, type ApprovedDispositionLineageNode, type ApprovedDispositionRecord } from "../core/advisory-records.js";
import type { ReviewOutcomePort, ReviewEvidencePort, StoredReviewFact, ReviewResponsePort } from "../core/ports.js";
import { reviewEvidenceBindingForRecord } from "../../../lib/store/kinds/review/evidence/binding.js";
import { reviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { ReviewEvidenceSchema, type ReviewEvidence } from "../../../lib/store/kinds/review/evidence/schema.js";

/** Existing native ports selected together by the invocation's composition root. */
export interface NativeReviewApprovalInput {
  record: ApprovedDispositionRecord;
  heldPassSaved?: true;
  outcomes: ReviewOutcomePort;
  evidence: ReviewEvidencePort;
  responses: ReviewResponsePort;
  readProjectId(): Promise<string>;
  now(): string;
}

/** Publish one initial approval, replay its captured binding, or finish its pending policy projection. */
export async function publishNativeReviewApproval(input: NativeReviewApprovalInput): Promise<StoredReviewFact<ReviewEvidence>> {
  const authority = await new StoredReviewResultReader(input).readAuthority(input.record.operationId);
  const { result, outcome } = authority;
  const record = validateApprovedDispositionRecordForResult(input.record, result);
  const node = currentApprovedDispositionNode(record);
  if (record.approvedDispositionLineage.length !== 1 || node.predecessorDispositionSetId !== null
    || node.successorDispositionSetId !== null) throw new Error("Initial approval requires one unsuperseded response.");
  const id = node.approvedDisposition.dispositionSet.dispositionSetId;
  const prior = authority.evidence.find(record => record.value.dispositionSet.dispositionSetId === id);
  if (prior !== undefined) return replayNativeReviewApproval(prior, node, input.evidence, input.heldPassSaved);
  if (authority.evidence.length > 0) {
    throw new Error("Approve or replay only the current response in the selected branch; use its successor for another approval.");
  }
  if (node.errandFixResponse !== null || node.deliveryMemberFixResponse !== null || node.singletonFixResponse !== undefined) {
    throw new Error("Record approval before publishing a performed response.");
  }
  return input.evidence.create(createNativeReviewApprovalEvidence(record, node, outcome.value, input.now()));
}

/** Build one approval from its exact immutable producer and captured response binding. */
export function createNativeReviewApprovalEvidence(record: ApprovedDispositionRecord, node: ApprovedDispositionLineageNode,
  outcome: ReviewOutcome, now: string): ReviewEvidence {
  const set = node.approvedDisposition.dispositionSet;
  const settlement = initialHostedSettlement(node, outcome, now);
  return ReviewEvidenceSchema.parse({ schemaVersion: 1, binding: reviewEvidenceBindingForRecord(record),
    result: { outcomeKey: reviewOutcomeKey(outcome), resultDigest: set.resultDigest }, dispositionSet: set,
    approval: node.approvedDisposition.approval, predecessorDispositionSetId: null, successorDispositionSetId: null,
    responsePolicyRequest: node.responsePolicyRequest,
    ...(node.advisoryFixTags === undefined ? {} : { advisoryFixTags: node.advisoryFixTags }),
    ...(node.policyProjectionPending === undefined ? {} : { policyProjectionPending: node.policyProjectionPending }),
    ...(node.heldPassPending === undefined ? {} : { heldPassPending: node.heldPassPending }),
    ...(settlement === undefined ? {} : { settlement }) });
}

function initialHostedSettlement(node: ApprovedDispositionLineageNode, outcome: ReviewOutcome,
  now: string): ReviewEvidence["settlement"] {
  const findings = outcome.hosted?.sealedResult?.findings;
  if (findings === undefined) return undefined;
  const findingActions = node.approvedDisposition.dispositionSet.findings.map(({ findingId, disposition }) => ({
    findingId, disposition, channelAction: findings.find(finding => finding.findingId === findingId)?.settlement === "reply-and-resolve"
      ? "reply-and-resolve" as const : "record-only" as const }));
  return { findingActions, evidence: findingActions.filter(action => action.channelAction === "record-only").map(action => ({
    ...action, channelAction: "record-only" as const, dispositionSetId: node.approvedDisposition.dispositionSet.dispositionSetId,
    performedAt: now, carriedFromDispositionSetId: null })) };
}

/** Replay a recorded approval or complete its one pending policy projection without changing its first binding. */
export async function replayNativeReviewApproval(prior: StoredReviewFact<ReviewEvidence>, node: ApprovedDispositionLineageNode,
  evidence: ReviewEvidencePort, heldPassSaved?: true): Promise<StoredReviewFact<ReviewEvidence>> {
  if (prior.value.successorDispositionSetId !== null) {
    throw new Error("Replay only the current approved response in the selected branch.");
  }
  if (canonicalize({ dispositionSet: prior.value.dispositionSet, approval: prior.value.approval })
    !== canonicalize({ dispositionSet: node.approvedDisposition.dispositionSet, approval: node.approvedDisposition.approval })) {
    throw new Error("Approval conflicts with its recorded response; replay the original approval.");
  }
  if (prior.value.policyProjectionPending === true && node.policyProjectionPending === undefined) {
    if (prior.value.heldPassPending === true && heldPassSaved !== true) throw new Error(pendingHeldPassRemedy);
    const next = { ...prior.value, responsePolicyRequest: {
      ...node.responsePolicyRequest, frontlineActive: prior.value.responsePolicyRequest.frontlineActive,
    } };
    delete next.policyProjectionPending;
    delete next.heldPassPending;
    return evidence.advance(next, prior.version);
  }
  return prior;
}
