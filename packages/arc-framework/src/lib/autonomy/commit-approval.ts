/** how far a person's approval of a held commit reaches: over each provisional decision's own commit, and then over the one commit of the change */
import type { GitExec } from "../git/exec.js";
import { parseAutonomyLog, type AutonomyEntry, type LoggedEntry, type ProvisionalDecision } from "../store/kinds/autonomy-log/index.js";

/** a decision that its entry places in files, since no commit held it yet */
export type DecisionInFiles = LoggedEntry<Extract<ProvisionalDecision, { readonly files: unknown }>>;
/** one that can still take a commit of its own, and whether the person has confirmed it */
export interface HeldDecision { readonly decision: DecisionInFiles; readonly confirmed: boolean }
/** one that is committed on its own before the change, with those of its files that are still to commit */
export interface PlannedDecision { readonly decision: DecisionInFiles; readonly files: readonly string[] }
/** one commit of the branch, with every path it changed */
export interface LineCommit { readonly commit: string; readonly parents: readonly string[]; readonly files: readonly string[] }

type CommitAct = Extract<AutonomyEntry, { type: "act"; kind: "commit" }>;
function listCommitActs(entries: readonly LoggedEntry[]): readonly LoggedEntry<CommitAct>[] { return entries.filter((entry): entry is LoggedEntry<CommitAct> => entry.type === "act" && entry.kind === "commit"); }

/** each decision that stands in files and that no person reversed, in the order an ask lists them */
function listDecisions(entries: readonly LoggedEntry[]): readonly HeldDecision[] {
  const answers = entries.filter(entry => entry.type === "answer"), said = (to: string, choice: string): boolean => answers.some(answer => answer.to === to && answer.choice === choice);
  return entries.filter((entry): entry is DecisionInFiles => entry.type === "deviation" && entry.kind === "provisional" && "files" in entry).filter(({ id }) => !said(id, "reverse"))
    .sort((one, other) => one.id < other.id ? -1 : 1).map(decision => ({ decision, confirmed: said(decision.id, "confirm") }));
}

/**
 * list the decisions that can still take a commit of their own on top of a head. one that an act names on another head has
 * had its commit. one named on this very head has not, since that commit would have moved the branch
 */
export function listHeldDecisions(log: string | null, head: string): readonly HeldDecision[] {
  const { entries } = parseAutonomyLog(log), named = new Set(listCommitActs(entries).filter(({ target }) => target.parent !== head).map(({ decision }) => decision));
  return listDecisions(entries).filter(({ decision }) => !named.has(decision.id));
}

/**
 * plan which decisions are committed on their own before the change, in the order given. each has something to commit, and
 * leaves other work behind: where it is all there is left, its commit is the change's own
 * @param uncommitted - every path that a commit made now could hold
 */
export function planDecisionCommits(held: readonly HeldDecision[], uncommitted: readonly string[]): readonly PlannedDecision[] {
  const planned: PlannedDecision[] = [];
  let left = uncommitted;
  for (const { decision } of held) {
    const files = decision.files.filter(file => left.includes(file)), rest = left.filter(path => !files.includes(path));
    if (files.length === 0 || rest.length === 0) continue;
    planned.push({ decision, files });
    left = rest;
  }
  return planned;
}

/**
 * whether a person's approval covers the commit on top of a head. it does at the head its stop was shown at, and from there
 * over each commit that an act named for a confirmed decision and that changed that decision's files alone. the commit
 * after those is the change's own: no act names a decision for it, so the approval ends once it is made
 * @param line - the commits behind that head, the newest first, as far as `readCommitLine` has them
 */
export function approvesCommit(log: string | null, head: string, line: readonly LineCommit[]): boolean {
  const { entries } = parseAutonomyLog(log), approved = new Set(entries.flatMap(entry => entry.type === "answer" && entry.choice === "approve" ? [entry.to] : []));
  const shown = new Set(entries.flatMap(entry => entry.type === "stop" && entry.kind === "progress" && entry.boundary === "commit" && approved.has(entry.id) ? [entry.head] : []));
  const files = new Map(listDecisions(entries).filter(({ confirmed }) => confirmed).map(({ decision }) => [decision.id, decision.files]));
  const acts = listCommitActs(entries);
  let at = head;
  for (const { commit, parents: [parent, ...merged], files: changed } of line) {
    if (shown.has(at)) return true;
    const own = commit === at && merged.length === 0 && acts.some(({ target, decision }) => target.parent === parent && changed.every(file => files.get(decision ?? "")?.includes(file) === true));
    if (parent === undefined || !own) return false;
    at = parent;
  }
  return shown.has(at);
}

/**
 * read the commits an approval could reach over, and no more of them than the log has acts that name a decision. a log
 * with none costs no Git process
 */
export async function readCommitLine({ exec, checkoutRoot }: { readonly exec: GitExec; readonly checkoutRoot: string }, log: string | null, head: string): Promise<readonly LineCommit[]> {
  const { size: most } = new Set(listCommitActs(parseAutonomyLog(log).entries).filter(({ decision }) => decision !== undefined).map(({ target }) => target.parent));
  if (most === 0) return [];
  const git = async (args: string[]): Promise<string> => (await exec("git", args, { cwd: checkoutRoot, objectAccess: "local-only", preserveOutput: true })).stdout;
  const listed = (await git(["rev-list", "--parents", `--max-count=${most}`, head])).split("\n").filter(text => text !== "").map(text => text.split(" "));
  const line: LineCommit[] = [];
  for (const [commit = "", ...behind] of listed) {
    const [parent] = behind;
    // the first commit of a branch has nothing behind it to compare with, and no approval reaches over it
    if (parent === undefined) break;
    const names = await git(["diff-tree", "-r", "-z", "--no-commit-id", "--name-only", "--no-renames", "--ignore-submodules=none", parent, commit]);
    line.push({ commit, parents: behind, files: names.split("\0").filter(name => name !== "") });
  }
  return line;
}
