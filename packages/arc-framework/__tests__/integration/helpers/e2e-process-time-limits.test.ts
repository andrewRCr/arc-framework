/** process limits exposed by the built-CLI launchers, and their refusal to start without a directory */

import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import {
  git,
  runArc,
  runArcAnchored,
  runArcAnchoredSequence,
  runArcNoTty,
  runArcWithStdin,
  runArcWithStdoutPipe,
} from "../../e2e/helpers.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

const fixture = await vi.hoisted(async () => {
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const cwd = await mkdtemp(join(tmpdir(), "arc-process-limit-"));
  return { cwd, cli: join(cwd, "fake-cli.cjs") };
});

vi.mock(import("../../helpers/cli-spawn.js"), async (importOriginal) => ({
  ...await importOriginal(),
  CLI_PATH: fixture.cli,
}));

const cwd = tmpdir();
// eslint-disable-next-line arc/time-limit-class -- each launcher's error names the limit it reached
const timeout = unscaledTimeLimit(300);
const options = { timeout, env: { FORCE_COLOR: undefined } };
// long enough for a loaded Windows runner to start and exit the program before the limit, and short of the holder
// eslint-disable-next-line arc/time-limit-class -- the cases check that a launcher returns at this limit while the holder runs on
const exitOptions = { ...options, timeout: unscaledTimeLimit(2_000) };
const hanging = ["hang"];

beforeAll(async () => {
  await writeFile(fixture.cli, `
    if (process.argv[2] === "hang") {
      setTimeout(() => {}, 1800);
    } else {
      const { spawn } = require("node:child_process");
      // detached, or Windows ends the holder with this program and its output closes at once
      const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)"], { stdio: "inherit", detached: true });
      holder.unref();
      process.stdout.write("partial stdout");
      process.stderr.write("partial stderr");
      process.exitCode = 7;
    }
  `);
});

afterAll(async () => {
  await rm(fixture.cwd, { recursive: true, force: true });
});

const ptyMessage = process.platform === "darwin" ? /^script timed out after 300ms$/u : /^Command failed: script /u;
const anchorMessage = process.platform === "win32" ? /^bash timed out after 300ms$/u : ptyMessage;

const launchers = [
  ["runArc", () => runArc(hanging, cwd, options),
    process.platform === "linux" ? ptyMessage : /^Command failed: /u],
  ["runArcNoTty", () => runArcNoTty(hanging, cwd, options), /^Command failed: /u],
  ["runArcAnchored", () => runArcAnchored(hanging, cwd, options), anchorMessage],
  ["runArcAnchoredSequence", () => runArcAnchoredSequence([hanging], cwd, options), anchorMessage],
  ["runArcWithStdin", () => runArcWithStdin(hanging, cwd, "", options), /^CLI invocation timed out after 300ms$/u],
] as const;

it.each(launchers)("%s rejects with the named error and its original message", async (_name, run, message) => {
  const result = run();
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow(message);
});

// the stdout pipe launcher runs the CLI under `script` and `stty`, which Windows lacks
it.skipIf(process.platform === "win32")("runArcWithStdoutPipe rejects with the named error", async () => {
  const result = runArcWithStdoutPipe(hanging, cwd, options);
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow(ptyMessage);
});

const pipeLaunchers = [
  ["runArcNoTty (execFile)", () => runArcNoTty(["exit"], cwd, exitOptions)],
  ["runArcWithStdin (spawn)", () => runArcWithStdin(["exit"], cwd, "", exitOptions)],
] as const;

it.each(pipeLaunchers)("%s returns an early exit while a descendant holds its output open", async (_name, run) => {
  const started = performance.now();
  await expect(run()).resolves.toEqual({ exitCode: 7, stdout: "partial stdout", stderr: "partial stderr" });
  const elapsed = performance.now() - started;
  expect(elapsed).toBeGreaterThanOrEqual(exitOptions.timeout - 25);
  expect(elapsed).toBeLessThan(6_000);
});

it("runArcAnchored returns an early exit while a descendant holds its output open", async () => {
  const started = performance.now();
  const result = await runArcAnchored(["exit"], cwd, exitOptions);
  expect(result.exitCode).toBe(7);
  expect(result.stdout).toContain("partial stdout");
  expect(result.stdout).toContain("partial stderr");
  expect(performance.now() - started).toBeLessThan(6_000);
});

// a case cut at its limit can resume after its afterEach cleared its shared directory and run in the worker's checkout
it.each([undefined, ""])("git and runArc refuse a missing directory (%j) before starting anything", async (directory) => {
  const missing = directory as string;
  await expect(git(missing, ["status"])).rejects.toThrow("No directory to run in");
  await expect(runArc(hanging, missing, options)).rejects.toThrow("No directory to run in");
});
