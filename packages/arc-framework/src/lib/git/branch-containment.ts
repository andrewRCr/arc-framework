/**
 * Branch-containment oracle — "is this branch's work provably preserved, so
 * deleting the local branch loses nothing?"
 *
 * The single git-native safety check the branch-reap sites share: `arc errand
 * close` and the post-merge `teardown` verb (via `reconcile-branch`'s
 * merged-safe delete). A branch is safe to reap when its commits have landed in
 * `base` (merged — the work lives there), or when its remote still has the branch
 * holding them (pushed — the work lives on the remote).
 *
 * The base check ({@link isLandedInBase}) holds for a merge, a rebase or a squash,
 * and when the remote-tracking ref is gone, as after a host deletes a merged
 * branch. It accepts either of two proofs: every commit's patch is on base and
 * no merge commit missing from base holds work of its own, or the recorded
 * landing commit already holds everything the branch would add. A squash of
 * several commits needs the second, because it collapses their patches into one.
 *
 * The git seam is injected (three-layer architecture).
 *
 * @module
 */

import type { GitExec } from "./exec.js";

/** The default remote whose upstream containment proves preservation. */
const DEFAULT_REMOTE = "origin";

/** the empty tree's ID, by the length of the repository's object IDs */
const EMPTY_TREES: Readonly<Record<number, string>> = {
  40: "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
  64: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321",
};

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
 * whether merging `theirs` into `commit`'s first parent gives exactly `commit`'s tree
 *
 * The merge reads its attributes from an empty tree. A merge driver or a `union` rule could otherwise drop one side's
 * change without a conflict and make lost work look present. Git older than 2.41 lacks the option and fails here. A rule
 * in the repository's private `info/attributes` or in the machine's system-wide file still applies.
 */
async function mergeGivesTree(exec: GitExec, commit: string, theirs: string): Promise<boolean> {
  const emptyTree = EMPTY_TREES[commit.length];
  if (emptyTree === undefined) throw new Error(`Expected a full commit ID, not '${commit}'.`);
  const tree = (await exec("git", ["rev-parse", "--verify", `${commit}^{tree}`])).stdout.trim();
  const withoutAttributes = [`--attr-source=${emptyTree}`, "-c", "core.attributesFile="];
  const merged = await exec("git", [...withoutAttributes, "merge-tree", "--write-tree", `${commit}^1`, theirs]);
  return tree !== "" && merged.stdout.trim() === tree;
}

/**
 * whether `branch` carries a merge commit that `base` lacks and that holds work of its own
 *
 * `git cherry` never lists merge commits, so work that only a merge holds, such as a file added while resolving it,
 * is invisible to a patch comparison. A merge that comes out the same when it is redone added nothing, so a squash or
 * rebase that dropped it lost nothing. One that cannot be redone counts as holding work.
 */
export async function carriesUnlandedMerge(exec: GitExec, branch: string, base: string): Promise<boolean> {
  const args = ["rev-list", "--min-parents=2", branch, `^${base}`];
  let merges: string[];
  try {
    merges = (await exec("git", args)).stdout.split("\n").filter((line) => line.trim() !== "");
  } catch (error) {
    throw new Error(`Merge commits on '${branch}' could not be compared with base: ${error instanceof Error ? error.message : String(error)} Run git ${args.join(" ")}, repair the Git error, then retry.`, { cause: error });
  }
  for (const merge of merges) {
    if (!await mergeGivesTree(exec, merge, `${merge}^2`).catch(() => false)) return true;
  }
  return false;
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
 * branch gains work the landing lacks. A conflict, a missing commit or a Git too old for the merge proves nothing, so
 * each reads as false. A landing recorded for another repository fails the same way.
 */
export async function landingHoldsBranch(exec: GitExec, branch: string, base: string, landing: string): Promise<boolean> {
  try {
    await exec("git", ["merge-base", "--is-ancestor", landing, base]);
    return await mergeGivesTree(exec, landing, branch);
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
 * nothing about merge commits, so {@link carriesUnlandedMerge} covers those.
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
 * the commit `branch` is at on `remote` right now, or null when the remote has no such branch
 *
 * A remote-tracking ref only says where the branch was at the last fetch.
 */
export async function readAdvertisedTip(exec: GitExec, remote: string, branch: string): Promise<string | null> {
  const ref = `refs/heads/${branch}`;
  const { stdout } = await exec("git", ["ls-remote", remote, ref]);
  // ls-remote matches the tail of each ref name, so a branch named archive/refs/heads/main also answers for main
  const row = stdout.split(/\r?\n/u).map((line) => line.split("\t")).find(([, name]) => name === ref);
  return row?.[0] || null;
}

/**
 * Whether `branch` is safe to reap — its commits are provably preserved, so a
 * local delete loses nothing.
 *
 * Safe when the branch has landed in `base` ({@link isLandedInBase}), or when the
 * remote still has it at the fetched commit and that commit contains it. Unsafe
 * when neither can be shown, which is not proof that the work is unmerged: a squash
 * of several commits with no recorded landing reads the same way.
 *
 * @param exec - Injected git executor.
 * @param params - The branch, base, and optional remote.
 * @returns The safety verdict and, when unsafe, a reason.
 */
export async function assessReapSafety(exec: GitExec, params: AssessReapSafetyParams): Promise<ReapSafety> {
  const { branch, base } = params;
  const remote = params.remote ?? DEFAULT_REMOTE;
  // a tag can share the branch's short name, and Git would pick the tag
  const ref = `refs/heads/${branch}`;
  if (await isLandedInBase(exec, ref, base, params.landing)) return { safe: true, reason: "" };

  const unconfirmed = `could not confirm that '${branch}' landed in '${base}'`;
  let upstream: string;
  try {
    upstream = (await exec("git", ["rev-parse", "--verify", "--quiet", `refs/remotes/${remote}/${branch}`])).stdout.trim();
  } catch {
    return { safe: false, reason: `${unconfirmed}, and it has no upstream branch; delete it by hand if its work is already there` };
  }
  if (!await isContainedIn(exec, ref, upstream)) {
    return { safe: false, reason: `${unconfirmed}, and it has commits its upstream lacks` };
  }
  // once the host deletes the branch, the fetched copy lasts only until the next prune
  const advertised = await readAdvertisedTip(exec, remote, branch).catch(() => null);
  return advertised === upstream ? { safe: true, reason: "" }
    : { safe: false, reason: `${unconfirmed}, or that ${remote} still has its commits` };
}
