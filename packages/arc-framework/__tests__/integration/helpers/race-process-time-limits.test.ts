import type { ChildProcess, SpawnOptions } from "node:child_process";

import { beforeEach, expect, it, vi } from "vitest";

import { runRound } from "../../e2e/true-race.js";
import { readOnlyGitEndpoint } from "../../helpers/store/read-only-git-remote.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";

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
const holdOutput = `
  require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 6000)"],
    { stdio: ["ignore", "inherit", "inherit"] }).unref();
`;
beforeEach(() => vi.resetAllMocks());

it("rejects when a race worker cannot reach its barrier before the limit", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  const result = runRound([[]], { readyTimeoutMs: 300 });
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow("true-race barrier timed out after 300ms");
});

it.each([false, true])("keeps an early race-worker failure (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} process.stderr.write("worker error"); process.exitCode = 7;`);
  const started = performance.now();
  await expect(runRound([[]], { readyTimeoutMs: 2_000 })).resolves.toEqual([
    { exitCode: 7, stdout: "", stderr: "worker error" },
  ]);
  expect(performance.now() - started).toBeLessThan(4_000);
}, 10_000);

it("rejects when the Git daemon cannot become ready before its limit", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  await expect(readOnlyGitEndpoint(".")).rejects.toThrow(TestTimeLimitError);
}, 10_000);

it.each([false, true])("keeps an early Git daemon exit (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} process.stderr.write("daemon diagnostic"); process.exitCode = 7;`);
  const started = performance.now();
  await expect(readOnlyGitEndpoint(".")).rejects.toThrow("Git daemon exited before readiness: daemon diagnostic");
  expect(performance.now() - started).toBeLessThan(4_000);
});
