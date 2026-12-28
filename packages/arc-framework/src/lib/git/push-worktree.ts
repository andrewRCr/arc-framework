/**
 * Worktree branch push helper — wrapper over `git push origin <branch>`.
 *
 * Internal seam shared by `handlers/sync.ts:executeSingleLeg`, the release
 * push, and delivery's review-fix release. Centralizes the worktree-leg
 * push call site so push wrappers can swap the implementation without
 * re-extracting from raw `git push` call sites.
 *
 * Two execution modes:
 *
 * - **Capture mode** (default): runs `git push` through the injected
 *   `GitExec`, fully capturing stdout/stderr. Used by `arc sync` and
 *   delivery's review-fix release.
 * - **Inherit-stdio mode** (`inheritStdio: true`): switches to an execa
 *   adapter with inherited stdin/stdout and captured-and-teed stderr —
 *   stdout streams to the user's terminal, stderr is captured (and teed
 *   back to `process.stderr`) so callers can parse `refStatus` while the
 *   user sees verbatim push output. Used by the upcoming `arc release
 *   push` wrapper.
 *
 * Pushability gating is the caller's responsibility — this helper does not
 * run the pushability matrix. Callers route through `runPushabilityStatus`
 * (with their target) before invocation when needed; advisory dispositions
 * (`force-push-required`) require the caller to refuse explicitly.
 *
 * Not re-exported from `lib/git/index.ts` — kept at internal scope until a
 * downstream consumer commits to the public surface.
 *
 * @module
 */

import { execa } from "execa";

import { PUSH_GATE_ID_VARIABLE, type GitExec } from "./exec.js";
import { gitExecutable } from "./executable.mjs";
import { environmentForGitCwd, MAX_GIT_OUTPUT_BYTES } from "./process-executor.js";
import type { InteractionContext } from "../command-input/interaction-context.js";
import { type GitProcessError, isGitProcessError, normalizeGitRejection } from "./process-error.js";

export interface PushWorktreeSpawnArgs {
  branch: string;
  remote: string;
  args: readonly string[];
  /**
   * Working directory for the spawned `git push`. When undefined the spawn
   * inherits the parent process's cwd; when provided the spawn runs against
   * that directory so callers can pin the wrapper to a resolved repo root
   * regardless of `process.cwd()` drift.
   */
  cwd?: string;
  interaction?: InteractionContext["subprocess"];
  /** Identifies this push to its `pre-push` hook; see {@link PushWorktreeBranchOptions.pushGateId}. */
  pushGateId?: string;
}

export interface PushWorktreeSpawnResult {
  exitCode: number;
  stderr: string;
  /** Normalized evidence for a non-zero Git exit. Omitted by legacy injected fakes. */
  error?: GitProcessError;
}

/**
 * Wrapped invocation used under `inheritStdio: true`. Production callers omit
 * it; tests inject a mock to avoid running a real push.
 */
export type PushWorktreeSpawn = (
  args: PushWorktreeSpawnArgs,
) => Promise<PushWorktreeSpawnResult>;

export interface PushWorktreeBranchOptions {
  exec: GitExec;
  branch: string;
  /** Remote receiving the branch. Default: `origin`. */
  remote?: string;
  /** Args appended after `<remote> <branch>`. Default: `[]`. */
  args?: readonly string[];
  /**
   * Working directory for the wrapped `git push`. Forwarded to the
   * underlying `exec` (capture mode) or `spawn` (inherit-stdio mode). When
   * undefined the underlying call inherits the parent process's cwd.
   */
  cwd?: string;
  /**
   * When `true`, switch from `exec`-based capture to an execa adapter: stdout streams to the
   * user's terminal, stderr is captured and teed to `process.stderr` so
   * callers can parse `refStatus` without suppressing the verbatim push
   * output the user expects. Defaults to `false` (capture mode).
   */
  inheritStdio?: boolean;
  /** Test-injectable override for the `inheritStdio: true` spawn impl. */
  spawnPush?: PushWorktreeSpawn;
  /** Per-invocation terminal and ambient-stdin policy. */
  interaction?: InteractionContext["subprocess"];
  /**
   * Identifies this push to its `pre-push` hook, which records a refusal under it so the caller can say why the push
   * gate refused. Passed to Git as {@link PUSH_GATE_ID_VARIABLE} in both modes.
   */
  pushGateId?: string;
}

/**
 * Discriminated outcome of a worktree branch push attempt. `stdout` and
 * `stderr` carry whatever was captured: under capture mode, both come from
 * the executor; under `inheritStdio: true`, stdout is empty (inherited)
 * and stderr holds the captured stream.
 */
export type PushWorktreeBranchResult =
  | { status: "success"; stdout: string; stderr: string }
  | { status: "failed"; error: Error; stdout: string; stderr: string };

/**
 * Push the named worktree branch to `origin`. Returns `{ status: "success",
 * stdout, stderr }` on a successful push, `{ status: "failed", error,
 * stdout, stderr }` when git rejects or the executor throws. Errors are
 * normalized to `Error` so callers don't need a separate type-narrowing
 * branch.
 */
