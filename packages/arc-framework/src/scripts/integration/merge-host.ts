/** the host's answer on an approved merge, read last before it is sent, and what each answer gives the merge command */

import type { AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { RequiredCheck, RequiredChecksObservationResult } from "../review-gate/checks-await.js";
import { describeHostClearing, type HeldOutcome } from "../review-gate/host-clearing.js";
import { listFew, readForHold, type HostHoldFinding } from "../review-gate/host-hold.js";
import type { HostMergeOutcome } from "../review-gate/host-merge-reading.js";
import type { HostMergeVerdict } from "../review-gate/host-merge-verdict.js";
import type { MergeMethod } from "../review-gate/merge-method.js";
import { askHost, type CheckpointHostAnswer, type CheckpointHostMergePort } from "./checkpoint-host-merge.js";
import type { CheckpointMovementObservation } from "./checkpoint.js";
import type { IntegrationFinalPlan, IntegrationMergeRequest, IntegrationMergeTarget } from "./merge.js";
import { spineRemedy } from "./spine-refusal.js";

/** the host reads a checkpoint makes, and whether Git shows that the head contains its base */
export interface MergeHostPort extends CheckpointHostMergePort {
  /** null where Git cannot tell */
  readHeadContainsBase(base: string, head: string): Promise<boolean | null>;
}

/** an approved merge, with the final plan its attempt made */
export interface PlannedMerge {
  request: IntegrationMergeRequest;
  target: IntegrationMergeTarget;
  method: MergeMethod;
  final: Extract<IntegrationFinalPlan, { status: "available" }>;
}

interface HostEvidence {
  verdict?: HostMergeVerdict;
  findings: HostHoldFinding[];
  unread: string[];
  otherRules: string[];
}

type AwaitedChecks = { checks: RequiredCheck[]; diagnosticFailures: RequiredCheck[] } & (
  | { observationKind: "pending" }
  | { observationKind: "unavailable"; cause: "provider" | "aborted" | "deadline"; detail: string }
);

/** the stops that sending the same merge again cannot clear */
const ENDS_ATTEMPT: ReadonlySet<HeldOutcome["reason"]> = new Set(["host-state-unrecognized", "rebase-unavailable"]);
/** what a stopped merge tells the reader to do last */
export const SEND_AGAIN = "To try again, re-run the merge";
const NOTHING_FOUND = { findings: [], unread: [], otherRules: [] };

const AWAITED = {
  pending: { reason: "checks-pending", invariant: "Required checks must settle on the exact approved target before merge.",
    correction: "Retry the same checkpoint after external check progress" },
  unavailable: { reason: "checks-unavailable", invariant: "Required checks must be observable on the exact approved target before merge.",
    correction: "Retry the same checkpoint after host evidence is available" },
} as const;

/** a message on one line and at a length a result can carry, or what to say where there is none */
export function boundedDetail(value: unknown, fallback: string): string {
  const detail = (typeof value === "string" ? value : "").replace(/\s+/gu, " ").trim();
  return (detail || fallback).slice(0, 4_096);
}

/** what every result of the merge command opens with */
export function resultFrame({ workUnit }: IntegrationMergeRequest) {
  return { schemaVersion: 1, mode: "integrate-merge", workUnit } as const;
}

/** the merge command on the same checkpoint */
export function sendAgainArgv({ workUnit, checkpointHandle }: IntegrationMergeRequest): string[] {
  return ["arc", "integrate", "merge", workUnit, "--checkpoint", checkpointHandle];
}

/** ask the host about the merge, with the step's own check reading where it took one */
export async function readMergeHost({ target, method, final }: PlannedMerge,
  reading: { lockLifted: boolean; checks?: RequiredChecksObservationResult }, port: MergeHostPort): Promise<CheckpointHostAnswer> {
  const { repository, pullRequest, headSha, baseRef } = target;
  const headContainsBase = await port.readHeadContainsBase(final.baseOid, headSha);
  return askHost({ target: { repository, pullRequest, headSha, baseRef }, method, headContainsBase, ...reading }, port);
}

/** the result that waits on checks, which the same approval reads again */
export function describeAwaitedChecks({ request, target, baseOid }: { request: IntegrationMergeRequest; target: IntegrationMergeTarget;
  baseOid: string | null }, awaited: AwaitedChecks, detail: string, evidence?: HostEvidence) {
  const { reason, invariant, correction } = AWAITED[awaited.observationKind];
  return {
    ...resultFrame(request), state: "awaiting-checks", nextAction: "retry", reason, detail,
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: baseOid },
    payload: { checkpointHandle: request.checkpointHandle, approvedHead: target.headSha, approvedTarget: target, ...awaited, ...evidence,
      retry: spineRemedy(invariant, correction, sendAgainArgv(request)) },
  };
}

type WorkItem = Parameters<typeof describeHostClearing>[0]["workItem"];
/** an answer that holds the merge */
export type HeldAnswer = CheckpointHostAnswer & { outcome: HeldOutcome };

/** the part of an answer that a result carries as it is */
export function hostEvidence({ verdict, findings, unread, otherRules }: HeldOutcome): HostEvidence {
  return { verdict, findings, unread, otherRules };
}

/** whether sending the same merge again cannot help */
export function endsAttempt({ reason }: HeldOutcome): boolean {
  return ENDS_ATTEMPT.has(reason);
}

/** the checks an answer waits for */
export function unfinishedChecks({ findings }: HeldOutcome): RequiredCheck[] {
  return findings.flatMap(finding => finding.kind === "check-unfinished" && finding.check !== null ? [finding.check] : []);
}

