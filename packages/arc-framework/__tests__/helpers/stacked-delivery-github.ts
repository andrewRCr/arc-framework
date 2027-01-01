/** GitHub request fixtures for the stacked delivery entry points */
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";

export const repository = "owner/repo";
export const testMerge = "c".repeat(40);
export const mergeCommit = "d".repeat(40);
const repositoryPolicy = { allow_merge_commit: true, allow_rebase_merge: false, allow_squash_merge: true };

type Reply = readonly [args: string[], body: unknown];
type Check = "green" | "pending" | "failed";
const rows = {
  green: { state: "SUCCESS", bucket: "pass" },
  pending: { state: "IN_PROGRESS", bucket: "pending" },
  failed: { state: "FAILURE", bucket: "fail" },
} as const;

/** build one strict runner and retain the full argument list of each request */
export function recordGitHub(replies: readonly Reply[]) {
  const requests: string[][] = [];
  const runner: HostedProcessRunner = { run: async (args) => {
    const reply = replies[requests.length];
    requests.push([...args]);
    if (reply === undefined || JSON.stringify(reply[0]) !== JSON.stringify(args)) {
      throw new Error(`Unexpected gh request: ${JSON.stringify(args)}`);
    }
    return { stdout: JSON.stringify(reply[1]), stderr: "" };
  } };
  return { runner, requests };
}

/** GitHub responses for two published members with one external required check */
export function stackGitHub(input: { heads: string[]; branches: string[]; base: string; landed?: boolean; check?: Check }) {
  const { base, landed = false, check = "green" } = input;
  const repo = { full_name: repository };
  const pulls = input.heads.map((sha, index) => {
    const merged = landed && index === 0;
    return {
      number: 41 + index, state: merged ? "closed" : "open", merged, draft: false,
      mergeable: merged ? null : true, merge_commit_sha: merged ? sha : testMerge,
      head: { ref: input.branches[index]!, sha, repo },
      base: { ref: index === 0 || landed ? "main" : input.branches[0]!, sha: index === 0 || landed ? base : input.heads[0]!, repo },
      html_url: `https://github.com/${repository}/pull/${41 + index}`,
    };
  });
  const pullReply = (index: number): Reply => [["api", `repos/${repository}/pulls/${41 + index}`], pulls[index]];
  const list = (index: number): Reply => {
    const pull = pulls[index]!;
    return [["pr", "list", "--repo", repository, "--state", "all", "--head", pull.head.ref, "--limit", "100",
      "--json", "number,url,state,baseRefName,headRefName,headRefOid"],
    [{ number: pull.number, url: pull.html_url, state: pull.merged ? "MERGED" : "OPEN",
      baseRefName: pull.base.ref, headRefName: pull.head.ref, headRefOid: pull.head.sha }]];
  };
  const required = (index: number): Reply => [["pr", "checks", String(41 + index), "--repo", repository, "--required",
    "--json", "name,state,bucket,link"], [{ name: "build", ...rows[check], link: "https://ci.example/build" }]];
  const review = (index: number): Reply => [["api", "graphql", "--raw-field",
    "query=query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){"
      + "reviewDecision latestOpinionatedReviews(first:100,writersOnly:true){nodes{fullDatabaseId state submittedAt author{login} commit{oid}}}}}}",
    "-F", "owner=owner", "-F", "name=repo", "-F", `number=${41 + index}`],
  { data: { repository: { pullRequest: { reviewDecision: null, latestOpinionatedReviews: { nodes: [] } } } } }];
  const branchPolicy = (ref: string): Reply[] => [
    [["api", `repos/${repository}/branches/${encodeURIComponent(ref)}`], {
      name: ref, protected: true, protection: { required_status_checks: { contexts: ["build"], enforcement_level: "everyone" } },
    }],
    [["api", "--paginate", "--slurp", `repos/${repository}/rules/branches/${encodeURIComponent(ref)}?per_page=100`], [[]]],
  ];
  const policy: Reply = [["api", `repos/${repository}`], repositoryPolicy];
  const repoView: Reply = [["repo", "view", "--json", "nameWithOwner"], { nameWithOwner: repository }];
  const testCommit: Reply = [["api", `repos/${repository}/commits/${testMerge}`],
    { sha: testMerge, parents: [{ sha: base }, { sha: input.heads[1] }] }];
  const merge: Reply = [["api", `repos/${repository}/pulls/42/merge`, "--method", "PUT", "--raw-field", `sha=${input.heads[1]}`,
    "--raw-field", "merge_method=squash"], { sha: mergeCommit, merged: true, message: "Pull Request successfully merged" }];
  const confirmed: Reply = [pullReply(1)[0], { ...pulls[1], state: "closed", merged: true, merge_commit_sha: mergeCommit }];
  const lockRepo: Reply = [["repo", "view", "--json", "nameWithOwner,defaultBranchRef"],
    { nameWithOwner: repository, defaultBranchRef: { name: "main" } }];
  const baseRef: Reply = [["api", `repos/${repository}/git/ref/heads/main`],
    { ref: "refs/heads/main", object: { type: "commit", sha: base } }];
  const baseCommit = (tree: string): Reply => [["api", `repos/${repository}/git/commits/${base}`],
    { sha: base, tree: { sha: tree } }];
  return { lockRepo, baseRef, baseCommit, pull: pullReply, list, required, review, branchPolicy, policy, repoView, testCommit, merge, confirmed };
}
