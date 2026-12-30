import { resolvedWorktreePaths } from "../../../../../helpers/resolved-worktree-paths.js";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

import { cleanupTempDir, git } from "../../../../../e2e/helpers.js";
import { removeGitBackedDirs } from "../../../../../helpers/temp-repo.js";
import { attestAndExpectReleased, prepareReviewRoot } from "../../../../../helpers/prepared-local-review.js";
import { timeLimit } from "../../../../../helpers/time-limit.js";

it.each(["repository", "worktree"] as const)("attest records and releases a review root containing a %s", async kind => {
  const review = await prepareReviewRoot();
  try {
    const nested = join(review.checkout, "evaluator-output");
    if (kind === "repository") {
      await mkdir(nested);
      await git(nested, ["init"]);
    } else {
      await git(review.author, ["worktree", "add", "--detach", nested, "HEAD"]);
    }
    await writeFile(join(nested, "evaluator.txt"), "left by the evaluator\n");
    await attestAndExpectReleased(review);
  } finally {
    await cleanupTempDir(review.author);
  }
}, timeLimit("derived65685ms"));

it("releases the registrations of branched worktrees inside the root and keeps every other one", async () => {
  const review = await prepareReviewRoot();
  const unrelated = `${review.author}-unrelated`;
  try {
    const nested = join(review.checkout, "evaluator-output");
    await git(review.author, ["worktree", "add", "-b", "evaluator-branch", nested, "HEAD"]);
    await git(review.author, ["worktree", "add", "-b", "evaluator-inner", join(nested, "inner"), "HEAD"]);
    await git(review.author, ["worktree", "add", "--detach", unrelated, "HEAD"]);
    await attestAndExpectReleased(review);
    const roster = resolvedWorktreePaths(await git(review.author, ["worktree", "list", "--porcelain", "-z"]));
    expect(roster).not.toContain(resolve(nested));
    expect(roster).not.toContain(resolve(nested, "inner"));
    expect(roster).toContain(resolve(unrelated));
    await git(review.author, ["branch", "-D", "evaluator-branch", "evaluator-inner"]);
  } finally {
    await removeGitBackedDirs([unrelated, review.author]);
  }
}, timeLimit("derived65685ms"));

it.skipIf(process.platform === "win32")("releases a worktree inside the root whose name starts with ..\\", async () => {
  const review = await prepareReviewRoot();
  try {
    const nested = join(review.checkout, "..\\nested");
    await git(review.author, ["worktree", "add", "-b", "backslash-branch", nested, "HEAD"]);
    await attestAndExpectReleased(review);
    expect(resolvedWorktreePaths(await git(review.author, ["worktree", "list", "--porcelain", "-z"]))).not.toContain(resolve(nested));
    await git(review.author, ["branch", "-D", "backslash-branch"]);
  } finally {
    await cleanupTempDir(review.author);
  }
}, timeLimit("derived65685ms"));
