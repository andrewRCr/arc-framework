/** one reading of the host and one decision over it, for every step that asks for or sends a merge */

import { z } from "zod";

import type { BranchRules } from "./branch-rules.js";
import { HEAD_CHECKS_NOT_REPORTED, type RequiredChecksObservationResult } from "./checks-await.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import {
  checkFindings,
  describeHold,
  explainHostHold,
  HostHoldFindingSchema,
  readForHold,
  unreadChecks,
  type HostHoldPorts,
} from "./host-hold.js";
import {
  decideHostMerge,
  HostMergeVerdictSchema,
  type HostMergeReading,
  type HostMergeTarget,
} from "./host-merge-verdict.js";
import type { MergeMethod } from "./merge-method.js";

const TextSchema = z.string().trim().min(1);
const HOST_READ_TIMEOUT_MS = 60_000;

const EvidenceShape = {
  verdict: HostMergeVerdictSchema,
  findings: z.array(HostHoldFindingSchema),
  unread: z.array(TextSchema),
  otherRules: z.array(TextSchema),
  detail: TextSchema,
};

const MovedShape = { outcome: z.literal("target-moved"), detail: TextSchema };

/** what a read says where the host did not answer within its time limit */
export const HOST_OUT_OF_TIME = "The host did not answer in time.";

/** what a step may do about a merge, with the host's verdict and what explains it */
export const HostMergeOutcomeSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("proceed"), verdict: HostMergeVerdictSchema, note: TextSchema.optional() }),
  z.strictObject({
    ...EvidenceShape, outcome: z.literal("wait"), reason: z.enum(["host-rules-unmet", "checks-pending"]),
  }),
  z.strictObject({
    ...EvidenceShape,
    outcome: z.literal("stop"),
    reason: z.enum([
      "host-rules-unmet", "host-state-unrecognized", "pull-request-draft", "rebase-unavailable", "checks-failed",
    ]),
  }),
  z.strictObject({
    ...EvidenceShape,
    outcome: z.literal("retry"),
    /** set where the pull request's own runs could not be read and the branch names no check, so they decide */
    reason: z.literal("checks-unavailable").optional(),
  }),
  z.strictObject({ outcome: z.literal("reconcile"), verdict: HostMergeVerdictSchema, detail: TextSchema }),
  z.discriminatedUnion("difference", [
    z.strictObject({ ...MovedShape, difference: z.literal("repository"), actual: TextSchema }),
    z.strictObject({ ...MovedShape, difference: z.literal("change-request"), actual: z.number().int().positive() }),
    z.strictObject({ ...MovedShape, difference: z.literal("head"), actual: GitObjectIdSchema }),
    z.strictObject({ ...MovedShape, difference: z.literal("base-ref"), actual: TextSchema }),
  ]),
]);

/** what a step may do about a merge, with the host's verdict and what explains it */
export type HostMergeOutcome = z.infer<typeof HostMergeOutcomeSchema>;

/** the merge to read, and what the calling step already knows about it */
export interface HostMergeInput {
  target: HostMergeTarget;
  mergeLock: "draft" | "none";
  method: MergeMethod | null;
  headContainsBase: boolean | null;
  lockLifted: boolean;
  /** set by the wait, which cannot clear the branch's queue or method rules and leaves them to the command that merges */
  waiting?: true;
  /** the step's own check reading; a function is called only where that reading counts */
  checks?: RequiredChecksObservationResult | (() => Promise<RequiredChecksObservationResult>);
}

/** an outcome, with the check reading it weighed. results print parts of the outcome, so the reading stays beside it. */
export interface HostMergeAnswer {
  outcome: HostMergeOutcome;
  /** the step's own reading, or the later one that an explained hold took; absent where no reading was weighed */
  checks?: RequiredChecksObservationResult;
}

type TargetMoved = Extract<HostMergeOutcome, { outcome: "target-moved" }>;

/** an answer that names its branch, as every verdict but a pending one does */
type SettledReading = Exclude<Extract<HostMergeReading, { state: "read" }>, { verdict: "pending" }>;

type MovedCheckReading = Extract<RequiredChecksObservationResult, { state: "stale-target" | "target-mismatch" }>;
type UnsettledCheckReading = Extract<RequiredChecksObservationResult, { state: "pending" | "failed" | "unavailable" }>;

interface ReadingContext {
  input: HostMergeInput;
  ports: HostHoldPorts;
  signal: AbortSignal;
}

function movedDetail(what: string, actual: string | number): string {
  return `The host reported a different ${what} (${actual}) than ARC asked about.`;
}

