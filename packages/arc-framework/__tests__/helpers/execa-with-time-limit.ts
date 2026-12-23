import type { ChildProcess } from "node:child_process";
import { execa, type Options, type Result } from "execa";

import { TestTimeLimitError } from "./test-time-limit-error.js";
import type { TimeLimit } from "./time-limit.js";

/** capture the native execa result, or reject at the call's own deadline */
export function execaWithTimeLimit<O extends Options & { timeout?: TimeLimit }>(
  file: string, args: readonly string[], options: O, execute = execa,
): Promise<Result<O>> & { child: ChildProcess } {
  const { timeout } = options;
  const started = performance.now();
  // the deadline option does not change the result's stdio types
  const command = execute(file, args, { ...options, timeout: undefined } as O);
  const child = command.nodeChildProcess;
  if (!timeout) return Object.assign(command.then(result => result), { child });
  const stdout: Buffer[] = [], stderr: Buffer[] = [];
  child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk));
  child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        const output = { stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString() };
        const message = [`Command timed out after ${timeout} milliseconds: ${[file, ...args].join(" ")}`,
          output.stderr, output.stdout].filter(Boolean).join("\n\n");
        reject(Object.assign(new TestTimeLimitError(message), output, { timedOut: true, durationMs: performance.now() - started }));
        command.kill();
      }
      // execa can finish collecting partial output once the inherited pipes are closed
      child.stdout?.destroy();
      child.stderr?.destroy();
    }, timeout);
  });
  return Object.assign(Promise.race([command, deadline]).finally(() => clearTimeout(timer)), { child });
}
