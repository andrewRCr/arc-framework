/** Git adapter for enumerating and releasing local review materializations. */

import { stat } from "node:fs/promises";
import { join } from "node:path";

import type { GitExec } from "../../../../lib/git/exec.js";
import { resolveGitCommonDir } from "../../../../lib/git/exec.js";
import { localPathContains, localPathsEqual } from "../../../../lib/local-path-identity.js";
import { LOCAL_REVIEW_ROOT_SEGMENTS } from "../../../../lib/local-review-root.js";
import { ReviewIdentifierSchema } from "../../core/gate-contract-v2-schema.js";
import { withRepositoryLocalReviewLock } from "./git-common-state.js";

const LOCAL_PIN_PREFIX = "refs/arc/review/local/";
const LOCAL_SCOPE_PIN_PREFIX = "refs/arc/review/local-scope/";

async function git(exec: GitExec, cwd: string, args: string[]): Promise<string> {
  return (await exec("git", args, { cwd })).stdout.trim();
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Git-common pin enumeration and exact materialization release. */
export class RepositoryLocalReviewSourceSweepAdapter {
  constructor(
    private readonly exec: GitExec,
    private readonly cwd: string,
    private readonly reads?: import("../../runtime/command-reads.js").ReviewCheckoutReads,
  ) {}

  async listOperationIds(): Promise<string[]> {
    const output = await git(this.exec, this.cwd, [
      "for-each-ref",
      "--format=%(refname)",
      LOCAL_PIN_PREFIX,
    ]);
    return output === ""
      ? []
      : output.split("\n").map((ref) => {
        if (!ref.startsWith(LOCAL_PIN_PREFIX)) throw new Error("unexpected local review pin");
        return ReviewIdentifierSchema.parse(ref.slice(LOCAL_PIN_PREFIX.length));
      });
  }

  async release(operationIdInput: string): Promise<void> {
    await withRepositoryLocalReviewLock(this.exec, this.cwd, async () => {
      await this.releaseWithinLock(operationIdInput);
    }, this.reads);
  }

  /** Release one materialization while the caller holds the repository review source lock. */
  async releaseWithinLock(operationIdInput: string, exact?: { commonDir: string; pruneMissing: false }): Promise<void> {
    const operationId = ReviewIdentifierSchema.parse(operationIdInput);
    const commonDir = exact?.commonDir ?? await (this.reads?.publisher.resolveCommonDir() ?? resolveGitCommonDir(this.exec, this.cwd));
    const reviewRoot = join(commonDir, ...LOCAL_REVIEW_ROOT_SEGMENTS, operationId);
    if (await pathExists(reviewRoot)) {
      // Cleaning deletes a worktree made inside the root but leaves its registration, which keeps its branch taken.
      for (const nested of await this.worktreesBelow(reviewRoot)) {
        await git(this.exec, this.cwd, ["worktree", "remove", "--force", "--force", nested]);
      }
      await git(this.exec, reviewRoot, ["reset", "--hard"]);
      await git(this.exec, reviewRoot, ["clean", "-ffdx"]);
      await git(this.exec, this.cwd, ["worktree", "remove", reviewRoot]);
    } else if (exact?.pruneMissing !== false) {
      await git(this.exec, this.cwd, ["worktree", "prune"]);
    }
    const scopePrefix = `${LOCAL_SCOPE_PIN_PREFIX}${operationId}/`;
    const scopeRefs = await git(this.exec, this.cwd, [
      "for-each-ref",
      "--format=%(refname)",
      scopePrefix,
    ]);
    for (const reference of scopeRefs.split("\n").filter((value) => value !== "")) {
      if (!reference.startsWith(scopePrefix)) throw new Error("unexpected local review scope pin");
      await git(this.exec, this.cwd, ["update-ref", "-d", reference]);
    }
    await git(this.exec, this.cwd, ["update-ref", "-d", `${LOCAL_PIN_PREFIX}${operationId}`]);
  }

  /** Worktrees registered below the root, deepest first, so removing one never removes another's directory. */
  private async worktreesBelow(reviewRoot: string): Promise<string[]> {
    const listing = (await this.exec("git", ["worktree", "list", "--porcelain", "-z"], { cwd: this.cwd })).stdout;
    const below: string[] = [];
    for (const field of listing.split("\0")) {
      if (!field.startsWith("worktree ")) continue;
      const path = field.slice("worktree ".length);
      if (await localPathContains(reviewRoot, path) && !await localPathsEqual(reviewRoot, path)) below.push(path);
    }
    return below.sort((left, right) => right.length - left.length);
  }
}
