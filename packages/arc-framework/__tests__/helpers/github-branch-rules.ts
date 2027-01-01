/** GitHub's GraphQL response when the branch has no classic protection or queue */
export const githubBranchWithoutClassicRules = {
  data: { repository: {
    mergeQueue: null,
    ref: { branchProtectionRule: null, refUpdateRule: null },
  } },
};

/** what GitHub holds a pull request's merge for, in the words a test uses; a merge nothing holds is allowed */
export interface MergeHold {
  /** the pull request fields that differ from a clean merge's */
  pull?: { mergeable?: boolean | null; mergeable_state?: "blocked" | "behind" | "dirty" | "unknown"; draft?: boolean };
  /** whether the branch's rules still want an approving review */
  reviewRequired?: boolean;
  /** the open review threads, which the branch's rules want resolved unless a test says otherwise */
  threads?: { urls: string[]; mustBeResolved?: boolean };
}

/** GitHub's own answers for a hold: the pull request's fields, the branch's rulesets, the review and its threads */
export function heldMerge({ pull = {}, reviewRequired = false, threads }: MergeHold) {
  const mustResolve = threads !== undefined && threads.mustBeResolved !== false;
  const pullRequest = (value: object) => ({ data: { repository: { pullRequest: value } } });
  return {
    pull,
    rulesets: [reviewRequired || mustResolve ? [{ type: "pull_request", parameters: {
      required_approving_review_count: reviewRequired ? 1 : 0, required_review_thread_resolution: mustResolve } }] : []],
    review: pullRequest({ reviewDecision: reviewRequired ? "REVIEW_REQUIRED" : null, latestOpinionatedReviews: { nodes: [] } }),
    threads: pullRequest({ reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null },
      nodes: (threads?.urls ?? []).map((url, index) => ({ id: `thread-${String(index)}`, isResolved: false,
        comments: { nodes: [{ url }], pageInfo: { hasNextPage: false, endCursor: null } } })) } }),
  };
}
