/** the commands the change request's and the required checks' results name next */
import type { z } from "zod";
import { continuedResultSchema, reviewContinuation, type ContinuedResult }
  from "./core/review-continuation.js";
import { ChangeRequestResolveResultSchema, type ChangeRequestResolveResult } from "./change-request.js";
import { ChecksAwaitCommandResultSchema } from "./checks-await.js";
import type { RequiredChecksObservationInput } from "./required-check.js";
import { spineRemedy, type SpineRemedy } from "../integration/spine-refusal.js";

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

/** what the call asked of the wait, in the words of its options */
export interface ChecksAwaitChoices {
  forMerge?: true;
  timeoutMs?: string;
  pollIntervalMs?: string;
}

/** the command that waits on one head: a wait for a merge keeps the call's options, and one on the checks alone names its head */
export function checksAwaitArgv(
  { repository, pullRequest, headSha }: RequiredChecksObservationInput, { forMerge, timeoutMs, pollIntervalMs }: ChecksAwaitChoices,
): string[] {
  const argv = ["arc", "review", "checks", "await", "--repository", repository, "--pull-request", String(pullRequest),
    "--head-sha", headSha];
  if (forMerge !== true) return argv;
  return [...argv, "--for-merge", ...(timeoutMs === undefined ? [] : ["--timeout-ms", timeoutMs]),
    ...(pollIntervalMs === undefined ? [] : ["--poll-interval-ms", pollIntervalMs])];
}

type ChecksResult = z.infer<typeof ChecksAwaitCommandResultSchema>;
type Guidance = Pick<Parameters<typeof reviewContinuation>[0], "invariant" | "correction">;

const CHECKS_AGAIN: Partial<Record<ChecksResult["state"], Guidance>> = {
  pending: { invariant: "Required checks are still running at this head.", correction: "Wait on them again" },
  unavailable: { invariant: "The host's checks could not be read.", correction: "Wait on them again" },
};

const MERGE_AGAIN: Partial<Record<ChecksResult["state"], Guidance>> = {
  pending: { invariant: "An unfinished check holds the merge.", correction: "Wait again" },
  unavailable: { invariant: "ARC could not read whether the merge can go through.", correction: "Wait again" },
  failed: { invariant: "A failed check holds the merge.", correction: "Fix the failure and rerun the check, then wait again" },
};

/** name the wait to run again after a pending or unavailable result, and after a failed check that holds a merge */
export function continueChecksAwait(result: ChecksResult, choices: ChecksAwaitChoices = {}): ContinuedResult<ChecksResult> {
  const guidance = (choices.forMerge === true ? MERGE_AGAIN : CHECKS_AGAIN)[result.state];
  if (guidance === undefined || result.state === "blocked") return result;
  return { ...result, continuation: reviewContinuation({ ...guidance, argv: checksAwaitArgv(result, choices) }) };
}

/** name the wait to run again where the wait itself failed */
export function checksAwaitRemedy(target: RequiredChecksObservationInput, choices: ChecksAwaitChoices): SpineRemedy {
  const argv = checksAwaitArgv(target, choices);
  return choices.forMerge === true
    ? spineRemedy("A wait for a merge must be able to read the host and the project's merge lock.",
      "Repair what the detail names, then re-run", argv)
    : spineRemedy("Required-check status must be readable for the exact target.",
      "Resolve the host read failure, then re-run", argv);
}
