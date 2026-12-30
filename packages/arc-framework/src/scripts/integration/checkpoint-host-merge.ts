/** the host's own answer on a checkpoint's merge, read last before its handle, and what each stop tells the reader */

import { z } from "zod";

import type { RequiredChecksObservationResult } from "../review-gate/checks-await.js";
import { HostHoldFindingSchema, type HostHoldPorts } from "../review-gate/host-hold.js";
import { readHostMerge, type HostMergeInput, type HostMergeOutcome } from "../review-gate/host-merge-reading.js";
import { HostMergeVerdictSchema } from "../review-gate/host-merge-verdict.js";
import type { MergeMethod } from "../review-gate/merge-method.js";
import { describeMergeWithoutReview } from "../review-gate/merge-without-review.js";
import type { CheckpointMovementObservation, CheckpointReadyComposition } from "./checkpoint.js";
import { checkpointResumeArgv, spineRemedy, type SpineRemedy } from "./spine-refusal.js";

const TextSchema = z.string().trim().min(1);
const HOST_READ_TIMEOUT_MS = 60_000;

/** the stops that only the host's answer gives */
export const CHECKPOINT_HOST_REASONS = [
  "host-rules-unmet", "host-state-unrecognized", "pull-request-draft", "rebase-unavailable",
] as const;

/** what the host answered about a merge it does not allow now, and what ARC could find out about it */
export const CheckpointHostEvidenceSchema = z.strictObject({
  verdict: HostMergeVerdictSchema,
  findings: z.array(HostHoldFindingSchema),
  unread: z.array(TextSchema),
  otherRules: z.array(TextSchema),
  detail: TextSchema,
});

/** what the checkpoint's last read of the host needs: its ports for one published head, and the configured merge lock */
export interface CheckpointHostMergePort {
  openPorts(publishedHead: string): HostHoldPorts;
  readMergeLock(): Promise<"draft" | "none">;
}

/** the host's answer, with the lock it was read under */
export interface CheckpointHostAnswer {
  outcome: HostMergeOutcome;
  mergeLock: "draft" | "none";
}

/** an answer that does not allow the merge now, and calls for no base merge */
export type HeldOutcome = Extract<HostMergeOutcome, { outcome: "wait" | "stop" | "retry" }>;
type CheckpointHostReason = typeof CHECKPOINT_HOST_REASONS[number] | "host-pending";

/** a stop's own fields, for the checkpoint to place under its frame */
type CheckpointHostStop = { detail: string; remedy: SpineRemedy } & (
  | { reason: CheckpointHostReason; payload: z.infer<typeof CheckpointHostEvidenceSchema> }
  | { reason: "composition-unavailable" }
);

/** ask the host about one merge, under the configured lock and within one time limit */
export async function askHost(input: Omit<HostMergeInput, "mergeLock">, port: CheckpointHostMergePort): Promise<CheckpointHostAnswer> {
  const mergeLock = await port.readMergeLock();
  const outcome = await readHostMerge({ ...input, mergeLock }, port.openPorts(input.target.headSha), AbortSignal.timeout(HOST_READ_TIMEOUT_MS));
  return { outcome, mergeLock };
}

/** ask the host about the merge a composition would offer, with the check reading that composition took */
export async function readCheckpointHostMerge({ composition, checks, method, headContainsBase }: {
  composition: CheckpointReadyComposition;
  checks: RequiredChecksObservationResult;
  method: MergeMethod;
  headContainsBase: boolean;
}, port: CheckpointHostMergePort): Promise<CheckpointHostAnswer> {
  const { approvedHead: headSha, statusSummary: { changeRequest: { repository, pullRequest, baseRef } } } = composition;
  return askHost({ target: { repository, pullRequest, headSha, baseRef }, method, headContainsBase, lockLifted: false, checks }, port);
}

/** what clears each of the host's own reasons whose detail does not say it already */
const CLEARING: Partial<Record<NonNullable<HeldOutcome["reason"]>, string>> = {
  "host-state-unrecognized": "Check the pull request on GitHub, and clear what it reports there.",
  "pull-request-draft": "Mark it ready for review on GitHub.",
  "rebase-unavailable": "Push a head it can rebase, or set `merge.strategy` to another method the branch allows.",
};

/** say what clears an answer that does not allow the merge, where its detail does not say it already */
export function describeHostClearing({ outcome: { reason, findings }, mergeLock }: {
  outcome: HeldOutcome; mergeLock: "draft" | "none";
}): string[] {
  if (findings.some(({ kind }) => kind === "review-required")) return [describeMergeWithoutReview({ workItem: "design-unit", mergeLock })];
  const clearing = reason === undefined ? undefined : CLEARING[reason];
  return clearing === undefined ? [] : [clearing];
}

/** the observation of a head the host calls behind its base, as a plan makes it where the branch must contain its base */
export function observeBehindHead(observed: CheckpointMovementObservation, detail: string): CheckpointMovementObservation {
  const { repository, changeRequest, baseRef, base, head } = observed.admission;
  return { ...observed, admission: { repository, changeRequest, baseRef, base, head, state: "base-currentness-required", detail } };
}

/** the plan that observation gives */
export const BEHIND_HEAD_PLAN = { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" } as const;

/** the stop for the pull request's own runs, which decide where the branch names no check */
function ownRunsStop({ statusSummary }: CheckpointReadyComposition, workUnit: string): CheckpointHostStop {
  return {
    reason: "composition-unavailable",
    detail: statusSummary.requiredChecksDetail
      ?? `Checks on this head are ${statusSummary.requiredChecks}. Retry after the pull request's checks pass.`,
    remedy: spineRemedy("The pull request's required checks must pass on this head.",
      "Resolve the reported check condition, then retry the checkpoint", checkpointResumeArgv(workUnit)),
  };
}

/** compose the stop for a merge the host does not allow now, whose remedy names each finding and what clears it */
export function describeCheckpointHostStop(
  { outcome, mergeLock }: { outcome: HeldOutcome; mergeLock: "draft" | "none" }, composition: CheckpointReadyComposition, workUnit: string,
): CheckpointHostStop {
  const reason = outcome.reason ?? "host-pending";
  if (reason === "checks-pending" || reason === "checks-failed" || reason === "checks-unavailable") return ownRunsStop(composition, workUnit);
  const { verdict, findings, unread, otherRules, detail } = outcome;
  return {
    reason, detail, payload: { verdict, findings, unread, otherRules, detail },
    remedy: spineRemedy(detail, [...describeHostClearing({ outcome, mergeLock }), "To check again, re-run the checkpoint"].join(" "),
      checkpointResumeArgv(workUnit)),
  };
}

/** the ready checkpoint's check line: the host's verdict, with ARC's own reading as a note where the answer has one */
export function describeHostCheckLine({ note }: Extract<HostMergeOutcome, { outcome: "proceed" }>): { clean: boolean; evidence: string } {
  const allowed = "The host allows the merge.";
  if (note === undefined) return { clean: true, evidence: allowed };
  return { clean: false, evidence: note.startsWith(allowed) ? note : `${allowed} ${note}` };
}
