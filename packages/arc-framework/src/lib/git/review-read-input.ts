/** prepare the input given to a local code reader */

import type { ReviewComparisonVerdict } from "./review-comparison.js";

type ReadVerdict = Extract<ReviewComparisonVerdict, { kind: "difference" | "conflicted-reapplication" }>;

/** the tree difference, commit context, and conflict coverage for a fresh read */
export interface ReviewDifferenceInput {
  readonly trees: readonly [reapplied: string, wouldLand: string];
  readonly commits: readonly [startingHead: string, currentHead: string];
  readonly conflictedPaths: readonly string[];
}

/** build a fresh read's input from the comparison that calls for it */
export function buildReviewDifferenceInput(comparison: ReadVerdict): ReviewDifferenceInput {
  return {
    trees: comparison.trees,
    commits: [comparison.startingHeadSha, comparison.currentHeadSha],
    conflictedPaths: comparison.conflictedPaths,
  };
}

/** the whole change and any additional tree difference given to a local complete pass */
export interface LocalCompleteReviewInput {
  readonly wholeChange: readonly [mergeBase: string, head: string];
  readonly difference?: ReviewDifferenceInput;
}

/**
 * build a complete pass from the admitted head or the read verdict at that head
 * @param diffBaseSha - the head's merge base with the tip observed at admission
 */
export function buildLocalCompleteReviewInput(
  diffBaseSha: string,
  head: string | ReadVerdict,
): LocalCompleteReviewInput {
  if (typeof head === "string") return { wholeChange: [diffBaseSha, head] };
  return {
    wholeChange: [diffBaseSha, head.currentHeadSha],
    difference: buildReviewDifferenceInput(head),
  };
}
