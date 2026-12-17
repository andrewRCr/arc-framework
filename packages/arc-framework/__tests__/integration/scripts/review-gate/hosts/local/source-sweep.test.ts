import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, it } from "vitest";

import { cleanupTempDir, git } from "../../../../../e2e/helpers.js";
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
}, timeLimit("interim60s"));

it("releases the registrations of branched worktrees inside the root and keeps every other one", async () => {
  const review = await prepareReviewRoot();
  const unrelated = `${review.author}-unrelated`;
  try {
    const nested = join(review.checkout, "evaluator-output");
    await git(review.author, ["worktree", "add", "-b", "evaluator-branch", nested, "HEAD"]);
    await git(review.author, ["worktree", "add", "-b", "evaluator-inner", join(nested, "inner"), "HEAD"]);
    await git(review.author, ["worktree", "add", "--detach", unrelated, "HEAD"]);
    await attestAndExpectReleased(review);
    const roster = await git(review.author, ["worktree", "list", "--porcelain"]);
    expect(roster).not.toContain("evaluator-output");
    expect(roster).toContain(basename(unrelated));
    await git(review.author, ["branch", "-D", "evaluator-branch", "evaluator-inner"]);
  } finally {
    await cleanupTempDir(unrelated);
    await cleanupTempDir(review.author);
  }
}, timeLimit("interim60s"));

it.skipIf(process.platform === "win32")("releases a worktree inside the root whose name starts with ..\\", async () => {
  const review = await prepareReviewRoot();
  try {
    const nested = join(review.checkout, "..\\nested");
    await git(review.author, ["worktree", "add", "-b", "backslash-branch", nested, "HEAD"]);
    await attestAndExpectReleased(review);
    expect(await git(review.author, ["worktree", "list", "--porcelain"])).not.toContain("..\\nested");
    await git(review.author, ["branch", "-D", "backslash-branch"]);
  } finally {
    await cleanupTempDir(review.author);
  }
}, timeLimit("interim60s"));
