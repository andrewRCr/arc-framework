/**
 * E2E test helpers.
 *
 * Provides CLI invocation and temp repo setup for end-to-end tests. These
 * helpers are intentionally standalone — they import only from node builtins,
 * not from the CLI source. E2E tests exercise the built artifact through the
 * package's published entry point (`bin/arc.js`), not source modules.
 */

import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

import { CLI_PATH, assertCliBuilt } from "../helpers/cli-spawn.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { emitsMachineReadablePayload, usesPseudoTty } from "../helpers/cli-transport.js";
import { recordCliInvocationForCurrentTest } from "../helpers/test-cost-timeout.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import type { TimeLimit } from "../helpers/time-limit.js";
import { TestTimeLimitError } from "../helpers/test-time-limit-error.js";

export { commitAll } from "../helpers/temp-repo.js";

const execFileAsync = promisify(execFile);

/**
 * Compose the deterministic environment shared by built-CLI tests. The CLI opens the test process's store selection, the
 * ref backend unless the running test set the in-repo store override.
 */
function builtCliEnvironment(overrides?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ARC_DISABLE_UPDATE_CHECKS: "1",
    NO_COLOR: "1",
    ...overrides,
  };
}

interface PseudoTerminalOptions {
  cwd: string;
  timeout: TimeLimit;
  env: NodeJS.ProcessEnv;
}

/**
 * refuse a missing directory before anything starts
 *
 * execFile and spawn would start the command in this process's own directory, the checkout the tests run from, and a
 * case cut at its limit can resume after its afterEach cleared the directory variable it shares.
 */
function requireDirectory(cwd: string): void {
  if (!cwd) throw new Error("No directory to run in: the caller passed none, so nothing was started");
}

/** capture an execFile invocation with a deadline independent of its callback */
function execFileWithinLimit(
  file: string,
  args: readonly string[],
  { timeout, ...options }: PseudoTerminalOptions,
): Promise<RunResult> {
  return new Promise((resolveResult, rejectResult) => {
    let settled = false;
    let exitCode: number | null | undefined;
    const child = execFile(file, args, { ...options, encoding: "utf8" }, (error, stdout, stderr) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const result = { stdout, stderr };
      if (error) rejectResult(Object.assign(error, result));
      else resolveResult({ ...result, exitCode: 0 });
    });
    const stdout: string[] = [];
    const stderr: string[] = [];
    child.stdout?.on("data", (chunk: string) => stdout.push(chunk));
    child.stderr?.on("data", (chunk: string) => stderr.push(chunk));
    child.once("exit", (code) => { exitCode = code; });
    const timer = timeout > 0 ? setTimeout(() => {
      settled = true;
      const result = { stdout: stdout.join(""), stderr: stderr.join("") };
      if (exitCode !== undefined) {
        resolveResult({ ...result, exitCode: exitCode ?? 1 });
      } else {
        // keep execFile's message and termination signal while settling before its callback
        rejectResult(Object.assign(new TestTimeLimitError(
          `Command failed: ${[file, ...args].join(" ")}\n${result.stderr}`,
        ), result));
        child.kill();
      }
      child.stdout?.destroy();
      child.stderr?.destroy();
    }, timeout) : undefined;
  });
}

/** Run one argv-safe command under the host's native `script` utility. */
async function runInPseudoTerminal(
  command: readonly string[],
  options: PseudoTerminalOptions,
): Promise<RunResult> {
  if (process.platform === "darwin") return runBsdPseudoTerminal(command, options);
  const args = ["-qec", command.map(shellEscape).join(" "), "/dev/null"];
  return execFileWithinLimit("script", args, options);
}

/** BSD `script` requires non-socket stdin, which `execFile` cannot provide. */
function runBsdPseudoTerminal(
  command: readonly string[],
  options: PseudoTerminalOptions,
): Promise<RunResult> {
  return runWithIgnoredInput("script", ["-q", "/dev/null", ...command], options, false);
}

