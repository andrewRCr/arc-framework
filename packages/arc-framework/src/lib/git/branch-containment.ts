/**
 * branch-landing proof: whether base already holds a branch's work, so that deleting the branch loses nothing
 *
 * this is the single check shared by every place that deletes a landed branch or its leftover checkout
 * ({@link isLandedInBase}). it holds for a merge, a rebase or a squash, and needs no remote. a copy of the branch on the
 * remote proves nothing here: the remote can delete its branch at any time, and the fetched copy lasts only until the
 * next prune.
 *
 * either of two proofs is accepted: every commit's patch is on base and no merge commit missing from base holds work of
 * its own, or the recorded landing commit already holds everything the branch would add. a squash of several commits
 * needs the second, because it collapses their patches into one.
 *
 * the promise has two limits. a landing covers what the branch added in the end, so commits the branch undid before it
 * landed go with it, even where an earlier branch of the same design unit holds them. and merges are redone by this
 * machine's Git, so a merge rule the project commits is ignored, while merge settings someone configured privately on
 * the machine are trusted.
 *
 * the git seam is injected (three-layer architecture).
 *
 * @module
 */

import type { GitExec } from "./exec.js";

/** the empty tree's ID, by the length of the repository's object IDs */
const EMPTY_TREES: Readonly<Record<number, string>> = {
  40: "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
  64: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321",
};

/**
 * Whether every commit on `ref` is reachable from `container` — an empty
 * ahead-set (`git rev-list ref ^container`). Exact-tip reachability, so a
 * squashed or rebased branch is not contained in its base. Any exec failure reads
 * as not-contained (the safe default).
 *
 * @param exec - Injected git executor.
 * @param ref - The branch (or commit) tested.
 * @param container - The ref it must be contained in (e.g. `refs/heads/<branch>`).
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

/** whether `base` or any local branch holds `commit` itself; an exec failure reads as not held (the safe default) */
export async function isHeldLocally(exec: GitExec, commit: string, base: string): Promise<boolean> {
  try {
    const { stdout } = await exec("git", ["rev-list", "--max-count=1", commit, "--not", base, "--branches"]);
    return stdout.trim() === "";
  } catch {
    return false;
  }
}

/** the tree and parents of each commit that `git rev-list` selects */
async function readCommits(exec: GitExec, selection: readonly string[]): Promise<{ tree: string; parents: string[] }[]> {
  const { stdout } = await exec("git", ["rev-list", ...selection, "--no-commit-header", "--format=%T %P"]);
  return stdout.split("\n").filter((line) => line.trim() !== "").map((line) => {
    const [tree = "", ...parents] = line.trim().split(" ");
    return { tree, parents };
  });
}

/**
 * whether each merge, redone, gives exactly the tree expected of it
 *
 * one Git command redoes them all. it takes its attributes from an empty tree and asks for Git's text merge by default,
 * because a merge driver or a `union` rule could drop one side's change without a conflict and make lost work look
 * present. a rule in the repository's private `info/attributes` or in the machine's system-wide file still applies, and
 * so does a driver configured under the name `text`.
 */
async function mergesGiveTrees(exec: GitExec, merges: readonly { ours: string; theirs: string; tree: string }[]): Promise<boolean> {
  const emptyTree = EMPTY_TREES[merges[0]?.tree.length ?? 0];
  if (emptyTree === undefined) return false;
  const plainMerge = [`--attr-source=${emptyTree}`, "-c", "core.attributesFile=", "-c", "merge.default=text"];
  const { stdout } = await exec("git", [...plainMerge, "merge-tree", "--write-tree", "--stdin"],
    { input: merges.map(({ ours, theirs }) => `${ours} ${theirs}\n`).join("") });
  // a merge without conflicts is reported as 1, its tree and an empty list
  return stdout === merges.map(({ tree }) => `1\0${tree}\0\0`).join("");
}

/**
 * whether `branch` carries a merge commit that `base` lacks and that holds work of its own
 *
 * `git cherry` never lists merge commits, so work that only a merge holds, such as a file added while resolving it,
 * is invisible to a patch comparison. A merge that comes out the same when it is redone added nothing, so a squash or
 * rebase that dropped it lost nothing. One that cannot be redone counts as holding work, and so does a merge of three or
 * more branches at once, since only two can be redone. The number of Git commands stays the same however many merges
 * there are, because session start runs this for every leftover branch.
 */
export async function carriesUnlandedMerge(exec: GitExec, branch: string, base: string): Promise<boolean> {
  const selection = ["--min-parents=2", branch, `^${base}`];
  let merges: Awaited<ReturnType<typeof readCommits>>;
  try {
    merges = await readCommits(exec, selection);
  } catch (error) {
    throw new Error(`Merge commits on '${branch}' could not be compared with base: ${error instanceof Error ? error.message : String(error)} Run git rev-list ${selection.join(" ")}, repair the Git error, then retry.`, { cause: error });
  }
  if (merges.length === 0) return false;
  if (merges.some(({ parents }) => parents.length > 2)) return true;
  const redone = merges.map(({ tree, parents: [ours = "", theirs = ""] }) => ({ ours, theirs, tree }));
  return !await mergesGiveTrees(exec, redone).catch(() => false);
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
 * branch gains work the landing lacks. A conflict or a missing commit proves nothing, so each reads as false. A landing
 * recorded for another repository fails the same way.
 */
export async function landingHoldsBranch(exec: GitExec, branch: string, base: string, landing: string): Promise<boolean> {
  try {
    await exec("git", ["merge-base", "--is-ancestor", landing, base]);
    const [commit] = await readCommits(exec, ["--max-count=1", landing]);
    const ours = commit?.parents[0];
    return commit !== undefined && ours !== undefined && await mergesGiveTrees(exec, [{ ours, theirs: branch, tree: commit.tree }]);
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
