/** resolve a review merge base from two observed commits and complete local history */

import { resolveSoleMergeBase, type SoleMergeBaseResult } from "./base-overlap.js";
import type { GitExec } from "./exec.js";
import { readHistoryCompleteness } from "./history-completeness.js";
import { readObjectAvailability } from "./object-availability.js";
import { isGitObjectId } from "./object-id.js";

/** the graph result or the prerequisite preventing it */
export type ReviewMergeBaseResult =
  | SoleMergeBaseResult
  | { readonly status: "incomplete-history" | "unverified-endpoints"; readonly detail: string };

/** verify the observations before resolving their sole merge base */
export async function resolveReviewMergeBase(
  exec: GitExec,
  baseTipSha: string,
  headSha: string,
): Promise<ReviewMergeBaseResult> {
  const history = await readHistoryCompleteness({ exec });
  if (history.kind === "shallow") {
    return { status: "incomplete-history", detail: "The local repository is shallow." };
  }
  if (history.kind === "unavailable") {
    return { status: "unavailable", detail: "Git could not establish whether the local history is complete." };
  }
  const unverified = {
    status: "unverified-endpoints", detail: "The observed base tip and head must be exact local commit IDs.",
  } as const;
  if (!isGitObjectId(baseTipSha) || !isGitObjectId(headSha)) return unverified;
  const availability = await readObjectAvailability({
    execInput: async (args, input, controls) => (await exec("git", args, { ...controls, input })).stdout,
    oids: [baseTipSha, headSha],
  });
  if (availability.kind === "unavailable") {
    return { status: "unavailable", detail: "Git could not verify the observed commits." };
  }
  if (!availability.commits[baseTipSha] || !availability.commits[headSha]) return unverified;
  return resolveSoleMergeBase({
    exec: (cmd, args, controls) => exec(cmd, args, { ...controls, objectAccess: "local-only" }),
    leftRevision: baseTipSha,
    rightRevision: headSha,
  });
}