/**
 * Run a shell script beneath one persistent anchor shell, reading its output as a terminal shows it.
 *
 * Windows has no pseudo-terminal utility, so there the shell runs on pipes with its error stream merged into its
 * output, as a terminal merges them; it is not interactive and sets no terminal size, whose warnings would join that
 * output. Git Bash reads backslashes inside a quoted command-line argument as escapes, which would halve those in a
 * Windows path, so the script reaches it through the environment rather than its command line.
 */
async function runInAnchorShell(
  shell: string,
  script: string,
  options: PseudoTerminalOptions,
): Promise<RunResult> {
  if (process.platform === "win32") {
    const env = { ...options.env, ARC_TEST_ANCHOR_SCRIPT: script };
    return runWithIgnoredInput(shell, ["--noprofile", "--norc", "-c", 'eval "$ARC_TEST_ANCHOR_SCRIPT"'],
      { ...options, env }, true);
  }
  return runInPseudoTerminal(
    [shell, "--noprofile", "--norc", "-ic", `stty cols 500 rows 40; ${script}`],
    options,
  );
}

/** Spawn with closed input, optionally merging the error stream into the output stream in arrival order. */
function runWithIgnoredInput(
  file: string,
  args: readonly string[],
  options: PseudoTerminalOptions,
  mergeStderr: boolean,
): Promise<RunResult> {
  return new Promise((resolveResult, rejectResult) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let settled = false;
    let exitCode: number | null | undefined;
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (mergeStderr ? stdout : stderr).push(chunk));
    const captured = () => ({
      stdout: Buffer.concat(stdout).toString("utf8"),
      stderr: Buffer.concat(stderr).toString("utf8"),
    });
    const resolveExit = (code: number | null) => {
      settled = true;
      clearTimeout(timer);
      resolveResult({ ...captured(), exitCode: code ?? 1 });
    };
    // descendants can hold the output open after the process has exited
    const timer = setTimeout(() => {
      if (exitCode !== undefined) {
        resolveExit(exitCode);
      } else {
        settled = true;
        const error = new TestTimeLimitError(`${file} timed out after ${options.timeout}ms`);
        rejectResult(Object.assign(error, captured()));
        child.kill("SIGKILL");
      }
      child.stdout.destroy();
      child.stderr.destroy();
    }, options.timeout);
    child.once("exit", (code) => { exitCode = code; });
    child.once("close", (code) => {
      if (!settled) resolveExit(code);
    });
    child.on("error", (error) => {
      if (settled || exitCode !== undefined) return;
      settled = true;
      clearTimeout(timer);
      rejectResult(error);
    });
  });
}

interface RunArcOptions {
  timeout?: TimeLimit;
  env?: NodeJS.ProcessEnv;
}

interface RunArcResultOptions extends RunArcOptions {
  /** return a timeout result when the invocation reaches its limit */
  timeLimitResult?: true;
}

/** Result of a CLI invocation. */
export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut?: true;
}

/** Result from several built-CLI invocations sharing one interactive process anchor. */
export interface AnchoredSequenceResult extends RunResult {
  results: unknown[];
}

type AnchoredSequenceLocation =
  | { cwd: string }
  | { cwdFromPreviousJson: string }
  | { reuseResolvedCwd: true };

type AnchoredSequenceEntry =
  | readonly string[]
  | { command: readonly string[] }
  | ({ args: readonly string[] } & AnchoredSequenceLocation)
  | ({ command: readonly string[] } & AnchoredSequenceLocation);

/**
 * Run Git in an E2E fixture repository with project hooks disabled.
 *
 * @param cwd - Fixture repository root
 * @param args - Git arguments after the executable name
 * @returns Trimmed standard output
 */
export async function git(cwd: string, args: string[]): Promise<string> {
  requireDirectory(cwd);
  const { stdout } = await execFileAsync(
    "git",
    ["-c", "core.hooksPath=/dev/null", ...args],
    { cwd },
  );
  return stdout.trim();
}

