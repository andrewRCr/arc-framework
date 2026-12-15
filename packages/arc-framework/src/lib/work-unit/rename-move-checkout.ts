/** Whether a checkout still holds the line of work a deferred rename move recorded. */

import type { GitExec } from "../git/exec.js";
import { isGitProcessError } from "../git/process-error.js";
import type { WorktreeRenameMovePending } from "../git/worktree-marker.js";
import type { RegisteredWorktree } from "../git/worktree-roster.js";
import { quoteShellArgument } from "../release/commit-message-retry.js";

/** How a checkout compares with the branch or commit its pending rename move recorded. */
export type RenameMoveCheckoutState =
  | { readonly kind: "holds" }
  | { readonly kind: "branch-changed"; readonly observed: string | null }
  | { readonly kind: "head-diverged"; readonly observed: string }
  | { readonly kind: "unavailable"; readonly observed: string; readonly message: string };

type CheckoutFacts = Pick<RegisteredWorktree, "head" | "branch" | "detached">;

const LOCAL_BRANCH_PREFIX = "refs/heads/";

/**
 * Compare a checkout with its recorded move. A move recorded on a branch holds while the checkout is on that branch,
 * wherever its HEAD has gone since; a detached one holds while HEAD is the recorded commit or a descendant of it.
 *
 * @param pending - The move the checkout's marker records
 * @param checkout - The checkout's registered branch, detachment and HEAD
 * @param descends - Whether a detached checkout's HEAD descends from the recorded commit, when that was read
 * @returns `holds` or the mismatch observed
 */
export function classifyRenameMoveCheckout(pending: WorktreeRenameMovePending, checkout: CheckoutFacts,
  descends = false): RenameMoveCheckoutState {
  if (pending.branch !== null) {
    return !checkout.detached && checkout.branch === pending.branch
      ? { kind: "holds" }
      : { kind: "branch-changed", observed: checkout.detached ? null : checkout.branch };
  }
  return checkout.head === pending.head || descends ? { kind: "holds" } : { kind: "head-diverged", observed: checkout.head };
}

/**
 * Compare a checkout with its recorded move as {@link classifyRenameMoveCheckout} does, reading a detached checkout's
 * ancestry from Git when its HEAD has moved.
 *
 * @param exec - Git executor for the repository
 * @param pending - The move the checkout's marker records
 * @param checkout - The checkout's registered branch, detachment and HEAD
 * @returns `holds`, the mismatch observed, or `unavailable` when the ancestry could not be read
 */
export async function readRenameMoveCheckoutState(exec: GitExec, pending: WorktreeRenameMovePending,
  checkout: CheckoutFacts): Promise<RenameMoveCheckoutState> {
  if (pending.branch !== null || checkout.head === pending.head) return classifyRenameMoveCheckout(pending, checkout);
  try {
    // the original commit graph, so neither a replacement ref nor a grafts file can stand in for the recorded work
    await exec("git", ["--no-replace-objects", "merge-base", "--is-ancestor", pending.head, checkout.head],
      { objectAccess: "local-only", commitParents: "recorded" });
    return classifyRenameMoveCheckout(pending, checkout, true);
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) {
      return { kind: "head-diverged", observed: checkout.head };
    }
    return { kind: "unavailable", observed: checkout.head, message: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Say why a checkout no longer holds its recorded move and how to bring it back.
 *
 * @param pending - The move the checkout's marker records
 * @param state - A mismatch from {@link readRenameMoveCheckoutState}
 * @param path - The checkout the mismatch was observed in
 * @returns One lowercase clause naming the observed state, the recorded one and the repair
 */
export function describeRenameMoveCheckout(pending: WorktreeRenameMovePending,
  state: Exclude<RenameMoveCheckoutState, { kind: "holds" }>, path: string): string {
  const checkout = `the checkout at ${quoteShellArgument(path)}`;
  if (state.kind === "branch-changed") {
    const branch = quoteShellArgument(pending.branch ?? "");
    const observed = state.observed === null ? "a detached HEAD" : `branch ${quoteShellArgument(state.observed)}`;
    return `${checkout} holds ${observed}, not the recorded branch ${branch}; switch it back with git switch ${branch} `
      + "to settle the move";
  }
  if (state.kind === "head-diverged") {
    return `${checkout} is at ${state.observed}, which does not contain the recorded commit ${pending.head}; check that `
      + `commit out again with git switch --detach ${pending.head} to settle the move`;
  }
  return `could not check whether ${checkout}, at ${state.observed}, contains the recorded commit ${pending.head} `
    + `(${state.message}); make that commit readable again, for example by fetching it, or check it out with `
    + `git switch --detach ${pending.head}, then retry to settle the move`;
}

/**
 * Read the branch a checkout holds by its full ref, so a tag of the same name cannot qualify it.
 *
 * @param exec - Git executor
 * @param path - The checkout to read
 * @returns The local branch name, or `null` when HEAD is detached
 */
export async function readCheckoutBranch(exec: GitExec, path: string): Promise<string | null> {
  let ref: string;
  try {
    // a branch name may end in characters a trim would drop, so only Git's line ending comes off
    const read = await exec("git", ["symbolic-ref", "--quiet", "HEAD"], { cwd: path, preserveOutput: true });
    ref = read.stdout.replace(/\n$/u, "");
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return null;
    throw error;
  }
  if (!ref.startsWith(LOCAL_BRANCH_PREFIX)) throw new Error(`HEAD in ${path} names ${ref}, which is not a local branch.`);
  return ref.slice(LOCAL_BRANCH_PREFIX.length);
}
