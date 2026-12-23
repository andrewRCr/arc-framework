/** the merge a ready checkpoint names next */
import { continuedResultSchema, reviewContinuation, type ContinuedResult } from "../review-gate/core/review-continuation.js";
import { IntegrationCheckpointResultSchema, type IntegrationCheckpointResult } from "./checkpoint.js";

/** the Candidate path's publication and convergence steps name their own actions */
export const CHECKPOINT_KEPT = ["candidate-publication-required", "blocked run-convergence-verification"] as const;
export const IntegrationCheckpointPrintedResultSchema = continuedResultSchema(IntegrationCheckpointResultSchema,
  { kept: CHECKPOINT_KEPT });

const CHECKPOINT_LIFETIME = "It binds the checkpoint's base, head and review facts; the merge refuses it once any moves.";

/** a ready checkpoint asks the Owner, whose approval runs the merge it binds */
export function continueCheckpoint(result: IntegrationCheckpointResult): ContinuedResult<IntegrationCheckpointResult> {
  if (result.state !== "ready") return result;
  const handle = result.payload.checkpointHandle;
  return { ...result, continuation: reviewContinuation({ invariant: "The head is ready to merge.",
    correction: "With the Owner's approval, merge it", argv: ["arc", "integrate", "merge", result.workUnit, "--checkpoint", handle],
    reference: { value: handle, lifetime: CHECKPOINT_LIFETIME } }) };
}