export async function pushWorktreeBranch(
  options: PushWorktreeBranchOptions,
): Promise<PushWorktreeBranchResult> {
  const { exec, branch, remote = "origin", args = [], cwd, inheritStdio = false, pushGateId } = options;

  if (inheritStdio) {
    const spawnPush = options.spawnPush ?? defaultSpawnPush;
    const result = await spawnPush({ branch, remote, args, cwd, interaction: options.interaction, pushGateId });
    if (result.exitCode === 0) {
      return { status: "success", stdout: "", stderr: result.stderr };
    }
    return {
      status: "failed",
      error: result.error ?? new Error(`git push exited with code ${result.exitCode}`),
      stdout: "",
      stderr: result.stderr,
    };
  }

  try {
    const invocation = ["push", remote, branch, ...args];
    const { stdout, stderr } = cwd === undefined && options.interaction === undefined && pushGateId === undefined
      ? await exec("git", invocation)
      : await exec("git", invocation, {
          ...(cwd === undefined ? {} : { cwd }),
          ...(options.interaction === undefined ? {} : { interaction: options.interaction }),
          ...(pushGateId === undefined ? {} : { pushGateId }),
        });
    return { status: "success", stdout, stderr: stderr ?? "" };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const errStdout = (err as { stdout?: unknown }).stdout;
    const errStderr = (err as { stderr?: unknown }).stderr;
    return {
      status: "failed",
      error,
      stdout: typeof errStdout === "string" ? errStdout : "",
      stderr: typeof errStderr === "string" ? errStderr : "",
    };
  }
}

/**
 * the checked-out branch's own name, and the branch on origin that {@link pushWorktreeBranch} would update: the same
 * name, unless a push mapping or `push.default` sends it elsewhere. a tag sharing the name does not change either.
 * `cwd` must be the one the push gets, since Git settings inherited from the environment reach only a run without it.
 */
export async function readPushTarget(exec: GitExec, cwd?: string): Promise<{ branch: string; destination: string }> {
  const read = async (...args: string[]): Promise<string> => (await exec("git", args, cwd === undefined ? undefined : { cwd })).stdout.trim();
  const ref = await read("symbolic-ref", "HEAD");
  const branch = ref.replace(/^refs\/heads\//u, "");
  const settings = await readConfigLines(read, "--get-regexp", "^(remote\\.origin\\.push|push\\.default)$");
  const values = (key: string): string[] => settings.filter((line) => line.startsWith(`${key} `)).map((line) => line.slice(key.length + 1));
  let destination = mappedDestination(ref, values("remote.origin.push"));
  if (destination === undefined && /^(upstream|tracking)$/u.test(values("push.default").at(-1) ?? "")) {
    const upstreams = await readConfigLines(read, "--get-all", `branch.${branch}.merge`);
    if (upstreams.length === 1) destination = upstreams[0];
  }
  // a destination may leave out `refs/` or `refs/heads/`, and Git then finds the branch on origin
  return { branch, destination: (destination ?? ref).replace(/^(refs\/)?heads\//u, "") };
}

/**
 * where origin's push mappings send a branch: the first one that matches its full name and names a destination. a
 * mapping that excludes branches (`^`) is ignored, since Git applies it beside some mappings and not others.
 */
function mappedDestination(ref: string, mappings: readonly string[]): string | undefined {
  for (const mapping of mappings) {
    const [source = "", destination = ""] = mapping.replace(/^\+/u, "").split(":"), [before = "", after] = source.split("*");
    if (destination === "") continue;
    if (after === undefined) {
      if (source === ref) return destination;
    } else if (ref.length >= before.length + after.length && ref.startsWith(before) && ref.endsWith(after)) {
      return destination.replace("*", () => ref.slice(before.length, ref.length - after.length));
    }
  }
  return undefined;
}

/** the lines `git config` prints for a query, none when nothing is set */
async function readConfigLines(read: (...args: string[]) => Promise<string>, ...query: string[]): Promise<string[]> {
  try {
    return (await read("config", ...query)).split("\n");
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return [];
    throw error;
  }
}

const defaultSpawnPush: PushWorktreeSpawn = async ({ branch, remote, args, cwd, interaction, pushGateId }) => {
  const invocation = ["push", remote, branch, ...args];
  const forbidden = interaction?.terminalPrompts === "forbidden";
  const promptEnvironment = forbidden
    ? {
        ...(environmentForGitCwd(cwd) ?? process.env),
        GIT_TERMINAL_PROMPT: "0",
        GIT_EDITOR: "true",
        GIT_PAGER: "cat",
        PAGER: "cat",
      }
    : environmentForGitCwd(cwd);
  const env = pushGateId === undefined
    ? promptEnvironment
    : { ...(promptEnvironment ?? process.env), [PUSH_GATE_ID_VARIABLE]: pushGateId };
  const result = await execa(gitExecutable(env), invocation, {
    cwd,
    env,
    extendEnv: false,
    stdin: interaction?.ambientStdin === "closed" ? "ignore" : "inherit",
    stdout: "inherit",
    stderr: ["inherit", "pipe"],
    reject: false,
    stripFinalNewline: false,
    maxBuffer: MAX_GIT_OUTPUT_BYTES,
  });
  const stderr = result.stderr;
  if (!result.failed) return { exitCode: 0, stderr };

  const error = normalizeGitRejection(result, { command: "git", args: invocation });
  if (error.kind !== "nonzero-exit" || error.exitCode === undefined) throw error;
  return { exitCode: error.exitCode, stderr, error };
};
