/** derive and compare the starting point covered by an accepted stop */

import type { GitExec } from "./exec.js";
import { readMergeTreeComposition } from "./merge-tree.js";
import { readMergeTreeWriteTreeCapability } from "./merge-tree-capability.js";
import { createExecaGitExec, createExecaRawGitExec } from "./process-executor.js";
import { resolveReviewMergeBase } from "./review-merge-base.js";
import {
  compareReviewToHead,
  type ReviewComparisonOptions,
  type ReviewComparisonVerdict,
  type ReviewStartingPoint,
} from "./review-comparison.js";

/** the observed tip and head at the ask */
export type AcceptedStopOfferOptions = Pick<
  ReviewComparisonOptions, "cwd" | "baseTipSha" | "exec" | "rawExec"
> & { readonly headSha: string };

type ComparisonUnavailable = Extract<ReviewComparisonVerdict, { kind: "could-not-run" }>;
type ComparisonBlocked = Extract<ReviewComparisonVerdict, { kind: "could-not-run" | "reconcile-first" }>;
type ReadVerdict = Extract<ReviewComparisonVerdict, { kind: "difference" | "conflicted-reapplication" }>;

/** whether an ask can offer a stop and the pair that offer would cover */
export type AcceptedStopOffer =
  | { readonly kind: "offered"; readonly startingPoint: ReviewStartingPoint }
  | {
      readonly kind: "reconcile-first";
      readonly reason: "ambiguous-merge-base" | "base-unrelated" | "conflict";
      readonly detail: string;
      readonly remedy: string;
    }
  | ComparisonUnavailable;

/** the comparison facts and whether an earlier concluded code read stands */
export interface AcceptedStopComparisonOptions extends ReviewComparisonOptions {
  readonly hasConcludedRead: boolean;
}

/** whether the accepted risk holds, review is owed, or comparison is blocked */
export type AcceptedStopAssessment =
  | { readonly kind: "holds" }
  | { readonly kind: "ended"; readonly next: "difference" | "complete-pass"; readonly comparison: ReadVerdict }
  | {
      readonly kind: "ended";
      readonly next: "new-starting-point";
      readonly detail: string;
      readonly remedy: string;
    }
  | { readonly kind: "blocked"; readonly comparison: ComparisonBlocked };

/** derive the pair the stop's ask would cover if accepted */
export async function deriveAcceptedStopStartingPoint(options: AcceptedStopOfferOptions): Promise<AcceptedStopOffer> {
  const git = options.exec ?? createExecaGitExec();
  const exec: GitExec = (cmd, args, controls) => git(cmd, args, { ...controls, cwd: options.cwd });
  const base = await resolveReviewMergeBase(exec, options.baseTipSha, options.headSha);
  if (base.status === "ambiguous") {
    return {
      kind: "reconcile-first",
      reason: "ambiguous-merge-base",
      detail: base.detail,
      remedy: `Run git merge ${options.baseTipSha}, resolve any conflicts, then retry.`,
    };
  }
  if (base.status === "unrelated") {
    return {
      kind: "reconcile-first",
      reason: "base-unrelated",
      detail: base.detail,
      remedy: `Confirm the branch's base, then give the histories a common ancestor with git merge --allow-unrelated-histories ${options.baseTipSha} and retry.`,
    };
  }
  if (base.status === "incomplete-history") {
    return repairOffer(base.status, base.detail, "Fetch the complete history with git fetch --unshallow, then retry.");
  }
  if (base.status === "unverified-endpoints") {
    return repairOffer(base.status, base.detail, "Fetch the missing commits or observe the tip and head again, then retry.");
  }
  if (base.status !== "resolved") return retryOffer(base.detail);
  return composeOffer(options, exec, base.mergeBase);
}

async function composeOffer(
  options: AcceptedStopOfferOptions,
  exec: GitExec,
  diffBaseSha: string,
): Promise<AcceptedStopOffer> {
  const { baseTipSha, headSha, cwd } = options;
  const capability = await readMergeTreeWriteTreeCapability(exec, baseTipSha);
  if (capability === "unsupported") {
    return repairOffer(
      "merge-tree-write-tree-unsupported",
      "Git merge-tree write-tree capability is unavailable.",
      "Upgrade Git to support merge-tree --write-tree and --merge-base, then retry.",
    );
  }
  if (capability === "unavailable") return retryOffer("Git could not verify its merge-tree write-tree capability.");
  const rawGit = options.rawExec ?? createExecaRawGitExec(cwd);
  const merged = await readMergeTreeComposition({
    exec: (args, controls) => rawGit(args, { ...controls, cwd }),
    left: baseTipSha, right: headSha, writeTreeCapability: "supported",
  });
  if (merged.state === "unavailable") return retryOffer(merged.detail);
  if (merged.state === "conflict") {
    return {
      kind: "reconcile-first",
      reason: "conflict",
      detail: "The accepted head conflicts with the observed base tip.",
      remedy: `Run git merge ${baseTipSha}, resolve the conflicts, then retry.`,
    };
  }
  return { kind: "offered", startingPoint: { diffBaseSha, headSha } };
}

function repairOffer(
  reason: ComparisonUnavailable["reason"],
  detail: string,
  remedy: string,
): ComparisonUnavailable {
  return { kind: "could-not-run", reason, detail, recovery: { kind: "repair", remedy } };
}

function retryOffer(detail: string): ComparisonUnavailable {
  return { kind: "could-not-run", reason: "git-failure", detail,
    recovery: { kind: "retry", remedy: "Retry the stop offer." } };
}

/** advance the accepted head to the verified fixes' head using the original ask's diff base */
export function applyAcceptedStopFix(startingPoint: ReviewStartingPoint, fixedHeadSha: string): ReviewStartingPoint {
  return { diffBaseSha: startingPoint.diffBaseSha, headSha: fixedHeadSha };
}

/** compare the stop against the current head and observed tip */
export async function compareAcceptedStopToHead(options: AcceptedStopComparisonOptions): Promise<AcceptedStopAssessment> {
  const comparison = await compareReviewToHead(options);
  if (comparison.kind === "could-not-run" && comparison.recovery.kind === "new-starting-point") {
    return {
      kind: "ended", next: "new-starting-point", detail: comparison.detail, remedy: comparison.recovery.remedy,
    };
  }
  switch (comparison.kind) {
    case "carries":
      return { kind: "holds" };
    case "difference":
    case "conflicted-reapplication":
      return { kind: "ended", next: options.hasConcludedRead ? "difference" : "complete-pass", comparison };
    case "could-not-run":
    case "reconcile-first":
      return { kind: "blocked", comparison };
  }
}
