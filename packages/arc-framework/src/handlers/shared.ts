/**
 * Shared utilities for CLI command handlers.
 *
 * Common patterns extracted from individual handlers: spinners, error
 * boundaries, identity resolution, environment detection, config reading.
 *
 * @module
 */

import { resolve } from "node:path";
import * as p from "../lib/terminal.js";

import { resolveIdentity, isGitRepo, resolvePrimaryWorktreePath, type GitExec } from "../lib/git/index.js";
import { resolveArcRoot } from "../lib/paths.js";
import { formatError, UserFacingError } from "../lib/errors.js";
import {
  UserSaveError,
} from "../commands/user.js";
import { prompt } from "../lib/command-input/prompter.js";
import type { PromptSite } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { SyncOutput } from "../lib/sync-output.js";

// --- Spinner ---

/**
 * Run an async operation with a routed spinner. Stops the spinner on success
 * or failure and re-throws errors for the caller to handle. The spinner is
 * obtained from `output.spinner()` so JSON-mode callers route the cursor
 * codes and labels through a no-op spinner rather than emitting clack
 * artifacts to stdout. Human-mode callers pass `createSyncOutput(false)` for
 * pass-through to `@clack/prompts`.
 *
 * Verb-tense convention for user/sync CLI output:
 * - `label` (in-progress): present continuous — "Saving user directory...".
 * - `doneLabel` (success): completed adjective — "Save complete.".
 * - Failure label emitted here is "Failed."; callers that need a specific
 *   failure label (e.g., "Pull failed.") manage their own spinner inline via
 *   `output.spinner()`.
 * - Result-box labels (`output.note(..., "Label")`): past tense matching the
 *   caller's outer verb.
 */
export async function runWithSpinner<T>(
  output: SyncOutput,
  label: string,
  fn: () => Promise<T>,
  doneLabel: string,
): Promise<T> {
  const spinner = output.spinner();
  spinner.start(label);
  try {
    const result = await fn();
    spinner.stop(doneLabel);
    return result;
  } catch (err) {
    spinner.stop("Failed.");
    throw err;
  }
}

/**
 * Run one operation with animated or stable progress according to the resolved
 * invocation interaction policy.
 *
 * @param context - Invocation context carrying presenter capability.
 * @param label - Stable start label.
 * @param doneLabel - Stable successful-completion label.
 * @param fn - Operation to run.
 * @param isOk - Classifier for successful result values.
 * @param failedLabel - Stable failed-completion label.
 * @returns The operation result.
 */
export async function runWithInteractionProgress<T>(
  context: Pick<InteractionContext, "subprocess">,
  label: string,
  doneLabel: string,
  fn: () => Promise<T>,
  isOk: (value: T) => boolean,
  failedLabel = "Failed.",
): Promise<T> {
  if (context.subprocess.presenters === "allowed") {
    const spinner = p.spinner();
    spinner.start(label);
    try {
      const value = await fn();
      spinner.stop(isOk(value) ? doneLabel : failedLabel);
      return value;
    } catch (error) {
      spinner.stop(failedLabel);
      throw error;
    }
  }

  p.log.info(label);
  try {
    const value = await fn();
    if (isOk(value)) p.log.info(doneLabel);
    else p.log.error(failedLabel);
    return value;
  } catch (error) {
    p.log.error(failedLabel);
    throw error;
  }
}

// --- Error Handling ---

/**
 * Check if an error is a known user-facing type and display it.
 * Returns true if the error was handled (caller should return),
 * false if it's an unknown error (caller should re-throw).
 */
export function isHandledError(err: unknown): boolean {
  if (err instanceof UserFacingError) {
    p.log.error(formatError(err));
    process.exitCode = 1;
    return true;
  }
  if (err instanceof UserSaveError) {
    p.log.error(err.message);
    return true;
  }
  return false;
}

// --- Identity ---

/**
 * Resolve identity for user commands. Requires arc.identity to be set.
 * Throws UserFacingError if identity is not configured.
 */
export async function resolveUserIdentity(exec: GitExec): Promise<string> {
  const identity = await resolveIdentity({ exec });
  if (!identity) {
    throw new UserFacingError({
      code: "IDENTITY_MISSING",
      whatHappened: "No identity configured.",
      why: "User commands require arc.identity to be set in git config.",
      whatToDo: "Run 'arc init' first.",
    });
  }
  return identity;
}

