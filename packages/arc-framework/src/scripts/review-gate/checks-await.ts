/** One-shot and bounded required-check observation for an exact pull-request head. */

import { z } from "zod";
import { boundedWait, type BoundedWaitClock } from "./bounded-wait.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import {
  FailedCheckLogsResultSchema,
  type FailedCheckLogsResult,
} from "./failed-check-logs.js";
import { SpineRemedySchema } from "../integration/spine-refusal.js";
import { AWAIT_POLL_INTERVAL_LIMIT_MS, AWAIT_TIMEOUT_LIMIT_MS } from "./await-timing.js";
import { ReviewCommandDiagnosticSchema } from "./core/review-command-diagnostic.js";
import { ReviewContinuationSchema } from "./core/review-continuation.js";
import { HostHoldFindingSchema } from "./host-hold-finding.js";
import { HostMergeVerdictSchema } from "./host-merge-verdict.js";
import { RequiredCheckSchema, RequiredChecksObservationInputSchema, type RequiredCheck, type RequiredCheckRead,
  type RequiredChecksObservationInput } from "./required-check.js";

export { RequiredCheckSchema, RequiredChecksObservationInputSchema };
export type { RequiredCheck, RequiredCheckRead, RequiredChecksObservationInput };

export const ChecksAwaitInputSchema = RequiredChecksObservationInputSchema.extend({
  timeoutMs: z.number().int().positive().max(AWAIT_TIMEOUT_LIMIT_MS),
  pollIntervalMs: z.number().int().positive().max(AWAIT_POLL_INTERVAL_LIMIT_MS),
  /** wait for the merge the host would accept, rather than for the checks alone */
  forMerge: z.literal(true).optional(),
}).refine((value) => value.pollIntervalMs <= value.timeoutMs, {
  message: "pollIntervalMs must not exceed timeoutMs",
});
export type ChecksAwaitInput = z.infer<typeof ChecksAwaitInputSchema>;

export interface RequiredChecksPort {
  emptyRollupRequiresReport?: true;
  resolveRepository(signal: AbortSignal): Promise<string>;
  readHead(repository: string, pullRequest: number, signal: AbortSignal): Promise<string>;
  readRequiredChecks(repository: string, pullRequest: number, signal: AbortSignal): Promise<RequiredCheckRead[]>;
  readObservedChecks(repository: string, pullRequest: number, signal: AbortSignal): Promise<RequiredCheck[]>;
}

export interface RequiredChecksObservationDependencies {
  port: RequiredChecksPort;
  signal: AbortSignal;
  waitForFirstReport?(): Promise<void>;
}

/** The status a required-check set reduces to. */
export type AggregatedCheckStatus = "not-required" | "failed" | "green" | "pending";

export type RequiredChecksUnavailableCause = "provider" | "aborted" | "deadline";

/**
 * Reduce a required-check set to one status.
 *
 * @param checks - The observed required checks for one exact head.
 * @returns `not-required` for an empty set, `failed` on any failure, `green` when all pass, else `pending`.
 */
export function aggregateChecks(
  checks: readonly Pick<RequiredCheck, "state">[],
): AggregatedCheckStatus {
  if (checks.length === 0) return "not-required";
  if (checks.some(({ state }) => state === "failed")) return "failed";
  if (checks.every(({ state }) => state === "green")) return "green";
  return "pending";
}

const ChecksResultBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-checks-await"),
  repository: z.string().trim().min(1),
  pullRequest: z.number().int().positive(),
  headSha: GitObjectIdSchema,
  /** This call's notices, such as a timing flag applied at its limit. */
  diagnostics: z.array(ReviewCommandDiagnosticSchema).min(1).optional(),
};

const ChecksObservationBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-checks-observe"),
  repository: z.string().trim().min(1),
  pullRequest: z.number().int().positive(),
  headSha: GitObjectIdSchema,
};

