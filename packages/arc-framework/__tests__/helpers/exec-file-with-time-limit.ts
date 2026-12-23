import { execFile, type ChildProcess, type ExecFileOptionsWithStringEncoding } from "node:child_process";
import { promisify } from "node:util";

import { TestTimeLimitError } from "./test-time-limit-error.js";
import type { TimeLimit } from "./time-limit.js";

const execute = promisify(execFile);
type Options = Omit<ExecFileOptionsWithStringEncoding, "encoding" | "timeout"> & { encoding?: BufferEncoding; timeout?: TimeLimit };
type Output = { stdout: string; stderr: string };

/** run a file with a deadline independent of when its output closes */
export function execFileWithTimeLimit(
  file: string, args: readonly string[], { timeout, ...options }: Options = {},
): Promise<Output> & { child: ChildProcess } {
  const command = execute(file, args, { encoding: "utf8", ...options });
  if (!timeout) return command;
  const { child } = command;
  const stdout: string[] = [], stderr: string[] = [];
  child.stdout?.on("data", (chunk: string) => stdout.push(chunk));
  child.stderr?.on("data", (chunk: string) => stderr.push(chunk));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        const output = { stdout: stdout.join(""), stderr: stderr.join("") };
        reject(Object.assign(new TestTimeLimitError(`Command failed: ${[file, ...args].join(" ")}\n${output.stderr}`), output));
        child.kill(options.killSignal);
      }
      // descendants can keep the streams open after the child's own exit
      child.stdout?.destroy();
      child.stderr?.destroy();
    }, timeout);
  });
  return Object.assign(Promise.race([command, deadline]).finally(() => clearTimeout(timer)), { child });
}
