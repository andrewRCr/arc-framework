/** what the conditions on a merge given ahead take from the merge command, and the reads they make of their own */

import { readInFlightOverlap, type InFlightOverlapOptions } from "../../lib/errand/store-overlap.js";
import type { RawGitExec } from "../../lib/git/exec.js";
import { readChangeRange } from "../../lib/merge-given-ahead/change-range.js";
import { readGivenAheadSettings } from "../../lib/merge-given-ahead/settings.js";
import { readHostReview } from "../review-gate/host-review.js";
import type { HostedProcessRunner } from "../review-gate/hosted/gh-process.js";
import { readGhRequiredStatusPolicy } from "../review-gate/hosts/github/checks-await.js";
import { createGhHostReviewPort } from "../review-gate/hosts/github/host-review.js";
import type { ApprovedErrandMerge } from "./errand-merge.js";
import type { GivenAheadInput, GivenAheadPorts, ShownMerge } from "./given-ahead-conditions.js";

const HOST_READ_TIMEOUT_MS = 60_000;

/**
 * hand the conditions what the merge command read on its way to the lock
 *
 * @param read - the merge as the command would send it
 * @param shown - what the person was shown
 * @param reviewConfigured - whether the project names any review source, which the merge command does not read
 * @returns the conditions' input
 */
export function composeGivenAheadInput({ merge: { method, policyFingerprint, final }, closure, checks }: ApprovedErrandMerge, shown: ShownMerge,
  reviewConfigured: boolean): GivenAheadInput {
  return { shown, plan: final, method: { state: "validated", method, policyFingerprint }, reviewConfigured, closure, checks };
}

/** bind the conditions' own reads to one checkout, whose root is `cwd`, and to its host */
export function createGivenAheadPorts({ rawExec, runner, ...checkout }: Pick<InFlightOverlapOptions, "cwd" | "exec" | "identity" | "live" | "projectId" | "store">
  & { readonly rawExec: RawGitExec; readonly runner: HostedProcessRunner }): GivenAheadPorts {
  const { cwd } = checkout;
  return {
    readSettings: baseOid => readGivenAheadSettings(cwd, baseOid),
    readChange: (baseSha, headSha) => readChangeRange({ exec: rawExec, checkoutRoot: cwd, baseSha, headSha }),
    readRequiredChecks: async (repository, baseRef) =>
      (await readGhRequiredStatusPolicy(runner, repository, baseRef, AbortSignal.timeout(HOST_READ_TIMEOUT_MS))).contexts,
    readHostReview: (repository, pullRequest) =>
      readHostReview(createGhHostReviewPort(runner), repository, pullRequest, AbortSignal.timeout(HOST_READ_TIMEOUT_MS)),
    readOverlap: (baseBranch, targetPaths) => readInFlightOverlap({ ...checkout, baseBranch, targetPaths, fetch: true }),
  };
}
