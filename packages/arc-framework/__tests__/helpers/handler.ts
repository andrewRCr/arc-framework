/** Handler-seam execution with process output, exit-code, and working-directory capture. */

import { vi } from "vitest";

/** Observable result emitted by one in-process CLI handler. */
export interface HandlerRunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/** process inputs scoped to one in-process turn */
export interface HandlerRunOptions {
  env?: Readonly<Record<string, string>>;
  /** the calling case's signal: a call whose case was cut before its turn came runs nothing */
  signal?: AbortSignal;
}

let lastCall: Promise<void> = Promise.resolve();

/** run once every earlier call has ended, unless the calling case was cut while it waited */
async function processTurn<T>(options: HandlerRunOptions, run: () => Promise<T>): Promise<T> {
  const previous = lastCall;
  let end = (): void => {};
  lastCall = new Promise((resolve) => { end = resolve; });
  await previous;
  try {
    // a cut case has lost its fixture, so its turn must not change the process state the next case runs in
    options.signal?.throwIfAborted();
    return await withEnvironment(options.env, run);
  } finally {
    end();
  }
}

async function withEnvironment<T>(env: HandlerRunOptions["env"], run: () => Promise<T>): Promise<T> {
  if (env === undefined) return run();
  const original = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, env);
    return await run();
  } finally {
    for (const [key, value] of original) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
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
  return processTurn(options, () => captureHandler(cwd, handler));
}

/**
 * run one in-process call from `cwd`, restoring the environment provided to the turn, working directory and exit code.
 * both entry points share a queue, so an invocation that awaits another turn would wait on itself.
 */
export function runInProcessAt<T>(cwd: string, run: () => Promise<T>, options: HandlerRunOptions = {}): Promise<T> {
  return processTurn(options, async () => {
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
    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
    // last, so a working directory that is gone cannot leave the rest unrestored
    process.chdir(originalCwd);
  }
}
