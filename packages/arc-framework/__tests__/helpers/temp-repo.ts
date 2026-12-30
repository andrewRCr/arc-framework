/**
 * Retry-safe teardown for git-backed temp directories.
 *
 * Git's background auto-gc repacks objects under `.git/objects/pack` and can
 * race a recursive removal, surfacing a transient `ENOTEMPTY`/`EBUSY` mid-
 * teardown even after the caller is done with the repo. This primitive retries
 * those transient errnos with bounded backoff, then leaves the path to the test
 * file's closing sweep, or without one fails with a diagnostic naming the path
 * and the last errno. It is the single removal path for every git-backed temp
 * directory in the test suite, so the hardened teardown cannot drift between
 * call sites.
 */

import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TestContext } from "vitest";
import { sanitizeGitRepositoryEnvironment } from "../../src/lib/git/repository-environment.mjs";
import { timeLimit, type TimeLimit } from "./time-limit.js";

const execFileAsync = promisify(execFile);

/** Options controlling retry behavior and injectable seams for testing. */
export interface RemoveGitBackedDirOptions {
  /**
   * Removal implementation. Defaults to a recursive, force `rm` (a missing path
   * resolves cleanly). Injectable so tests can simulate a teardown race.
   */
  remove?: (path: string) => Promise<void>;
  /** Maximum removal attempts before giving up. */
  attempts?: number;
  /** Base backoff in milliseconds; the delay grows per attempt up to a cap. */
  baseDelayMs?: number;
  /** Delay implementation between attempts. Injectable so tests skip real waits. */
  sleep?: (ms: number) => Promise<void>;
  /**
   * take over a path still in use once the attempts run out, instead of the failure thrown without one. defaults to the
   * test file's sweep, where its project installs one.
   */
  defer?: (path: string) => void;
}

/** Errnos that indicate a transient teardown race worth retrying. */
const RETRYABLE_ERRNOS = new Set(["ENOTEMPTY", "EBUSY", "EPERM"]);

const DEFAULT_ATTEMPTS = 10;
const DEFAULT_BASE_DELAY_MS = 20;
const MAX_DELAY_MS = 500;
const SWEEP_BUDGET_MS = timeLimit("derived65685ms");
const SWEEP_DELAY_MS = 250;

function defaultRemove(path: string): Promise<void> {
  return rm(path, { recursive: true, force: true });
}

function realSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errnoOf(err: unknown): string | undefined {
  return (err as NodeJS.ErrnoException | undefined)?.code;
}

/**
 * Remove a git-backed temp directory, retrying transient teardown races.
 *
 * @param path - Absolute path to the directory to remove.
 * @param options - Retry tuning and injectable seams (see {@link RemoveGitBackedDirOptions}).
 * @throws If a non-transient error occurs, or the transient error persists past the attempt budget with no sweep to
 *   leave the path to.
 */
export async function removeGitBackedDir(
  path: string,
  options: RemoveGitBackedDirOptions = {},
): Promise<void> {
  const remove = options.remove ?? defaultRemove;
  const attempts = options.attempts ?? DEFAULT_ATTEMPTS;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const sleep = options.sleep ?? realSleep;
  const defer = options.defer ?? installedSweep?.defer;

  let lastErrno: string | undefined;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    lastErrno = await tryRemoval(path, remove);
    if (lastErrno === undefined) return;
    if (attempt < attempts) await sleep(Math.min(baseDelayMs * attempt, MAX_DELAY_MS));
  }
  if (defer !== undefined) {
    defer(path);
    return;
  }

  throw new Error(
    `Failed to remove '${path}' after ${attempts} attempts (last error: ${lastErrno}).`,
  );
}

/** try one removal, resolving with the errno when the path is still in use */
async function tryRemoval(path: string, remove: (path: string) => Promise<void>): Promise<string | undefined> {
  try {
    await remove(path);
    return undefined;
  } catch (err) {
    const code = errnoOf(err);
    if (code === undefined || !RETRYABLE_ERRNOS.has(code)) throw err;
    return code;
  }
}

