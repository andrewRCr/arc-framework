/** Recognize local review materializations before running a CLI command. */

import { realpath } from "node:fs/promises";
import { join } from "node:path";

import { CommanderError } from "commander";

import { resolveGitCommonDir, type GitExec } from "./git/exec.js";
import { createExecaGitExec } from "./git/process-executor.js";

const ARC_STATE_DIRECTORY = "arc";

export const LOCAL_REVIEW_ROOT_SEGMENTS = [ARC_STATE_DIRECTORY, "review-gate", "materializations"] as const;

const separator = String.raw`[\\/]`;
const segment = String.raw`[^\\/]+`;
/**
 * Every place the path has a root's shape, overlapping ones included, since a lookahead consumes nothing. Case is
 * ignored because a case-insensitive file system reaches the root under any spelling; the real-path comparison decides.
 */
const rootPattern = new RegExp(
  `(?=(?<candidate>${separator}${LOCAL_REVIEW_ROOT_SEGMENTS.join(separator)}${separator}(?<operationId>${segment})))`,
  "giu",
);

function normalizeDriveLetter(path: string): string {
  return path.replace(/^[A-Z](?=:[\\/])/iu, letter => letter.toLowerCase());
}

async function isRootAt(
  checkout: string, operationId: string, exec: GitExec, realPath: (path: string) => Promise<string>,
): Promise<boolean> {
  try {
    const commonDir = await resolveGitCommonDir(exec, checkout);
    const expected = join(commonDir, ...LOCAL_REVIEW_ROOT_SEGMENTS, operationId);
    const [actualPath, expectedPath] = await Promise.all([realPath(checkout), realPath(expected)]);
    return normalizeDriveLetter(actualPath) === normalizeDriveLetter(expectedPath);
  } catch {
    return false;
  }
}

/**
 * Check whether the working directory falls inside a local review materialization. Every place the path has a root's
 * shape is probed, so a genuine root beneath a directory that only looks like one is still recognised.
 */
export async function isLocalReviewRoot(
  cwd: string, exec: GitExec, realPath: (path: string) => Promise<string>,
): Promise<boolean> {
  for (const match of cwd.matchAll(rootPattern)) {
    const { candidate, operationId } = match.groups ?? {};
    if (candidate === undefined || operationId === undefined) continue;
    // Anchor the Git probe above any repositories the evaluator made inside the root.
    const checkout = cwd.slice(0, match.index + candidate.length);
    if (await isRootAt(checkout, operationId, exec, realPath)) return true;
  }
  return false;
}

/** Refuse command actions before they can read project state in a review root. */
export async function refuseLocalReviewRootCommand(): Promise<void> {
  if (!await isLocalReviewRoot(process.cwd(), createExecaGitExec(), realpath)) return;
  const message = "This checkout is a local review's root. Recovery and session entry do not apply here. "
    + "Continue the review from the instructions you were given. "
    + "If a recovery marker is pending, clear it with the command the recovery text printed, "
    + "and continue whether or not that succeeds.";
  process.stderr.write(`error: ${message}\n`);
  throw new CommanderError(1, "arc.localReviewRoot", message);
}
