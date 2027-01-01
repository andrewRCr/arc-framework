/**
 * Execa-backed implementations of the injectable Git process seams.
 *
 * @module
 */

import { execa } from "execa";
import { open, type FileHandle } from "node:fs/promises";
import { devNull } from "node:os";
import type { Readable, Writable } from "node:stream";
import { finished } from "node:stream/promises";

import type { InteractionContext } from "../command-input/interaction-context.js";
import type { GitBatchReadScope } from "./batch-reader.js";
import type { RawGitExec } from "./exec.js";
import { gitSubcommandIndex, PUSH_GATE_ID_VARIABLE, type GitExec, type GitExecInput, type GitExecOptions } from "./exec.js";
import { gitExecutable } from "./executable.mjs";
import { ensureRepositoryLongPaths, withLongPathsHint, worktreeChange } from "./long-paths.js";
import { runCancelableGitProcess } from "./process-cancellation.js";
import { assertNativeGitCommandLineCapacity } from "./command-line-capacity.js";
import { normalizeGitRejection } from "./process-error.js";
import { sanitizeGitRepositoryEnvironment } from "./repository-environment.mjs";

export { GIT_REPOSITORY_LOCAL_ENVIRONMENT, sanitizeGitRepositoryEnvironment } from "./repository-environment.mjs";

/** Captured-output ceiling retained by every Git process binding. */
export const MAX_GIT_OUTPUT_BYTES = 64 * 1024 * 1024;

function withoutPathspecEnvironment(base: NodeJS.ProcessEnv | undefined): NodeJS.ProcessEnv {
  const variables = new Set(["GIT_LITERAL_PATHSPECS", "GIT_GLOB_PATHSPECS", "GIT_NOGLOB_PATHSPECS", "GIT_ICASE_PATHSPECS"]);
  return Object.fromEntries(Object.entries(base ?? process.env).filter(([variable]) => !variables.has(variable)));
}

type RawGitOptions = NonNullable<Parameters<RawGitExec>[1]>;

const NONINTERACTIVE_OPENSSH_OPTIONS = [
  "-oBatchMode=yes",
  "-oNumberOfPasswordPrompts=0",
] as const;

