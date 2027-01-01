/** the host's own answer on a checkpoint's merge, read last before its handle, and what each stop tells the reader */

import { z } from "zod";

import type { RequiredChecksObservationResult } from "../review-gate/checks-await.js";
import { describeHostClearing, type HeldOutcome } from "../review-gate/host-clearing.js";
import { HostHoldFindingSchema, type HostHoldPorts } from "../review-gate/host-hold.js";
import { answerHostMergeInTime, type HostMergeAnswer, type HostMergeInput, type HostMergeOutcome } from "../review-gate/host-merge-reading.js";
import { HostMergeVerdictSchema } from "../review-gate/host-merge-verdict.js";
import type { MergeMethod } from "../review-gate/merge-method.js";
import type { CheckpointMovementObservation, CheckpointReadyComposition } from "./checkpoint.js";
import { checkpointResumeArgv, spineRemedy, type SpineRemedy } from "./spine-refusal.js";

const TextSchema = z.string().trim().min(1);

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

/** one reading of the head's checks: whole, for the host's verdict to be weighed with, and as a checkpoint shows it */
export interface CheckpointChecks {
  checkReading: RequiredChecksObservationResult;
  summary: Pick<CheckpointReadyComposition["statusSummary"], "requiredChecks" | "requiredChecksDetail" | "checkEvidence" | "hostRuns">;
}

/** the host's answer, with the check reading it weighed and the lock it was read under */
export interface CheckpointHostAnswer extends HostMergeAnswer {
  mergeLock: "draft" | "none";
}

type CheckpointHostReason = typeof CHECKPOINT_HOST_REASONS[number] | "host-pending";

/** a stop's own fields, for the checkpoint to place under its frame */
type CheckpointHostStop = { detail: string; remedy: SpineRemedy } & (
  | { reason: CheckpointHostReason; payload: z.infer<typeof CheckpointHostEvidenceSchema> }
  | { reason: "composition-unavailable" }
);

/** ask the host about one merge, under the configured lock and within one time limit */
export async function askHost(input: Omit<HostMergeInput, "mergeLock">, port: CheckpointHostMergePort): Promise<CheckpointHostAnswer> {
  const mergeLock = await port.readMergeLock();
  return { ...await answerHostMergeInTime({ ...input, mergeLock }, port.openPorts(input.target.headSha)), mergeLock };
}

/** show a later reading of the checks, and nothing that only the earlier one found */
function withChecks({ statusSummary, ...composition }: CheckpointReadyComposition, checks: CheckpointChecks["summary"]): CheckpointReadyComposition {
  const { lifecycle, changeRequest, hostReview } = statusSummary;
  return { ...composition, statusSummary: { lifecycle, changeRequest, ...(hostReview === undefined ? {} : { hostReview }), ...checks } };
}

/**
 * ask the host about the merge a composition would offer
 *
 * the composition's own check reading can be minutes old by now, so the checks are read again where they count, and the
 * returned composition shows that reading.
 */
export async function readCheckpointHostMerge({ composition, readChecks, method, headContainsBase }: {
  composition: CheckpointReadyComposition;
  readChecks: () => Promise<CheckpointChecks>;
  method: MergeMethod;
  headContainsBase: boolean;
}, port: CheckpointHostMergePort): Promise<CheckpointHostAnswer & { composition: CheckpointReadyComposition }> {
  const { approvedHead: headSha, statusSummary: { changeRequest: { repository, pullRequest, baseRef } } } = composition;
  const taken: CheckpointChecks[] = [];
  const answer = await askHost({ target: { repository, pullRequest, headSha, baseRef }, method, headContainsBase, lockLifted: false,
    checks: async () => {
      const read = await readChecks();
      taken.push(read);
      return read.checkReading;
    } }, port);
  const latest = taken.at(-1);
  return { ...answer, composition: latest === undefined ? composition : withChecks(composition, latest.summary) };
}

/** the observation of a head the host calls behind its base, as a plan makes it where the branch must contain its base */
export function observeBehindHead(observed: CheckpointMovementObservation, detail: string): CheckpointMovementObservation {
  const { repository, changeRequest, baseRef, base, head } = observed.admission;
  return { ...observed, admission: { repository, changeRequest, baseRef, base, head, state: "base-currentness-required", detail } };
}

/** the plan that observation gives */
export const BEHIND_HEAD_PLAN = { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" } as const;

/** the stop for the pull request's own runs, which decide where the branch names no check */
function ownRunsStop({ detail }: HeldOutcome, workUnit: string): CheckpointHostStop {
  return {
    reason: "composition-unavailable",
    detail,
    remedy: spineRemedy(detail, "Run the checkpoint again", checkpointResumeArgv(workUnit)),
  };
}

/** compose the stop for a merge the host does not allow now, whose remedy names each finding and what clears it */
export function describeCheckpointHostStop(
  { outcome, mergeLock }: { outcome: HeldOutcome; mergeLock: "draft" | "none" }, workUnit: string,
): CheckpointHostStop {
  const reason = outcome.reason ?? "host-pending";
  if (reason === "checks-pending" || reason === "checks-failed" || reason === "checks-unavailable") return ownRunsStop(outcome, workUnit);
  const { verdict, findings, unread, otherRules, detail } = outcome;
  return {
    reason, detail, payload: { verdict, findings, unread, otherRules, detail },
    remedy: spineRemedy(detail, [...describeHostClearing({ outcome, mergeLock, workItem: "design-unit" }), "To check again, re-run the checkpoint"].join(" "),
      checkpointResumeArgv(workUnit)),
  };
}

/** the ready checkpoint's check line: the host's verdict, with ARC's own reading as a note where the answer has one */
export function describeHostCheckLine({ note }: Extract<HostMergeOutcome, { outcome: "proceed" }>): { clean: boolean; evidence: string } {
  const allowed = "The host allows the merge.";
  if (note === undefined) return { clean: true, evidence: allowed };
  return { clean: false, evidence: note.startsWith(allowed) ? note : `${allowed} ${note}` };
}