/**
 * Resolve identity through the caller's declared question and invocation context.
 * @param site - Caller-owned identity question
 * @param context - Invocation interaction capability and authority
 * @param exec - Injectable Git executor
 * @returns The configured or acquired identity, or null on refusal or cancellation
 */
export async function resolveIdentityWithPrompt(
  site: PromptSite<"text">, context: InteractionContext, exec: GitExec,
): Promise<string | null> {
  return resolveIdentity({
    exec,
    prompt: async (message, defaultValue) => {
      const outcome = await prompt(site, context, {
        message, defaultValue, placeholder: defaultValue, runtimeDefault: defaultValue,
      });
      return outcome.kind === "answered" ? outcome.value : "";
    },
  });
}

/** Canonical error copy when the current directory is outside any ARC project root. */
export const ARC_PROJECT_ROOT_ERROR =
  "Not inside an ARC project (no .arc/ directory found walking up from cwd).";

/**
 * Resolve the nearest ARC project root from the current working directory.
 *
 * Logs the canonical error and sets exit code 1 when no `.arc/` directory is
 * found walking upward.
 */
export function requireArcProjectRoot(startDir = process.cwd()): string | null {
  const root = resolveArcRoot(startDir);
  if (root) {
    return root;
  }

  p.log.error(ARC_PROJECT_ROOT_ERROR);
  process.exitCode = 1;
  return null;
}

/**
 * Resolve the current branch name via `git rev-parse --abbrev-ref HEAD`.
 * Returns `null` for detached HEAD or when the probe fails — the pushability
 * matrix's alignment probe expects a branch name; absence falls through to no
 * gate (existing matrix conditions cover detached-head separately).
 */
export async function resolveCurrentBranchName(exec: GitExec): Promise<string | null> {
  try {
    const { stdout } = await exec("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
    const trimmed = stdout.trim();
    return trimmed === "" || trimmed === "HEAD" ? null : trimmed;
  } catch {
    return null;
  }
}

/**
 * Guard: require a git repository. Logs a user-facing error and sets exit
 * code if not in a git repo. Returns true if the guard passes.
 */
export async function requireGitRepo(exec: GitExec): Promise<boolean> {
  if (await isGitRepo(exec)) return true;
  p.log.error(formatError(new UserFacingError({
    code: "GIT_MISSING",
    whatHappened: "Not inside a git repository",
    why: "ARC requires a git repository for version control and hooks.",
    whatToDo: "Run 'git init' first, then try again.",
  })));
  process.exitCode = 1;
  return false;
}

/** Require setup's primary-worktree entry to name a checkout rather than its Git metadata. */
export async function requireSetupGitRepo(exec: GitExec, command: "init" | "join"): Promise<boolean> {
  if (!(await requireGitRepo(exec))) return false;
  try {
    const primary = await resolvePrimaryWorktreePath(exec);
    if (primary === null) throw new Error("Git did not report the primary worktree path.");
    const { stdout } = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
    const commonDir = stdout.trim();
    if (commonDir === "") throw new Error("Git did not report the common Git directory.");
    if (resolve(primary) !== resolve(commonDir)) return true;

    throw new UserFacingError({
      code: "git.setup-layout-unsupported",
      whatHappened: "ARC setup does not support this separate Git directory",
      why: "Git lists the metadata directory as the primary worktree after 'git init --separate-git-dir'.",
      whatToDo: `Use a normal clone whose primary checkout contains a .git directory, then retry your 'arc ${command}' command.`,
    });
  } catch (error) {
    const failure = error instanceof UserFacingError ? error : new UserFacingError({
      code: "git.setup-layout-unavailable",
      whatHappened: "Cannot verify the primary checkout for ARC setup",
      why: error instanceof Error ? error.message : String(error),
      whatToDo: `Check that 'git worktree list --porcelain' and 'git rev-parse --git-common-dir' succeed, then retry your 'arc ${command}' command.`,
    });
    p.log.error(formatError(failure));
    process.exitCode = 1;
    return false;
  }
}
