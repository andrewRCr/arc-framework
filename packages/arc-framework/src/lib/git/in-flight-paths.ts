/** read which of a caller's paths each in-flight work item changes, at its commits and in its checkouts */
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { readHiddenEdits } from "./checkout-work.js";
import type { GitExec, GitExecOptions } from "./exec.js";
import { isGitProcessError } from "./process-error.js";

/** a commit that holds an item's work, looked up by its ref where no commit ID is given */
export interface WorkTip { readonly ref: string; readonly sha?: string }

/** every place to read one item's work from */
export interface WorkPlaces { readonly tips: readonly WorkTip[]; readonly checkouts: readonly string[] }

/** a place that could not be read, or that changed or was mid-merge, so its answer can't be trusted */
export type UnreadPlace =
  | { readonly reason: "tip-unreadable"; readonly ref: string; readonly error: unknown }
  | { readonly reason: "checkout-unreadable" | "hidden-edits-unreadable"; readonly checkout: string; readonly error: unknown }
  | { readonly reason: "checkout-changed" | "merge-in-progress"; readonly checkout: string };

/** the caller's paths found changed in an item's places, in the caller's order, and the places that did not answer */
export interface PlacesRead { readonly paths: readonly string[]; readonly unread: readonly UnreadPlace[] }

/** what one commit changed since it left the base, or why that can't be told */
type CommitRead = { readonly files: readonly string[] } | { readonly error: unknown };

/** read each name exactly as it is */
const EXACT_PATHS = { preserveOutput: true, clearPathspecEnvironment: true } as const satisfies GitExecOptions;
/** count a changed submodule whatever the person's or the repository's settings ignore */
const ALL_SUBMODULES = "--ignore-submodules=none";
/** how much of a command line the asked paths may take. Windows allows 32,767 characters for all of it */
const MAX_PATHSPEC_CHARS = 16_000;

/**
 * read the places of every item against one base. a place that can't be read is returned as such, and never as
 * unchanged. items whose commits coincide share one read of that commit.
 *
 * @param input.base - the commit each tip is compared from, at the point where the tip left it
 * @param input.targetPaths - repository-relative paths; a folder stands for everything beneath it
 * @returns one answer for each item, in the order given
 */
export async function readWorkPaths(input: {
  exec: GitExec; base: string; targetPaths: readonly string[]; items: readonly WorkPlaces[];
}): Promise<PlacesRead[]> {
  const { exec, targetPaths } = input, pathspecs = pathspecsFor(targetPaths);
  const committed = await readTips(exec, input.base, input.items.flatMap((item) => item.tips), pathspecs);
  const answers: PlacesRead[] = [];
  for (const item of input.items) {
    const found = new Set<string>(), unread: UnreadPlace[] = [];
    for (const tip of item.tips) {
      const read = committed.get(tip) ?? { error: new Error(`${tip.ref} was not read`) };
      if ("error" in read) unread.push({ reason: "tip-unreadable", ref: tip.ref, error: read.error });
      else collect(found, read.files, targetPaths);
    }
    for (const checkout of item.checkouts) {
      const read = await readCheckout(exec, checkout, targetPaths, pathspecs);
      for (const path of read.paths) found.add(path);
      unread.push(...read.unread);
    }
    answers.push({ paths: targetPaths.filter((path) => found.has(path)), unread });
  }
  return answers;
}

/** read a ref's commit ID once, so later reads work on a commit that can't move */
export async function resolveRefSha(exec: GitExec, ref: string, cwd?: string): Promise<string> {
  const { stdout } = await exec("git", ["rev-parse", "--verify", ref], cwd === undefined ? undefined : { cwd });
  const sha = stdout.trim().split(/\s+/u)[0] ?? "";
  if (sha === "") throw new Error(`Unable to resolve ref: ${ref}`);
  return sha;
}

