/** prepare the input given to a local code reader */

import { z } from "zod";
import { isGitObjectId } from "./object-id.js";
import type { ReviewComparisonVerdict, ReviewReadDetails, ReviewStartingPoint } from "./review-comparison.js";

/** a comparison that calls for a local code read */
export type ReviewReadVerdict = Extract<ReviewComparisonVerdict, { kind: "difference" | "conflicted-reapplication" }>;

const oid = z.string().refine(isGitObjectId);
const pair = z.tuple([oid, oid]).readonly();

export const ReviewDifferenceInputSchema = z.strictObject({
  trees: pair,
  commits: pair,
  conflictedPaths: z.array(z.string().min(1)).readonly(),
});
export const LocalCompleteReviewInputSchema = z.strictObject({
  wholeChange: pair,
  difference: ReviewDifferenceInputSchema.optional(),
});

/** the exact input supplied to a comparison-ordered read */
export const OrderedReviewInputSchema = z.union([
  LocalCompleteReviewInputSchema.extend({ difference: ReviewDifferenceInputSchema }),
  ReviewDifferenceInputSchema,
]);
export type OrderedReviewInput = z.infer<typeof OrderedReviewInputSchema>;

/** coordinates and input of a local admission ordered by the comparison */
export const OrderedLocalReadSchema = z.strictObject({
  startingPoint: z.strictObject({ diffBaseSha: oid, headSha: oid }) satisfies z.ZodType<ReviewStartingPoint>,
  input: OrderedReviewInputSchema,
});
export type OrderedLocalRead = z.infer<typeof OrderedLocalReadSchema>;

/** the tree difference, commit context, and conflict coverage for a fresh read */
export interface ReviewDifferenceInput {
  readonly trees: readonly [reapplied: string, wouldLand: string];
  readonly commits: readonly [startingHead: string, currentHead: string];
  readonly conflictedPaths: readonly string[];
}

/** build a fresh read's input from the comparison that calls for it */
export function buildReviewDifferenceInput(comparison: ReviewReadDetails): ReviewDifferenceInput {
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
  head: string | ReviewReadDetails,
): LocalCompleteReviewInput {
  if (typeof head === "string") return { wholeChange: [diffBaseSha, head] };
  return {
    wholeChange: [diffBaseSha, head.currentHeadSha],
    difference: buildReviewDifferenceInput(head),
  };
}

/** return the two-tree part of either kind of ordered read */
export function orderedReviewDifference(input: OrderedReviewInput): ReviewDifferenceInput {
  return "wholeChange" in input ? input.difference : input;
}