function movedReading({ difference, actual }: Extract<HostMergeReading, { state: "target-mismatch" }>): TargetMoved {
  const outcome = "target-moved";
  const { pullRequest, headSha, baseRef } = actual;
  switch (difference) {
    case "change-request": return { outcome, difference, actual: pullRequest, detail: movedDetail("pull request", pullRequest) };
    case "head": return { outcome, difference, actual: headSha, detail: movedDetail("head", headSha) };
    case "base-ref": return { outcome, difference, actual: baseRef, detail: movedDetail("target branch", baseRef) };
  }
}

function movedChecks(checks: MovedCheckReading): TargetMoved {
  const outcome = "target-moved";
  return checks.state === "stale-target"
    ? { outcome, difference: "head", actual: checks.actualHeadSha, detail: movedDetail("head", checks.actualHeadSha) }
    : {
      outcome, difference: "repository", actual: checks.actualRepository,
      detail: movedDetail("repository", checks.actualRepository),
    };
}

function differingNote(checks: UnsettledCheckReading): string {
  const allowed = "The host allows the merge.";
  if (checks.state === "unavailable") return `${allowed} ${checks.detail}`;
  const unmet = checks.checks.flatMap(({ name, state }) => {
    switch (state) {
      case "failed": return [`${name} failed`];
      case "pending": return [`${name} is unfinished`];
      case "green": return [];
    }
  });
  return `${allowed} ${unmet.length === 0 ? HEAD_CHECKS_NOT_REPORTED : `ARC reads its checks differently: ${unmet.join(", ")}.`}`;
}

function retryForBranchRules(
  rules: BranchRules | null, { method, waiting }: HostMergeInput, verdict: SettledReading["verdict"],
): Extract<HostMergeOutcome, { outcome: "retry" }> | undefined {
  if (rules === null || method === null || waiting === true) return undefined;
  const restriction = rules.mergeQueue === true ? "The branch now merges through a queue."
    : rules.mergeMethods[method] === false ? "The branch no longer allows this merge method." : undefined;
  if (restriction === undefined) return undefined;
  return { outcome: "retry", verdict, findings: [], unread: [], otherRules: [], detail: `${restriction} Run the command again.` };
}

/** ask the branch's rules whether a reading that would hold the step counts, as it does only where they name no check */
async function weighUnsettledChecks(
  checks: UnsettledCheckReading, { verdict, draft, baseRef }: SettledReading, { input, ports, signal }: ReadingContext,
): Promise<HostMergeOutcome> {
  const rules = await readForHold("branch rules", () => ports.rules.read(input.target.repository, baseRef, signal));
  const retry = retryForBranchRules(rules.value, input, verdict);
  if (retry !== undefined) return retry;
  const requiredCheck = rules.value?.requiredStatusCheck ?? "unknown";
  if (requiredCheck === "named") return { outcome: "proceed", verdict, note: differingNote(checks) };
  if (requiredCheck === "unknown") {
    const unread = [...unreadChecks(checks), ...rules.unread, ...(rules.value?.unread ?? [])];
    const detail = `ARC could not tell whether the branch requires a check. ${describeHold([], unread, "retry", false)}`;
    return { outcome: "retry", verdict, findings: [], unread, otherRules: [], detail };
  }

  const findings = checkFindings(checks);
  const unread = unreadChecks(checks);
  const evidence = { verdict, findings, unread, otherRules: [] };
  const describe = (effect: "stop" | "wait" | "retry") => describeHold(findings, unread, effect, draft || input.lockLifted);
  switch (checks.state) {
    case "pending": return { outcome: "wait", reason: "checks-pending", ...evidence, detail: describe("wait") };
    case "failed": return { outcome: "stop", reason: "checks-failed", ...evidence, detail: describe("stop") };
    case "unavailable": return { outcome: "retry", reason: "checks-unavailable", ...evidence, detail: describe("retry") };
  }
}

async function weighChecks(reading: SettledReading, context: ReadingContext): Promise<HostMergeAnswer> {
  const { checks: given } = context.input;
  const checks = typeof given === "function" ? await given() : given;
  return { outcome: await weighReading(checks, reading, context), checks };
}

async function weighReading(
  checks: RequiredChecksObservationResult | undefined, reading: SettledReading, context: ReadingContext,
): Promise<HostMergeOutcome> {
  const { verdict } = reading;
  switch (checks?.state) {
    case undefined:
    case "green":
    case "not-required":
      return { outcome: "proceed", verdict };
    case "unreported":
      return { outcome: "proceed", verdict, note: checks.detail };
    case "stale-target":
    case "target-mismatch":
      return movedChecks(checks);
    case "pending":
    case "failed":
    case "unavailable":
      return weighUnsettledChecks(checks, reading, context);
  }
}

