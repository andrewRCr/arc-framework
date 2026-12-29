import { expect, it } from "vitest";
import { allocateFreshReviewPass } from "../../../../../src/scripts/review-gate/core/review-pass-allocation.js";
import { ReviewOutcomeSchema } from "../../../../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome, hostedOutcome, frontlineOutcome } from "../../../../fixtures/review-outcome.js";

it("allocates past all occupied logical passes rather than the count of finished passes", () => {
  const outcomes = [
    localOutcome({ logicalPass: 1 }),
    localOutcome({ logicalPass: 4, outcome: "terminal-failure", lineage: {
      kind: "candidate", candidateId: `sha256:${"8".repeat(64)}`,
    } }),
    hostedOutcome({ logicalPass: 7 }),
    frontlineOutcome({ logicalPass: 9 }),
  ].map(value => ReviewOutcomeSchema.parse(value));
  expect(allocateFreshReviewPass(outcomes)).toEqual({ logicalPass: 10, retryGeneration: 0 });
});
