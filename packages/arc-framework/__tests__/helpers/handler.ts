/** Handler-seam execution with process output, exit-code, and working-directory capture. */

import { vi } from "vitest";

/** Observable result emitted by one in-process CLI handler. */
export interface HandlerRunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/** Process inputs scoped to one in-process handler invocation. */
export interface HandlerRunOptions {
  env?: Readonly<Record<string, string>>;
  /** the calling case's signal: a call whose case was cut before its turn came runs nothing */
  signal?: AbortSignal;
}

let lastCall: Promise<void> = Promise.resolve();

/** run once every earlier call has ended, unless the calling case was cut while it waited */
async function processTurn<T>(signal: AbortSignal | undefined, run: () => Promise<T>): Promise<T> {
  const previous = lastCall;
  let end = (): void => {};
  lastCall = new Promise((resolve) => { end = resolve; });
  await previous;
  try {
    // a cut case has lost its fixture, so its turn must not change the process state the next case runs in
    signal?.throwIfAborted();
    return await run();
  } finally {
    end();
  }
}

/**
 * run one CLI handler at an isolated repository locus and capture its process-facing result
 *
 * a test cut at its time limit leaves its handler running, and two calls would share one process's output, exit code,
 * environment and working directory, so each call starts only once the one before it has ended.
 *
 * @param cwd - repository directory the handler should resolve as its ambient locus
 * @param handler - handler invocation using CLI-parsed inputs
 * @param options - optional process environment visible only during this invocation
 * @returns captured standard output, standard error, and normalized exit code
 */
export async function runHandlerAt(
  cwd: string,
  handler: () => Promise<void>,
  options: HandlerRunOptions = {},
): Promise<HandlerRunResult> {
  return processTurn(options.signal, () => captureHandler(cwd, handler, options));
}

/**
 * run one in-process call from `cwd` in the same turn order as handler calls, restoring the working directory and
 * exit code it may change
 * @param cwd - directory the call resolves as its working directory
 * @param run - the call
 * @param signal - the calling case's signal
 * @returns the call's result
 */
export function runInProcessAt<T>(cwd: string, run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return processTurn(signal, async () => {
    const originalCwd = process.cwd();
    const originalExitCode = process.exitCode;
    try {
      process.chdir(cwd);
      return await run();
    } finally {
      process.exitCode = originalExitCode;
      process.chdir(originalCwd);
    }
  });
}

async function captureHandler(
  cwd: string,
  handler: () => Promise<void>,
  options: HandlerRunOptions,
): Promise<HandlerRunResult> {
  const originalCwd = process.cwd();
  const originalExitCode = process.exitCode;
  const stdout: string[] = [];
  const stderr: string[] = [];
  const stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    stdout.push(typeof chunk === "string" ? chunk : chunk.toString());
    return true;
  });
  const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
    stderr.push(typeof chunk === "string" ? chunk : chunk.toString());
    return true;
  });
  const originalEnvironment = new Map(
    Object.keys(options.env ?? {}).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, options.env);
  process.exitCode = undefined;
  try {
    process.chdir(cwd);
    await handler();
    const exitCode = process.exitCode === undefined || process.exitCode === null
      ? 0
      : Number(process.exitCode);
    if (!Number.isInteger(exitCode)) {
      throw new Error(`Handler assigned an invalid process exit code: ${String(process.exitCode)}`);
    }
    return { stdout: stdout.join(""), stderr: stderr.join(""), exitCode };
  } finally {
    process.exitCode = originalExitCode;
    for (const [key, value] of originalEnvironment) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
    // last, so a working directory that is gone cannot leave the rest unrestored
    process.chdir(originalCwd);
  }
}
