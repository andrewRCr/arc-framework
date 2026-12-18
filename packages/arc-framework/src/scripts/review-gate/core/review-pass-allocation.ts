/** allocate a fresh review pass independently of review progress and the ceiling */
import type { LaneSubjectLineage } from "./lane-admission.js";
import { ReviewPassSchema } from "./review-pass.js";

/** an attempt in the exact work item's inventory */
export interface ReviewPassClaim {
  lineage: LaneSubjectLineage;
  logicalPass: number;
  retryGeneration: number;
  pendingOperationId?: string;
  pendingLocalRequestId?: string;
  hostedReservation?: string;
  hostedIntent?: string;
}

/** accounting and logical identities of one launched terminal producer */
export interface LaunchedReviewPassProgress {
  completedPasses: number;
  completePasses: number;
  lastComplete?: number;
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
export function pendingReviewPassBlocker(claims: readonly ReviewPassClaim[]): string | undefined {
  return claims.find(claim => claim.lineage.kind !== "delivery-member" && claim.pendingOperationId !== undefined)?.pendingOperationId;
}