/** read what each tip's commit changed, a commit that several tips share once */
async function readTips(exec: GitExec, base: string, tips: readonly WorkTip[], pathspecs: readonly string[]): Promise<Map<WorkTip, CommitRead>> {
  const commits = new Map<WorkTip, string>(), reads = new Map<WorkTip, CommitRead>();
  for (const tip of tips) {
    try { commits.set(tip, tip.sha ?? await resolveRefSha(exec, tip.ref)); }
    catch (error) { reads.set(tip, { error }); }
  }
  const committed = await readCommits(exec, base, [...new Set(commits.values())], pathspecs);
  for (const [tip, commit] of commits) {
    const read = committed.get(commit);
    if (read !== undefined) reads.set(tip, read);
  }
  return reads;
}

/** read what each commit changed. two processes answer for any number of commits, and one commit alone takes one */
async function readCommits(exec: GitExec, base: string, commits: readonly string[], pathspecs: readonly string[]): Promise<Map<string, CommitRead>> {
  // one commit that can't be read fails the whole batch, so each then answers for itself
  const none = new Map<string, CommitRead>();
  const reads = commits.length < 2 ? none : await readCommitsTogether(exec, base, commits, pathspecs).catch(() => none);
  for (const commit of commits) {
    if (!reads.has(commit)) reads.set(commit, await readCommit(exec, base, commit, pathspecs));
  }
  return reads;
}

/** a commit the batch left out is missing from the answer, since Git passes over some it can't read without failing */
async function readCommitsTogether(exec: GitExec, base: string, commits: readonly string[], pathspecs: readonly string[]): Promise<Map<string, CommitRead>> {
  const { stdout: ends } = await exec("git", ["rev-parse", ...commits.map((commit) => `${base}...${commit}`)]);
  const compared = pairWithMergeBases(commits, ends.split(/\r?\n/u).filter((line) => line !== ""));
  // a second commit on a line stands for the first one's parent
  const { stdout } = await exec("git", ["diff-tree", "--stdin", "--always", "-r", "-z", "--name-only", "--no-renames", ALL_SUBMODULES, "--", ...pathspecs],
    { ...EXACT_PATHS, input: compared.map(([commit, mergeBase]) => `${commit} ${mergeBase}\n`).join("") });
  const asked = new Set(compared.map(([commit]) => commit)), reads = new Map<string, CommitRead>();
  let current: { files: string[] } | undefined;
  for (const field of stdout.split("\0")) {
    if (field === "") continue;
    if (asked.has(field) && !reads.has(field)) reads.set(field, current = { files: [] });
    else current?.files.push(field);
  }
  return reads;
}

/** read rev-parse's answer: both ends of each range, then its merge bases, each behind a caret */
function pairWithMergeBases(commits: readonly string[], lines: readonly string[]): [string, string][] {
  const pairs: [string, string][] = [];
  let at = 0;
  for (const commit of commits) {
    if (lines[at] !== commit) throw new Error("Git answered for other commits than it was asked about");
    at += 2;
    // where there are several, the first is the one git diff compares from
    const mergeBase = lines[at]?.startsWith("^") === true ? lines[at]?.slice(1) : undefined;
    while (lines[at]?.startsWith("^") === true) at += 1;
    if (mergeBase !== undefined) pairs.push([commit, mergeBase]);
  }
  return pairs;
}

async function readCommit(exec: GitExec, base: string, commit: string, pathspecs: readonly string[]): Promise<CommitRead> {
  try {
    const { stdout } = await exec("git", ["diff", `${base}...${commit}`, "--name-only", "-z", "--no-renames", ALL_SUBMODULES, "--", ...pathspecs], EXACT_PATHS);
    return { files: stdout.split("\0").filter((file) => file !== "") };
  } catch (error) { return { error }; }
}

