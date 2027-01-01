/** the wait for a merge, which lasts while an unfinished check, or an answer the host has yet to give, is all that is left */

import { boundedWait, type BoundedWaitClock } from "./bounded-wait.js";
import {
  FINAL_OBSERVATION_TIMEOUT_MS,
  noteUnreportedHead,
  observeRequiredChecks,
  type ChecksAwaitInput,
  type ChecksAwaitResult,
  type RequiredChecksObservationResult,
} from "./checks-await.js";
import type { HostHoldPorts } from "./host-hold.js";
import type { HostHoldFinding } from "./host-hold-finding.js";
import { HOST_OUT_OF_TIME, readHostMerge, type HostMergeOutcome } from "./host-merge-reading.js";
import type { MergeMethod } from "./merge-method.js";
import type { RequiredCheck, RequiredChecksObservationInput } from "./required-check.js";

type TargetMoved = Extract<HostMergeOutcome, { outcome: "target-moved" }>;

/** what one reading does to the wait: it ends it, or leaves the result to give if the limit comes first */
type MergeWaitStep =
  | { kind: "ended"; result: ChecksAwaitResult }
  | { kind: "goes-on"; atLimit: "pending" | "unavailable"; checks: RequiredCheck[]; detail: string };

/** read the head's checks, noting a head whose own runs are still unreported at the second reading in a row */
function createHeadChecksReader(target: RequiredChecksObservationInput, port: HostHoldPorts["checks"]) {
  let unreported = false;
  return async (signal: AbortSignal): Promise<RequiredChecksObservationResult> => {
    const reading = await observeRequiredChecks(target, { port, signal });
    // a reading that failed says nothing about whether a run reported
    if (reading.state === "unavailable") return reading;
    const noted = noteUnreportedHead(reading);
    const again = unreported && noted !== reading;
    unreported = noted !== reading;
    return again ? noted : reading;
  };
}

function foundChecks(findings: readonly HostHoldFinding[]): RequiredCheck[] {
  return findings.flatMap((finding) => {
    const check = finding.kind === "check-failed" || finding.kind === "check-unfinished" ? finding.check : null;
    return check === null ? [] : [check];
  });
}

function resultBase({ repository, pullRequest, headSha }: RequiredChecksObservationInput) {
  return { schemaVersion: 1, mode: "review-checks-await", repository, pullRequest, headSha } as const;
}

function settled(target: RequiredChecksObservationInput, outcome: Exclude<HostMergeOutcome, TargetMoved>): MergeWaitStep {
  const detail = outcome.outcome === "proceed" ? outcome.note : outcome.detail;
  return { kind: "ended", result: {
    ...resultBase(target), state: "settled", nextAction: "complete", verdict: outcome.verdict,
    findings: "findings" in outcome ? outcome.findings : [], ...(detail === undefined ? {} : { detail }),
  } };
}

function stopped(target: RequiredChecksObservationInput, outcome: Extract<HostMergeOutcome, { outcome: "stop" }>): MergeWaitStep {
  const others = outcome.findings.filter(({ kind }) => kind !== "check-failed");
  if (others.length === outcome.findings.length) return settled(target, outcome);
  return { kind: "ended", result: {
    ...resultBase(target), state: "failed", nextAction: "stop", checks: foundChecks(outcome.findings),
    verdict: outcome.verdict, findings: others, detail: outcome.detail,
  } };
}

function moved(target: RequiredChecksObservationInput, outcome: TargetMoved): MergeWaitStep {
  const base = resultBase(target);
  switch (outcome.difference) {
    // the wait names no branch, so its next reading is about the new one
    case "base-ref": return { kind: "goes-on", atLimit: "unavailable", checks: [], detail: outcome.detail };
    case "head":
      return { kind: "ended", result: { ...base, state: "stale-target", nextAction: "stop", actualHeadSha: outcome.actual } };
    case "repository":
      return { kind: "ended", result: { ...base, state: "target-mismatch", nextAction: "stop", actualRepository: outcome.actual } };
    // the result has no place for another number, so it names the repository that answered with one
    case "change-request":
      return { kind: "ended", result: { ...base, state: "target-mismatch", nextAction: "stop", actualRepository: base.repository } };
  }
}

function weigh(target: RequiredChecksObservationInput, outcome: HostMergeOutcome): MergeWaitStep {
  switch (outcome.outcome) {
    case "wait":
      return { kind: "goes-on", atLimit: "pending", checks: foundChecks(outcome.findings), detail: outcome.detail };
    case "retry":
      return outcome.verdict === "conflicted" ? settled(target, outcome)
        : { kind: "goes-on", atLimit: "unavailable", checks: foundChecks(outcome.findings), detail: outcome.detail };
    case "stop": return stopped(target, outcome);
    case "proceed":
    case "reconcile":
      return settled(target, outcome);
    case "target-moved": return moved(target, outcome);
  }
}

/** wait until nothing is left that waiting can clear, then say what the host makes of the merge */
export async function awaitHostMerge(
  input: ChecksAwaitInput,
  { ports, clock, mergeLock, method }: { ports: HostHoldPorts; clock: BoundedWaitClock; mergeLock: "draft" | "none"; method: MergeMethod | null },
): Promise<ChecksAwaitResult> {
  const { repository, pullRequest, headSha, timeoutMs, pollIntervalMs } = input;
  const target = { repository, pullRequest, headSha };
  const readChecks = createHeadChecksReader(target, ports.checks);
  const read = async (signal: AbortSignal): Promise<MergeWaitStep> => weigh(target, await readHostMerge({
    target, mergeLock, method, headContainsBase: null, lockLifted: false, waiting: true, checks: () => readChecks(signal),
  }, ports, signal));

  const readAtLimit = async (elapsedMs: number): Promise<ChecksAwaitResult> => {
    const signal = AbortSignal.timeout(FINAL_OBSERVATION_TIMEOUT_MS);
    const last = { ...resultBase(target), diagnosticFailures: [], elapsedMs };
    try {
      const step = await read(signal);
      if (step.kind === "ended") return step.result;
      const { atLimit, checks, detail } = step;
      return atLimit === "pending" ? { ...last, state: atLimit, nextAction: "await", checks, detail }
        : { ...last, state: atLimit, nextAction: "retry", cause: signal.aborted ? "deadline" : "provider", checks, detail };
    } catch (error) {
      if (!signal.aborted) throw error;
      return { ...last, state: "unavailable", nextAction: "retry", cause: "deadline", checks: [],
        detail: HOST_OUT_OF_TIME };
    }
  };

  return boundedWait<ChecksAwaitResult>({
    timeoutMs,
    pollIntervalMs,
    clock,
    // the reading at the limit has its own time budget
    observeAtDeadline: false,
    deadline: readAtLimit,
    attempt: async ({ signal }) => {
      const step = await read(signal);
      return step.kind === "ended" ? { kind: "return", value: step.result } : { kind: "continue" };
    },
  });
}
