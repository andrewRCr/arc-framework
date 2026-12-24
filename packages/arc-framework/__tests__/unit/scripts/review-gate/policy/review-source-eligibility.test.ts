/** which listed review sources can run, and which passes they leave to the pull request */
import { describe, expect, it } from "vitest";
import { runnableReviewSources, runsOnlyOnPullRequest, sourceAwaitingPullRequest } from "../../../../../src/scripts/review-gate/policy/review-source-eligibility.js";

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

  it.each([
    [["codex-pr", "delegated-agent"], {}, "codex-pr"],
    [["coderabbit-pr", "codex-pr"], {}, "coderabbit-pr"],
    [["delegated-agent", "codex-pr"], {}, undefined],
    [["codex-pr", "coderabbit-pr", "delegated-agent"], { passedOver: new Set(["codex-pr"]) }, "coderabbit-pr"],
    [["codex-pr", "delegated-agent"], { passedOver: new Set(["codex-pr"]) }, undefined],
    // a pull request reads whole targets only, and once one is open its sources wait for nothing
    [["codex-pr", "delegated-agent"], { scope: "chunked" }, undefined],
    [["codex-pr", "delegated-agent"], { pullRequest: 42 }, undefined],
    [[], {}, undefined],
  ] as const)("names the source of %j a pass waits on a pull request for under %j: %s", (sources, asked, awaiting) => {
    expect(sourceAwaitingPullRequest({ sources, lane: "standard", scope: "whole-target", pullRequest: null, ...asked })).toBe(awaiting);
  });
});