/** the removals a test file's teardowns could not finish while something still used the path */
export interface RemovalSweep {
  /** leave a path for the sweep */
  defer: (path: string) => void;
  /** remove every deferred path as it is released, failing with each one still in use when the time runs out */
  finish: () => Promise<void>;
}

/** time limit and injectable seams of a {@link RemovalSweep} */
export interface RemovalSweepOptions extends Pick<RemoveGitBackedDirOptions, "remove" | "sleep"> {
  /** how long the sweep waits for the deferred paths, in milliseconds */
  budgetMs?: TimeLimit;
  /** clock in milliseconds */
  now?: () => number;
}

/**
 * create a sweep for paths still in use at teardown
 *
 * Windows refuses to remove a directory any process works in or holds a file of. an operation a test's time limit
 * abandoned runs on past that test's teardown and keeps its repository in use until it ends, so waiting for it belongs
 * after the file's tests, where no teardown hook's own limit is spent on it.
 * @param options - time limit and injectable seams
 * @returns the sweep
 */
export function createRemovalSweep(options: RemovalSweepOptions = {}): RemovalSweep {
  const { remove = defaultRemove, sleep = realSleep, budgetMs = SWEEP_BUDGET_MS, now = Date.now } = options;
  const deferred = new Set<string>();
  return {
    defer: (path) => { deferred.add(path); },
    finish: async () => {
      const failures: unknown[] = [];
      const deadline = now() + budgetMs;
      while (deferred.size > 0) {
        const late = now() >= deadline;
        for (const path of [...deferred]) {
          try {
            leaveDirectory(path);
            const errno = await tryRemoval(path, remove);
            if (errno !== undefined && !late) continue;
            if (errno !== undefined) failures.push(new Error(`Failed to remove '${path}' after the file's tests (last error: ${errno}).`));
          } catch (error) {
            failures.push(error);
          }
          deferred.delete(path);
        }
        if (deferred.size > 0) await sleep(SWEEP_DELAY_MS);
      }
      throwFailures(failures);
    },
  };
}

let installedSweep: RemovalSweep | undefined;

/**
 * install the sweep this worker's removals defer to
 * @returns the sweep, which the caller finishes after the file's tests
 */
export function installRemovalSweep(): RemovalSweep {
  installedSweep = createRemovalSweep();
  return installedSweep;
}

/**
 * move the worker's working directory out of a path, where a command run in process can leave it, and to the system's
 * temporary directory when it was deleted, since Node cannot read it then
 */
function leaveDirectory(path: string): void {
  try { process.cwd(); } catch (error) {
    if (errnoOf(error) !== "ENOENT") throw error;
    process.chdir(tmpdir());
  }
  const within = relative(resolve(path), process.cwd());
  if (within !== ".." && !within.startsWith(`..${sep}`) && !isAbsolute(within)) process.chdir(dirname(resolve(path)));
}

/** Removal function used by {@link removeGitBackedDirs}. */
export type GitBackedDirRemover = (path: string) => Promise<void>;

/**
 * remove several git-backed directories, waiting for every removal before reporting each failure
 *
 * one failure is thrown as it is and two or more as an `AggregateError`, whose errors Vitest records separately on the
 * task, so no root's failed removal hides behind another's
 *
 * @param paths - absolute paths to remove
 * @param remove - removal implementation; injectable for deterministic tests
 */
export async function removeGitBackedDirs(
  paths: readonly string[],
  remove: GitBackedDirRemover = removeGitBackedDir,
): Promise<void> {
  const results = await Promise.allSettled(paths.map((path) => remove(path)));
  const failures = results.flatMap((result) => result.status === "rejected" ? [result.reason as unknown] : []);
  throwFailures(failures);
}

/** register directory cleanup for a test and return the function that records its paths */
export function trackTestDirs(context: TestContext): (path: string) => string {
  const testDirs: string[] = [];
  context.onTestFinished(() => removeGitBackedDirs(testDirs));
  return (path) => {
    testDirs.push(path);
    return path;
  };
}

