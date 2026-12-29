/** Reconstruct native approved-disposition reads from portable producer evidence. */
import type { OwnerIdentity } from "../../../identity.js";
import { ApprovedDispositionRecordSchema, type ApprovedDispositionRecord, type ApprovedDispositionLineageNode } from
  "../../../../../scripts/review-gate/core/advisory-records.js";
import { bindReviewSourceReference } from "../../../../../scripts/review-gate/core/review-source-reference.js";
import { createFixAuthorization } from "../../../../../scripts/review-gate/core/fix-authorization.js";
import { laneProgressOperationId } from "../../../../../scripts/review-gate/lane-progress.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import { reviewOutcomeKey } from "../outcome/key.js";
import type { ReviewEvidence } from "./schema.js";
import { StoreRefusalError } from "../../../refusal-error.js";
import { z } from "zod";
import { singletonBindingMatchesProducer } from "./binding.js";

/** Attribute a damaged approval lineage to every producer, evidence key, and outcome key it contains. */
export function reviewEvidenceLineageRefusal(evidence: readonly ReviewEvidence[], rule: string, remedy: string, detail?: string): StoreRefusalError {
  const records = evidence.map(value => ({ producer: value.dispositionSet.producerId,
    evidence: value.dispositionSet.dispositionSetId, outcome: value.result.outcomeKey,
    predecessor: value.predecessorDispositionSetId, successor: value.successorDispositionSetId }));
  return new StoreRefusalError({ code: "record-malformed", class: "recoverable", rule: `review.evidence.${rule}`,
    condition: `The approved-response lineage is damaged${detail === undefined ? "" : ` (${detail})`}: ${JSON.stringify(records)}.`,
    remedy: { text: remedy } }, true);
}

/** Require and order one complete approved-response lineage. */
export function orderReviewEvidenceLineage(evidence: readonly ReviewEvidence[]): ReviewEvidence[] {
  const roots = evidence.filter((value) => value.predecessorDispositionSetId === null);
  const records = new Map(evidence.map((value) => [value.dispositionSet.dispositionSetId, value]));
  const root = roots[0];
  if (root === undefined || roots.length !== 1 || records.size !== evidence.length) throw reviewEvidenceLineageRefusal(evidence, "root",
    "A single approved-response root is required. Preview an explicit selection with arc store repair-review-roots; use --schema for the exact owner and producer request.");
  const ordered = orderReviewEvidenceBranch(root, records);
  if (ordered.length !== evidence.length) throw reviewEvidenceLineageRefusal(evidence, "connected",
    "Restore every connected approved response before reading the lineage.");
  return ordered;
}

/** Order one root's reciprocal branch while preserving the complete inventory in damaged-edge refusals. */
export function orderReviewEvidenceBranch(root: ReviewEvidence, records: ReadonlyMap<string, ReviewEvidence>): ReviewEvidence[] {
  const refuse = (rule: string, remedy: string) => reviewEvidenceLineageRefusal([...records.values()], rule, remedy);
  const ordered: ReviewEvidence[] = [];
  const seen = new Set<string>();
  let current = root;
  for (;;) {
    const id = current.dispositionSet.dispositionSetId;
    if (seen.has(id)) throw refuse("cycle", "Restore an acyclic approved-response lineage.");
    seen.add(id);
    ordered.push(current);
    if (current.successorDispositionSetId === null) break;
    const successor = records.get(current.successorDispositionSetId);
    if (successor === undefined) throw refuse("successor", "Restore the missing approved-response successor.");
    if (successor.predecessorDispositionSetId !== id) throw refuse("predecessor",
      "Restore reciprocal predecessor and successor links in the approved-response lineage, then retry.");
    current = successor;
  }
  return ordered;
}

