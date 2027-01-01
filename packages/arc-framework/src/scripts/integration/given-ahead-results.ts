/** the results that only a merge given ahead gets, each built from the request as it was submitted */
import { mergeWordAskArgv } from "../../lib/merge-word/command-lines.js";
import { errandResultFrame, exactRetry, type AskedErrandMerge } from "./errand-merge-host.js";
import { ErrandMergeResultSchema, type ErrandMergeResult } from "./errand-merge.js";
import { sortConditions, type FailedCondition, type UnreadCondition } from "./given-ahead-answers.js";
import { judgeHostFindings, type GivenAheadConditions } from "./given-ahead-conditions.js";
import { errandPolicyAskedAgain } from "./merge-approval-measure.js";
import type { IntegrationMergeTarget } from "./merge.js";
import { spineRemedy } from "./spine-refusal.js";

/** the pull request and the base a result goes by, or nulls where none was read yet */
export interface ReadCoordinates { readonly observedTarget: IntegrationMergeTarget | null; readonly observedBaseOid: string | null }

const NOTHING_READ: ReadCoordinates = { observedTarget: null, observedBaseOid: null };

/** the result that the merge has to be asked for */
export function approvalNeeded(run: AskedErrandMerge, conditions: readonly FailedCondition[], coordinates = NOTHING_READ): ErrandMergeResult {
  return ErrandMergeResultSchema.parse({
    ...errandResultFrame(run), state: "approval-needed", nextAction: "request-approval", conditions, coordinates,
    detail: "This merge can't go by an approval given ahead, so the person has to be asked for it.",
    continuation: askFirst(run),
  });
}

/** the step of every result that has the merge asked for. it ends each approval given before, so none stands past the ask. */
function askFirst({ submitted: { identity: { slug } } }: AskedErrandMerge) {
  return { kind: "remedy", remedy: spineRemedy("A merge that can't go by an approval given ahead needs the person's own answer.",
    "Record that the person is being asked, then ask for the merge as usual", mergeWordAskArgv(slug, "other")) } as const;
}

/** the result that something could not be read, which ends no approval and asks nobody */
export function conditionsUnread(run: AskedErrandMerge, conditions: readonly UnreadCondition[], coordinates = NOTHING_READ): ErrandMergeResult {
  return ErrandMergeResultSchema.parse({
    ...errandResultFrame(run), state: "conditions-unread", nextAction: "retry", conditions, coordinates,
    detail: "Something this merge depends on could not be read, so nothing was sent and nobody has to be asked.",
    continuation: exactRetry(run, "An approval given ahead outlives a read that failed.", "Make each repair that is named, then run the same request again"),
  });
}

/**
 * give the result for conditions that did not all pass. one that failed has the merge asked for whatever else could not
 * be read, since no repair of a read would save the merge.
 */
export function unmetConditions(run: AskedErrandMerge, conditions: GivenAheadConditions, coordinates: ReadCoordinates): ErrandMergeResult {
  const { failed, unread } = sortConditions(conditions);
  return failed.length > 0 ? approvalNeeded(run, failed, coordinates) : conditionsUnread(run, unread, coordinates);
}

/**
 * give the result for a stop that today's reads made while the draft lock was on. a check or a review on the host that
 * failed has the merge asked for, and any other stop stands as it is.
 */
export function stoppedWhileLocked(run: AskedErrandMerge, stopped: ErrandMergeResult): ErrandMergeResult {
  if (stopped.state !== "host-rules-unmet") return stopped;
  const { failed } = sortConditions(judgeHostFindings(stopped.findings));
  return failed.length > 0 ? approvalNeeded(run, failed, stopped.coordinates) : stopped;
}

/**
 * finish a result that has the merge approved again, and leave any other as it is. one that today's request gets too takes
 * the ask as its step, and once an approval was found, a policy that changed counts beside whatever else did.
 * @param policy - the fingerprint the method was last resolved under, where it was resolved
 */
export function askAgain(run: AskedErrandMerge, result: ErrandMergeResult, policy?: string): ErrandMergeResult {
  if (result.nextAction !== "request-approval") return result;
  const asked = result.state === "invalidated" ? { ...result, continuation: askFirst(run) } : result, { completed } = run;
  return completed === undefined || policy === undefined || policy === completed.mergeMethod.policyFingerprint ? asked
    : { ...asked, approvalAskedAgain: errandPolicyAskedAgain(completed, result.approvalAskedAgain) };
}