/** throw one failure as it is, or several as an `AggregateError` */
function throwFailures(failures: readonly unknown[]): void {
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, `${failures.length} removals failed`);
}

/**
 * Create a temporary directory, spelled the way Git and ARC report it.
 *
 * Windows can expose its temp root through an 8.3 short name (`C:\\Users\\RUNNER~1\\...`) while Git and the native
 * realpath report the long name (`C:\\Users\\runneradmin\\...`), so a fixture keeping the short spelling never
 * matches the checkout paths it is compared with. Other platforms keep `tmpdir()`'s spelling, which their fixtures
 * and expectations already share; on macOS a realpath would turn `/var/folders/...` into `/private/var/folders/...`.
 *
 * @param prefix - Directory name prefix
 * @returns Absolute path to the new, empty directory
 */
export async function makeTempRoot(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  return process.platform === "win32" ? await realpath(dir) : dir;
}

/** Options for the shared temp-repo factory core. */
export interface CreateTempRepoOptions {
  /** Temp directory name prefix (tier personality). */
  prefix?: string;
  /** Explicit ref storage for fixtures exercising both supported Git formats. */
  refFormat?: "files" | "reftable";
  /** Explicit object hashing for fixtures exercising both Git object formats. */
  objectFormat?: "sha1" | "sha256";
  /**
   * When provided, sets `arc.identity` on the repo so `arc init --yes` skips
   * the interactive identity prompt. E2E fixtures pre-set `"test-user"`;
   * integration fixtures omit it.
   */
  identity?: string;
}

/**
 * Initialize a temp git repo carrying the invariants that must not drift
 * between the integration and e2e factory fronts.
 *
 * Pins the initial branch to `main` (matching the configured `branch.base`
 * rather than the ambient `init.defaultBranch`, so a runner defaulting to
 * `master` doesn't mismatch the base and resolve a `relocate` write-context),
 * disables background auto-gc (its repacking races temp-repo teardown), and
 * sets a test git user. Tier-specific personality (prefix, pre-set identity)
 * layers via {@link CreateTempRepoOptions}.
 *
 * @param options - Prefix and optional pre-set identity (see {@link CreateTempRepoOptions}).
 * @returns Absolute path to the initialized temp repo. Caller owns teardown via {@link removeGitBackedDir}.
 */
export async function createTempRepoCore(options: CreateTempRepoOptions = {}): Promise<string> {
  const { prefix = "arc-test-", identity, refFormat, objectFormat } = options;
  const dir = await makeTempRoot(prefix);
  const gitOptions = { cwd: dir, env: sanitizeGitRepositoryEnvironment(process.env) };
  try {
    await execFileAsync("git", ["init", "-b", "main", ...(refFormat ? [`--ref-format=${refFormat}`] : []), ...(objectFormat ? [`--object-format=${objectFormat}`] : []), dir], gitOptions);
    await execFileAsync("git", ["config", "gc.auto", "0"], gitOptions);
    await execFileAsync("git", ["config", "user.email", "test@test.com"], gitOptions);
    await execFileAsync("git", ["config", "user.name", "Test User"], gitOptions);
    if (identity !== undefined) {
      await execFileAsync("git", ["config", "arc.identity", identity], gitOptions);
    }
    return dir;
  } catch (error) {
    try {
      await removeGitBackedDir(dir);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        `Failed to initialize and clean up temporary repository '${dir}'.`,
        { cause: cleanupError },
      );
    }
    throw error;
  }
}

/**
 * Commit the whole working tree of a fixture repository, with its installed hooks off.
 *
 * @param dir - Repository root.
 * @param message - Commit message.
 */
export async function commitAll(dir: string, message = "chore: commit fixture state"): Promise<void> {
  const gitOptions = { cwd: dir, env: sanitizeGitRepositoryEnvironment(process.env) };
  await execFileAsync("git", ["add", "-A"], gitOptions);
  await execFileAsync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-q", "--allow-empty", "-m", message],
    gitOptions);
}
