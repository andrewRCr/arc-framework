/** Timing composition and exact-target failure-log behavior at the review checks handler boundary. */

import { afterEach, describe, expect, it, vi } from "vitest";

import { handleReviewChecksAwait, type ReviewChecksAwaitOptions } from "../../../src/handlers/review.js";
import * as reviewHandler from "../../../src/handlers/review-handler.js";
import * as config from "../../../src/lib/config/status-reader.js";
import * as paths from "../../../src/lib/paths.js";
import { createProductionSchemaRegistry } from "../../../src/production-schema-registry.js";
import type { ChecksAwaitResult } from "../../../src/scripts/review-gate/checks-await.js";
import * as mergeWait from "../../../src/scripts/review-gate/host-merge-await.js";
import * as lockConfig from "../../../src/scripts/review-gate/hosts/local/merge-lock-config.js";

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
    readTimingSettings: configuredTiming, logEnd: () => Promise.resolve(),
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
      readTimingSettings: configuredTiming, logEnd: () => Promise.resolve(),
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
    expect(awaited).toEqual([{ timeoutMs: 1_800_000, pollIntervalMs: 60_000 }]);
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

describe("handleReviewChecksAwait for a merge", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  const headSha = "a".repeat(40);
  const target = { repository: "owner/repo", pullRequest: "42", headSha };
  const plainArgv = ["arc", "review", "checks", "await", "--repository", "owner/repo", "--pull-request", "42", "--head-sha", headSha];
  const base = { schemaVersion: 1, mode: "review-checks-await", repository: "owner/repo", pullRequest: 42, headSha } as const;
  const failing = { name: "test", state: "failed" } as const;
  const running = { name: "build", state: "pending" } as const;
  const atLimit = { ...base, checks: [running], diagnosticFailures: [], elapsedMs: 500, detail: "Check build is unfinished." };
  const pending: ChecksAwaitResult = { ...atLimit, state: "pending", nextAction: "await" };
  const unavailable: ChecksAwaitResult = { ...atLimit, state: "unavailable", nextAction: "retry", cause: "provider" };
  const failed: ChecksAwaitResult = { ...base, state: "failed", nextAction: "stop", checks: [failing] };
  const heldFailure: ChecksAwaitResult = { ...failed, verdict: "held", findings: [{ kind: "review-required" }],
    detail: "Check test failed. A review is required." };
  const settled: ChecksAwaitResult = { ...base, state: "settled", nextAction: "complete", verdict: "held",
    findings: [{ kind: "review-required" }], detail: "A review is required." };

  it.each([
    { root: "/repo", method: "rebase", mergeLock: "draft" },
    { root: null, method: null, mergeLock: "none" },
  ])("passes method $method and lock $mergeLock to the merge wait", async ({ root, method, mergeLock }) => {
    const { settings } = await config.readConfigSettings(process.cwd());
    const readConfig = vi.spyOn(config, "readConfigSettings").mockResolvedValue({
      settings: { ...settings, "merge.strategy": "rebase" }, defaultsApplied: [], warnings: [],
    });
    vi.spyOn(paths, "resolveArcRoot").mockReturnValue(root);
    vi.spyOn(reviewHandler, "requireReviewRepository").mockResolvedValue();
    vi.spyOn(lockConfig, "readMergeLockSetting").mockResolvedValue({ state: "value", value: "draft" });
    const awaitMerge = vi.spyOn(mergeWait, "awaitHostMerge").mockResolvedValue(settled);
    await handleReviewChecksAwait({ ...target, forMerge: true }, {
      readTimingSettings: configuredTiming,
      write: () => {},
      setExitCode: code => { throw new Error(`Unexpected exit code ${code}`); },
    });
    expect(awaitMerge).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ headSha, forMerge: true }),
      expect.objectContaining({ method, mergeLock }));
    if (root === null) expect(readConfig).not.toHaveBeenCalled();
    else expect(readConfig).toHaveBeenCalledExactlyOnceWith(root);
  });

  /** run the command over a wait that ends as given, and read its result against the registered schema */
  async function run(options: Partial<ReviewChecksAwaitOptions>, end: ChecksAwaitResult | Error) {
    const output: string[] = [];
    const waitedForMerge: boolean[] = [], logged: string[] = [];
    await handleReviewChecksAwait({ ...target, ...options }, {
      readTimingSettings: configuredTiming, logEnd: ({ state }) => { logged.push(state); return Promise.resolve(); },
      awaitChecks: async ({ forMerge }) => {
        waitedForMerge.push(forMerge === true);
        if (end instanceof Error) throw end;
        return end;
      },
      retrieveFailureLogs: async () => ({
        ...base, mode: "review-failed-check-logs", state: "unavailable", nextAction: "retry", cause: "provider", detail: "No log.",
        logs: [], failures: [],
      }),
      write: (text) => output.push(text),
      setExitCode: () => {},
    });
    const printed = JSON.parse(output.join("")) as Record<string, unknown>;
    expect(createProductionSchemaRegistry().get("review-checks-await-result")?.parse(printed)).toEqual(printed);
    // however a wait ends, the run it is part of hears of it once, before the answer is out
    expect(logged).toEqual([printed.state]);
    return { printed, waitedForMerge };
  }

  it("waits for the merge only where the call asks for it", async () => {
    await expect(run({ forMerge: true }, settled)).resolves.toEqual({ printed: settled, waitedForMerge: [true] });
    await expect(run({}, pending)).resolves.toMatchObject({ waitedForMerge: [false] });
  });

  it.each([
    { end: pending, says: "An unfinished check holds the merge. Wait again" },
    { end: unavailable, says: "ARC could not read whether the merge can go through. Wait again" },
    { end: heldFailure, says: "A failed check holds the merge. Fix the failure and rerun the check, then wait again" },
  ])("names the same wait again after $end.state", async ({ end, says }) => {
    const { printed } = await run({ forMerge: true, timeoutMs: "2000", pollIntervalMs: "500" }, end);
    const argv = [...plainArgv, "--for-merge", "--timeout-ms", "2000", "--poll-interval-ms", "500"];
    expect(printed).toMatchObject({ ...end, continuation: { argv, text: `${says}: \`${argv.join(" ")}\`.` } });
    expect((await run({ forMerge: true }, end)).printed).toMatchObject({ continuation: { argv: [...plainArgv, "--for-merge"] } });
  });

  it("keeps the failed checks' logs beside what else holds the merge", async () => {
    await expect(run({ forMerge: true }, heldFailure)).resolves.toMatchObject({
      printed: { ...heldFailure, failureLogs: { state: "unavailable", detail: "No log." } },
    });
  });

  it("names the same wait again where the wait itself fails", async () => {
    const { printed } = await run({ forMerge: true, timeoutMs: "2000" }, new Error("The merge.lock setting is broken."));
    expect(printed).toMatchObject({ state: "blocked", reason: "checks-unavailable", detail: "The merge.lock setting is broken.",
      remedy: { argv: [...plainArgv, "--for-merge", "--timeout-ms", "2000"] } });
  });

  it.each([pending, unavailable])("names a plain wait by its target alone after $state", async (end) => {
    const { printed } = await run({ timeoutMs: "2000", pollIntervalMs: "500" }, end);
    expect(printed).toMatchObject({ continuation: { argv: plainArgv } });
  });

  it("names a plain wait by its target alone where the wait itself fails", async () => {
    const { printed } = await run({ timeoutMs: "2000" }, new Error("The host is unavailable."));
    expect(printed).toMatchObject({ state: "blocked", remedy: { argv: plainArgv, text: "Required-check status must be readable for the "
      + `exact target. Resolve the host read failure, then re-run: \`${plainArgv.join(" ")}\`.` } });
  });

  it("names no command after a failed check where the call waits on the checks alone", async () => {
    expect((await run({}, failed)).printed).not.toHaveProperty("continuation");
  });
});