function commandFailure(error: unknown, timeLimitResult = false): RunResult {
  const timedOut = error instanceof TestTimeLimitError;
  if (timedOut && !timeLimitResult) throw error;
  const failure = error as { stdout?: string; stderr?: string; code?: number | string };
  return {
    stdout: failure.stdout ?? "",
    stderr: failure.stderr ?? "",
    exitCode: typeof failure.code === "number" ? failure.code : 1,
    ...(timedOut ? { timedOut: true as const } : {}),
  };
}

/**
 * Invoke the built CLI as a subprocess.
 *
 * Spawns `node bin/arc.js ...args` in the given working directory. Captures
 * stdout, stderr, and exit code. Disables optional update checks and sets
 * `NO_COLOR=1` so the test contract is offline and free of ANSI escapes.
 *
 * @param args - CLI arguments (e.g., `["init", "--yes", "--name", "test"]`)
 * @param cwd - Working directory for the CLI process
 * @param options - Optional timeout and env overrides
 * @returns Captured stdout, stderr, and exit code
 */
export async function runArc(
  args: string[],
  cwd: string,
  options?: RunArcResultOptions,
): Promise<RunResult> {
  requireDirectory(cwd);
  assertCliBuilt();
  // JSON contracts need a clean stdout channel. On Linux, `script` allocates a
  // pseudo-TTY whose transcript merges stderr into the captured stdout, so an
  // advisory or warn would prefix a JSON payload and break `JSON.parse`. Route
  // machine-readable invocations through the non-TTY helper; keep the TTY path
  // for interactive clack/TUI coverage.
  if (args.includes("--json") || emitsMachineReadablePayload(args)) {
    return runArcNoTty(args, cwd, options);
  }
  const timeout = options?.timeout ?? CALL_LIMIT;
  recordCliInvocationForCurrentTest(timeout);
  const env = builtCliEnvironment(options?.env);
  try {
    return usesPseudoTty(args)
      ? await execFileWithinLimit(
        "script",
        ["-qec", buildScriptCommand(args), "/dev/null"],
        { cwd, timeout, env },
      )
      : await execFileWithinLimit(
        process.execPath,
        [CLI_PATH, ...args],
        { cwd, timeout, env },
      );
  } catch (error) {
    return commandFailure(error, options?.timeLimitResult);
  }
}

/** Invoke ARC beneath one real interactive-shell anchor for locus-aware commands. */
export async function runArcAnchored(
  args: string[],
  cwd: string,
  options?: RunArcOptions,
): Promise<RunResult> {
  requireDirectory(cwd);
  assertCliBuilt();
  const timeout = options?.timeout ?? CALL_LIMIT;
  recordCliInvocationForCurrentTest(timeout);
  const env = builtCliEnvironment({ PS1: "", ...options?.env });
  const command = [process.execPath, CLI_PATH, ...args].map(shellEscape).join(" ");
  const interactiveCommand = `${command}; command_status=$?; exit $command_status`;
  const result = await runInAnchorShell("bash", interactiveCommand, { cwd, timeout, env }).catch(commandFailure);
  return { ...result, stdout: normalizeAnchoredOutput(result.stdout) };
}

