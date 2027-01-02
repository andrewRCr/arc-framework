/** read which other work in flight changes a path that a change touches, from what this clone holds and with no fetch */
import { LocalTargetDerivationError, readLocalReviewBaseTip, resolveObservedReviewDiffBase } from "../../scripts/review-gate/hosts/local/repository-target.js";
import { readTreeChange } from "../checks/tree.js";
import { readInFlightOverlap } from "../errand/store-overlap.js";
import type { GitExec } from "../git/exec.js";
import type { Slug } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import type { WorkOverlap } from "../store/kinds/autonomy-log/index.js";
import { identifyWork } from "./identify-work.js";
import { readUncommitted } from "./span.js";

/** whose change it is, and where it is read */
export interface RunOverlapInput {
  readonly store: Store;
  /** Git bound to no one checkout, since the checkouts of other work are read too */
  readonly exec: GitExec;
  readonly checkoutRoot: string;
  readonly identity: Slug;
  /** the base branch the project has set */
  readonly baseBranch: string;
  /** the commit the change stands at */
  readonly head: string;
}

/** what the read found, and what it could not show */
export interface RunOverlap {
  readonly overlaps: readonly WorkOverlap[];
  /** each thing that could not be read, as a sentence. only where this is empty do the overlaps stand for all there are */
  readonly unsettled: readonly string[];
}

/**
 * read every other work item in flight that changes a path of this change, its uncommitted work included on both sides.
 * the read grows with the work in flight in this clone and with nothing that has finished
 * @returns what was found. a part that can't be read is in the answer, and never counts as no overlap
 */
export async function readRunOverlap(input: RunOverlapInput): Promise<RunOverlap> {
  const { store, exec, checkoutRoot, identity, baseBranch } = input, { paths, unsettled } = await readChangePaths(input);
  if (paths.length === 0) return { overlaps: [], unsettled };
  const read = await readInFlightOverlap({ store, exec, cwd: checkoutRoot, identity, baseBranch: baseBranch.trim(), targetPaths: paths });
  if (read.state === "unavailable") return { overlaps: [], unsettled: [...unsettled, read.detail] };
  return { overlaps: read.state === "overlap" ? [...await identifyWork(store, read.overlaps)].sort(byName) : [],
    unsettled: [...unsettled, ...read.state === "clean" ? [] : read.missing.map(({ detail }) => detail)] };
}

/** the store lists work in no order that means anything, so the same overlaps would otherwise read differently from one call to the next */
function byName(one: WorkOverlap, other: WorkOverlap): number { return `${one.workItem} ${one.uid ?? ""}` < `${other.workItem} ${other.uid ?? ""}` ? -1 : 1; }

/** list every path the change touches as it stands now: what is committed since it left the base, and what is not committed yet */
async function readChangePaths({ exec, checkoutRoot, baseBranch, head }: RunOverlapInput): Promise<{ readonly paths: readonly string[]; readonly unsettled: readonly string[] }> {
  const here: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: checkoutRoot, objectAccess: "local-only" });
  const { changed, added } = await readUncommitted(here), base = { exec: here, cwd: checkoutRoot, baseRef: baseBranch.trim() };
  const list = (committed: readonly string[], ...unsettled: string[]) => ({ paths: [...new Set([...committed, ...changed, ...added])].sort(), unsettled });
  let from: string;
  try { from = await resolveObservedReviewDiffBase({ ...base, headSha: head, baseTipSha: await readLocalReviewBaseTip(base) }); }
  catch (error) {
    if (error instanceof LocalTargetDerivationError) return list([], `ARC can't tell which paths this change has committed. ${error.message}`);
    throw error;
  }
  const committed = await readTreeChange(here, checkoutRoot, from, head);
  return committed.status === "known" ? list(committed.paths.map(({ path }) => path)) : list([], `Git could not list the paths this change has committed since ${from}.`);
}
