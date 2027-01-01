import { describe, expect, it } from "vitest";

import type { HostedProcessRunner } from "../../../../../../src/scripts/review-gate/hosted/gh-process.js";
import { observeRequiredChecks } from "../../../../../../src/scripts/review-gate/checks-await.js";
import { readHostMerge } from "../../../../../../src/scripts/review-gate/host-merge-reading.js";
import { createGhHostHoldPorts } from "../../../../../../src/scripts/review-gate/hosts/github/host-hold-ports.js";
import { publishedCheckHost, publishedTarget, pullRequestRun } from "../../../../../helpers/github-published-checks.js";

const target = { ...publishedTarget, baseRef: "main" };
const threadUrl = "https://github.com/owner/repo/pull/42#discussion_r123";
const pageInfo = { hasNextPage: false, endCursor: null };
const threadsRule = { type: "pull_request", parameters: { required_review_thread_resolution: true } };

/** the answer to each GraphQL query the ports make, told apart by a field only that one asks for */
function graphAnswer(query: string): unknown {
  if (query.includes("reviewDecision")) {
    return { pullRequest: { reviewDecision: "REVIEW_REQUIRED", latestOpinionatedReviews: { nodes: [] } } };
  }
  if (query.includes("branchProtectionRule")) {
    return { mergeQueue: null, ref: { branchProtectionRule: null, refUpdateRule: null } };
  }
  if (query.includes("reviewThreads")) {
    const thread = { id: "PRRT_1", isResolved: false, comments: { nodes: [{ url: threadUrl }], pageInfo } };
    return { pullRequest: { reviewThreads: { nodes: [thread], pageInfo } } };
  }
  throw new Error("Unexpected GitHub query.");
}

/** a pull request whose own run is still going, with the branch's rules and the host's verdict on it */
function github(mergeableState: string, rulesets: unknown[]): HostedProcessRunner {
  const checks = publishedCheckHost({ runs: () => [pullRequestRun({ status: "in_progress", conclusion: null })] });
  return {
    async run(args, options) {
      const endpoint = args.at(-1) ?? "";
      const answer = (value: unknown) => ({ stdout: JSON.stringify(value), stderr: "" });
      if (args[1] === "graphql") {
        return answer({ data: { repository: graphAnswer(args.find((arg) => arg.startsWith("query=")) ?? "") } });
      }
      if (endpoint.endsWith("/pulls/42")) {
        return answer({
          number: target.pullRequest, head: { sha: target.headSha, ref: "chore/example" }, base: { ref: target.baseRef },
          mergeable_state: mergeableState, draft: false, rebaseable: true,
        });
      }
      if (endpoint.endsWith("/branches/main")) return answer({ name: target.baseRef, protected: false });
      if (endpoint.includes("/rules/branches/")) return answer([rulesets]);
      return checks.run(args, options);
    },
  };
}

function read(runner: HostedProcessRunner) {
  const ports = createGhHostHoldPorts(runner, target.headSha);
  return readHostMerge(
    { target, mergeLock: "none", method: "merge", headContainsBase: true, lockLifted: false }, ports, new AbortController().signal,
  );
}

describe("GitHub ports for reading a merge", () => {
  it("explains a held merge from the host's review, the branch's rules and its open threads", async () => {
    await expect(read(github("blocked", [threadsRule]))).resolves.toMatchObject({
      outcome: "stop", reason: "host-rules-unmet", verdict: "held",
      findings: [
        { kind: "review-required" },
        { kind: "threads-open", urls: [threadUrl], count: 1 },
      ],
      unread: [],
    });
  });

  it("reads the published head's own runs where the branch requires no check", async () => {
    const { checks } = createGhHostHoldPorts(github("clean", []), target.headSha);
    await expect(observeRequiredChecks(publishedTarget, { port: checks, signal: new AbortController().signal }))
      .resolves.toMatchObject({ state: "pending", checks: [{ name: "CI", witness: { runId: 151, attempt: 1 } }] });
  });

  it("proceeds on GitHub's own verdict", async () => {
    await expect(read(github("clean", []))).resolves.toEqual({ outcome: "proceed", verdict: "allowed" });
  });

  it("pauses until its time is up or the signal aborts", async () => {
    const { wait } = createGhHostHoldPorts(github("blocked", []), target.headSha);
    const stopped = new AbortController();
    const pause = wait(60_000, stopped.signal);
    stopped.abort();
    await expect(pause).rejects.toThrow(/abort/iu);
    await expect(wait(1, new AbortController().signal)).resolves.toBeUndefined();
  });
});
