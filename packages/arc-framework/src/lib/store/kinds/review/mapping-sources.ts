/** Resolve the recorded local and frontline sources for ended review attempts. */
import { FrontlineOutcomeStoreRecordSchema } from "../../../../scripts/review-gate/core/repository-record-schemas.js";
import type { FrontlineOutcomeRecord } from "../../../../scripts/review-gate/core/advisory-records.js";
import type { ReviewOperationState, LocalReviewState } from "../../../../scripts/review-gate/core/operation-state-schema.js";
import type { ReviewReceiptV2 } from "../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { mapReviewSource } from "./mapping-error.js";

/** Recorded operations, frontline outcomes, and receipts supplied by the caller. */
export interface ReviewMappingSources {
  operations: Map<string, ReviewOperationState>;
  frontline: Map<string, { source: string; operationId: string; value: unknown }>;
  receipts: readonly ReviewReceiptV2[];
}

/** Decode the exact frontline outcome only when a live mapped attempt needs its payload. */
export function mappingFrontlineOutcome(sources: ReviewMappingSources, operationId: string): FrontlineOutcomeRecord {
  const matches = [...sources.frontline.values()].filter((record) => record.operationId === operationId);
  const match = matches[0];
  if (matches.length !== 1 || match === undefined) throw new Error(`Expected one frontline outcome for ${operationId}.`);
  return mapReviewSource(match.source, () => FrontlineOutcomeStoreRecordSchema.parse(match.value).record);
}

/** Resolve exactly one original local operation; duplicates are ambiguous rather than guessed. */
export function mappingLocalOperation(sources: ReviewMappingSources, operationId: string): LocalReviewState {
  const matches = [...sources.operations.values()].filter((state): state is LocalReviewState =>
    state.kind === "local-review" && state.operationId === operationId);
  const match = matches[0];
  if (matches.length !== 1 || match === undefined) throw new Error(`Expected one local operation for ${operationId}; found ${matches.length}.`);
  return match;
}
