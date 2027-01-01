/** GitHub double for a wait on one pull request, whose answers a test changes between the commands it runs */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { githubBranchWithoutClassicRules } from "./github-branch-rules.js";
import { publishedTarget, pullRequestRun } from "./github-published-checks.js";

/** what GitHub answers about the pull request, in the words a test uses for it */
export interface MergeWaitScene {
  /** GitHub's own verdict on the merge, or no answer to a pull request read */
  verdict: "allowed" | "held" | "unreadable";
  /** the state of the pull request's one CI run, whose job is the check `test` */
  run: "running" | "passed" | "failed";
  /** whether the branch's rules require that check */
  required: boolean;
  /** whether the branch's rules still want an approving review */
  reviewRequired: boolean;
  draft?: boolean;
}

const RUN = { running: "in_progress", passed: "completed", failed: "completed" } as const;
const ROW = {
  running: { state: "IN_PROGRESS", bucket: "pending" },
  passed: { state: "SUCCESS", bucket: "pass" },
  failed: { state: "FAILURE", bucket: "fail" },
} as const;

/** GitHub's answers for one scene, by what each request asks */
function answers({ verdict, run, required, reviewRequired, draft = false }: MergeWaitScene): Record<string, unknown> {
  const { repository, pullRequest, headSha } = publishedTarget;
  const [runId, jobId] = [151, 1151];
  const conclusion = { running: null, passed: "success", failed: "failure" }[run];
  const row = { name: "test", ...ROW[run], link: `https://github.com/${repository}/actions/runs/${String(runId)}/job/${String(jobId)}` };
  return {
    repository: { nameWithOwner: repository },
    pull: verdict === "unreadable" ? null : {
      number: pullRequest, state: "open", draft, rebaseable: true, mergeable_state: { allowed: "clean", held: "blocked" }[verdict],
      head: { sha: headSha, ref: "feat/example" }, base: { ref: "main" },
    },
    requiredRows: required ? [row] : [],
    rows: [row],
    runs: [{ workflow_runs: [pullRequestRun({ id: runId, status: RUN[run], conclusion })] }],
    branch: { name: "main", protected: false },
    rulesets: [[
      ...(required ? [{ type: "required_status_checks", parameters: {
        strict_required_status_checks_policy: false, required_status_checks: [{ context: "test" }] } }] : []),
      ...(reviewRequired ? [{ type: "pull_request", parameters: { required_approving_review_count: 1 } }] : []),
    ]],
    review: { data: { repository: { pullRequest: {
      reviewDecision: reviewRequired ? "REVIEW_REQUIRED" : null, latestOpinionatedReviews: { nodes: [] },
    } } } },
    classicRules: githubBranchWithoutClassicRules,
    job: { id: jobId, run_id: runId, head_sha: headSha, name: "test", status: "completed", conclusion },
    log: "the test failed\n",
  };
}

/** install the double as `gh`, with a record of each request it is sent */
export async function installMergeWaitHost(directory: string, first: MergeWaitScene) {
  await mkdir(directory, { recursive: true });
  const [scene, requests] = [join(directory, "scene.json"), join(directory, "requests.jsonl")];
  const show = (next: MergeWaitScene) => writeFile(scene, JSON.stringify(answers(next)));
  await show(first);
  await writeFile(requests, "");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(requests)}, JSON.stringify(args) + "\\n");
const answer = JSON.parse(fs.readFileSync(${JSON.stringify(scene)}, "utf8"));
const refuse = message => { console.error(message); process.exitCode = 1; };
const print = value => value === null ? refuse("gh: Forbidden (HTTP 403)") : console.log(JSON.stringify(value));
const endpoint = args.at(-1);
if (args[0] === "repo") print(answer.repository);
else if (args[0] === "pr" && args.includes("--required") && answer.requiredRows.length === 0) refuse("no required checks reported on the branch");
else if (args[0] === "pr") print(args.includes("--required") ? answer.requiredRows : answer.rows);
else if (args[1] === "graphql") print(args.some(arg => arg.includes("reviewDecision")) ? answer.review : answer.classicRules);
else if (endpoint.endsWith("/pulls/${String(publishedTarget.pullRequest)}")) print(answer.pull);
else if (endpoint.endsWith("/branches/main")) print(answer.branch);
else if (endpoint.includes("/rules/branches/main")) print(answer.rulesets);
else if (endpoint.includes("/actions/runs?")) print(answer.runs);
else if (endpoint.endsWith("/logs")) process.stdout.write(answer.log);
else if (endpoint.includes("/actions/jobs/")) print(answer.job);
else refuse("Unexpected GitHub request: " + args.join(" "));
`;
  await writeFile(join(directory, "gh"), script, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(directory, "gh.cjs"), script);
    await writeFile(join(directory, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  return {
    env: { PATH: `${directory}${delimiter}${process.env.PATH ?? ""}` },
    show,
    requests: async () => (await readFile(requests, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as string[]),
  };
}