export const RequiredChecksObservationResultSchema = z.union([
  z.strictObject({ ...ChecksObservationBaseShape, state: z.literal("not-required"), nextAction: z.literal("complete"), checks: z.tuple([]) }),
  z.strictObject({
    ...ChecksObservationBaseShape,
    state: z.literal("unreported"),
    nextAction: z.literal("complete"),
    checks: z.tuple([]),
    detail: z.string().min(1),
  }),
  z.strictObject({
    ...ChecksObservationBaseShape,
    state: z.literal("green"),
    nextAction: z.literal("complete"),
    checks: z.array(RequiredCheckSchema),
    /** the required checks the host calls a success; absent where the read cannot say, as with the pull request's own runs */
    succeeded: z.array(z.string().trim().min(1)).optional(),
  }),
  z.strictObject({ ...ChecksObservationBaseShape, state: z.literal("failed"), nextAction: z.literal("stop"), checks: z.array(RequiredCheckSchema) }),
  z.strictObject({
    ...ChecksObservationBaseShape,
    state: z.literal("pending"),
    nextAction: z.literal("retry"),
    checks: z.array(RequiredCheckSchema),
    diagnosticFailures: z.array(RequiredCheckSchema),
    detail: z.string().min(1).optional(),
  }),
  z.strictObject({ ...ChecksObservationBaseShape, state: z.literal("stale-target"), nextAction: z.literal("stop"), actualHeadSha: GitObjectIdSchema }),
  z.strictObject({ ...ChecksObservationBaseShape, state: z.literal("target-mismatch"), nextAction: z.literal("stop"), actualRepository: z.string().trim().min(1) }),
  z.strictObject({
    ...ChecksObservationBaseShape,
    state: z.literal("unavailable"),
    nextAction: z.literal("retry"),
    cause: z.enum(["provider", "aborted", "deadline"]),
    detail: z.string().trim().min(1),
    checks: z.array(RequiredCheckSchema),
    diagnosticFailures: z.array(RequiredCheckSchema),
  }),
]);
export type RequiredChecksObservationResult = z.infer<typeof RequiredChecksObservationResultSchema>;

/** The host has named neither a required context nor the pull request's own run. */
export const HEAD_CHECKS_NOT_REPORTED = "This head's checks have not reported.";

/**
 * what ARC read when, after the one reread, no required status check is configured and no run reports for the head.
 * it says what was read and that the host decides the merge, never that nothing is required.
 */
export const HEAD_CHECKS_UNREPORTED_NOTE = "ARC found no required status check in the base branch's protection or "
  + "rulesets, and this head's checks have not reported. The host decides the merge.";

function awaitsFirstReport(observation: RequiredChecksObservationResult): boolean {
  return observation.state === "pending" && observation.detail === HEAD_CHECKS_NOT_REPORTED;
}

/** note a head still unreported at its reread, so the ask and the merge go ahead rather than wait for a run that never comes */
export function noteUnreportedHead(observation: RequiredChecksObservationResult): RequiredChecksObservationResult {
  if (!awaitsFirstReport(observation)) return observation;
  const { schemaVersion, mode, repository, pullRequest, headSha } = observation;
  return {
    schemaVersion, mode, repository, pullRequest, headSha,
    state: "unreported", nextAction: "complete", checks: [], detail: HEAD_CHECKS_UNREPORTED_NOTE,
  };
}

/** Observe required checks and allow one delayed reread for an unpublished report. */
export async function observeRequiredChecks(input: RequiredChecksObservationInput,
  dependencies: RequiredChecksObservationDependencies): Promise<RequiredChecksObservationResult> {
  const result = await observeRequiredChecksOnce(input, dependencies);
  if (!awaitsFirstReport(result) || dependencies.waitForFirstReport === undefined) return result;
  await dependencies.waitForFirstReport();
  return noteUnreportedHead(await observeRequiredChecksOnce(input, dependencies));
}