function lineageNode(value: ReviewEvidence, outcome: ReviewOutcome): ApprovedDispositionLineageNode {
  const approvedDisposition = { schemaVersion: 2 as const, semanticsVersion: "review-gate/v2" as const,
    state: "approved" as const, dispositionSet: value.dispositionSet, approval: value.approval };
  return { approvedDisposition, responsePolicyRequest: value.responsePolicyRequest,
    ...(value.advisoryFixTags === undefined ? {} : { advisoryFixTags: value.advisoryFixTags }),
    ...(value.policyProjectionPending === undefined ? {} : { policyProjectionPending: value.policyProjectionPending }),
    ...(value.heldPassPending === undefined ? {} : { heldPassPending: value.heldPassPending }),
    fixAuthorization: value.dispositionSet.findings.some(({ disposition }) => disposition === "fix")
      ? createFixAuthorization({ dispositionState: approvedDisposition, oldTarget: outcome.target }) : null,
    errandFixResponse: value.binding?.kind === "errand" ? value.performance?.fixResponse ?? null : null,
    ...(value.binding?.kind === "singleton" && value.performance?.fixResponse !== undefined
      ? { singletonFixResponse: value.performance.fixResponse } : {}),
    deliveryMemberFixResponse: value.binding?.kind === "delivery-member" && value.performance?.fixResponse !== undefined
      && "hostedFixTarget" in value.performance.fixResponse ? value.performance.fixResponse : null,
    predecessorDispositionSetId: value.predecessorDispositionSetId, successorDispositionSetId: value.successorDispositionSetId };
}

function producerSource(outcome: ReviewOutcome, workItem: OwnerIdentity): ApprovedDispositionRecord["source"] {
  if (outcome.local !== undefined) return { kind: "attested-local",
    receiptRef: bindReviewSourceReference({ repositoryId: outcome.target.repositoryId, workItem, kind: "attested-local", operationId: outcome.attemptId,
      durableRef: reviewOutcomeKey(outcome) }), localSourceRef: outcome.local.sourceDigest };
  if (outcome.frontline !== undefined) return { kind: "frontline",
    outcomeRef: bindReviewSourceReference({ repositoryId: outcome.target.repositoryId, workItem, kind: "frontline", operationId: outcome.attemptId,
      durableRef: reviewOutcomeKey(outcome) }) };
  const sealed = outcome.hosted?.sealedResult;
  if (sealed === undefined) throw new Error("Restore the sealed hosted result before reading its approvals.");
  return { kind: "hosted", attemptRef: bindReviewSourceReference({ repositoryId: outcome.target.repositoryId, workItem, kind: "hosted", operationId: laneProgressOperationId({
    lane: outcome.lane, repositoryId: outcome.target.repositoryId, headSha: outcome.target.headSha, lineage: outcome.lineage,
  }), durableRef: outcome.attemptId }), hostedResultId: sealed.hostedResultId };
}

function contextRefusal(evidence: readonly ReviewEvidence[], detail: string): StoreRefusalError {
  return reviewEvidenceLineageRefusal(evidence, "context",
    "Restore consistent approved-response source and target context for these records, then retry.", detail);
}

/** Compose one producer's approvals with command-compatible portable source coordinates. */
export function composeReviewDispositionRecord(outcome: ReviewOutcome, evidence: readonly ReviewEvidence[], owner: OwnerIdentity): ApprovedDispositionRecord {
  const ordered = orderReviewEvidenceLineage(evidence);
  const value = ordered[0];
  const tail = ordered.at(-1);
  if (value === undefined || tail === undefined) throw new Error("Restore the approved-response lineage before reading it.");
  const binding = value.binding;
  if (!ordered.every(entry => singletonBindingMatchesProducer(entry.binding, owner, outcome))) {
    throw contextRefusal(ordered, "Singleton response differs from the producer's vehicle, generation or head");
  }
  const mismatched = ordered.find(entry => entry.dispositionSet.targetId !== outcome.target.targetId
    && entry.dispositionSet.findings.some(finding => finding.disposition === "fix"));
  if (mismatched !== undefined) {
    throw contextRefusal(ordered, `Fix target ${mismatched.dispositionSet.targetId} differs from outcome target ${outcome.target.targetId}`);
  }
  try {
    return ApprovedDispositionRecordSchema.parse({ schemaVersion: 1, semanticsVersion: "review-advisory/v1",
      repositoryId: outcome.target.repositoryId, operationId: outcome.attemptId,
      ...(binding?.kind === "singleton" ? { singleton: binding.singleton } : {}),
      candidate: binding !== null && "candidate" in binding ? binding.candidate : null,
      errand: binding?.kind === "errand" ? binding.errand : null,
      deliveryMember: binding !== null && "deliveryMember" in binding ? binding.deliveryMember : null,
      source: producerSource(outcome, owner),
      currentDispositionSetId: tail.dispositionSet.dispositionSetId,
      approvedDispositionLineage: ordered.map((entry) => lineageNode(entry, outcome)),
    });
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    throw contextRefusal(ordered, error.issues.map(issue => issue.message).join("; "));
  }
}
