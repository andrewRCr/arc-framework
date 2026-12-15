import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { createExecaGitExec } from "../../../src/lib/git/process-executor.js";
import { isLocalReviewRoot } from "../../../src/lib/local-review-root.js";
import { cleanupTempDir, commitAll, createTempRepo, git } from "../../e2e/helpers.js";

it.skipIf(process.platform === "win32")("recognizes a root reached through a symlinked temp directory", async () => {
  const author = await createTempRepo("arc-review-root-real-");
  const aliases = await mkdtemp(join(tmpdir(), "arc-review-root-alias-"));
  try {
    await commitAll(author);
    const relativeRoot = join(".git", "arc", "review-gate", "materializations", "operation-1");
    const checkout = join(await realpath(author), relativeRoot);
    await mkdir(join(checkout, ".."), { recursive: true });
    await git(author, ["worktree", "add", "--detach", checkout, "HEAD"]);
    const alias = join(aliases, "author");
    await symlink(await realpath(author), alias, "dir");

    expect(await isLocalReviewRoot(join(alias, relativeRoot), createExecaGitExec(), realpath)).toBe(true);
  } finally {
    await rm(aliases, { recursive: true, force: true });
    await cleanupTempDir(author);
  }
});
