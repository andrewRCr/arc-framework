/** a base merge an earlier checkpoint made at the local head and did not push, read from Git and the open request */
import type { GitExec } from "../../lib/git/exec.js";
import { isGitProcessError } from "../../lib/git/process-error.js";
import { createBaseMergePort, resolveBaseMergeParents } from "../base/merge-composition.js";
import { readBaseMergeDependencyChange, type BaseMergePort } from "../base/merge.js";
import type { ChangeRequestResolveResult } from "../review-gate/change-request.js";
import type { CheckpointMergeFacts } from "./checkpoint-reconcile-result.js";

interface UnpublishedReadInput {
  readonly exec: GitExec;
  readonly cwd: string;
  readonly baseBranch: string;
  readonly expectedBranch: string;
  /** the observed base tip the merged base must belong to */
  readonly baseOid: string;
  readonly headOid: string;
  /** the open request for the local branch and head, read only once Git shows a merge the remote lacks */
  resolveRequest(branch: string, head: string): Promise<ChangeRequestResolveResult>;
}

async function readTrackedHead(exec: GitExec, cwd: string, branch: string): Promise<string | null> {
  try {
    return (await exec("git", ["rev-parse", "--verify", "-q", `refs/remotes/origin/${branch}`],
      { cwd, objectAccess: "local-only" })).stdout.trim();
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return null;
    throw error;
  }
}

async function readBranch(exec: GitExec, cwd: string): Promise<string | null> {
  const branch = (await exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, objectAccess: "local-only" })).stdout.trim();
  return branch === "" || branch === "HEAD" ? null : branch;
}

/** the request still at the merge's first parent, with the remote not carrying the merged head */
function lagsOnlyTheMerge(resolved: ChangeRequestResolveResult, expectedHead: string): boolean {
  if (resolved.state !== "ambiguous" || resolved.headPublished === true || resolved.candidates.length !== 1) return false;
  const [candidate] = resolved.candidates;
  return candidate?.state === "OPEN" && candidate.headRefOid === expectedHead;
}

/**
 * read the merge a checkpoint made and left unpushed: the local head merges the open request's head with a base commit
 * the observed base contains, and the remote does not carry it yet
 *
 * @returns the merge's facts, or null for any other local head
 */
export async function readUnpublishedCheckpointMerge(input: UnpublishedReadInput):
Promise<Omit<CheckpointMergeFacts, "merge"> | null> {
  const { exec, cwd, headOid } = input;
  const branch = await readBranch(exec, cwd);
  // a head the remote-tracking ref already names was pushed, so only a head it lacks is asked of the host
  if (branch !== input.expectedBranch || await readTrackedHead(exec, cwd, branch) === headOid) return null;
  const parents = await resolveBaseMergeParents(exec, cwd, headOid);
  const [expectedHead, expectedBase] = parents;
  if (parents.length !== 2 || expectedHead === undefined || expectedBase === undefined) return null;
  const port: BaseMergePort = createBaseMergePort({ cwd, exec, baseBranch: input.baseBranch });
  if (!await port.isAncestor(expectedBase, input.baseOid) || await port.isAncestor(expectedBase, expectedHead)) return null;
  if (!lagsOnlyTheMerge(await input.resolveRequest(branch, headOid), expectedHead)) return null;
  return { expectedBase, expectedHead, mergedHead: headOid,
    dependencyChange: await readBaseMergeDependencyChange(port, expectedHead, headOid) };
}
