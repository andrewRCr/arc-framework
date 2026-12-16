/** derive the code lane's starting point from a local read's admission and conclusion */

import type { GitExec } from "./exec.js";
import type { ReviewComparisonVerdict, ReviewStartingPoint } from "./review-comparison.js";
import { createExecaGitExec } from "./process-executor.js";
import { resolveReviewMergeBase } from "./review-merge-base.js";
import {
  buildLocalCompleteReviewInput,
  buildReviewDifferenceInput,
  type LocalCompleteReviewInput,
  type ReviewDifferenceInput,
} from "./review-read-input.js";

/** a comparison that calls for a local code read */
type ReadVerdict = Extract<ReviewComparisonVerdict, { kind: "difference" | "conflicted-reapplication" }>;

/**
 * the confirmed conclusion and the input actually given to the read
 *
 * a complete pass includes the admission comparison whenever it called for a difference
 */
export type LocalReadConclusion =
  | { readonly kind: "criteria" }
  | { readonly kind: "not-concluded" }
  | { readonly kind: "code-difference"; readonly comparison: ReadVerdict; readonly input: ReviewDifferenceInput }
  | { readonly kind: "code-complete"; readonly comparison?: ReadVerdict; readonly input: LocalCompleteReviewInput };

/** the admission coordinates and conclusion supplied by the caller */
export interface LocalReadStartingPointOptions {
  readonly cwd: string;
  readonly admittedHeadSha: string;
  readonly observedBaseTipSha: string;
  readonly read: LocalReadConclusion;
  readonly exec?: GitExec;
}

/** whether a concluded local read establishes a code starting point */
export type LocalReadStartingPointResult =
  | { readonly kind: "credited"; readonly startingPoint: ReviewStartingPoint }
  | { readonly kind: "not-credited"; readonly reason: "criteria" | "not-concluded" | "input-mismatch" }
  | {
      readonly kind: "not-credited";
      readonly reason: "admission-unavailable";
      readonly detail: string;
    };

/** establish what pair a local read leaves from its admitted head and observed tip */
export async function deriveLocalReadStartingPoint(
  options: LocalReadStartingPointOptions,
): Promise<LocalReadStartingPointResult> {
  const { admittedHeadSha, observedBaseTipSha, read } = options;
  if (read.kind === "criteria" || read.kind === "not-concluded") return { kind: "not-credited", reason: read.kind };
  if (read.kind === "code-difference" && (
    read.comparison.currentHeadSha !== admittedHeadSha
    || !sameDifference(read.input, buildReviewDifferenceInput(read.comparison))
  )) {
    return { kind: "not-credited", reason: "input-mismatch" };
  }
  const git = options.exec ?? createExecaGitExec();
  const exec: GitExec = (cmd, args, controls) => git(cmd, args, { ...controls, cwd: options.cwd });
  const base = await resolveReviewMergeBase(exec, observedBaseTipSha, admittedHeadSha);
  if (base.status !== "resolved") {
    return { kind: "not-credited", reason: "admission-unavailable", detail: base.detail };
  }
  if (read.kind === "code-complete" && !matchesCompleteInput(read, base.mergeBase, admittedHeadSha)) {
    return { kind: "not-credited", reason: "input-mismatch" };
  }
  return { kind: "credited", startingPoint: { diffBaseSha: base.mergeBase, headSha: admittedHeadSha } };
}

function sameList(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function sameDifference(actual: ReviewDifferenceInput, expected: ReviewDifferenceInput): boolean {
  return sameList(actual.trees, expected.trees)
    && sameList(actual.commits, expected.commits)
    && sameList(actual.conflictedPaths, expected.conflictedPaths);
}

function matchesCompleteInput(
  read: Extract<LocalReadConclusion, { kind: "code-complete" }>,
  diffBaseSha: string,
  headSha: string,
): boolean {
  const { comparison, input } = read;
  if (comparison !== undefined && comparison.currentHeadSha !== headSha) return false;
  const expected = buildLocalCompleteReviewInput(diffBaseSha, comparison ?? headSha);
  if (!sameList(input.wholeChange, expected.wholeChange)) return false;
  if (expected.difference === undefined) return input.difference === undefined;
  return input.difference !== undefined && sameDifference(input.difference, expected.difference);
}
