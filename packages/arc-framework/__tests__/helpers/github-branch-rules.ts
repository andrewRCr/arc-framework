/** GitHub's GraphQL response when the branch has no classic protection or queue */
export const githubBranchWithoutClassicRules = {
  data: { repository: {
    mergeQueue: null,
    ref: { branchProtectionRule: null, refUpdateRule: null },
  } },
};
