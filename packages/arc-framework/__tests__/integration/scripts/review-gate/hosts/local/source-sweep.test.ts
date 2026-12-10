import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "vitest";

import { cleanupTempDir, git } from "../../../../../e2e/helpers.js";
import { attestAndExpectReleased, prepareReviewRoot } from "../../../../../helpers/prepared-local-review.js";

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
}, 60_000);