/** name the checks the host calls a success, or nothing where the read says it of none either way */
function nameSucceeded(read: readonly RequiredCheckRead[]): { succeeded?: string[] } {
  if (read.every(({ succeeded }) => succeeded === undefined)) return {};
  return { succeeded: read.filter(({ succeeded }) => succeeded === true).map(({ name }) => name) };
}

async function observeRequiredChecksOnce(
  input: RequiredChecksObservationInput,
  dependencies: RequiredChecksObservationDependencies,
): Promise<RequiredChecksObservationResult> {
  let repository = input.repository;
  let checks: RequiredCheck[] = [];
  let diagnosticFailures: RequiredCheck[] = [];
  const base = () => ({
    schemaVersion: 1 as const,
    mode: "review-checks-observe" as const,
    repository,
    pullRequest: input.pullRequest,
    headSha: input.headSha,
  });
  const readMovedHead = async (): Promise<string | null> => {
    dependencies.signal.throwIfAborted();
    const actualHeadSha = await dependencies.port.readHead(
      repository,
      input.pullRequest,
      dependencies.signal,
    );
    return actualHeadSha === input.headSha ? null : actualHeadSha;
  };
  try {
    dependencies.signal.throwIfAborted();
    repository = await dependencies.port.resolveRepository(dependencies.signal);
    if (repository.toLowerCase() !== input.repository.toLowerCase()) {
      return { ...base(), state: "target-mismatch", nextAction: "stop", actualRepository: repository };
    }
    const actualHeadSha = await readMovedHead();
    if (actualHeadSha !== null) {
      return { ...base(), state: "stale-target", nextAction: "stop", actualHeadSha };
    }
    dependencies.signal.throwIfAborted();
    const read = await dependencies.port.readRequiredChecks(
      repository,
      input.pullRequest,
      dependencies.signal,
    );
    // results print these checks as they are, so each keeps only what a result may show
    checks = read.map(({ name, state, witness }) => ({ name, state, ...(witness === undefined ? {} : { witness }) }));
    const headAfterRequiredChecks = await readMovedHead();
    if (headAfterRequiredChecks !== null) {
      return { ...base(), state: "stale-target", nextAction: "stop", actualHeadSha: headAfterRequiredChecks };
    }
    const status = aggregateChecks(checks);
    if (status === "not-required") {
      return dependencies.port.emptyRollupRequiresReport === true
        ? { ...base(), state: "pending", nextAction: "retry", checks: [], diagnosticFailures: [], detail: HEAD_CHECKS_NOT_REPORTED }
        : { ...base(), state: "not-required", nextAction: "complete", checks: [] };
    }
    if (status === "green") {
      return { ...base(), state: "green", nextAction: "complete", checks, ...nameSucceeded(read) };
    }
    if (status === "failed") {
      return { ...base(), state: "failed", nextAction: "stop", checks };
    }
    dependencies.signal.throwIfAborted();
    if (dependencies.port.emptyRollupRequiresReport !== true) {
      diagnosticFailures = (await dependencies.port.readObservedChecks(repository, input.pullRequest, dependencies.signal))
        .filter(({ state }) => state === "failed");
    }
    const headAfterObservedChecks = await readMovedHead();
    if (headAfterObservedChecks !== null) {
      return { ...base(), state: "stale-target", nextAction: "stop", actualHeadSha: headAfterObservedChecks };
    }
    return {
      ...base(),
      state: "pending",
      nextAction: "retry",
      checks,
      diagnosticFailures,
    };
  } catch (error) {
    const reason = dependencies.signal.aborted ? dependencies.signal.reason as unknown : error;
    const name = reason instanceof Error ? reason.name : "";
    const cause: RequiredChecksUnavailableCause = dependencies.signal.aborted
      ? name === "TimeoutError" ? "deadline" : "aborted"
      : "provider";
    const value = reason instanceof Error ? reason.message : String(reason);
    const detail = value.replace(/\s+/gu, " ").trim().slice(0, 1_024)
      || "The provider returned no required-check diagnostic detail.";
    return {
      ...base(),
      state: "unavailable",
      nextAction: "retry",
      cause,
      detail: `Required-check evidence was unavailable: ${detail}`,
      checks,
      diagnosticFailures,
    };
  }
}

