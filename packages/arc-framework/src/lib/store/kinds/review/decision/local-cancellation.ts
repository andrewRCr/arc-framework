/** bind a local cancellation to the exact request and head of its admission */
import type { ReviewDecisionPort } from "../../../../../scripts/review-gate/core/ports.js";
import type { LocalReviewState } from "../../../../../scripts/review-gate/core/operation-state-schema.js";
import type { ReviewOutcome } from "../outcome/schema.js";
import { reviewLaunchRequestId } from "../launch/request-id.js";
import { reviewDecisionKey } from "./key.js";
import type { ReviewDecision } from "./schema.js";

type LocalAdmission = Pick<LocalReviewState, "lineage" | "target" | "operationId" | "requestId" | "logicalPass" | "retryGeneration">;

/** derive the same decision identity before and after the outcome write */
export function localCancellationDecision(admission: LocalAdmission, decidedAt: string): ReviewDecision {
  const { lineage, target, operationId, requestId, logicalPass, retryGeneration } = admission;
  return { schemaVersion: 1, lane: "standard", decidedBy: null, decidedAt, basis: null,
    subject: { lineage, headSha: target.headSha, subjectDigest: null },
    choice: { kind: "local-dispatch-cancelled", operationId, repositoryId: target.repositoryId,
      requestId: reviewLaunchRequestId({ kind: "local", operationId, evaluatorRequestId: requestId, logicalPass, retryGeneration }) } };
}

/** look up the exact mark against the same owner whose execution or outcome was read */
export async function readLocalCancellation(decisions: ReviewDecisionPort | undefined,
  admission: LocalAdmission): Promise<boolean> {
  if (decisions === undefined || admission.lineage.kind === "delivery-member") return false;
  return await decisions.read(reviewDecisionKey(localCancellationDecision(admission, "1970-01-01T00:00:00.000Z"))) !== null;
}

/** recover the mark from the immutable coordinates retained beside an ending */
export function readEndedLocalCancellationMark(decisions: ReviewDecisionPort | undefined, outcome: ReviewOutcome): Promise<boolean> {
  const { local } = outcome;
  if (outcome.lane !== "standard" || local === undefined) return Promise.resolve(false);
  return readLocalCancellation(decisions, { ...outcome, operationId: local.operationId, requestId: local.requestId });
}

/** a receipt wins over a cancellation when an older attester already concluded the admission */
export function cancelledLocalOutcome(decisions: ReviewDecisionPort | undefined, outcome: ReviewOutcome): Promise<boolean> {
  if (outcome.local?.receipt !== undefined) return Promise.resolve(false);
  return readEndedLocalCancellationMark(decisions, outcome);
}

/** name the recovery command for a marked local admission */
export function finishLocalCancellation(operationId: string): string {
  return `Local review ${operationId} was marked cancelled. Run arc review local cancel for this operation to finish cancellation.`;
}
