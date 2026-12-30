import type { ChildProcess, SpawnOptions } from "node:child_process";
import { resolve } from "node:path";

import { beforeEach, expect, it, vi } from "vitest";

import { runRound } from "../../e2e/true-race.js";
import { expectedRejection } from "../../helpers/expected-rejection.js";
import { readOnlyGitEndpoint } from "../../helpers/store/read-only-git-remote.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { timeLimit, unscaledTimeLimit } from "../../helpers/time-limit.js";

const launch = vi.hoisted(() => vi.fn<(file: string, args: readonly string[], options: SpawnOptions) => ChildProcess>());
vi.mock("node:child_process", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:child_process")>(),
  spawn: launch,
}));
const { spawn } = await vi.importActual<typeof import("node:child_process")>("node:child_process");

const launchProgram = (program: string) => {
  launch.mockImplementation((_file, _args, options) => spawn(process.execPath, ["-e", program], {
    ...options, env: { ...process.env, FORCE_COLOR: undefined },
  }));
};
// detached, or Windows ends the holder with its parent and the output closes at once
const holdOutput = `
  require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 6000)"],
    { stdio: ["ignore", "inherit", "inherit"], detached: true }).unref();
`;
beforeEach(() => vi.resetAllMocks());

it("rejects when a race worker cannot reach its barrier before the limit", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  // eslint-disable-next-line arc/time-limit-class -- the error names the barrier limit it reached
  const result = runRound([[]], { readyTimeoutMs: unscaledTimeLimit(300) });
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow("true-race barrier timed out after 300ms");
});

it.each([false, true])("keeps an early race-worker failure (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} process.stderr.write("worker error"); process.exitCode = 7;`);
  const started = performance.now();
  // eslint-disable-next-line arc/time-limit-class -- the case checks that the round returns at this limit while the holder runs on
  await expect(runRound([[]], { readyTimeoutMs: unscaledTimeLimit(2_000) })).resolves.toEqual([
    { exitCode: 7, stdout: "", stderr: "worker error" },
  ]);
  expect(performance.now() - started).toBeLessThan(4_000);
}, timeLimit("derived12975ms"));

it("reports a worker that failed before the barrier, not the time limit its slower peer met", async () => {
  launch.mockImplementationOnce((_file, _args, options) => spawn(process.execPath,
    ["-e", 'process.stderr.write("worker error"); process.exitCode = 7;'], { ...options, env: { ...process.env, FORCE_COLOR: undefined } }));
  launch.mockImplementationOnce((_file, _args, options) => spawn(process.execPath,
    ["-e", "setInterval(() => {}, 1000)"], { ...options, env: { ...process.env, FORCE_COLOR: undefined } }));
  // eslint-disable-next-line arc/time-limit-class -- the case checks the error the round reports once its slower peer meets this limit
  const error = await expectedRejection(runRound([[], []], { readyTimeoutMs: unscaledTimeLimit(2_000) }));
  expect(error).toMatchObject({ message: expect.stringContaining("true-race worker 0 exited 7 before the barrier") });
  expect(error).toMatchObject({ message: expect.stringContaining("worker error") });
  expect(error).toMatchObject({ message: expect.not.stringMatching(/timed out/iu) });
  expect((error as Error).cause).toBeUndefined();
}, timeLimit("derived12975ms"));

it("reports a worker that could not start, not the time limit its slower peer met", async () => {
  const missing = resolve(import.meta.dirname, "missing-race-worker");
  launch.mockImplementationOnce((_file, _args, options) => spawn(missing, [], options));
  launch.mockImplementationOnce((_file, _args, options) => spawn(process.execPath,
    ["-e", "setInterval(() => {}, 1000)"], { ...options, env: { ...process.env, FORCE_COLOR: undefined } }));
  // eslint-disable-next-line arc/time-limit-class -- the case checks the error the round reports once its slower peer meets this limit
  const error = await expectedRejection(runRound([[], []], { readyTimeoutMs: unscaledTimeLimit(500) }));
  expect(error).toMatchObject({ message: expect.stringContaining("true-race worker 0 could not start before the barrier") });
  expect(error).toMatchObject({ message: expect.stringContaining(`spawn ${missing} ENOENT`) });
}, timeLimit("derived12975ms"));

it("rejects when the Git daemon cannot become ready before its limit", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  await expect(readOnlyGitEndpoint(".")).rejects.toThrow(TestTimeLimitError);
}, timeLimit("derived12975ms"));

it.each([false, true])("keeps an early Git daemon exit (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} process.stderr.write("daemon diagnostic"); process.exitCode = 7;`);
  const started = performance.now();
  expect(await expectedRejection(readOnlyGitEndpoint(".")))
    .toHaveProperty("message", expect.stringContaining("Git daemon exited before readiness: daemon diagnostic"));
  expect(performance.now() - started).toBeLessThan(4_000);
});
