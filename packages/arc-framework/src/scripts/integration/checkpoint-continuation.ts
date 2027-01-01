/** the merge a ready checkpoint names next, and the check a merged base needs first */
import { continuedResultSchema, reviewContinuation, type ContinuedResult } from "../review-gate/core/review-continuation.js";
import { IntegrationCheckpointResultSchema, type IntegrationCheckpointResult } from "./checkpoint.js";
import { reconciledCheckRemedy } from "./checkpoint-reconcile-result.js";

/** the Candidate path's publication and convergence steps name their own actions */
export const CHECKPOINT_KEPT = ["candidate-publication-required", "blocked run-convergence-verification"] as const;
export const IntegrationCheckpointPrintedResultSchema = continuedResultSchema(IntegrationCheckpointResultSchema,
  { kept: CHECKPOINT_KEPT });

/** a ready checkpoint asks the Owner, whose approval runs the merge it binds; a merged base is checked before its review */
export function continueCheckpoint(result: IntegrationCheckpointResult): ContinuedResult<IntegrationCheckpointResult> {
  if (result.state === "reconciled") return { ...result, continuation: reviewContinuation(reconciledCheckRemedy(result.payload)) };
  if (result.state !== "ready") return result;
  const handle = result.payload.checkpointHandle;
  const mergeCondition = result.payload.mergeMethod.stackPosition === "non-delivery" ? "merge method" : "merge policy";
  const lifetime = `Use it while the approved head, change request, lifecycle, settlement and ${mergeCondition} still match. `
    + "Merge rechecks base movement and current review, and can use the same handle after a clean base advance. "
    + "Keep it to retry the landed merge's remaining effects.";
  return { ...result, continuation: reviewContinuation({ invariant: "The head is ready to merge.",
    correction: "With the Owner's approval, merge it", argv: ["arc", "integrate", "merge", result.workUnit, "--checkpoint", handle],
    reference: { value: handle, lifetime } }) };
}
