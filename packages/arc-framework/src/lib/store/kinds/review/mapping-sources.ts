/** Resolve recorded local operations for ended review attempts. */
import type { ReviewOperationState, LocalReviewState } from "../../../../scripts/review-gate/core/operation-state-schema.js";
import type { ReviewReceiptV2 } from "../../../../scripts/review-gate/core/gate-contract-v2-schema.js";

/** Recorded operations and receipts supplied by the caller. */
export interface ReviewMappingSources {
  operations: Map<string, ReviewOperationState>;
  receipts: readonly ReviewReceiptV2[];
}

/** Resolve exactly one original local operation; duplicates are ambiguous rather than guessed. */
export function mappingLocalOperation(sources: ReviewMappingSources, operationId: string): LocalReviewState {
  const matches = [...sources.operations.values()].filter((state): state is LocalReviewState =>
    state.kind === "local-review" && state.operationId === operationId);
  const match = matches[0];
  if (matches.length !== 1 || match === undefined) throw new Error(`Expected one local operation for ${operationId}; found ${matches.length}.`);
  return match;
}