function mostRecentChecks(
  given: HostMergeInput["checks"], explained: Exclude<RequiredChecksObservationResult, MovedCheckReading>,
): HostMergeInput["checks"] {
  if (given === undefined || typeof given === "function") return given;
  return explained.state === "pending" && explained.checks.length === 0 ? given : explained;
}

async function explainHold(reading: SettledReading, context: ReadingContext): Promise<HostMergeAnswer> {
  const { input, ports, signal } = context;
  const { verdict, draft, baseRef } = reading;
  const explanation = await explainHostHold(
    { target: { ...input.target, baseRef }, draft, lockLifted: input.lockLifted }, ports, signal,
  );
  if (explanation.kind === "target-moved") return { outcome: movedChecks(explanation.checks) };
  // a changed verdict is never another hold, so this decides once more and ends
  if (explanation.kind === "verdict-changed") {
    const checks = mostRecentChecks(input.checks, explanation.checks);
    return settleReading(explanation.reading, { ...context, input: { ...input, checks } }, explanation.rules);
  }

  const { effect, findings, unread, otherRules, detail } = explanation;
  const evidence = { verdict, findings, unread, otherRules, detail };
  return { outcome: effect === "retry"
    ? { outcome: effect, ...evidence }
    : { outcome: effect, reason: "host-rules-unmet", ...evidence } };
}

async function settleReading(reading: HostMergeReading, context: ReadingContext, rules: BranchRules | null = null): Promise<HostMergeAnswer> {
  if (reading.state === "target-mismatch") return { outcome: movedReading(reading) };
  const { verdict } = reading;
  const { mergeLock, method, headContainsBase, lockLifted } = context.input;
  const unexplained = { verdict, findings: [], unread: [], otherRules: [] };
  if (lockLifted && reading.draft === true) {
    const detail = "ARC lifted the draft lock, and the host still shows the pull request as a draft. Retry the merge.";
    return { outcome: { outcome: "retry", ...unexplained, detail } };
  }

  const decision = decideHostMerge({ reading, mergeLock, method, headContainsBase });
  switch (decision.decision) {
    case "retry":
      return { outcome: { outcome: "retry", ...unexplained, detail: decision.detail } };
    case "stop":
      return { outcome: { outcome: "stop", reason: decision.reason, ...unexplained, detail: decision.detail } };
    case "reconcile":
      return { outcome: {
        outcome: "reconcile", verdict,
        detail: "The host needs the head to contain the latest base. Merge the base into the head, then continue.",
      } };
    case "explain":
    case "proceed": {
      if (reading.verdict === "pending") throw new Error("A pending verdict cannot permit a merge or explain a hold.");
      if (decision.decision === "explain") return explainHold(reading, context);
      const retry = retryForBranchRules(rules, context.input, reading.verdict);
      return retry === undefined ? weighChecks(reading, context) : { outcome: retry };
    }
  }
}

async function answerHostMerge(input: HostMergeInput, ports: HostHoldPorts, signal: AbortSignal): Promise<HostMergeAnswer> {
  const { checks } = input;
  if (typeof checks === "object" && (checks.state === "stale-target" || checks.state === "target-mismatch")) {
    return { outcome: movedChecks(checks) };
  }
  return settleReading(await ports.verdict.read(input.target, signal), { input, ports, signal });
}

/** read the host's verdict on one merge and decide what the calling step may do */
export async function readHostMerge(
  input: HostMergeInput, ports: HostHoldPorts, signal: AbortSignal,
): Promise<HostMergeOutcome> {
  return (await answerHostMerge(input, ports, signal)).outcome;
}

/** read the merge within one time limit, where a host that does not answer in time is one to ask again */
export async function answerHostMergeInTime(input: HostMergeInput, ports: HostHoldPorts): Promise<HostMergeAnswer> {
  const signal = AbortSignal.timeout(HOST_READ_TIMEOUT_MS);
  try {
    return await answerHostMerge(input, ports, signal);
  } catch (error) {
    if (!signal.aborted) throw error;
    return { outcome: { outcome: "retry", verdict: "pending", findings: [], unread: [], otherRules: [], detail: HOST_OUT_OF_TIME } };
  }
}

/** the same timed read, for a step that goes by the outcome alone */
export async function readHostMergeInTime(input: HostMergeInput, ports: HostHoldPorts): Promise<HostMergeOutcome> {
  return (await answerHostMergeInTime(input, ports)).outcome;
}