export const ChecksAwaitResultSchema = z.union([
  z.strictObject({ ...ChecksResultBaseShape, state: z.literal("not-required"), nextAction: z.literal("complete"), checks: z.tuple([]) }),
  z.strictObject({
    ...ChecksResultBaseShape,
    state: z.literal("unreported"),
    nextAction: z.literal("complete"),
    checks: z.tuple([]),
    detail: z.string().min(1),
  }),
  z.strictObject({ ...ChecksResultBaseShape, state: z.literal("green"), nextAction: z.literal("complete"), checks: z.array(RequiredCheckSchema) }),
  z.strictObject({
    ...ChecksResultBaseShape,
    state: z.literal("failed"),
    nextAction: z.literal("stop"),
    checks: z.array(RequiredCheckSchema),
    failureLogs: FailedCheckLogsResultSchema.optional(),
    /** a wait for a merge adds the host's verdict, every other finding, what they say, and the command to wait again */
    verdict: HostMergeVerdictSchema.optional(),
    findings: z.array(HostHoldFindingSchema).optional(),
    detail: z.string().min(1).optional(),
    continuation: ReviewContinuationSchema.optional(),
  }),
  /** a wait for a merge ends here once nothing is left that waiting can clear, and the next command decides */
  z.strictObject({
    ...ChecksResultBaseShape,
    state: z.literal("settled"),
    nextAction: z.literal("complete"),
    verdict: HostMergeVerdictSchema,
    findings: z.array(HostHoldFindingSchema),
    detail: z.string().min(1).optional(),
  }),
  z.strictObject({
    ...ChecksResultBaseShape,
    state: z.literal("pending"),
    nextAction: z.literal("await"),
    checks: z.array(RequiredCheckSchema),
    diagnosticFailures: z.array(RequiredCheckSchema),
    elapsedMs: z.number().nonnegative(),
    detail: z.string().min(1).optional(),
    failureLogs: FailedCheckLogsResultSchema.optional(),
  }),
  z.strictObject({ ...ChecksResultBaseShape, state: z.literal("stale-target"), nextAction: z.literal("stop"), actualHeadSha: GitObjectIdSchema }),
  z.strictObject({ ...ChecksResultBaseShape, state: z.literal("target-mismatch"), nextAction: z.literal("stop"), actualRepository: z.string().trim().min(1) }),
  z.strictObject({
    ...ChecksResultBaseShape,
    state: z.literal("unavailable"),
    nextAction: z.literal("retry"),
    cause: z.enum(["provider", "aborted", "deadline"]),
    detail: z.string().trim().min(1),
    checks: z.array(RequiredCheckSchema),
    diagnosticFailures: z.array(RequiredCheckSchema),
    elapsedMs: z.number().nonnegative(),
    failureLogs: FailedCheckLogsResultSchema.optional(),
  }),
]);
export type ChecksAwaitResult = z.infer<typeof ChecksAwaitResultSchema>;

type FailureBearingChecksAwaitResult = Extract<
  ChecksAwaitResult,
  { state: "failed" | "pending" | "unavailable" }
>;

/**
 * Attach failed-job diagnostics without concealing an exact-target stop.
 *
 * @param observation - Failed or diagnostically actionable required-check observation.
 * @param failureLogs - Exact-target failed-job log retrieval result.
 * @returns The enriched observation, or a promoted top-level target stop.
 */