const LITERAL_OPENSSH_COMMAND = /^[ \t]*(?<executable>[A-Za-z0-9_@%+=:,./-]+|'[^'\r\n]*'|"(?:[^"$`\\\r\n]|\\[^"$`\\\r\n])*")(?<arguments>(?:[ \t]+(?:[A-Za-z0-9_@%+=:,./-]+|'[^'\r\n]*'|"[^"$`\\\r\n]*"))*)[ \t]*$/u;
const OPENSSH_EXECUTABLE_PATH = /^(?:.*[\\/])?ssh(?:\.exe)?$/iu;

function isLiteralOpenSshExecutable(executable: string): boolean {
  const quote = executable.at(0);
  const path = quote === "'" || quote === '"'
    ? executable.slice(1, -1)
    : executable;
  return OPENSSH_EXECUTABLE_PATH.test(path);
}

/**
 * Build an environment where `cwd` selects the Git repository.
 *
 * @param cwd - Repository working directory, when the command is cwd-scoped.
 * @param environment - Optional invocation-owned environment, replacing ambient inheritance.
 * @returns The inherited environment without repository-local Git overrides.
 */
export function environmentForGitCwd(cwd: string | undefined, environment?: NodeJS.ProcessEnv): NodeJS.ProcessEnv | undefined {
  if (cwd === undefined) return environment;
  return sanitizeGitRepositoryEnvironment(environment ?? process.env);
}

function applyInteractionEnvironment(
  base: NodeJS.ProcessEnv | undefined,
  interaction: InteractionContext["subprocess"] | undefined,
): NodeJS.ProcessEnv | undefined {
  if (interaction?.terminalPrompts !== "forbidden") return base;
  return {
    ...(base ?? process.env),
    GIT_TERMINAL_PROMPT: "0",
    GIT_EDITOR: "true",
    GIT_PAGER: "cat",
    PAGER: "cat",
  };
}

/**
 * Prevent an SSH transport used by Git from reopening a controlling terminal.
 *
 * `GIT_TERMINAL_PROMPT=0` covers Git's credential prompts, but OpenSSH can still
 * prompt through `/dev/tty` when stdin is closed. OpenSSH uses the first value
 * obtained for most options, so the noninteractive options must precede any
 * inherited configuration. Accept only a conservative literal OpenSSH command
 * line, preserving its already-quoted arguments after the fixed options.
 * Refusing shell expressions keeps an inherited command from bypassing this
 * ordering.
 */
function applyNonInteractiveSshEnvironment(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const sshCommand = base.GIT_SSH_COMMAND ?? "ssh";
  const match = LITERAL_OPENSSH_COMMAND.exec(sshCommand);
  const executable = match?.groups?.executable;
  const inheritedArguments = match?.groups?.arguments;
  if (
    executable === undefined
    || inheritedArguments === undefined
    || !isLiteralOpenSshExecutable(executable)
  ) {
    throw new TypeError(
      "GIT_SSH_COMMAND must be a literal OpenSSH command without shell expansion or control operators",
    );
  }
  return {
    ...base,
    GIT_SSH_COMMAND: `${executable} ${NONINTERACTIVE_OPENSSH_OPTIONS.join(" ")}${inheritedArguments}`,
    SSH_ASKPASS_REQUIRE: "never",
  };
}

/** point Git at an empty grafts file and away from replacement refs, so commit parents read as recorded */
function withRecordedParents(environment: NodeJS.ProcessEnv | undefined,
  commitParents: GitExecOptions["commitParents"]): NodeJS.ProcessEnv | undefined {
  return commitParents === "recorded"
    ? { ...(environment ?? process.env), GIT_GRAFT_FILE: devNull, GIT_NO_REPLACE_OBJECTS: "1" }
    : environment;
}

/**
 * construct the captured-output execa adapter without changing the live binding. on Windows, a call that creates,
 * removes or moves a worktree first sets `core.longpaths` in the repository's own config when no config scope sets it.
 *
 * @param maxBuffer - captured-output ceiling; injectable only for focused process-boundary tests
 * @param environment - optional snapshot used by this binding without changing process.env
 * @returns a plain-Promise {@link GitExec} implementation
 */
export function createExecaGitExec(maxBuffer = MAX_GIT_OUTPUT_BYTES, environment?: NodeJS.ProcessEnv): GitExec {
  const run = createCapturedGitRun(maxBuffer, environment);
  return async (command, args, options) => {
    const change = command === "git" && process.platform === "win32" ? worktreeChange(args) : undefined;
    if (change === undefined) return run(command, args, options);
    // other Git clients in the checkout read long paths only from config, never from this call's own flags; GIT_CONFIG
    // redirects `git config` alone, so the key is read and written where the worktree change reads it, and trace output
    // beside an unset key would read as a failed read
    const configRun = createCapturedGitRun(maxBuffer, configCallEnvironment(environment ?? process.env));
    const longPaths = await ensureRepositoryLongPaths(configRun, change.options, options);
    try {
      return await run(command, args, options);
    } catch (error) {
      throw withLongPathsHint(error, longPaths);
    }
  };
}

function configCallEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([name]) => {
    const upper = name.toUpperCase();
    return upper !== "GIT_CONFIG" && !upper.startsWith("GIT_TRACE");
  }));
}

/** a submodule's own ignore setting outranks every -c setting, so only the command's flag counts it */
function withSubmodulesShown(args: readonly string[]): string[] {
  const afterSubcommand = gitSubcommandIndex(args) + 1;
  return [...args.slice(0, afterSubcommand), "--ignore-submodules=none", ...args.slice(afterSubcommand)];
}

// run one Git or other command with captured output, as every captured-output call does
function createCapturedGitRun(maxBuffer: number, environment: NodeJS.ProcessEnv | undefined): GitExec {
  const boundEnvironment = environment === undefined ? undefined : { ...environment };
  return async (command, args, options) => {
    const environment = environmentForGitCwd(options?.cwd, boundEnvironment);
    const indexedEnvironment = options?.indexFile === undefined
      ? environment
      : { ...(environment ?? process.env), GIT_INDEX_FILE: options.indexFile };
    const pathspecEnvironment = options?.clearPathspecEnvironment === true
      ? withoutPathspecEnvironment(indexedEnvironment)
      : indexedEnvironment;
    const diagnosticEnvironment = options?.diagnosticLocale === "stable"
      ? { ...(pathspecEnvironment ?? process.env), LC_ALL: "C", LANG: "C" }
      : pathspecEnvironment;
    const objectEnvironment = options?.objectAccess === "local-only"
      ? { ...(diagnosticEnvironment ?? process.env), GIT_NO_LAZY_FETCH: "1" }
      : diagnosticEnvironment;
    const parentEnvironment = withRecordedParents(objectEnvironment, options?.commitParents);
    const gateEnvironment = options?.pushGateId === undefined
      ? parentEnvironment
      : { ...(parentEnvironment ?? process.env), [PUSH_GATE_ID_VARIABLE]: options.pushGateId };
    const env = applyInteractionEnvironment(gateEnvironment, options?.interaction);
    const effectiveArgs = [
      ...(options?.objectAccess === "local-only" ? ["--no-lazy-fetch"] : []),
      ...(options?.untrackedFiles === "shown" ? ["-c", "status.showUntrackedFiles=normal"] : []),
      ...(options?.submodules === "shown" ? withSubmodulesShown(args) : args),
    ];
    const executable = command === "git" ? gitExecutable(env) : command;
    try {
      const result = await runCancelableGitProcess((cancelSignal) => {
        if (options?.checkNativeWindowsArgv) assertNativeGitCommandLineCapacity(command, effectiveArgs, undefined, executable);
        return execa(executable, effectiveArgs, {
          cwd: options?.cwd,
          env,
          extendEnv: env === undefined,
          cancelSignal,
          maxBuffer,
          stripFinalNewline: false,
          windowsVerbatimArguments: options?.windowsVerbatimArguments,
          ...(options?.input !== undefined ? { input: options.input }
            : options?.interaction?.ambientStdin === "closed" ? { stdin: "ignore" as const } : {}),
        });
      }, options?.signal, { command, args: effectiveArgs });
      return {
        stdout: options?.preserveOutput === true ? result.stdout : result.stdout.trimEnd(),
        stderr: result.stderr,
      };
    } catch (error) {
      throw normalizeGitRejection(error, { command, args: effectiveArgs });
    }
  };
}

/** Construct a byte-preserving Git adapter for raw tree and object reads.
 * @param onStart - Optional process-attempt observer, including starts inside persistent readers.
 * @param environment - Optional snapshot used by this binding without changing process.env.
 */
export function createExecaRawGitExec(
  cwd = process.cwd(),
  maxBuffer = MAX_GIT_OUTPUT_BYTES,
  onStart?: () => void,
  environment?: NodeJS.ProcessEnv,
): RawGitExec {
  const boundEnvironment = environment === undefined ? undefined : { ...environment };
  // each reader keeps the environment of its first read. a command reads hundreds of records through one reader, so
  // building the environment again for each read adds up
  const readerEnvironments = new WeakMap<GitBatchReadScope, NodeJS.ProcessEnv>();
  const invocationEnvironment = (effectiveCwd: string, options: RawGitOptions): NodeJS.ProcessEnv => {
    const environment = environmentForGitCwd(effectiveCwd, boundEnvironment);
    const filteredEnvironment = Object.fromEntries(
      Object.entries(environment ?? process.env).filter(([name]) => !options.removeEnvironment?.includes(name)),
    );
    const indexedEnvironment = options.indexFile === undefined
      ? filteredEnvironment
      : { ...filteredEnvironment, GIT_INDEX_FILE: options.indexFile };
    const objectEnvironment = options.objectAccess === "local-only"
      ? { ...indexedEnvironment, GIT_NO_LAZY_FETCH: "1" }
      : indexedEnvironment;
    const interactionEnvironment = applyInteractionEnvironment(objectEnvironment, {
      terminalPrompts: "forbidden",
      presenters: "forbidden",
      ambientStdin: "closed",
    }) ?? objectEnvironment;
    return options.objectAccess === "local-only" ? interactionEnvironment
      : applyNonInteractiveSshEnvironment(interactionEnvironment);
  };
  const readerEnvironment = (reader: GitBatchReadScope | undefined, effectiveCwd: string, options: RawGitOptions): NodeJS.ProcessEnv => {
    if (reader === undefined || options.indexFile !== undefined || options.removeEnvironment !== undefined) {
      return invocationEnvironment(effectiveCwd, options);
    }
    const held = readerEnvironments.get(reader) ?? invocationEnvironment(effectiveCwd, options);
    readerEnvironments.set(reader, held);
    return held;
  };
  return async (args, options = {}) => {
    const effectiveCwd = options.cwd ?? cwd;
    const reader = options.objectAccess === "local-only" && options.input !== undefined
      && options.outputFile === undefined && args.at(-2) === "cat-file" && args.at(-1) === "--batch" ? options.batchReader : undefined;
    const env = readerEnvironment(reader, effectiveCwd, options);
    const effectiveArgs = options.objectAccess === "local-only"
      ? ["--no-lazy-fetch", ...args]
      : args;
    if (options.input !== undefined && options.inputFile !== undefined) {
      throw new Error("Raw Git input and inputFile cannot both be supplied.");
    }
    const handles: FileHandle[] = [];
    const streams: Array<Readable | Writable> = [];
    try {
      if (reader !== undefined && options.input !== undefined) {
        return await reader.run({ args: effectiveArgs, cwd: effectiveCwd, env, maxBuffer,
          input: options.input, signal: options.signal, onStart });
      }
      const input = options.inputFile === undefined ? undefined : await open(options.inputFile, "r");
      if (input !== undefined) handles.push(input);
      const output = options.outputFile === undefined ? undefined : await open(options.outputFile, "wx", 0o600);
      if (output !== undefined) handles.push(output);
      const inputStream: Readable | undefined = input?.createReadStream({ autoClose: false });
      const outputStream: Writable | undefined = output?.createWriteStream({ autoClose: false });
      streams.push(...[inputStream, outputStream].filter(stream => stream !== undefined));
      const result = await runCancelableGitProcess((cancelSignal) => {
        onStart?.();
        return execa(gitExecutable(env), effectiveArgs, {
          cwd: effectiveCwd,
          env,
          cancelSignal,
          encoding: "buffer",
          stripFinalNewline: false,
          extendEnv: false,
          maxBuffer,
          ...(outputStream === undefined ? {} : { stdout: outputStream, buffer: { stdout: false } }),
          ...(inputStream !== undefined ? { stdin: inputStream }
            : options.input === undefined ? { stdin: "ignore" as const } : { input: options.input }),
        });
      }, options.signal, { command: "git", args: effectiveArgs });
      return { stdout: result.stdout ?? new Uint8Array(), stderr: result.stderr };
    } catch (error) {
      throw normalizeGitRejection(error, { command: "git", args: effectiveArgs });
    } finally {
      const closed = streams.map(stream => finished(stream, { cleanup: true }).catch(() => undefined));
      streams.forEach(stream => { stream.destroy(); });
      await Promise.all(closed);
      await Promise.all(handles.map(handle => handle.close()));
    }
  };
}

/**
 * Construct the stdin-fed execa adapter without changing the live binding.
 *
 * @param maxBuffer - Captured-output ceiling; injectable only for focused process-boundary tests.
 * @param interaction - Invocation-bound terminal and prompt policy.
 * @param environment - Optional snapshot used by this binding without changing process.env.
 * @returns A raw-stdout {@link GitExecInput} implementation.
 */
export function createExecaGitExecInput(
  maxBuffer = MAX_GIT_OUTPUT_BYTES,
  interaction?: InteractionContext["subprocess"],
  environment?: NodeJS.ProcessEnv,
): GitExecInput {
  const boundEnvironment = environment === undefined ? undefined : { ...environment };
  return async (args, input, options) => {
    const environment = environmentForGitCwd(options?.cwd, boundEnvironment);
    const diagnosticEnvironment = options?.diagnosticLocale === "stable"
      ? { ...(environment ?? process.env), LC_ALL: "C", LANG: "C" }
      : environment;
    const objectEnvironment = options?.objectAccess === "local-only"
      ? { ...(diagnosticEnvironment ?? process.env), GIT_NO_LAZY_FETCH: "1" }
      : diagnosticEnvironment;
    const env = applyInteractionEnvironment(objectEnvironment, interaction);
    const effectiveArgs = options?.objectAccess === "local-only"
      ? ["--no-lazy-fetch", ...args]
      : args;
    try {
      if (options?.refUpdateSession && args.at(-3) === "update-ref" && args.at(-2) === "--no-deref" && args.at(-1) === "--stdin") {
        return await options.refUpdateSession.run({
          args: effectiveArgs, cwd: options.cwd, env, maxBuffer, input, signal: options.signal,
        });
      }
      const result = await runCancelableGitProcess((cancelSignal) => execa(gitExecutable(env), effectiveArgs, {
        cwd: options?.cwd,
        env,
        extendEnv: env === undefined,
        input,
        cancelSignal,
        maxBuffer,
        stripFinalNewline: false,
      }), options?.signal, { command: "git", args: effectiveArgs });
      return result.stdout;
    } catch (error) {
      throw normalizeGitRejection(error, { command: "git", args: effectiveArgs });
    }
  };
}
