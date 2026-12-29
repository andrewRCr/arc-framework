/** GitHub REST and check-rollup responses for an ordinary published head. */
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";

export const publishedTarget = { repository: "owner/repo", pullRequest: 42, headSha: "c".repeat(40) };
export const publishedRepository = { id: 49, full_name: publishedTarget.repository };

export function pullRequestRun(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 151, workflow_id: 73, name: "CI", run_number: 8, run_attempt: 1,
    event: "pull_request", status: "completed", conclusion: "success",
    head_sha: publishedTarget.headSha, repository: publishedRepository,
    pull_requests: [{ number: publishedTarget.pullRequest,
      head: { sha: publishedTarget.headSha }, base: { repo: { id: publishedRepository.id } } }],
    ...overrides,
  };
}

export function publishedCheckHost(options: {
  rows?: () => unknown[];
  runs?: () => unknown[];
  head?: () => string;
  base?: () => string;
  contexts?: string[];
  attemptJobs?: number[];
}): HostedProcessRunner {
  return { run: async args => {
    const endpoint = args.at(-1) ?? "";
    let value: unknown;
    if (args[0] === "repo") value = { nameWithOwner: publishedTarget.repository };
    else if (args[0] === "pr" && args[1] === "checks") value = options.rows?.() ?? [];
    else if (endpoint.endsWith("/pulls/42")) value = {
      head: { sha: options.head?.() ?? publishedTarget.headSha, ref: "chore/example" },
      base: { ref: "main", sha: options.base?.(), repo: publishedRepository },
    };
    else if (endpoint.includes("/rules/branches/")) value = [[]];
    else if (endpoint.endsWith("/branches/main")) value = {
      protection: { required_status_checks: { contexts: options.contexts ?? [] } },
    };
    else if (endpoint.includes("/actions/runs?")) value = [{ workflow_runs: options.runs?.() ?? [] }];
    else if (endpoint.includes("/attempts/2/jobs?")) value = [{ jobs: (options.attemptJobs ?? []).map(id => ({ id })) }];
    else throw new Error(`Unexpected GitHub request: ${args.join(" ")}`);
    return { stdout: JSON.stringify(value), stderr: "" };
  } };
}
