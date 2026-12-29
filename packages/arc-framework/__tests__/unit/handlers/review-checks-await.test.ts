/** Timing composition and exact-target failure-log behavior at the review checks handler boundary. */

import { describe, expect, it } from "vitest";

import { handleReviewChecksAwait, type ReviewChecksAwaitOptions } from "../../../src/handlers/review.js";
import { createProductionSchemaRegistry } from "../../../src/production-schema-registry.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

const configuredTiming = async () => ({
  "review.checks_await_timeout_seconds": "900",
  "review.checks_await_initial_poll_interval_seconds": "5",
});

it.each([
  { state: "pending", nextAction: "await" },
  { state: "unavailable", nextAction: "retry", cause: "provider", detail: "The host is unavailable." },
] as const)("validates the printed $state check wait against its registered schema", async observation => {
  const output: string[] = [];
  const headSha = "a".repeat(40);
  await handleReviewChecksAwait({ repository: "owner/repo", pullRequest: "42", headSha }, {
    readTimingSettings: configuredTiming,
    awaitChecks: async () => ({
      schemaVersion: 1, mode: "review-checks-await", repository: "owner/repo", pullRequest: 42, headSha,
      ...observation, checks: [{ name: "merge-ok", state: "pending" }], diagnosticFailures: [], elapsedMs: 500,
    }),
    write: text => output.push(text),
    setExitCode: code => { throw new Error(`Unexpected exit code ${code}`); },
  });

  const printed: unknown = JSON.parse(output.join(""));
  expect(printed).toMatchObject({ state: observation.state, continuation: { argv: expect.any(Array) } });
  expect(createProductionSchemaRegistry().get("review-checks-await-result")?.parse(printed)).toEqual(printed);
});

describe("handleReviewChecksAwait exact-target log stops", () => {
  const headSha = "a".repeat(40);

  it.each([
    {
      label: "stale failed-log target",
      failureLogs: {
        schemaVersion: 1 as const,
        mode: "review-failed-check-logs" as const,
        repository: "owner/repo",
        pullRequest: 42,
        headSha,
        state: "stale-target" as const,
        nextAction: "stop" as const,
        actualHeadSha: "b".repeat(40),
      },
      expected: {
        state: "stale-target",
        nextAction: "stop",
        actualHeadSha: "b".repeat(40),
      },
    },
    {
      label: "mismatched failed-log repository",
      failureLogs: {
        schemaVersion: 1 as const,
        mode: "review-failed-check-logs" as const,
        repository: "owner/repo",
        pullRequest: 42,
        headSha,
        state: "target-mismatch" as const,
        nextAction: "stop" as const,
        actualRepository: "other/repo",
      },
      expected: {
        state: "target-mismatch",
        nextAction: "stop",
        actualRepository: "other/repo",
      },
    },
  ])("promotes a $label to the command result", async ({ failureLogs, expected }) => {
    const output: string[] = [];
    await handleReviewChecksAwait({
      repository: "owner/repo",
      pullRequest: "42",
      headSha,
      timeoutMs: "2000",
      pollIntervalMs: "500",
    }, {
      readTimingSettings: configuredTiming,
      awaitChecks: async () => ({
        schemaVersion: 1,
        mode: "review-checks-await",
        repository: "owner/repo",
        pullRequest: 42,
        headSha,
        state: "pending",
        nextAction: "await",
        checks: [{ name: "merge-ok", state: "pending" }],
        diagnosticFailures: [{ name: "Integration Tests", state: "failed" }],
        elapsedMs: 500,
      }),
      retrieveFailureLogs: async () => failureLogs,
      write: (text) => output.push(text),
      setExitCode: () => { throw new Error("typed target stops must not set an exit code"); },
    });

    const result: unknown = JSON.parse(output.join(""));
    expect(result).toMatchObject(expected);
    expect(result).not.toHaveProperty("failureLogs");
  });
});

