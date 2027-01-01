/** the paths and the size of the change a merge would land, read over one exact range */

import { resolveSoleMergeBase } from "../git/base-overlap.js";
import { readChangedPaths } from "../git/changed-paths.js";
import type { GitExec, RawGitExec } from "../git/exec.js";
import { readChangeSize, type ChangeSize } from "./change-size.js";

/** the two commits a change is read between, and the checkout that holds them */
export interface ChangeRangeInput {
  /** byte-preserving Git boundary */
  readonly exec: RawGitExec;
  /** repository root, which every path is relative to */
  readonly checkoutRoot: string;
  /** exact ID of the commit the change would land on */
  readonly baseSha: string;
  /** exact ID of the change's head commit */
  readonly headSha: string;
}

/** what a change holds from its merge base to its head, or why no single range exists to read it over */
export type ChangeRangeResult =
  | { readonly kind: "read"; readonly paths: readonly string[]; readonly size: ChangeSize }
  | { readonly kind: "no-single-merge-base"; readonly reason: "ambiguous" | "unrelated" };

/**
 * read which paths a change touches and how many lines it changes, from its merge base to its head
 *
 * both answers come from the same two commits, and neither is judged here: a path that may not be merged, a size over a
 * limit or not known, and a range that does not exist are each the caller's to act on.
 * @param input - the two commits, and the checkout that holds them
 * @returns the change's paths and size, or why its history gives no single range
 * @throws when Git cannot say where the change starts or which paths it holds, or a path is not UTF-8
 */
export async function readChangeRange(input: ChangeRangeInput): Promise<ChangeRangeResult> {
  // a person's diff.relative cuts a diff to the folder it runs in, so every read runs at the root
  const exec: RawGitExec = (args, options) => input.exec(args, { ...options, cwd: input.checkoutRoot });
  const git = wholeTextGit(exec);
  const base = await resolveSoleMergeBase({ exec: git, leftRevision: input.headSha, rightRevision: input.baseSha });
  // a failed read says nothing about the history, so it never passes for one without a single merge base
  if (base.status === "unavailable") throw new Error(base.detail);
  if (base.status !== "resolved") return { kind: "no-single-merge-base", reason: base.status };
  const [paths, size] = await Promise.all([
    readChangedPaths(git, input.checkoutRoot, base.mergeBase, input.headSha),
    readChangeSize(exec, input.checkoutRoot, base.mergeBase, input.headSha),
  ]);
  return { kind: "read", paths, size };
}

/** give Git's output as text that is its exact bytes: nothing trimmed, no leading mark dropped, nothing replaced */
function wholeTextGit(exec: RawGitExec): GitExec {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  return async (_command, args) => ({ stdout: decoder.decode((await exec(args)).stdout) });
}