/** Invoke several ARC commands beneath one persistent interactive-shell anchor. */
export async function runArcAnchoredSequence(
  argsList: readonly AnchoredSequenceEntry[],
  cwd: string,
  options?: RunArcResultOptions & { anchorShellPath?: string },
): Promise<AnchoredSequenceResult> {
  requireDirectory(cwd);
  assertCliBuilt();
  const timeout = options?.timeout ?? CALL_LIMIT;
  for (const entry of argsList) {
    if (!("command" in entry)) recordCliInvocationForCurrentTest(timeout);
  }
  const env = builtCliEnvironment({ PS1: "", ...options?.env });
  const anchorShell = options?.anchorShellPath ?? "bash";
  const commands = argsList.map((entry) => {
    const commandArgs = "command" in entry
      ? entry.command
      : [process.execPath, CLI_PATH, ...("args" in entry ? entry.args : entry)];
    const command = commandArgs.map(shellEscape).join(" ");
    let prefix = "";
    let located = command;
    if ("cwd" in entry) {
      located = `cd ${shellEscape(entry.cwd)} && ${command}`;
    } else if ("cwdFromPreviousJson" in entry) {
      const readField = [
        process.execPath,
        "-e",
        "const fs=require('node:fs');const value=JSON.parse(fs.readFileSync(0,'utf8'));"
          + "const field=process.argv[1].split('.').reduce((current,key)=>current?.[key],value);"
          + "if(typeof field!=='string')throw new Error(`Expected string JSON field ${process.argv[1]}`);"
          + "process.stdout.write(field);",
        entry.cwdFromPreviousJson,
      ].map(shellEscape).join(" ");
      prefix = `arc_sequence_cwd=$(printf '%s' "$arc_sequence_result" | ${readField}); `;
      located = `cd "$arc_sequence_cwd" && ${command}`;
    } else if ("reuseResolvedCwd" in entry) {
      located = `cd "$arc_sequence_cwd" && ${command}`;
    }
    return `${prefix}arc_sequence_result=$(${located}); arc_sequence_status=$?; `
      + `printf '%s\n' "$arc_sequence_result"; (exit $arc_sequence_status)`;
  });
  const command = `${commands.join(" && ")}; command_status=$?; exit $command_status`;
  const result = await runInAnchorShell(anchorShell, command, { cwd, timeout, env })
    .catch((error: unknown) => commandFailure(error, options?.timeLimitResult));
  const stdout = normalizeAnchoredOutput(result.stdout);
  return { ...result, stdout, results: parseJsonLines(stdout) };
}

/**
 * Like {@link runArc}, but always invokes the CLI directly via `node` — never
 * through `script` — so stdin and stdout are real pipes, not a pseudo-TTY. Use
 * for regression tests that must exercise the genuine non-TTY path, where
 * `runArc`'s Linux `script` wrapper would otherwise allocate a TTY and mask it.
 *
 * @param args - CLI arguments
 * @param cwd - Working directory for the CLI process
 * @param options - Optional timeout and env overrides
 * @returns Captured stdout, stderr, and exit code
 */
export async function runArcNoTty(
  args: string[],
  cwd: string,
  options?: RunArcResultOptions,
): Promise<RunResult> {
  requireDirectory(cwd);
  assertCliBuilt();
  const timeout = options?.timeout ?? CALL_LIMIT;
  recordCliInvocationForCurrentTest(timeout);
  const env = builtCliEnvironment(options?.env);
  try {
    return await execFileWithinLimit(process.execPath, [CLI_PATH, ...args], { cwd, timeout, env });
  } catch (error) {
    return commandFailure(error, options?.timeLimitResult);
  }
}

/**
 * Invoke the built CLI with a TTY stdin and piped stdout.
 *
 * @param args - CLI arguments.
 * @param cwd - Working directory for the CLI process.
 * @param options - Optional timeout and environment overrides.
 * @returns Captured stdout, stderr, and exit code.
 */
export async function runArcWithStdoutPipe(
  args: string[],
  cwd: string,
  options?: RunArcResultOptions,
): Promise<RunResult> {
  requireDirectory(cwd);
  assertCliBuilt();
  const timeout = options?.timeout ?? CALL_LIMIT;
  recordCliInvocationForCurrentTest(timeout);
  const env = builtCliEnvironment(options?.env);
  try {
    const pipeline = `${buildScriptCommand(args, false)} | cat`;
    return await runInPseudoTerminal(
      ["bash", "-o", "pipefail", "-c", `stty cols 500 rows 40; ${pipeline}`],
      { cwd, timeout, env },
    );
  } catch (error) {
    return commandFailure(error, options?.timeLimitResult);
  }
}

/**
 * Invoke the built CLI with caller-provided stdin and real pipes.
 *
 * @param args - CLI arguments.
 * @param cwd - Working directory for the CLI process.
 * @param stdin - UTF-8 content supplied to standard input.
 * @param options - Optional timeout and environment overrides.
 * @returns Captured stdout, stderr, and exit code.
 */