/** read a checkout's uncommitted work, what an index mark hides included */
async function readCheckout(exec: GitExec, checkout: string, targetPaths: readonly string[], pathspecs: readonly string[]): Promise<PlacesRead> {
  const unread = (reason: UnreadPlace["reason"], error?: unknown): PlacesRead => ({ paths: [], unread: [{ reason, checkout, error } as UnreadPlace] });
  let uncommitted: Awaited<ReturnType<typeof readUncommitted>>;
  try { uncommitted = await readUncommitted(exec, checkout, pathspecs); }
  catch (error) { return unread("checkout-unreadable", error); }
  if (!Array.isArray(uncommitted)) return unread(uncommitted.reason);
  const found = new Set<string>();
  collect(found, uncommitted, targetPaths);
  for (const path of await findInUntrackedFolders(checkout, uncommitted, targetPaths)) found.add(path);
  try {
    // the look for marked files makes its own status read, which the same settings could narrow
    const shown: GitExec = (command, args, options) => exec(command, args, args[0] === "status" ? { ...options, submodules: "shown" } : options);
    for (const edits of await readHiddenEdits(shown, checkout)) collect(found, edits.paths, targetPaths);
  } catch (error) { return { paths: [...found], unread: [{ reason: "hidden-edits-unreadable", checkout, error }] }; }
  return { paths: [...found], unread: [] };
}

/** the files Git reports changed, read twice, or why the two reads can't be taken as one state */
async function readUncommitted(exec: GitExec, checkout: string, pathspecs: readonly string[]):
Promise<string[] | { reason: "checkout-changed" | "merge-in-progress" }> {
  const headBefore = await resolveRefSha(exec, "HEAD", checkout);
  const mergingBefore = await hasMergeInProgress(exec, checkout);
  const first = mergingBefore ? [] : await readStatusPaths(exec, checkout, pathspecs);
  const mergingBetween = !mergingBefore && await hasMergeInProgress(exec, checkout);
  const second = mergingBefore || mergingBetween ? [] : await readStatusPaths(exec, checkout, pathspecs);
  // a merge's index includes incoming changes that status can't tell from the item's own
  if (mergingBefore || mergingBetween || await hasMergeInProgress(exec, checkout)) return { reason: "merge-in-progress" };
  const same = first.length === second.length && first.every((path, index) => path === second[index]);
  return same && headBefore === await resolveRefSha(exec, "HEAD", checkout) ? first : { reason: "checkout-changed" };
}

async function hasMergeInProgress(exec: GitExec, checkout: string): Promise<boolean> {
  try {
    await exec("git", ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], { cwd: checkout });
    return true;
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return false;
    throw error;
  }
}

async function readStatusPaths(exec: GitExec, checkout: string, pathspecs: readonly string[]): Promise<string[]> {
  const { stdout } = await exec("git", ["status", "--porcelain", "-z", "--no-renames", "--", ...pathspecs],
    { ...EXACT_PATHS, cwd: checkout, untrackedFiles: "shown", submodules: "shown" });
  // reporting a rename as a deletion and an addition keeps both paths visible
  return [...new Set(stdout.split("\0").filter((entry) => entry !== "").map((entry) => entry.slice(3)))].sort();
}

/** find asked paths inside a folder that Git names alone, as it does for an untracked folder asked about itself */
async function findInUntrackedFolders(checkout: string, files: readonly string[], targetPaths: readonly string[]): Promise<string[]> {
  const folders = files.filter((file) => file.endsWith("/"));
  const inside = targetPaths.filter((path) => folders.some((folder) => path.startsWith(folder) && path !== folder));
  const present = await Promise.all(inside.map((path) => lstat(join(checkout, path)).then(() => true, () => false)));
  return inside.filter((_, index) => present[index]);
}

/** the paths Git is asked about, or none where they don't fit on a command line. it then lists every change, and each read keeps the asked ones */
function pathspecsFor(targetPaths: readonly string[]): readonly string[] {
  const pathspecs = targetPaths.map(literalPathspec);
  // a space and two quotation marks go with each
  return pathspecs.reduce((total, { length }) => total + length + 3, 0) > MAX_PATHSPEC_CHARS ? [] : pathspecs;
}

/** keep a path's own colons, brackets and stars from being read as Git's path patterns */
function literalPathspec(path: string): string {
  return /^:|[*?[\\]/u.test(path) ? `:(literal)${path}` : path;
}

function collect(found: Set<string>, files: readonly string[], targetPaths: readonly string[]): void {
  for (const path of targetPaths) if (files.some((file) => isUnderPath(file, path))) found.add(path);
}

/** whether a file is the asked path or lies beneath it */
function isUnderPath(file: string, target: string): boolean {
  return file === target || file.startsWith(target.endsWith("/") ? target : `${target}/`);
}
