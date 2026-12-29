/** the commands the change request's and the required checks' results name next */
import type { z } from "zod";
import { continuedResultSchema, isOrdinaryResult, reviewContinuation, type ContinuedResult }
  from "./core/review-continuation.js";
import { ChangeRequestResolveResultSchema, type ChangeRequestResolveResult } from "./change-request.js";
import { ChecksAwaitCommandResultSchema } from "./checks-await.js";

/** a request merged at an older head leaves the newer head to the vehicle's own reconcile, which this verb cannot name */
export const CHANGE_REQUEST_RESOLVE_KEPT = ["merged-stale-head"] as const;

export const ChangeRequestResolvePrintedResultSchema = continuedResultSchema(ChangeRequestResolveResultSchema,
  { kept: CHANGE_REQUEST_RESOLVE_KEPT });
export const ChecksAwaitPrintedResultSchema = continuedResultSchema(ChecksAwaitCommandResultSchema);

/** an open request at the exact head continues with that head's review status */
export function continueChangeRequestResolve(result: ChangeRequestResolveResult): ContinuedResult<ChangeRequestResolveResult> {
  if (result.state !== "open") return result;
  return { ...result, continuation: reviewContinuation({
    invariant: `Pull request #${result.candidate.number} is open at ${result.targetRef.headSha}.`,
    correction: "Read its review status", argv: ["arc", "review", "status", "--target", JSON.stringify(result.targetRef)] }) };
}

type ChecksResult = z.infer<typeof ChecksAwaitCommandResultSchema>;
/** a pending or unavailable observation waits again on the same exact head */
export function continueChecksAwait(result: ChecksResult): ContinuedResult<ChecksResult> {
  if (!isOrdinaryResult(result) || (result.state !== "pending" && result.state !== "unavailable")) return result;
  const { repository, pullRequest, headSha } = result;
  return { ...result, continuation: reviewContinuation({
    invariant: result.state === "pending" ? "Required checks are still running at this head."
      : "The host's checks could not be read.",
    correction: "Wait on them again", argv: ["arc", "review", "checks", "await", "--repository", repository,
      "--pull-request", String(pullRequest), "--head-sha", headSha] }) };
}
