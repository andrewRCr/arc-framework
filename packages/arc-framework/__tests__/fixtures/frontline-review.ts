/** Routing fields carried in older stored admissions. */
import { reduceReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import type { FrontlineAction, ReviewRoutingFacts } from "../../src/scripts/review-gate/policy/routing-schema.js";

export function storedFrontlineRouting(facts: ReviewRoutingFacts, frontlineAction: FrontlineAction) {
  return {
    facts: { ...facts, activity: { ...facts.activity, frontlineReview: true } },
    decision: { ...reduceReviewRouting(facts), frontlineAction },
  };
}
