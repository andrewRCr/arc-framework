/** which listed review sources can run, and whether they leave a pass to the pull request alone */
import { describe, expect, it } from "vitest";
import { runnableReviewSources, runsOnlyOnPullRequest } from "../../../../../src/scripts/review-gate/policy/review-source-eligibility.js";

describe("the review sources that can run", () => {
  it.each([
    [["codex-pr", "delegated-agent", "coderabbit-pr"], undefined, ["codex-pr", "delegated-agent", "coderabbit-pr"], false],
    [["codex-pr", "delegated-agent", "coderabbit-pr"], true, ["codex-pr", "coderabbit-pr"], true],
    [["coderabbit-pr", "codex-pr"], undefined, ["coderabbit-pr", "codex-pr"], true],
    [["delegated-agent"], undefined, ["delegated-agent"], false],
    // with nothing left to run, no pull request can take the pass either
    [["delegated-agent"], true, [], false],
    [[], undefined, [], false],
  ] as const)("keeps policy order over %j with the local reader unavailable: %s", (sources, unavailable, runnable, pullRequestOnly) => {
    const left = runnableReviewSources(sources, unavailable);
    expect(left).toEqual(runnable);
    expect(runsOnlyOnPullRequest(left)).toBe(pullRequestOnly);
  });
});
