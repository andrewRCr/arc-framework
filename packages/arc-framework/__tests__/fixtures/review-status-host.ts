/** GitHub responses for exact-head review status */
/** a GitHub host serving one exact pull request and its status endpoints */
export function fakeReviewStatusHost(input: { repository: string; pullRequest: number;
  headRef: string; headSha: string; baseSha: string; open: boolean }) {
  const { repository, pullRequest, headRef, headSha, baseSha, open } = input;
  const url = `https://github.com/${repository}/pull/${pullRequest}`;
  const repo = { full_name: repository };
  const candidate = { number: pullRequest, url, state: "OPEN", baseRefName: "main",
    headRefName: headRef, headRefOid: headSha };
  const pull = { number: pullRequest, state: "open", merged: false, draft: false,
    head: { ref: headRef, sha: headSha, repo }, base: { ref: "main", sha: baseSha, repo } };
  const routes: Record<string, unknown> = {
    "pr:list": open ? [candidate] : [],
    "pr:checks": [],
    "api:user": { id: 1 },
    [`api:repos/${repository}/pulls/${pullRequest}`]: pull,
    [`api:repos/${repository}/branches/main`]: { protected: false },
    [`api:repos/${repository}/rules/branches/main?per_page=100`]: [[]],
    [`api:repos/${repository}/commits/${headSha}/check-runs?filter=all&per_page=100`]: [{ check_runs: [] }],
    [`api:repos/${repository}/commits/${headSha}/statuses?per_page=100`]: [[]],
    "api:graphql": { data: { repository: { pullRequest: { reviewDecision: null,
      latestOpinionatedReviews: { nodes: [] },
      reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
    } } } },
  };
  return async (args: readonly string[]) => {
    const route = args[1] === "--paginate" ? `api:${args[3]}` : args.slice(0, 2).join(":");
    if (!(route in routes)) throw new Error(`Unexpected host invocation: ${args.join(" ")}`);
    return { stdout: JSON.stringify(routes[route]), stderr: "" };
  };
}
