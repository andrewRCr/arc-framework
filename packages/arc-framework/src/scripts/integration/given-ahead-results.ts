/** the results that only a merge given ahead gets, each built from the request as it was submitted */
import { mergeWordAskArgv } from "../../lib/merge-word/command-lines.js";
import { errandResultFrame, exactRetry, type AskedErrandMerge } from "./errand-merge-host.js";
import { ErrandMergeResultSchema, type ErrandMergeResult } from "./errand-merge.js";
import { sortConditions, type FailedCondition, type UnreadCondition } from "./given-ahead-answers.js";
import type { GivenAheadConditions } from "./given-ahead-conditions.js";
import type { IntegrationMergeTarget } from "./merge.js";
import { spineRemedy } from "./spine-refusal.js";

/** the pull request and the base a result goes by, or nulls where none was read yet */
export interface ReadCoordinates { readonly observedTarget: IntegrationMergeTarget | null; readonly observedBaseOid: string | null }

const NOTHING_READ: ReadCoordinates = { observedTarget: null, observedBaseOid: null };

/** the result that the merge has to be asked for, whose step first ends every approval given before */
export function approvalNeeded(run: AskedErrandMerge, conditions: readonly FailedCondition[], coordinates = NOTHING_READ): ErrandMergeResult {
  return ErrandMergeResultSchema.parse({
    ...errandResultFrame(run), state: "approval-needed", nextAction: "request-approval", conditions, coordinates,
    detail: "This merge can't go by an approval given ahead, so the person has to be asked for it.",
    continuation: { kind: "remedy", remedy: spineRemedy("A merge that can't go by an approval given ahead needs the person's own answer.",
      "Record that the person is being asked, then ask for the merge as usual", mergeWordAskArgv(run.submitted.identity.slug, "other")) },
  });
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