export function composeChecksAwaitFailureLogs(
  observation: FailureBearingChecksAwaitResult,
  failureLogs: FailedCheckLogsResult,
): ChecksAwaitResult {
  const base = {
    schemaVersion: observation.schemaVersion,
    mode: observation.mode,
    repository: observation.repository,
    pullRequest: observation.pullRequest,
    headSha: observation.headSha,
  };
  if (failureLogs.state === "stale-target") {
    return { ...base, state: "stale-target", nextAction: "stop", actualHeadSha: failureLogs.actualHeadSha };
  }
  if (failureLogs.state === "target-mismatch") {
    return {
      ...base,
      state: "target-mismatch",
      nextAction: "stop",
      actualRepository: failureLogs.actualRepository,
    };
  }
  return { ...observation, failureLogs };
}

export const ChecksAwaitCommandResultSchema = z.union([
  ChecksAwaitResultSchema,
  z.strictObject({
    schemaVersion: z.literal(1),
    mode: z.literal("review-checks-await"),
    repository: z.string().trim().min(1).nullable(),
    pullRequest: z.number().int().positive().nullable(),
    headSha: GitObjectIdSchema.nullable(),
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    reason: z.enum(["invalid-input", "checks-unavailable"]),
    detail: z.string().trim().min(1),
    remedy: SpineRemedySchema,
  }),
]);

function withAwaitTiming(
  observation: RequiredChecksObservationResult,
  elapsedMs: number,
): ChecksAwaitResult {
  const projected = { ...observation, mode: "review-checks-await" as const };
  if (observation.state === "pending") {
    return ChecksAwaitResultSchema.parse({
      ...projected,
      nextAction: "await",
      elapsedMs,
    });
  }
  if (observation.state === "unavailable") {
    return ChecksAwaitResultSchema.parse({ ...projected, elapsedMs });
  }
  if (observation.state === "green") {
    // which checks succeeded is for a caller that holds the observation, and a wait prints its checks alone
    const { succeeded: _succeeded, ...printed } = observation;
    void _succeeded;
    return ChecksAwaitResultSchema.parse({ ...printed, mode: projected.mode });
  }
  return ChecksAwaitResultSchema.parse(projected);
}

/**
 * Bound for the one observation made after the wait's deadline. It spans several sequential host reads, so it is
 * sized for those reads rather than tied to the polling interval, which only paces the observations before it.
 */
export const FINAL_OBSERVATION_TIMEOUT_MS = 30_000;

/** Await required checks for one exact pull-request head. */
export async function awaitRequiredChecks(
  input: ChecksAwaitInput,
  dependencies: { port: RequiredChecksPort; clock: BoundedWaitClock },
): Promise<ChecksAwaitResult> {
  let missingReportObserved = false;
  return boundedWait<ChecksAwaitResult>({
    timeoutMs: input.timeoutMs,
    pollIntervalMs: input.pollIntervalMs,
    clock: dependencies.clock,
    // The deadline callback owns the final observation and its multi-read budget.
    observeAtDeadline: false,
    deadline: async (elapsedMs) => {
      const observation = await observeRequiredChecks(input, {
        port: dependencies.port,
        signal: AbortSignal.timeout(FINAL_OBSERVATION_TIMEOUT_MS),
      });
      return withAwaitTiming(missingReportObserved ? noteUnreportedHead(observation) : observation, elapsedMs);
    },
    attempt: async ({ signal, elapsedMs }) => {
      const observation = await observeRequiredChecks(input, { port: dependencies.port, signal });
      // The wait's own deadline cut this observation short; the final observation answers instead.
      if (observation.state === "unavailable" && signal.aborted) return { kind: "continue" };
      if (awaitsFirstReport(observation)) {
        if (missingReportObserved) return { kind: "return", value: withAwaitTiming(noteUnreportedHead(observation), elapsedMs) };
        missingReportObserved = true;
      }
      if (observation.state === "pending" && observation.diagnosticFailures.length === 0) {
        return { kind: "continue" };
      }
      return { kind: "return", value: withAwaitTiming(observation, elapsedMs) };
    },
  });
}
