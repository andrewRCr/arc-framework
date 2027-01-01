/** the fresh approval that replaces a held pass whose local read was cancelled, and how a caller is told to give it */
import { allocateFreshReviewPass, type LaunchedReviewPassProgress, type ReviewPassClaim } from "../core/review-pass-allocation.js";

/** an approval's terms, as `policyJudgment.additionalPassAuthorization` takes them */
export interface CancelledPassApproval {
  headSha: string;
  basis: { kind: "producer"; producerId: string };
  completedPasses: number;
  nextPass: number;
}

/** compose the terms that follow a cancelled read, which the Owner has still to approve */
export function cancelledPassApproval(headSha: string, operationId: string, claims: readonly ReviewPassClaim[],
  progress: Pick<LaunchedReviewPassProgress, "completedPasses"> | undefined): CancelledPassApproval {
  return { headSha, basis: { kind: "producer", producerId: operationId },
    completedPasses: progress?.completedPasses ?? 0, nextPass: allocateFreshReviewPass(claims).logicalPass };
}

/** say how to review the held pass on terms its first approval did not cover */
export function freshApprovalRoute(approval: CancelledPassApproval): string {
  return "If the Owner approves another evaluator or other new terms, prepare the review without retryOfLaunchId, adding "
    + `${JSON.stringify({ policyJudgment: { additionalPassAuthorization: approval } })} to the request`;
}
