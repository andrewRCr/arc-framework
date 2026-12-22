/**
 * `cutErrandBranch` — the errand-launch branch-cut mechanic.
 *
 * cuts the branch an errand's identity record names off a resolved base, the create-side counterpart to the
 * post-merge teardown leg. the record is the errand's durable identity, so the branch is taken from it as named,
 * suffix and all, and never rebuilt from the slug. creation only: occupying the branch (an ephemeral worktree under
 * full protection, or an in-place switch) is the caller's protection-mode dispatch, not this leg's.
 *
 * the Git seam is injected (three-layer architecture).
 *
 * @module
 */

import type { GitExec } from "../git/exec.js";

/** dependencies for {@link cutErrandBranch} */
export interface CutErrandBranchContext {
  /** Git executor — runs `git show-ref` / `git branch` */
  exec: GitExec;
}

/** operands for {@link cutErrandBranch} */
export interface CutErrandBranchParams {
  /** the branch the errand's record names */
  branch: string;
  /** the base branch the errand forks from (a resolved `branch.base`) */
  base: string;
}

/** outcome of an errand branch-cut */
export interface CutErrandBranchResult {
  /** the errand branch name, as the record names it */
  branch: string;
  /** true when this call created the branch; false when it already existed (no-clobber) */
  created: boolean;
}

/**
 * cut the errand's recorded branch off `base`.
 *
 * no-clobber: an already-existing branch of that name is left untouched and
 * reported as `created: false` — a force-create would move the ref and drop the
 * commits already on it.
 *
 * @param ctx - injected Git seam
 * @param params - the recorded branch and the base to fork from
 * @returns the branch name and whether this call created it
 */
export async function cutErrandBranch(
  ctx: CutErrandBranchContext,
  params: CutErrandBranchParams,
): Promise<CutErrandBranchResult> {
  const branch = params.branch.trim();
  if (branch === "") throw new Error("cutErrandBranch: branch must be non-empty");

  if (await branchExists(ctx.exec, branch)) return { branch, created: false };

  await ctx.exec("git", ["branch", branch, params.base]);
  return { branch, created: true };
}

/** whether a local branch ref exists (`git show-ref --verify --quiet`) */
async function branchExists(exec: GitExec, branch: string): Promise<boolean> {
  try {
    await exec("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}
