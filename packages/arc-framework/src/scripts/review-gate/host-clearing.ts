/** what clears a host's answer that does not allow a merge, in the words every step that shows one uses */

import type { HostMergeOutcome } from "./host-merge-reading.js";
import { describeMergeWithoutReview } from "./merge-without-review.js";

/** an answer that does not allow the merge now, and calls for no base merge */
export type HeldOutcome = Extract<HostMergeOutcome, { outcome: "wait" | "stop" | "retry" }>;

/** what clears each reason whose detail does not say it already */
const CLEARING: Partial<Record<NonNullable<HeldOutcome["reason"]>, string>> = {
  "host-state-unrecognized": "Check the pull request on GitHub, and clear what it reports there.",
  "pull-request-draft": "Mark it ready for review on GitHub.",
  "rebase-unavailable": "Push a head it can rebase, or set `merge.strategy` to another method the branch allows.",
};

/** say what clears an answer that does not allow the merge, where its detail does not say it already */
export function describeHostClearing({ outcome: { reason, findings }, mergeLock, workItem }: {
  outcome: Pick<HeldOutcome, "reason" | "findings">; mergeLock: "draft" | "none"; workItem: "errand" | "design-unit";
}): string[] {
  if (findings.some(({ kind }) => kind === "review-required")) return [describeMergeWithoutReview({ workItem, mergeLock })];
  const clearing = reason === undefined ? undefined : CLEARING[reason];
  return clearing === undefined ? [] : [clearing];
}
