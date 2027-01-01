/** which answers in a log cover a publication or a merge that the person's own approval releases, where no grant does */
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import { parseAutonomyLog, type AutonomyEntry, type AutonomyStop, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import type { MergeRequest } from "./boundary-act.js";

/** each stop that a person answered with an approval */
function findApproved(entries: readonly LoggedEntry[]): LoggedEntry<AutonomyStop>[] {
  const approved = new Set(entries.flatMap(entry => entry.type === "answer" && entry.choice === "approve" ? [entry.to] : []));
  return entries.filter(entry => entry.type === "stop").filter(({ id }) => approved.has(id));
}

/** a stop at the change gate, which a boundary logs where no grant stands. a level of `task` tells it from a held act's own stop */
function isGate({ kind, boundary, level }: AutonomyStop): boolean { return kind === "progress" && boundary !== null && level === "task"; }

/**
 * whether an approval covers the publication of a head: one that asked about this very publication, or a change gate at
 * that head or at the head its one commit went on top of. a commit that a grant released there is not the gate's, so the
 * gate does not reach past it
 * @param parent - the head's first parent, or null where it has none
 */
export function coversPublication(log: string | null, { head, parent }: { readonly head: string; readonly parent: string | null }): boolean {
  const { entries } = parseAutonomyLog(log), stops = findApproved(entries);
  if (stops.some(stop => stop.head === head && (isGate(stop) || stop.kind === "progress" && stop.boundary === "publish"))) return true;
  return stops.some(stop => stop.head === parent && isGate(stop) && stop.boundary === "commit") && !entries.some(entry => isCommitOn(entry, parent));
}

function isCommitOn(entry: AutonomyEntry, parent: string | null): boolean { return entry.type === "act" && entry.kind === "commit" && entry.target.parent === parent; }

/** whether a person approved this exact merge. a request that differs in any member is another merge, which takes its own ask */
export function coversMerge(log: string | null, request: MergeRequest): boolean {
  const asked = canonicalize(request);
  return findApproved(parseAutonomyLog(log).entries).some(stop => stop.kind === "merge" && canonicalize(stop.request) === asked);
}
