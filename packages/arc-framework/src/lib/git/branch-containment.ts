/**
 * Branch-containment oracle — "is this branch's work provably preserved, so
 * deleting the local branch loses nothing?"
 *
 * The single git-native safety check the branch-reap sites share: `arc errand
 * close` and the post-merge `teardown` verb (via `reconcile-branch`'s
 * merged-safe delete). A branch is safe to reap when its commits are contained
 * in its remote upstream (pushed — the work lives on the remote) or have landed
 * in `base` (merged — the work lives there).
 *
 * The base check ({@link isLandedInBase}) holds for a merge, a rebase or a squash,
 * and when the remote-tracking ref is gone, as after a host deletes a merged
 * branch. It accepts either of two proofs: every commit's patch is on base and
 * no merge commit on the branch is missing from it, or the recorded landing
 * commit already holds everything the branch would add. A squash of several
 * commits needs the second, because it collapses their patches into one.
 *
 * The git seam is injected (three-layer architecture).
 *
 * @module
 */

import type { GitExec } from "./exec.js";

/** The default remote whose upstream containment proves preservation. */
const DEFAULT_REMOTE = "origin";

/** Result of a reap-safety assessment. */
export interface ReapSafety {
  /** Whether the branch's commits are provably preserved (safe to delete). */
  safe: boolean;
  /** Human-readable reason when `safe` is false; empty when safe. */
  reason: string;
}

/** Operands for {@link assessReapSafety}. */
export interface AssessReapSafetyParams {
  /** The local branch tested for reap safety. */
  branch: string;
  /** The base branch a merged branch's commits have landed in. */
  base: string;
  /** The remote whose upstream containment proves preservation; defaults to `origin`. */
  remote?: string;
  /** The commit recorded as having landed the branch, when there is one; its repository need not be checked first. */
  landing?: string;
}

/**
 * Whether every commit on `ref` is reachable from `container` — an empty
 * ahead-set (`git rev-list ref ^container`). Exact-tip reachability: the right
 * test for the *pushed* (upstream) case, where the local tip must be preserved
 * verbatim on the remote. Any exec failure reads as not-contained (the safe
 * default).
 *
 * @param exec - Injected git executor.
 * @param ref - The branch (or commit) tested.
 * @param container - The ref it must be contained in (e.g. `origin/<branch>`).
 * @returns Whether `ref` is fully contained in `container`.
 */
export async function isContainedIn(exec: GitExec, ref: string, container: string): Promise<boolean> {
  try {
    const { stdout } = await exec("git", ["rev-list", ref, `^${container}`]);
    return stdout.trim() === "";
  } catch {
    return false;
  }
}

/**
 * whether `branch` carries a merge commit that `base` lacks
 *
 * `git cherry` never lists merge commits, so work that only a merge holds, such as a file added while resolving it,
 * is invisible to a patch comparison.
 */
export async function carriesUnlandedMerge(exec: GitExec, branch: string, base: string): Promise<boolean> {
  const args = ["rev-list", "--min-parents=2", branch, `^${base}`];
  try {
    return (await exec("git", args)).stdout.trim() !== "";
  } catch (error) {
    throw new Error(`Merge commits on '${branch}' could not be compared with base: ${error instanceof Error ? error.message : String(error)} Run git ${args.join(" ")}, repair the Git error, then retry.`, { cause: error });
  }
}

/** whether base holds a patch equal to every commit on `branch`, saying nothing about its merge commits */
export async function patchesLandedInBase(exec: GitExec, branch: string, base: string): Promise<boolean> {
  try {
    const { stdout } = await exec("git", ["cherry", base, branch]);
    return stdout.split("\n").every((line) => !line.startsWith("+"));
  } catch {
    return false;
  }
}

/**
 * whether the commit that landed a branch already holds everything the branch would add
 *
 * True only when `landing` is on `base` and merging `branch` into the landing's first parent gives exactly the
 * landing's tree. That holds for a merge, a squash or a rebase of any number of commits, and stops holding once the
 * branch gains work the landing lacks. A conflict, a missing commit or a Git without `merge-tree --write-tree` proves
 * nothing, so each reads as false. A landing recorded for another repository fails the same way.
 */
