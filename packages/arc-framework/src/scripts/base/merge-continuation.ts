/** the command a merged base names next */
import { continuedResultSchema, reviewContinuation, type ContinuedResult, type ReviewContinuation } from "../review-gate/core/review-continuation.js";
import { BaseMergeResultSchema, type BaseMergeResult } from "./merge.js";

/** a clean base restarts whichever reconcile step invoked the merge, which the base verb does not know */
export const BASE_MERGE_KEPT = ["skipped-clean"] as const;
export const BaseMergePrintedResultSchema = continuedResultSchema(BaseMergeResultSchema, { kept: BASE_MERGE_KEPT });

/** a merged base is checked at the merged head before anything else reads it */
export function continueBaseMerge(result: BaseMergeResult): ContinuedResult<BaseMergeResult> {
  if (result.state !== "merged") return result;
  return { ...result, continuation: baseMergeCheckContinuation(result) };
}

/** name the new-head check and any dependency reinstall the merge requires first */
export function baseMergeCheckContinuation(result: Pick<Extract<BaseMergeResult, { state: "merged" }>,
  "expectedHead" | "dependencyChange">): ReviewContinuation {
  return reviewContinuation({ invariant: "The base is merged into the head.",
    correction: result.dependencyChange === null ? "Check the merged head" : "Reinstall dependencies, then check the merged head",
    argv: ["arc", "check", "new-head", "--from", result.expectedHead] });
}
