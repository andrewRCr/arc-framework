/** keep the checkouts ARC creates, removes or moves readable past Windows' 260-character path limit */
import type { GitExec, GitExecOptions } from "./exec.js";
import { isCompletedGitFailure, isGitProcessError, withGitProcessHint } from "./process-error.js";

const LONG_PATHS_KEY = "core.longpaths";
const WORKTREE_CHANGES = new Set(["add", "remove", "move"]);
// global options whose value is the next argument, as Git reads them before the subcommand
const GLOBAL_OPTIONS_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env"]);
const TOO_LONG = /filename too long/iu;
const DISABLED_HINT = "core.longpaths is false for this repository, so Git cannot use a path past Windows' "
  + "260-character limit; set it to true to allow one";

/** the worktree subcommand an argument list runs, with the global options before it */
export interface WorktreeChange {
  readonly options: readonly string[];
  readonly subcommand: string;
}

/** what the repository's long-path setting was before a worktree change, or that this change set it */
export type LongPathsState = "enabled" | "disabled" | "set";

/**
 * read whether a Git argument list creates, removes or moves a worktree
 * @returns the change with its leading global options, or undefined for any other command
 */
export function worktreeChange(args: readonly string[]): WorktreeChange | undefined {
  let index = 0;
  while (index < args.length && args[index]?.startsWith("-") === true) {
    index += GLOBAL_OPTIONS_WITH_VALUE.has(args[index] ?? "") ? 2 : 1;
  }
  const subcommand = args[index + 1];
  if (args[index] !== "worktree" || subcommand === undefined || !WORKTREE_CHANGES.has(subcommand)) return undefined;
  return { options: args.slice(0, index), subcommand };
}

/**
 * set `core.longpaths` in the repository's own config when no config scope sets it, so every Git client in the
 * repository's checkouts reads paths past Windows' limit; a value already set stays
 * @param leadingOptions - the worktree change's global options, which select the same repository
 * @param options - the worktree change's own options, whose directory and cancellation the reads share
 */
export async function ensureRepositoryLongPaths(
  exec: GitExec, leadingOptions: readonly string[], options: GitExecOptions | undefined,
): Promise<LongPathsState> {
  const settled = await readLongPaths(exec, leadingOptions, options);
  if (settled !== undefined) return settled;
  try {
    // Git config has no compare-and-set, so a writer that sets the key between the read above and this write loses
    // its value; taking Git's config lock here would mean writing Git's config format
    await exec("git", [...leadingOptions, "config", "--local", LONG_PATHS_KEY, "true"], configOptions(options));
    return "set";
  } catch (error) {
    // another writer may hold the config's lock while it sets the same key
    const raced = await readLongPaths(exec, leadingOptions, options);
    if (raced === undefined) throw error;
    return raced;
  }
}

/**
 * name the setting in a worktree change's failure when the repository turned long paths off and Git reported a path
 * past the limit
 * @returns the failure with that hint, or the failure unchanged
 */
export function withLongPathsHint(error: unknown, state: LongPathsState): unknown {
  if (state !== "disabled" || !isGitProcessError(error) || !TOO_LONG.test(error.stderr)) return error;
  return withGitProcessHint(error, DISABLED_HINT);
}

async function readLongPaths(
  exec: GitExec, leadingOptions: readonly string[], options: GitExecOptions | undefined,
): Promise<Exclude<LongPathsState, "set"> | undefined> {
  try {
    const { stdout } = await exec("git", [...leadingOptions, "config", "--type=bool", "--get", LONG_PATHS_KEY],
      configOptions(options));
    return stdout.trim() === "true" ? "enabled" : "disabled";
  } catch (error) {
    // `git config --get` exits 1 with no output only when no scope sets the key
    if (isGitProcessError(error) && isCompletedGitFailure(error) && error.exitCode === 1
      && error.stdout === "" && error.stderr === "") return undefined;
    throw error;
  }
}

function configOptions(options: GitExecOptions | undefined): GitExecOptions {
  return {
    ...(options?.cwd === undefined ? {} : { cwd: options.cwd }),
    ...(options?.signal === undefined ? {} : { signal: options.signal }),
    ...(options?.interaction === undefined ? {} : { interaction: options.interaction }),
  };
}