export function runArcWithStdin(
  args: string[],
  cwd: string,
  stdin: string,
  options?: RunArcOptions,
): Promise<RunResult> {
  requireDirectory(cwd);
  assertCliBuilt();
  const timeout = options?.timeout ?? CALL_LIMIT;
  recordCliInvocationForCurrentTest(timeout);
  const env = builtCliEnvironment(options?.env);

  return new Promise<RunResult>((resolveResult, rejectResult) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], { cwd, env, stdio: "pipe" });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let exitCode: number | null | undefined;
    let settled = false;
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));

    const resolveExit = (code: number | null) => {
      settled = true;
      clearTimeout(timer);
      resolveResult({
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        exitCode: code ?? 1,
      });
    };
    const stopCapture = () => {
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const timer = setTimeout(() => {
      if (exitCode !== undefined) {
        resolveExit(exitCode);
      } else {
        settled = true;
        rejectResult(new TestTimeLimitError(`CLI invocation timed out after ${timeout}ms`));
        child.kill("SIGKILL");
      }
      stopCapture();
    }, timeout);
    const rejectFailure = (error: Error) => {
      settled = true;
      clearTimeout(timer);
      rejectResult(error);
      stopCapture();
    };
    child.once("exit", (code) => { exitCode = code; });
    child.once("close", (code) => {
      if (!settled) resolveExit(code);
    });
    child.on("error", (error) => {
      if (!settled && exitCode === undefined) rejectFailure(error);
    });
    // the command may exit before buffered input drains
    child.stdin.on("error", (error: NodeJS.ErrnoException) => {
      if (settled || exitCode !== undefined || error.code === "EPIPE") return;
      rejectFailure(error);
      child.kill("SIGKILL");
    });
    child.stdin.end(stdin);
  });
}

function buildScriptCommand(args: string[], useExec = true): string {
  const nodeCommand = [process.execPath, CLI_PATH, ...args].map(shellEscape).join(" ");
  return `stty cols 120 rows 40; ${useExec ? "exec " : ""}${nodeCommand}`;
}

function shellEscape(value: string): string {
  return `'${value.replaceAll("'", "'\"'\"'")}'`;
}

function normalizeAnchoredOutput(value: string): string {
  const lines = value
    .replaceAll("\r", "")
    .replaceAll("^D\b\b", "")
    .replaceAll("\u0004\b\b", "")
    .split("\n")
    .filter((line) => !/^bash: child setpgid \(\d+ to \d+\): Operation not permitted$/u.test(line));
  const lastContent = lines.at(-1) === "" ? lines.length - 2 : lines.length - 1;
  if (lines[lastContent] === "exit") lines.splice(lastContent, 1);
  return lines.join("\n");
}

/** Join clack box continuations so assertions inspect logical values independent of terminal width. */
export function unwrapPresentationOutput(value: string): string {
  return value.replace(/\s*([│|])\r?\n\1\s*/gu, "");
}

function parseJsonLines(value: string): unknown[] {
  const parsed: unknown[] = [];
  for (const line of value.split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      parsed.push(JSON.parse(line));
    } catch {
      // Transcript noise that resembles JSON must not discard earlier command results.
    }
  }
  return parsed;
}

/**
 * Create a temporary git repo for E2E testing.
 *
 * Layers e2e personality — the `arc-e2e-` prefix and a pre-set `arc.identity`
 * (so `arc init --yes` skips the interactive identity prompt) — over the shared
 * factory core.
 *
 * @param prefix - Temp directory name prefix (default: `"arc-e2e-"`)
 * @returns Absolute path to the temp repo
 */
export function createTempRepo(prefix = "arc-e2e-"): Promise<string> {
  return createTempRepoCore({ prefix, identity: "test-user" });
}

/**
 * Remove a temporary directory via the shared retry-safe removal primitive.
 *
 * @param dir - Absolute path to the directory to remove
 */
export function cleanupTempDir(dir: string): Promise<void> {
  return removeGitBackedDir(dir);
}

// Re-export so e2e tests route inline git-backed teardowns through the same
// retry-safe primitive without reaching past the tier helper.
export { removeGitBackedDir };