export async function landingHoldsBranch(exec: GitExec, branch: string, base: string, landing: string): Promise<boolean> {
  try {
    await exec("git", ["merge-base", "--is-ancestor", landing, base]);
    const landed = (await exec("git", ["rev-parse", "--verify", `${landing}^{tree}`])).stdout.trim();
    const merged = (await exec("git", ["merge-tree", "--write-tree", `${landing}^1`, branch])).stdout.trim();
    return landed !== "" && merged === landed;
  } catch {
    return false;
  }
}

/**
 * Whether everything on `branch` has landed in `base`, by patch identity or
 * else by its recorded landing commit.
 *
 * `git cherry <base> <branch>` prints `+ <sha>` for a commit with no
 * patch-equivalent in `base` and `- <sha>` for one already there. It covers a
 * merge commit, a fast-forward, a rebase and a squash of one commit, and it says
 * nothing about merge commits, so one that base lacks also fails this proof.
 * Any exec failure reads as not landed (the safe default).
 *
 * @param exec - Injected git executor.
 * @param branch - The branch tested for having landed.
 * @param base - The integration base its commits should have landed in.
 * @param landing - The commit recorded as having landed the branch, when there is one.
 * @returns Whether `base` holds everything `branch` carries.
 */
export async function isLandedInBase(exec: GitExec, branch: string, base: string, landing?: string): Promise<boolean> {
  try {
    if (await patchesLandedInBase(exec, branch, base) && !await carriesUnlandedMerge(exec, branch, base)) return true;
  } catch {
    // the recorded landing can still show it
  }
  return landing !== undefined && landingHoldsBranch(exec, branch, base, landing);
}

/**
 * Prove a landing without collapsing local execution or parse failures.
 *
 * @param exec - Git executor bound to the caller's object-access policy.
 * @param branch - Local ref or exact advertised source commit tested for landing.
 * @param base - Exact advertised base commit.
 * @param landing - The commit recorded as having landed the branch, when there is one.
 * @returns Whether the base holds everything the branch carries.
 */
export async function isLandedInBaseStrict(
  exec: GitExec,
  branch: string,
  base: string,
  landing?: string,
): Promise<boolean> {
  const { stdout } = await exec("git", ["cherry", base, branch]);
  const lines = stdout === ""
    ? []
    : (stdout.endsWith("\n") ? stdout.slice(0, -1) : stdout).split("\n");
  let landed = true;
  for (const line of lines) {
    const match = /^([+-]) (?:[0-9a-f]{40}|[0-9a-f]{64})$/u.exec(line);
    if (match === null) throw new Error("Malformed git cherry output.");
    if (match[1] === "+") landed = false;
  }
  if (landed && !await carriesUnlandedMerge(exec, branch, base)) return true;
  return landing !== undefined && landingHoldsBranch(exec, branch, base, landing);
}

/**
 * Whether `branch` is safe to reap — its commits are provably preserved, so a
 * local delete loses nothing.
 *
 * Safe when the branch is contained in its remote upstream (`<remote>/<branch>`,
 * pushed) or has landed in `base` ({@link isLandedInBase}). Unsafe when neither
 * can be shown, which is not proof that the work is unmerged: a squash of several
 * commits with no recorded landing reads the same way.
 *
 * @param exec - Injected git executor.
 * @param params - The branch, base, and optional remote.
 * @returns The safety verdict and, when unsafe, a reason.
 */
export async function assessReapSafety(exec: GitExec, params: AssessReapSafetyParams): Promise<ReapSafety> {
  const { branch, base } = params;
  const remote = params.remote ?? DEFAULT_REMOTE;
  const upstream = `${remote}/${branch}`;

  let upstreamExists = false;
  try {
    await exec("git", ["rev-parse", "--verify", "--quiet", upstream]);
    upstreamExists = true;
  } catch {
    // No upstream — fall through to the base-containment check.
  }
  if (upstreamExists && (await isContainedIn(exec, branch, upstream))) {
    return { safe: true, reason: "" };
  }
  if (await isLandedInBase(exec, branch, base, params.landing)) {
    return { safe: true, reason: "" };
  }
  return {
    safe: false,
    reason: upstreamExists
      ? `could not confirm that '${branch}' landed in '${base}', and it has commits its upstream lacks`
      : `could not confirm that '${branch}' landed in '${base}', and it has no upstream branch; delete it by hand if its work is already there`,
  };
}
