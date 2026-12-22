/** allocate a fresh review pass independently of review progress and the ceiling */
import type { LaneSubjectLineage } from "./lane-admission.js";
import { ReviewPassSchema } from "./review-pass.js";

/** an attempt in the exact work item's inventory */
export interface ReviewPassClaim {
  lineage: LaneSubjectLineage;
  logicalPass: number;
  retryGeneration: number;
  pendingOperationId?: string;
  pendingOperationRef?: string;
  pendingLocalRequestId?: string;
  hostedReservation?: string;
  hostedIntent?: string;
}

/** a launch-named result and its ordinal when it spent a complete pass */
export interface LaunchedReviewLook {
  producerId: string;
  completePassOrdinal?: number;
}

/** accounting and logical identities of one launched terminal producer */
export interface LaunchedReviewPassProgress {
  completedPasses: number;
  completePasses: number;
  lastComplete?: number;
  looks?: readonly LaunchedReviewLook[];
  refusedAfter?: { producerId: string; completedPasses: number };
  terminal: number;
  next: number;
}

/** allocate after every pass in the work item's own non-member review history */
export function allocateFreshReviewPass(claims: readonly ReviewPassClaim[]): { logicalPass: number; retryGeneration: 0 } {
  const largest = claims.reduce((highest, claim) => claim.lineage.kind === "delivery-member"
    ? highest : Math.max(highest, claim.logicalPass), 0);
  return { logicalPass: ReviewPassSchema.parse(largest + 1), retryGeneration: 0 };
}


/** identify a non-member request that still occupies the standard lane */
export function pendingReviewPassBlocker(claims: readonly ReviewPassClaim[]): PendingReviewPass | undefined {
  return claims.find((claim): claim is PendingReviewPass =>
    claim.lineage.kind !== "delivery-member" && claim.pendingOperationId !== undefined);
}

type PendingReviewPass = ReviewPassClaim & { pendingOperationId: string };

/** point both admissions to the commands that can finish or end the exact pending operation */
export function pendingReviewPassRemedy(blocker: Pick<PendingReviewPass, "pendingOperationId" | "pendingOperationRef" | "pendingLocalRequestId">): string {
  const { pendingOperationId: operationId, pendingOperationRef: operationRef } = blocker;
  const end = blocker.pendingLocalRequestId === undefined
    ? `Run arc review hosted await - with the saved handle for this admission and operationRef ${operationRef}`
    : `If its reviewer is still running, let it finish and run arc review local attest -. Otherwise run arc review local cancel - with ${JSON.stringify({ schemaVersion: 1, operationId, operationRef })}`;
  return `Review operation ${operationId} holds the lane. ${end}, then retry the new review.`;
}
