/** load review cleanup only when a completed terminal act reaches it */
import type { TerminalReviewCleanup } from "../lib/store/terminal-review-cleanup.js";

/** bind the review runtime at the terminal command boundary */
export const cleanTerminalReview: TerminalReviewCleanup = async input =>
  (await import("../scripts/review-gate/runtime/terminal-review-cleanup.js")).cleanTerminalReview(input);
