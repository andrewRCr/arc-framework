/** stable identities for the code requests a launch names */
import { canonicalDigest, type CanonicalDigest } from "../../../../kernel/index.js";
import type { ReviewOutcome } from "../outcome/schema.js";

type CodeReviewRequest =
  | { kind: "local"; operationId: string; evaluatorRequestId: string; logicalPass: number; retryGeneration: number }
  | { kind: "hosted"; hostedAdmissionId: string; logicalPass: number; retryGeneration: 0 };

/** derive the launch request ID before admitting the evaluator or provider request */
export function reviewLaunchRequestId(request: CodeReviewRequest): CanonicalDigest {
  return canonicalDigest({ domain: "arc.review.launch-request/v1", request });
}

/** reproduce the launch request ID from an immutable ending after pending records have been pruned */
export function reviewOutcomeLaunchRequestId(outcome: ReviewOutcome): CanonicalDigest | null {
  return reviewAttemptLaunchRequestId(outcome);
}

/** reproduce the same launch request ID from the admitted attempt's source-specific IDs */
export function reviewAttemptLaunchRequestId(attempt: Pick<ReviewOutcome, "logicalPass" | "retryGeneration"> &
  { local?: { operationId: string; requestId: string }; hosted?: { admission: { admissionId: string } } }): CanonicalDigest | null {
  const { logicalPass, retryGeneration, local, hosted } = attempt;
  if (hosted !== undefined) return reviewLaunchRequestId({
    kind: "hosted", hostedAdmissionId: hosted.admission.admissionId, logicalPass, retryGeneration: 0,
  });
  if (local === undefined) return null;
  return reviewLaunchRequestId({ kind: "local", operationId: local.operationId,
    evaluatorRequestId: local.requestId, logicalPass, retryGeneration });
}
