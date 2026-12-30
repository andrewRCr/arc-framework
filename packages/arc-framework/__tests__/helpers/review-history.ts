import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";

import { compareReviewToHead, type ReviewStartingPoint } from "../../src/lib/git/review-comparison.js";
import { cleanupTempDir, commitAll, createTempRepo, makeGitExec } from "./integration.js";

type Changes = Record<string, string | null>;

/** build a scratch repository with a base and a topic branch */
export async function history(initial: Changes = {}) {
  const cwd = await createTempRepo("arc-review-history-");
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args)).stdout;
  const head = () => git("rev-parse", "HEAD");
  const commit = async (message: string, changes: Changes = {}) => {
    for (const [path, text] of Object.entries(changes)) {
      const file = join(cwd, path);
      if (text === null) await rm(file);
      else {
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text);
      }
    }
    await commitAll(cwd, message);
    return head();
  };
  const initialBase = await commit("initial base", { anchor: "unchanged\n", ...initial });
  await git("switch", "-c", "topic");
  const compare = (startingPoint: ReviewStartingPoint, baseTipSha: string, currentHeadSha: string) =>
    compareReviewToHead({ cwd, startingPoint, baseTipSha, currentHeadSha });
  return { cwd, git, head, commit, compare, initialBase };
}
