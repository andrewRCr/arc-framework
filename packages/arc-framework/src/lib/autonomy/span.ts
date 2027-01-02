/** the commits a person is asked about at a stop, and the work beside them that is not committed yet */
import { stat } from "node:fs/promises";
import { LocalTargetDerivationError, observeReviewBaseTip, readLocalReviewBaseTip,
  resolveObservedReviewDiffBase } from "../../scripts/review-gate/hosts/local/repository-target.js";
import { readDiffCommand } from "../config/diff-command.js";
import type { GitExec } from "../git/exec.js";
import { readObjectAvailability } from "../git/object-availability.js";
import { isGitProcessError } from "../git/process-error.js";
import { parseAutonomyLog } from "../store/kinds/autonomy-log/index.js";

/** what settled where a span starts: an answered stop, the grant, or the place review compares the change from */
export type SpanStart =
  | { readonly by: "stop"; /** the ID of the stop's entry in the log */ readonly stop: string }
  | { readonly by: "grant" }
  | { readonly by: "review"; readonly baseBranch: string; /** false where the base could not be fetched, so this clone's last copy of it counts */ readonly fetched: boolean };

/** one commit, by its whole ID and the first line of its message */
export interface SpanCommit { readonly commit: string; readonly subject: string }

/** the committed part of a span */
export interface SpanRange {
  readonly start: SpanStart;
  /** the commit it starts from, which is not one of its own */
  readonly from: string;
  /** the oldest first. those the base branch holds are left out where a merge brought them in */
  readonly commits: readonly SpanCommit[];
  /** set where a merge inside brought in commits that the start does not have, so that one diff would show their changes too */
  readonly merged: {
    /** the base as this clone holds it, by which its commits are told from the branch's own, or null where it holds none */
    readonly base: string | null;
    /** how many commits of the base are left out */
    readonly baseCommits: number;
  } | null;
  /** the person's own command for showing a range, with its `{from}` and `{to}` in place */
  readonly diffCommand: string | null;
}

/** what a person is asked about at one stop */
export interface AutonomySpan {
  /** the head it ends at */
  readonly to: string;
  /** the range, or why its start can't be found and what puts that right */
  readonly range: SpanRange | { readonly start: null; readonly condition: string };
  /** the paths `git diff HEAD` covers, and the new files it doesn't show. `merging` is set while a merge is in progress, whose own changes are among them */
  readonly uncommitted: { readonly changed: readonly string[]; readonly added: readonly string[]; readonly merging?: true };
}

/** whose span, and the checkout it is read in */
export interface AutonomySpanInput {
  readonly exec: GitExec;
  readonly checkoutRoot: string;
  /** the text of the work item's log, or null where it has none */
  readonly log: string | null;
  /** the commit the grant says its run started from, or null where no grant names one */
  readonly spanStart: string | null;
  /** the base branch the project has set */
  readonly baseBranch: string;
}

/**
 * read the span that the next stop asks about. it starts at the head the last answered stop was shown at, else where the
 * grant says, else where review starts the change, and only that last case fetches. the number of Git processes is the
 * same however many stops the log holds.
 * @returns the span. a start that can't be found is part of the answer, so that an ask still goes out. any other failure of Git is thrown
 */
export async function readAutonomySpan(input: AutonomySpanInput): Promise<AutonomySpan> {
  const exec: GitExec = (command, args, options) => input.exec(command, args, { ...options, cwd: input.checkoutRoot });
  const [{ stdout }, files, diffCommand] = await Promise.all([
    exec("git", ["rev-parse", "--path-format=absolute", "HEAD^{commit}", "--git-path", "MERGE_HEAD"]), readUncommitted(exec), readDiffCommand(exec)]);
  const [to = "", mergeHead = ""] = stdout.trim().split(/\r?\n/u), uncommitted = await isFile(mergeHead) ? { ...files, merging: true } as const : files;
  const start = await findStart(exec, input, to);
  const range = "condition" in start ? { start: null, ...start } : { ...start, ...await readCommits(exec, input, start.from, to), diffCommand };
  return { to, range, uncommitted };
}