describe("handleReviewChecksAwait timing", () => {
  const target = { repository: "owner/repo", pullRequest: "42", headSha: "a".repeat(40) };

  async function run(options: ReviewChecksAwaitOptions, timeoutSeconds = "900") {
    const output: string[] = [];
    const awaited: { timeoutMs: number; pollIntervalMs: number }[] = [];
    let exitCode: number | undefined;
    await handleReviewChecksAwait(options, {
      readTimingSettings: async () => ({
        "review.checks_await_timeout_seconds": timeoutSeconds,
        "review.checks_await_initial_poll_interval_seconds": "5",
      }),
      awaitChecks: async (input) => {
        awaited.push({ timeoutMs: input.timeoutMs, pollIntervalMs: input.pollIntervalMs });
        return {
          schemaVersion: 1,
          mode: "review-checks-await",
          repository: input.repository,
          pullRequest: input.pullRequest,
          headSha: input.headSha,
          state: "green",
          nextAction: "complete",
          checks: [{ name: "merge-ok", state: "green" }],
        };
      },
      write: (text) => output.push(text),
      setExitCode: (code) => { exitCode = code; },
    });
    return { awaited, exitCode, result: JSON.parse(output.join("")) as unknown };
  }

  it.each([
    { label: "takes the configured bound when no flag is given", flags: {}, expected: [900_000, 5_000] },
    {
      label: "lets both flags override the configured bound",
      flags: { timeoutMs: "10000", pollIntervalMs: "10000" },
      expected: [10_000, 10_000],
    },
    { label: "caps the configured interval to a shorter flagged bound", flags: { timeoutMs: "2000" }, expected: [2_000, 2_000] },
  ])("$label", async ({ flags, expected }) => {
    const { awaited, exitCode, result } = await run({ ...target, ...flags });
    expect(awaited).toEqual([{ timeoutMs: expected[0], pollIntervalMs: expected[1] }]);
    expect(exitCode).toBeUndefined();
    expect(result).not.toHaveProperty("diagnostics");
  });

  it("waits up to each limit for over-limit flags and names what it applied", async () => {
    const { awaited, exitCode, result } = await run({ ...target, timeoutMs: "3600000", pollIntervalMs: "120000" });
    expect(awaited).toEqual([{
      // eslint-disable-next-line arc/time-limit-class -- the assertion checks the exact cap applied to the CLI timeout
      timeoutMs: unscaledTimeLimit(1_800_000),
      pollIntervalMs: 60_000,
    }]);
    expect(exitCode).toBeUndefined();
    expect(result).toMatchObject({ state: "green", nextAction: "complete", diagnostics: [
      { code: "await-timing-limited",
        message: "--timeout-ms is above the 30-minute limit, so this call waits up to 30 minutes." },
      { code: "await-timing-limited",
        message: "--poll-interval-ms is above the 60-second limit, so this call starts polling every 60 seconds." },
    ] });
  });

  it.each([
    {
      label: "an invalid configured bound",
      flags: {},
      timeoutSeconds: "0",
      detail: "Invalid required-check await timing setting: review.checks_await_timeout_seconds",
    },
    {
      label: "a flagged interval longer than its bound",
      flags: { timeoutMs: "1000", pollIntervalMs: "2000" },
      timeoutSeconds: "900",
      detail: "--poll-interval-ms must not exceed --timeout-ms",
    },
    {
      label: "an over-limit flagged interval longer than its over-limit bound",
      flags: { timeoutMs: "2000000", pollIntervalMs: "2500000" },
      timeoutSeconds: "900",
      detail: "--poll-interval-ms must not exceed --timeout-ms",
    },
    {
      label: "an infinite flagged bound",
      flags: { timeoutMs: "Infinity" },
      timeoutSeconds: "900",
      detail: "--timeout-ms must be a positive whole number",
    },
    {
      label: "a fractional over-limit flagged bound",
      flags: { timeoutMs: "3600000.5" },
      timeoutSeconds: "900",
      detail: "--timeout-ms must be a positive whole number",
    },
    {
      label: "a fractional over-limit flagged interval",
      flags: { pollIntervalMs: "120000.5" },
      timeoutSeconds: "900",
      detail: "--poll-interval-ms must be a positive whole number",
    },
    {
      label: "an infinite flagged interval inside an infinite flagged bound",
      flags: { timeoutMs: "Infinity", pollIntervalMs: "Infinity" },
      timeoutSeconds: "900",
      detail: "--timeout-ms must be a positive whole number",
    },
  ])("refuses $label as invalid input without waiting", async ({ flags, timeoutSeconds, detail }) => {
    const { awaited, exitCode, result } = await run({ ...target, ...flags }, timeoutSeconds);
    expect(awaited).toEqual([]);
    expect(exitCode).toBe(64);
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "invalid-input", detail });
  });
});
