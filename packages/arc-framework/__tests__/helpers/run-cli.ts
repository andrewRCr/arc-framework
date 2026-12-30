/**
 * Subprocess CLI invocation helper for end-to-end purity tests.
 *
 * Spawns `node bin/arc.js <args>` via `child_process.spawn` with `stdio: "pipe"`,
 * collects stdout and stderr buffers separately, and returns
 * `{ stdout, stderr, exitCode }`. Pipe stdio (not a PTY) is the point —
 * subprocess tests assert the CLI's stdout contract under the same non-TTY
 * conditions a downstream consumer (CI, shell pipeline, harness) would see.
 *
 * Forward-compat: `args`, `cwd`, and `env` are parameterizable so future
 * subprocess tests beyond `arc sync` can reuse the helper without modification.
 *
 * @module
 */

import { spawn } from "node:child_process";

import { CLI_PATH, assertCliBuilt } from "./cli-spawn.js";
import { recordCliInvocationForCurrentTest } from "./test-cost-timeout.js";
import { timeLimit, type TimeLimit } from "./time-limit.js";
import { TestTimeLimitError } from "./test-time-limit-error.js";

/** Default subprocess timeout in milliseconds. */
const DEFAULT_TIMEOUT_MS = timeLimit("derived12975ms");

/** Optional overrides for a `runCli` invocation. */
export interface RunCliOptions {
  /** Working directory for the spawned subprocess. Defaults to the parent's cwd. */
  cwd?: string;
  /**
   * Environment variables for the subprocess. Inherited `FORCE_COLOR` is cleared; overrides are merged on top, so
   * callers only need to supply the keys they want to override, and a key passed as `undefined` is dropped.
   */
  env?: NodeJS.ProcessEnv;
  /** Timeout in milliseconds. Default: {@link DEFAULT_TIMEOUT_MS}. */
  timeout?: TimeLimit;
}

/** Result of a `runCli` invocation. */
export interface RunCliResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Spawn the built CLI as a subprocess and capture its stdout, stderr, and
 * exit code.
 *
 * Rejects (does not resolve) if the subprocess fails to spawn or exceeds the
 * configured timeout — the latter sends `SIGKILL` to terminate the child.
 *
 * @param args - CLI arguments (e.g., `["sync", "--json"]`).
 * @param options - Optional overrides for cwd, env, and timeout.
 * @returns Captured stdout, stderr, and exit code.
 */
export function runCli(
  args: string[],
  options: RunCliOptions = {},
): Promise<RunCliResult> {
  const timeout = options.timeout ?? DEFAULT_TIMEOUT_MS;
  recordCliInvocationForCurrentTest(timeout);
  const env = { ...process.env, FORCE_COLOR: undefined, ...(options.env ?? {}) };

  return new Promise<RunCliResult>((resolveResult, rejectResult) => {
    try {
      assertCliBuilt();
    } catch (err) {
      rejectResult(err as Error);
      return;
    }

    const child = spawn("node", [CLI_PATH, ...args], {
      cwd: options.cwd,
      env,
      stdio: "pipe",
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout?.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

    let exit: { code: number | null } | undefined;
    const resolveExit = (code: number | null) => {
      clearTimeout(timer);
      resolveResult({
        stdout: Buffer.concat(stdoutChunks).toString("utf-8"),
        stderr: Buffer.concat(stderrChunks).toString("utf-8"),
        exitCode: code ?? 1,
      });
    };
    const timer = setTimeout(() => {
      child.removeListener("close", resolveExit);
      if (exit) {
        resolveExit(exit.code);
      } else {
        rejectResult(new TestTimeLimitError(`runCli timed out after ${timeout}ms`));
        child.kill("SIGKILL");
      }
      child.stdout.destroy();
      child.stderr.destroy();
    }, timeout);

    child.once("exit", (code) => { exit = { code }; });
    child.once("close", resolveExit);
    child.on("error", (err) => {
      if (exit) return;
      clearTimeout(timer);
      child.removeListener("close", resolveExit);
      rejectResult(err);
    });
  });
}