/** say which run each failed check failed in, where its reading names one, then what clears the answer */
export function describeHeldAnswer(answer: HeldAnswer, workItem: WorkItem): string[] {
  const failedRuns = answer.outcome.findings.flatMap(finding => finding.kind === "check-failed" && finding.check.witness !== undefined
    ? [`${finding.check.name} failed in run ${finding.check.witness.runId}, attempt ${finding.check.witness.attempt}.`] : []);
  return [...listFew(failedRuns, count => `The JSON result names the runs of ${count} more failed ${count === 1 ? "check" : "checks"}.`),
    ...describeHostClearing({ ...answer, workItem })];
}

/** the result for a merge the host does not allow now: it names each finding, what clears it and the same merge to send again */
export function describeHeldMerge({ request, target, final: { baseOid } }: PlannedMerge,
  answer: HeldAnswer, checks?: RequiredChecksObservationResult) {
  const { outcome } = answer, { detail } = outcome;
  const evidence = hostEvidence(outcome);
  if (outcome.outcome === "wait") {
    return describeAwaitedChecks({ request, target, baseOid }, { observationKind: "pending", checks: unfinishedChecks(outcome),
      diagnosticFailures: checks?.state === "pending" ? checks.diagnosticFailures : [] }, detail, evidence);
  }
  if (outcome.reason === "checks-unavailable" && checks?.state === "unavailable") {
    return describeAwaitedChecks({ request, target, baseOid }, { observationKind: "unavailable", cause: checks.cause, detail: checks.detail,
      checks: checks.checks, diagnosticFailures: checks.diagnosticFailures }, checks.detail, evidence);
  }
  return {
    ...resultFrame(request), state: "blocked", nextAction: endsAttempt(outcome) ? "stop" : "retry",
    reason: outcome.outcome === "stop" ? outcome.reason : "host-pending", detail,
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: baseOid },
    remedy: spineRemedy(detail, [...describeHeldAnswer(answer, "design-unit"), SEND_AGAIN].join(" "), sendAgainArgv(request)),
    payload: { checkpointHandle: request.checkpointHandle, target, baseOid, ...evidence, detail },
  };
}

interface RefusalExplanation { evidence: HostEvidence; says: string[]; ends: boolean }

/** what the host's answer says about a merge it refused, beside its own message */
function explainAnswer({ outcome, mergeLock }: CheckpointHostAnswer, workItem: WorkItem): RefusalExplanation {
  switch (outcome.outcome) {
    case "proceed": return { evidence: { verdict: outcome.verdict, ...NOTHING_FOUND }, says: ["Resolve what the host reported."], ends: false };
    case "reconcile": return { evidence: { verdict: outcome.verdict, ...NOTHING_FOUND }, says: [outcome.detail], ends: false };
    case "target-moved": return { evidence: NOTHING_FOUND, says: [outcome.detail], ends: false };
    case "wait":
    case "stop":
    case "retry": return { evidence: hostEvidence(outcome), ends: endsAttempt(outcome),
      says: [outcome.detail, ...describeHeldAnswer({ outcome, mergeLock }, workItem)] };
  }
}

/** ask the host once more about a merge it refused, and say what explains that or why it could not be asked */
export async function explainRefusal(ask: () => Promise<CheckpointHostAnswer>, workItem: WorkItem): Promise<RefusalExplanation> {
  const { value: answer, unread } = await readForHold("the host's verdict", ask);
  return answer === null ? { evidence: { ...NOTHING_FOUND, unread }, says: unread, ends: false } : explainAnswer(answer, workItem);
}

/** the result for a merge the host refused with nothing moved: its own message, explained by one more read of its verdict */
export async function describeRefusedMerge(merge: PlannedMerge, refused: { detail: string; observation: CheckpointMovementObservation;
  acceptedRisk?: AcceptedReviewRisk }, port: MergeHostPort) {
  const { request, target, final: { baseOid } } = merge;
  const { evidence, says, ends } = await explainRefusal(() => readMergeHost(merge, { lockLifted: false }, port), "design-unit");
  const { detail, observation, acceptedRisk } = refused;
  return {
    ...resultFrame(request), state: "blocked", nextAction: ends ? "stop" : "retry", reason: "host-refused", detail,
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: baseOid },
    remedy: spineRemedy("The host must accept the exact approved-head merge under its configured policy.", [...says, SEND_AGAIN].join(" "),
      sendAgainArgv(request)),
    payload: { checkpointHandle: request.checkpointHandle, target, baseOid, detail, observation, ...evidence,
      ...(acceptedRisk === undefined ? {} : { acceptedRisk }) },
  };
}

/** what a pull request that moved shows: the target the host reported, beside the member of the approval that differs */
export function describeMovedTarget(target: IntegrationMergeTarget, moved: Extract<HostMergeOutcome, { outcome: "target-moved" }>):
{ liveTarget: IntegrationMergeTarget; detail: string } & Record<string, unknown> {
  const { detail } = moved;
  switch (moved.difference) {
    case "head": return { detail, liveTarget: { ...target, headSha: moved.actual }, approvedHead: target.headSha, actualHead: moved.actual };
    case "repository": return { detail, liveTarget: { ...target, repository: moved.actual }, approvedRepository: target.repository,
      actualRepository: moved.actual };
    case "change-request": return { detail, liveTarget: { ...target, pullRequest: moved.actual } };
    case "base-ref": return { detail, liveTarget: { ...target, baseRef: moved.actual } };
  }
}
