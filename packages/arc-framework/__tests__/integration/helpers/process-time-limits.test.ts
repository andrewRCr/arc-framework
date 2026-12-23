/** process limit and exit behavior for CLI and shell script helpers */

import type { ChildProcess, SpawnOptions } from "node:child_process";

import { beforeEach, expect, it, vi } from "vitest";

import { runCli } from "../../helpers/run-cli.js";
import { runScript } from "../../helpers/run-script.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { unscaledTimeLimit, type TimeLimit } from "../../helpers/time-limit.js";

const launch = vi.hoisted(() => vi.fn<(file: string, args: readonly string[], options: SpawnOptions) => ChildProcess>());
vi.mock("node:child_process", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:child_process")>(),
  spawn: launch,
}));
const { spawn } = await vi.importActual<typeof import("node:child_process")>("node:child_process");

// eslint-disable-next-line arc/time-limit-class -- each helper's error names the limit it reached
const timeout = unscaledTimeLimit(300);
// long enough for a loaded Windows runner to start and exit the program before the limit, and short of the holder
// eslint-disable-next-line arc/time-limit-class -- the case checks that a helper returns at this limit while the holder runs on
const exitLimit = unscaledTimeLimit(2_000);
const launchProgram = (source: string) => {
  launch.mockImplementation((_file, _args, options) => spawn(process.execPath, ["-e", source], options));
};
const helpers = [
  ["runCli", (limit: TimeLimit) => runCli([], { timeout: limit })],
  ["runScript", (limit: TimeLimit) => runScript("unused.sh", [], { timeout: limit })],
] as const;

beforeEach(() => vi.resetAllMocks());

it.each(helpers)("%s rejects with the named error and its original message", async (name, run) => {
  launchProgram("setTimeout(() => {}, 2000)");
  const error: unknown = await run(timeout).catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(TestTimeLimitError);
  expect(error instanceof TestTimeLimitError && Object.hasOwn(error, "name")).toBe(true);
  expect(error).toMatchObject({
    name: "TestTimeLimitError",
    message: `${name} timed out after ${timeout}ms`,
  });
});

it.each(helpers)("%s returns an early exit while a descendant holds its output open", async (_name, run) => {
  launchProgram(`
    const { spawn } = require("node:child_process");
    // detached, or Windows ends the holder with this program and its output closes at once
    const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)"], { stdio: "inherit", detached: true });
    holder.unref();
    process.stdout.write("partial stdout");
    process.stderr.write("partial stderr");
    process.exitCode = 7;
  `);
  const started = performance.now();
  await expect(run(exitLimit)).resolves.toEqual({ exitCode: 7, stdout: "partial stdout", stderr: "partial stderr" });
  expect(performance.now() - started).toBeLessThan(6_000);
});
