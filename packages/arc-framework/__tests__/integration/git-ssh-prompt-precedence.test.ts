import type { Options } from "execa";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createExecaRawGitExec } from "../../src/lib/git/process-executor.js";
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { expectedRejection } from "../helpers/expected-rejection.js";
import { TestTimeLimitError } from "../helpers/test-time-limit-error.js";
import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";

const launch = vi.hoisted(() => vi.fn<(file: string, args: readonly string[], options: Options) => unknown>());
vi.mock("execa", () => ({ execa: launch }));
const { execa } = await vi.importActual<typeof import("execa")>("execa");
// eslint-disable-next-line arc/time-limit-class -- the cases check the helper's expiry at this limit and a held exit's return before it
const limit = unscaledTimeLimit(2_000);

function launchProgram(source: string): void {
  launch.mockImplementation((_file, _args, options) =>
    execaWithTimeLimit(process.execPath, ["-e", source], { ...options, timeout: limit }, execa));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("FORCE_COLOR", undefined);
  launch.mockImplementation((file, args, options) =>
    execaWithTimeLimit(file, args, { ...options, timeout: timeLimit("derived2563ms") }, execa));
});
afterEach(() => vi.unstubAllEnvs());

it("proves inherited conflicting values lose by OpenSSH first-value precedence", async () => {
  vi.stubEnv(
    "GIT_SSH_COMMAND",
    "ssh -oBatchMode=no -oNumberOfPasswordPrompts=3",
  );

  const result = await createExecaRawGitExec(process.cwd())([
    "-c",
    'alias.ssh-policy=!f() { eval "$GIT_SSH_COMMAND -G prompt.invalid"; }; f',
    "ssh-policy",
  ]);
  const configuration = Buffer.from(result.stdout).toString("utf8");
  expect(configuration).toMatch(/^batchmode yes$/mu);
  expect(configuration).toMatch(/^numberofpasswordprompts 0$/mu);
});

it("preserves a helper deadline through Git error normalization", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  await expect(createExecaRawGitExec(process.cwd())(["--version"])).rejects.toMatchObject({
    cause: expect.any(TestTimeLimitError),
  });
});

it.each([false, true])("keeps the Git process exit (output held open: %s)", async (held) => {
  launchProgram(`
    // detached, or Windows ends the holder with this program and its output closes at once
    if (${held}) require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 6000)"],
      { stdio: ["ignore", "inherit", "inherit"], detached: true }).unref();
    process.stderr.write("git diagnostic");
    process.exitCode = 7;
  `);
  const started = performance.now();
  expect(await expectedRejection(createExecaRawGitExec(process.cwd())(["--version"])))
    .toMatchObject({ exitCode: 7, stderr: "git diagnostic" });
  expect(performance.now() - started).toBeLessThan(4_000);
}, timeLimit("derived12975ms"));
