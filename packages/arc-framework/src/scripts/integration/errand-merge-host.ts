/** the host's answer on an approved Errand's merge, read last before it is sent, and what each answer gives the merge command */

import type { CanonicalDigest } from "../../lib/kernel/index.js";
import type { AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { RequiredChecksObservationResult } from "../review-gate/checks-await.js";
import type { MergeMethod } from "../review-gate/merge-method.js";
import { askHost, type CheckpointHostAnswer, type CheckpointHostMergePort } from "./checkpoint-host-merge.js";
import type { ErrandMergeFinalPlan, ErrandMergeRequest } from "./errand-merge.js";
import type { GivenAheadMergeRequest } from "./errand-merge-word.js";
import {
  boundedDetail, describeHeldAnswer, endsAttempt, explainRefusal, hostEvidence, SEND_AGAIN, unfinishedChecks, type HeldAnswer,
} from "./merge-host.js";
import type { IntegrationMergeTarget } from "./merge.js";
import { spineRemedy } from "./spine-refusal.js";

/**
 * a merge as the command was asked for it. a result repeats this request and no other, so a merge that goes by a stored
 * approval is never printed with the method that approval gave it, which would let it run without one.
 */
export interface AskedErrandMerge {
  readonly submitted: ErrandMergeRequest | GivenAheadMergeRequest;
  /** the same merge with its method, once that is known. only the step that merges the base in prints it. */
  readonly completed?: ErrandMergeRequest;
}

/** a merge whose method is known, which is what the command compares and sends */
export interface ErrandMergeRun extends AskedErrandMerge {
  readonly completed: ErrandMergeRequest;
}

/** an approved Errand's merge, with the final plan its attempt made */
export interface PlannedErrandMerge {
  run: ErrandMergeRun;
  target: IntegrationMergeTarget;
  method: MergeMethod;
  /** the host policy the method was resolved under, which can change while the method still holds */
  policyFingerprint: CanonicalDigest;
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>;
}

/** what every result of the merge command opens with */
export function errandResultFrame({ submitted: { identity, approvedTarget, lane } }: AskedErrandMerge) {
  return { schemaVersion: 1, mode: "errand-merge", identity, approvedTarget, lane } as const;
}

/** the merge command, which reads its request on standard input */
export function errandMergeArgv({ identity }: Pick<ErrandMergeRequest, "identity">): string[] {
  return ["arc", "errand", "merge", identity.slug, "-", "--json"];
}

/** the command that runs the merge again, with the request it was asked for by */
export function mergeAgain({ submitted }: AskedErrandMerge) {
  return { argv: errandMergeArgv(submitted), stdin: submitted };
}

/** the same request to run again */
export function exactRetry(run: AskedErrandMerge, invariant: string, correction: string) {
  const { argv, stdin } = mergeAgain(run);
  return { kind: "remedy", remedy: spineRemedy(invariant, correction, argv, stdin) } as const;
}

/** ask the host about the merge, with the step's own check reading where it took one */
export function askErrandHost({ target, method, final }: PlannedErrandMerge,
  reading: { lockLifted: boolean; checks?: RequiredChecksObservationResult }, port: CheckpointHostMergePort): Promise<CheckpointHostAnswer> {
  const { repository, pullRequest, headSha, baseRef } = target;
  return askHost({ target: { repository, pullRequest, headSha, baseRef }, method, headContainsBase: final.headContainsBase ?? null, ...reading }, port);
}

/** the result for a merge the host does not allow now: it names each finding, what clears it and the same request to run again */
export function describeHeldErrandMerge({ run, target, final: { baseOid } }: PlannedErrandMerge, answer: HeldAnswer,
  checks?: RequiredChecksObservationResult) {
  const { outcome } = answer, detail = boundedDetail(outcome.detail, "The host does not allow this merge now.");
  const frame = { ...errandResultFrame(run), nextAction: "retry", detail, coordinates: { observedTarget: target, observedBaseOid: baseOid },
    ...hostEvidence(outcome) };
  const awaiting = { ...frame, state: "awaiting-checks",
    continuation: exactRetry(run, "Required checks must settle on the exact approved Errand head before merge.", "Retry after external check progress") };
  if (outcome.outcome === "wait") return { ...awaiting, reason: "checks-pending", availabilityCause: null, checks: unfinishedChecks(outcome),
    diagnosticFailures: checks?.state === "pending" ? checks.diagnosticFailures : [] };
  if (outcome.reason === "checks-unavailable" && checks?.state === "unavailable") return { ...awaiting, reason: "checks-unavailable",
    detail: boundedDetail(checks.detail, detail), availabilityCause: checks.cause, checks: checks.checks, diagnosticFailures: checks.diagnosticFailures };
  const continuation = exactRetry(run, detail, [...describeHeldAnswer(answer, "errand"), SEND_AGAIN].join(" "));
  return outcome.outcome === "stop"
    ? { ...frame, state: "host-rules-unmet", nextAction: endsAttempt(outcome) ? "stop" : "retry", reason: outcome.reason, continuation }
    : { ...frame, state: "host-pending", reason: "host-admission-unresolved", continuation };
}

/** the result for a merge the host refused with nothing moved: its own message, explained by one more read of its verdict */
export async function describeRefusedErrandMerge(merge: PlannedErrandMerge, refused: { detail: string; acceptedRisk?: AcceptedReviewRisk },
  port: CheckpointHostMergePort) {
  const { run, target, final: { baseOid } } = merge, { detail, acceptedRisk } = refused;
  const { evidence, says, ends } = await explainRefusal(() => askErrandHost(merge, { lockLifted: false }, port), "errand");
  return {
    ...errandResultFrame(run), state: "host-refused", nextAction: ends ? "stop" : "retry", reason: "host-refused", detail,
    coordinates: { observedTarget: target, observedBaseOid: baseOid }, ...evidence, ...(acceptedRisk === undefined ? {} : { acceptedRisk }),
    continuation: exactRetry(run, "The host must accept the exact approved Errand target under its configured policy.", [...says, SEND_AGAIN].join(" ")),
  };
}
