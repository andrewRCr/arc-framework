/** the check evidence that can hold a finished review */

import type { SpineRemedy } from "../integration/spine-refusal.js";
import type { RequiredCheckStatus, ReviewStatusObservation, ReviewStatusTargetInput } from "./status.js";
import { carryReviewStatusRetry, reviewStatusRetryRemedy } from "./status-route.js";

type ReviewStatusCheckBlock = { state: "checks-pending"; nextAction: "rerun-checkpoint" }
  | { state: "blocked"; nextAction: "stop"; reason: "checks-failed" | "status-unavailable"; detail: string; remedy: SpineRemedy };

/** whether a check reading could hold the settled result */
export function checkReadingHoldsStatus(checks: RequiredCheckStatus): checks is "pending" | "failed" | "unavailable" {
  return checks === "pending" || checks === "failed" || checks === "unavailable";
}

/** the last review-status gate, using branch rules when the ordinary status read had to ask for them */
export function reviewStatusCheckBlock(
  checks: RequiredCheckStatus,
  requiredStatusCheck: ReviewStatusObservation["requiredStatusCheck"],
  request: ReviewStatusTargetInput,
): ReviewStatusCheckBlock | undefined {
  if (!checkReadingHoldsStatus(checks) || requiredStatusCheck === "named") return undefined;
  if (requiredStatusCheck === "unknown") {
    const detail = "The target branch's rules could not be read.";
    return {
      state: "blocked", nextAction: "stop", reason: "status-unavailable", detail,
      remedy: carryReviewStatusRetry(reviewStatusRetryRemedy(request.target, detail), request),
    };
  }
  if (checks === "pending") return { state: "checks-pending", nextAction: "rerun-checkpoint" };
  return {
    state: "blocked", nextAction: "stop",
    reason: checks === "failed" ? "checks-failed" : "status-unavailable",
    detail: checks === "failed" ? "One or more required checks failed." : "Required-check status is unavailable.",
    remedy: reviewStatusRetryRemedy(request.target),
  };
}
