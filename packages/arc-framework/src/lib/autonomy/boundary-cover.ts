/** which answers in a log cover an act that the person's own approval releases, where no grant does */
import type { GitExec } from "../git/exec.js";
import { isGitProcessError } from "../git/process-error.js";
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import { parseAutonomyLog, type AutonomyEntry, type AutonomyStop, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import type { MergeRequest } from "./boundary-act.js";
import { approvesCommit, type LineCommit } from "./commit-approval.js";
import { isFixAsk } from "./offered-answers.js";

/** each stop that a person answered with an approval */
function findApproved(entries: readonly LoggedEntry[]): LoggedEntry<AutonomyStop>[] {
  const approved = new Set(entries.flatMap(entry => entry.type === "answer" && entry.choice === "approve" ? [entry.to] : []));
  return entries.filter(entry => entry.type === "stop").filter(({ id }) => approved.has(id));
}

/** a stop at the change gate, which a boundary logs where no grant stands. a level of `task` tells it from a held act's own stop */
function isGate({ kind, boundary, level }: AutonomyStop): boolean { return kind === "progress" && boundary !== null && level === "task"; }

/** a head, and the one commit it went on top of. the parent is null where there is none, or where the head is a merge, which brings in more than one commit */
export interface HeadAt { readonly head: string; readonly parent: string | null }

/**
 * read a head with its parent, in one Git process
 * @param revision - a commit's ID, or `HEAD`. an ID that this clone does not hold is given back with no parent
 */
export async function readHeadAt({ exec, checkoutRoot }: { readonly exec: GitExec; readonly checkoutRoot: string }, revision: string): Promise<HeadAt> {
  try {
    const { stdout } = await exec("git", ["rev-list", "--parents", "--max-count=1", revision, "--"], { cwd: checkoutRoot, objectAccess: "local-only" });
    const [head = "", parent = null, ...merged] = stdout.trim().split(" ");
    return { head, parent: merged.length === 0 ? parent : null };
  } catch (error) {
    if (revision !== "HEAD" && isGitProcessError(error) && error.kind === "nonzero-exit") return { head: revision, parent: null };
    throw error;
  }
}

/**
 * whether an approval covers the change as it stands at a head, so that its review and its publication both go ahead: a
 * change gate, or a look's ask whose yes released its fixes. it covers them at the head it was shown at, and where it
 * covered a commit too, at the head of that one commit. a commit that a grant released there is not the person's, so no
 * approval reaches past it
 */
export function coversChange(log: string | null, { head, parent }: HeadAt): boolean {
  const { entries } = parseAutonomyLog(log), stops = findApproved(entries).filter(stop => isGate(stop) || isFixAsk(stop));
  if (stops.some(stop => stop.head === head)) return true;
  return stops.some(stop => stop.head === parent && (stop.boundary === "commit" || isFixAsk(stop))) && !entries.some(entry => isCommitOn(entry, parent));
}

/** whether an approval covers the publication of a head: one of the change as it stands there, or one that asked about this very publication */
export function coversPublication(log: string | null, at: HeadAt): boolean {
  return coversChange(log, at) || findApproved(parseAutonomyLog(log).entries).some(stop => stop.head === at.head && stop.kind === "progress" && stop.boundary === "publish");
}

/**
 * whether an approval covers the commit on top of a head where no grant releases it: a commit's own, as far as that
 * reaches, or that of a look's fixes at this very head
 * @param line - the commits behind the head, as `readCommitLine` has them
 */
export function coversCommit(log: string | null, head: string, line: readonly LineCommit[]): boolean {
  return approvesCommit(log, head, line) || findApproved(parseAutonomyLog(log).entries).some(stop => stop.head === head && isFixAsk(stop));
}

function isCommitOn(entry: AutonomyEntry, parent: string | null): boolean { return entry.type === "act" && entry.kind === "commit" && entry.target.parent === parent; }

/** whether a person approved this exact merge. a request that differs in any member is another merge, which takes its own ask */
export function coversMerge(log: string | null, request: MergeRequest): boolean {
  const asked = canonicalize(request);
  return findApproved(parseAutonomyLog(log).entries).some(stop => stop.kind === "merge" && canonicalize(stop.request) === asked);
}
