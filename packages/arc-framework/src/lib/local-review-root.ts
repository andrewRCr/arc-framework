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
const rootPattern = new RegExp(
  `${separator}${LOCAL_REVIEW_ROOT_SEGMENTS.join(separator)}${separator}(?<operationId>${segment})`, "u",
);

function normalizeDriveLetter(path: string): string {
  return path.replace(/^[A-Z](?=:[\\/])/iu, letter => letter.toLowerCase());
}

/** Check whether the working directory falls inside a local review materialization. */
export async function isLocalReviewRoot(
  cwd: string, exec: GitExec, realPath: (path: string) => Promise<string>,
): Promise<boolean> {
  const match = rootPattern.exec(cwd);
  const operationId = match?.groups?.operationId;
  if (match === null || operationId === undefined) return false;

  // Anchor the Git probe above any repositories the evaluator made inside the root.
  const checkout = cwd.slice(0, match.index + match[0].length);
  try {
    const commonDir = await resolveGitCommonDir(exec, checkout);
    const expected = join(commonDir, ...LOCAL_REVIEW_ROOT_SEGMENTS, operationId);
    const [actualPath, expectedPath] = await Promise.all([realPath(checkout), realPath(expected)]);
    return normalizeDriveLetter(actualPath) === normalizeDriveLetter(expectedPath);
  } catch {
    return false;
  }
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
