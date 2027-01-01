/** GitHub merge-policy adapter boundary behavior. */

import { describe, expect, it, vi } from "vitest";

import type { HostedProcessRunner } from "../../../../../../src/scripts/review-gate/hosted/gh-process.js";
import { createGhMergeMethodPolicyPort } from "../../../../../../src/scripts/review-gate/hosts/github/merge-method.js";
import { resolveMergeMethod, type MergeMethodStackPosition } from "../../../../../../src/scripts/review-gate/merge-method.js";

const repository = "owner/repo";
const baseRef = "release/next";
const repositoryPolicy = { allow_merge_commit: true, allow_rebase_merge: false, allow_squash_merge: true };
const classicFields = {
  requiresLinearHistory: true,
  requiresConversationResolution: false,
};
const classicRule = {
  ...classicFields,
  requiresCommitSignatures: false,
  requiresDeployments: false,
  lockBranch: false,
};
const refUpdateRule = {
  ...classicFields,
  requiresSignatures: false,
};

function graph(protection: unknown = null, update: unknown = null, mergeQueue: { id: string } | null = null) {
  return { data: { repository: {
    mergeQueue, ref: { branchProtectionRule: protection, refUpdateRule: update },
  } } };
}

function branchPolicyPort(rulesets: unknown, classic: unknown, branch: unknown = { protected: false },
  stackPosition: MergeMethodStackPosition = "non-delivery") {
  const responses = new Map<string, unknown>([
    [`repos/${repository}`, repositoryPolicy],
    [`repos/${repository}/branches/release%2Fnext`, branch],
    [`repos/${repository}/rules/branches/release%2Fnext?per_page=100`, rulesets],
    ["graphql", classic],
  ]);
  return createGhMergeMethodPolicyPort({
    run: async (args) => {
      const endpoint = args[1] === "--paginate" ? args[3] : args[1];
      const response = endpoint === undefined ? undefined : responses.get(endpoint);
      if (response === undefined || (endpoint === "graphql" && !args.includes(`branch=${baseRef}`))) {
        throw new Error(`Unexpected GitHub read: ${args.join(" ")}`);
      }
      if (response instanceof Error) throw response;
      return { stdout: JSON.stringify(response), stderr: "" };
    },
  }, stackPosition);
}

describe("GitHub merge-method policy port", () => {
  it.each([
    { name: "a ruleset pull request rule", rulesets: [[{
      type: "pull_request", parameters: { allowed_merge_methods: ["rebase", "squash"] },
    }]], classic: graph() },
    { name: "a ruleset requiring linear history", rulesets: [[{ type: "required_linear_history" }]], classic: graph() },
    { name: "classic linear history with bypass", rulesets: [[]], classic: graph(classicRule, refUpdateRule) },
    { name: "classic linear history without bypass", rulesets: [[]], classic: graph(null, refUpdateRule) },
  ])("refuses merge commits under $name", async ({ rulesets, classic }) => {
    const port = branchPolicyPort(rulesets, classic, { protected: true });
    await expect(resolveMergeMethod("merge", port, repository, "non-delivery", baseRef)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "method-disallowed",
      allowedMethods: ["squash"],
      remedy: { argv: ["arc", "review", "merge-method", "resolve", "--base", baseRef] },
    });
  });

  it("reports unread branch rules even when the repository forbids the unknown method", async () => {
    const port = branchPolicyPort(new Error("Rules unavailable"), graph());
    await expect(resolveMergeMethod("merge", port, repository, "non-delivery", baseRef)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "policy-unreadable",
      allowedMethods: [],
      detail: expect.stringMatching(/Could not read GitHub rulesets.*Rules unavailable/u),
      remedy: { argv: ["arc", "review", "merge-method", "resolve", "--base", baseRef] },
    });
  });

  it.each([
    { name: "the GraphQL queue", rulesets: new Error("Rules unavailable"), classic: graph(null, null, { id: "queue" }),
      allowedMethods: [] },
    { name: "the ruleset queue", rulesets: [[{ type: "merge_queue" }]], classic: new Error("Protection unavailable"),
      allowedMethods: ["squash"] },
  ])("reports $name even when method rules are unreadable", async ({ rulesets, classic, allowedMethods }) => {
    const port = branchPolicyPort(rulesets, classic);
    await expect(resolveMergeMethod("merge", port, repository, "non-delivery", baseRef)).resolves.toMatchObject({
      state: "blocked", nextAction: "stop", reason: "merge-queue", allowedMethods,
      remedy: { text: expect.stringContaining("Add the pull request to the queue on GitHub") },
    });
  });

  it("refuses when the queue is unknown even if every method is readable", async () => {
    const rulesets = [[{ type: "required_linear_history" }]];
    const port = branchPolicyPort(rulesets, new Error("Protection unavailable"));
    await expect(port.readPolicy(repository, baseRef)).rejects.toThrow("Protection unavailable");
  });

  it.each(["intermediate", "top"] as const)("keeps unread policy for the %s of a delivery stack with an explicit base", async stackPosition => {
    const port = branchPolicyPort(new Error("Rules unavailable"), graph(null, null, { id: "queue" }), undefined, stackPosition);
    await expect(resolveMergeMethod("merge", port, repository, stackPosition, baseRef)).resolves.toMatchObject({
      state: "blocked", nextAction: "stop", reason: "policy-unreadable", stackPosition, allowedMethods: [],
      detail: expect.stringContaining("Rules unavailable"),
      remedy: { argv: ["arc", "review", "merge-method", "resolve", "--stack-position", stackPosition, "--base", baseRef] },
    });
  });

  it("validates the configured method when only the status check rules are unreadable", async () => {
    const port = branchPolicyPort([[]], graph(), new Error("Status checks unavailable"));
    await expect(resolveMergeMethod("merge", port, repository, "non-delivery", baseRef)).resolves.toMatchObject({
      state: "validated",
      method: "merge",
      allowedMethods: ["merge", "squash"],
    });
  });

  it("uses exact gh argv and maps repository policy booleans", async () => {
    const run = vi.fn(async (args: string[]) => {
      if (args[0] === "repo") return { stdout: JSON.stringify({ nameWithOwner: "owner/repo" }), stderr: "" };
      return {
        stdout: JSON.stringify({
          allow_merge_commit: false,
          allow_rebase_merge: true,
          allow_squash_merge: true,
        }),
        stderr: "",
      };
    });
    const port = createGhMergeMethodPolicyPort({ run } satisfies HostedProcessRunner);

    await expect(port.resolveRepository()).resolves.toBe("owner/repo");
    await expect(port.readPolicy("owner/repo")).resolves.toEqual({ merge: false, rebase: true, squash: true });
    expect(run.mock.calls).toEqual([
      [["repo", "view", "--json", "nameWithOwner"]],
      [["api", "repos/owner/repo"]],
    ]);
  });

  it("rejects malformed JSON, missing repository identity, and non-boolean policy fields", async () => {
    const outputs = [
      "not json",
      JSON.stringify({}),
      JSON.stringify({ allow_merge_commit: true, allow_rebase_merge: false }),
    ];
    const run = vi.fn(async () => ({ stdout: outputs.shift() ?? "", stderr: "" }));
    const port = createGhMergeMethodPolicyPort({ run } satisfies HostedProcessRunner);

    await expect(port.resolveRepository()).rejects.toThrow("repository: malformed JSON");
    await expect(port.resolveRepository()).rejects.toThrow("repository.nameWithOwner");
    await expect(port.readPolicy("owner/repo")).rejects.toThrow("repository-policy.allow_squash_merge");
  });
});