/** whether Git keeps this file now. any failure but its absence is thrown */
async function isFile(path: string): Promise<boolean> {
  try { return (await stat(path)).isFile(); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

type FoundStart = Pick<SpanRange, "start" | "from">;

async function findStart(exec: GitExec, input: AutonomySpanInput, to: string): Promise<FoundStart | { readonly condition: string }> {
  const { spanStart } = input, stops = readAnsweredStops(input.log);
  const held = await findInHistory(exec, to, [...stops.map(({ head }) => head), ...spanStart === null ? [] : [spanStart]]);
  const nearest = held.find(commit => stops.some(({ head }) => head === commit)), at = stops.filter(({ head }) => head === nearest).at(-1);
  if (at !== undefined) return { start: { by: "stop", stop: at.id }, from: at.head };
  // a rebase since then leaves that commit behind, as it does a stop's head
  return spanStart !== null && held.includes(spanStart) ? { start: { by: "grant" }, from: spanStart } : findReviewStart(input, to);
}

/** each stop that has an answer, in the order their entries stand */
function readAnsweredStops(log: string | null): { readonly id: string; readonly head: string }[] {
  const { entries } = parseAutonomyLog(log), answered = new Set(entries.flatMap(entry => entry.type === "answer" ? [entry.to] : []));
  return entries.flatMap(entry => entry.type === "stop" && answered.has(entry.id) ? [{ id: entry.id, head: entry.head }] : []);
}

/** those of some commits that the history of `to` holds, the nearest to it first */
async function findInHistory(exec: GitExec, to: string, commits: readonly string[]): Promise<string[]> {
  if (commits.length === 0) return [];
  const available = await readObjectAvailability({ oids: commits, execInput: async (args, input, options) => (await exec("git", args, { ...options, input })).stdout });
  if (available.kind === "unavailable") throw new Error("Git could not say which of the commits named in the autonomy records this clone has.");
  // a head from before a rebase in another clone may never have been here, and one missing commit fails a whole read
  const here = new Set(commits.filter(commit => available.commits[commit]));
  if (here.size === 0) return [];
  const shared = await findShared(exec, [to, ...here]);
  if (shared === null) return [];
  // every one of them behind `to` is the commit they all share, or lies between it and `to`
  const { stdout } = await exec("git", ["rev-list", "--topo-order", `${shared}..${to}`], { objectAccess: "local-only" });
  return [...stdout.split("\n"), shared].filter(commit => here.has(commit));
}

/** the newest commit that all of some commits descend from, or null where they share none */
async function findShared(exec: GitExec, commits: readonly string[]): Promise<string | null> {
  try { return (await exec("git", ["merge-base", "--octopus", ...commits], { objectAccess: "local-only" })).stdout.trim(); }
  catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return null;
    throw error;
  }
}

async function findReviewStart(input: AutonomySpanInput, to: string): Promise<FoundStart | { readonly condition: string }> {
  const base = reviewBase(input);
  let fetched = true;
  try {
    const baseTipSha = await observeReviewBaseTip(base)().catch(() => { fetched = false; return readLocalReviewBaseTip(base); });
    const from = await resolveObservedReviewDiffBase({ ...base, headSha: to, baseTipSha });
    return { start: { by: "review", baseBranch: base.baseRef, fetched }, from };
  } catch (error) {
    if (error instanceof LocalTargetDerivationError) return { condition: error.message };
    throw error;
  }
}

function reviewBase({ exec, checkoutRoot, baseBranch }: AutonomySpanInput): { exec: GitExec; cwd: string; baseRef: string } {
  return { exec, cwd: checkoutRoot, baseRef: baseBranch.trim() };
}

/** list the commits of a range, and tell the branch's own from those a merge brought in */
async function readCommits(exec: GitExec, input: AutonomySpanInput, from: string, to: string): Promise<Pick<SpanRange, "commits" | "merged">> {
  const { stdout } = await exec("git", ["rev-list", "--topo-order", "--reverse", "--no-commit-header", "--format=%H %P%x00%s", `${from}..${to}`],
    { objectAccess: "local-only", preserveOutput: true });
  const found = stdout.split("\n").filter(line => line !== "").map(line => {
    const end = line.indexOf("\0"), [commit = "", firstParent] = line.slice(0, end).split(" ");
    return { commit, firstParent, subject: line.slice(end + 1) };
  });
  const parents = new Map(found.map(({ commit, firstParent }) => [commit, firstParent])), line = new Set<string>();
  for (let at: string | undefined = to; at !== undefined && parents.has(at); at = parents.get(at)) line.add(at);
  const list = (kept: typeof found): SpanCommit[] => kept.map(({ commit, subject }) => ({ commit, subject }));
  if (line.size === found.length) return { commits: list(found), merged: null };
  const base = await readLocalReviewBaseTip(reviewBase(input)).catch(() => null);
  const outside = base === null ? null : new Set((await exec("git", ["rev-list", `${from}..${to}`, `^${base}`], { objectAccess: "local-only" })).stdout.split("\n"));
  const kept = found.filter(({ commit }) => line.has(commit) || outside?.has(commit) !== false);
  return { commits: list(kept), merged: { base, baseCommits: found.length - kept.length } };
}

/** read what a commit made now could hold, in the checkout that Git is bound to. the two lists go by Git's own account, past a person's settings for it */
export async function readUncommitted(exec: GitExec): Promise<AutonomySpan["uncommitted"]> {
  const { stdout } = await exec("git", ["--no-optional-locks", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { preserveOutput: true });
  const entries = stdout.split("\0").filter(entry => entry !== ""), pathsOf = (isNew: boolean): string[] =>
    entries.filter(entry => entry.startsWith("??") === isNew).map(entry => entry.slice(3));
  return { changed: pathsOf(false), added: pathsOf(true) };
}
