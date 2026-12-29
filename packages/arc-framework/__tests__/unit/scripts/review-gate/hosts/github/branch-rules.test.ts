import { describe, expect, it } from "vitest";

import type { BranchRules } from "../../../../../../src/scripts/review-gate/branch-rules.js";
import { createGhBranchRulesPort } from "../../../../../../src/scripts/review-gate/hosts/github/branch-rules.js";
import { HostedProcessError, type HostedProcessRunner } from "../../../../../../src/scripts/review-gate/hosted/gh-process.js";

const repository = "owner/repo";
const branch = "release/next";
const branchPath = `repos/${repository}/branches/${encodeURIComponent(branch)}`;
const rulesetsPath = `repos/${repository}/rules/branches/${encodeURIComponent(branch)}?per_page=100`;

const classicRule = {
  requiresLinearHistory: false,
  requiresConversationResolution: false,
  requiresStatusChecks: false,
  requiredStatusCheckContexts: [],
  requiresApprovingReviews: true,
  requiresCommitSignatures: false,
  requiresDeployments: false,
  lockBranch: false,
};

const refUpdateRule = {
  requiresLinearHistory: false,
  requiresConversationResolution: false,
  requiredStatusCheckContexts: [],
  requiredApprovingReviewCount: 0,
  requiresCodeOwnerReviews: false,
  requiresSignatures: false,
};

function graph(protection: unknown = null, update: unknown = null, queue: unknown = null) {
  return {
    data: {
      repository: {
        mergeQueue: queue,
        ref: { branchProtectionRule: protection, refUpdateRule: update },
      },
    },
  };
}

const unprotectedBranch = { name: branch, protected: false };
const protectedBranch = { name: branch, protected: true };
const branchWithCheck = {
  ...protectedBranch,
  protection: {
    required_status_checks: { contexts: ["build"], enforcement_level: "everyone" },
  },
};
const rulesetWithCheck = {
  type: "required_status_checks",
  parameters: {
    required_status_checks: [{ context: "ci-ok", integration_id: 15368 }],
    strict_required_status_checks_policy: false,
  },
};
const pullRequestRule = { type: "pull_request" };
const rulesetThreads = {
  ...pullRequestRule,
  parameters: { required_review_thread_resolution: true },
};
const noRules: BranchRules = {
  requiredStatusCheck: "none",
  threadsMustBeResolved: false,
  mergeQueue: false,
  mergeMethods: { merge: true, rebase: true, squash: true },
  otherRules: [],
  unread: [],
};

type Responses = {
  branch: unknown;
  rulesets: unknown;
  graph: unknown;
};

function fakeRunner(options: Partial<Responses> = {}): HostedProcessRunner {
  const responses = { branch: unprotectedBranch, rulesets: [[]], graph: graph(), ...options };
  return {
    run: async (args) => {
      const response = ghResponse(args, responses);
      if (response instanceof Error) throw response;
      return { stdout: JSON.stringify(response), stderr: "" };
    },
  };
}

function ghResponse(args: string[], responses: Responses): unknown {
  if (args[0] !== "api") throw new Error("Unexpected GitHub command");
  if (args[1] === branchPath) return responses.branch;
  if (args.includes(rulesetsPath) && args.includes("--paginate") && args.includes("--slurp")) return responses.rulesets;
  if (args[1] === "graphql" && ["owner=owner", "name=repo", `branch=${branch}`, `ref=refs/heads/${branch}`]
    .every((field) => args.includes(field))) return responses.graph;
  throw new Error("Unexpected GitHub read");
}

function read(options?: Partial<Responses>): Promise<BranchRules> {
  return createGhBranchRulesPort(fakeRunner(options)).read(repository, branch, new AbortController().signal);
}

describe("GitHub branch rules", () => {
  it("reports no restrictions when all reads show an unprotected branch", async () => {
    await expect(read()).resolves.toEqual(noRules);
  });

  it("finds a named required check in a ruleset", async () => {
    await expect(read({ rulesets: [[rulesetWithCheck]] })).resolves.toEqual({
      ...noRules, requiredStatusCheck: "named",
    });
  });

  it("finds a named required check in classic protection", async () => {
    await expect(read({
      branch: branchWithCheck,
      graph: graph({ ...classicRule, requiresStatusChecks: true, requiredStatusCheckContexts: ["build"] }),
    })).resolves.toEqual({ ...noRules, requiredStatusCheck: "named" });
  });

  it("finds required thread resolution in a ruleset", async () => {
    await expect(read({ rulesets: [[rulesetThreads]] })).resolves.toEqual({
      ...noRules, threadsMustBeResolved: true,
    });
  });

  it("uses classic protection even when the account can bypass it", async () => {
    await expect(read({
      branch: protectedBranch,
      graph: graph({ ...classicRule, requiresConversationResolution: true, requiresLinearHistory: true }, refUpdateRule),
    })).resolves.toEqual({
      ...noRules,
      threadsMustBeResolved: true,
      mergeMethods: { merge: false, rebase: true, squash: true },
      otherRules: ["required linear history"],
    });
  });

  it("uses the visible ref update rule when the classic rule is hidden", async () => {
    await expect(read({
      branch: protectedBranch,
      graph: graph(null, {
        ...refUpdateRule,
        requiresConversationResolution: true,
        requiresLinearHistory: true,
        requiresSignatures: true,
        requiredApprovingReviewCount: 2,
        requiresCodeOwnerReviews: true,
      }),
    })).resolves.toEqual({
      ...noRules,
      threadsMustBeResolved: true,
      mergeMethods: { merge: false, rebase: true, squash: true },
      otherRules: ["required linear history", "required signatures"],
    });
  });

  it("finds a queue set up in classic protection through GraphQL", async () => {
    await expect(read({
      branch: protectedBranch, graph: graph(classicRule, refUpdateRule, { id: "MQ_classic" }),
    })).resolves.toEqual({
      ...noRules, mergeQueue: true, otherRules: ["merge queue"],
    });
  });

  it("finds a queue set up in a ruleset only", async () => {
    await expect(read({ rulesets: [[{ type: "merge_queue", parameters: null }]] })).resolves.toEqual({
      ...noRules, mergeQueue: true, otherRules: ["merge queue"],
    });
  });

  it("lists the queue once when both reads show a ruleset queue", async () => {
    const rulesets = [[{ type: "merge_queue" }]];
    await expect(read({ rulesets, graph: graph(null, null, { id: "MQ_ruleset" }) })).resolves.toEqual({
      ...noRules, mergeQueue: true, otherRules: ["merge queue"],
    });
  });

  it("intersects every merge list across pages and allows all when the list is absent", async () => {
    await expect(read({
      rulesets: [
        [pullRequestRule, { ...pullRequestRule, parameters: { allowed_merge_methods: ["merge", "squash"] } }],
        [{ ...pullRequestRule, parameters: { allowed_merge_methods: ["squash", "rebase"] } }],
      ],
    })).resolves.toEqual({ ...noRules, mergeMethods: { merge: false, rebase: false, squash: true } });
  });

  it("rules out merge commits when a ruleset requires linear history", async () => {
    await expect(read({ rulesets: [[{ type: "required_linear_history" }]] })).resolves.toEqual({
      ...noRules,
      mergeMethods: { merge: false, rebase: true, squash: true },
      otherRules: ["required linear history"],
    });
  });

  it("lists other known and unfamiliar rules once in stable order", async () => {
    const rules = [
      { type: "workflows", parameters: { workflows: [] } },
      { type: "required_signatures", parameters: null },
      { type: "future_rule" },
      { type: "creation" },
      { type: "deletion" },
      { type: "non_fast_forward" },
      { type: "repository_delete" },
      pullRequestRule,
      rulesetWithCheck,
    ];
    const classic = { ...classicRule, lockBranch: true, requiresCommitSignatures: true, requiresDeployments: true };
    const expected = ["future rule", "lock branch", "required deployments", "required signatures", "workflows"];
    await expect(read({ branch: protectedBranch, rulesets: [rules], graph: graph(classic) }))
      .resolves.toMatchObject({ otherRules: expected, unread: [] });
    await expect(read({ branch: protectedBranch, rulesets: [[...rules].reverse()], graph: graph(classic) }))
      .resolves.toMatchObject({ otherRules: expected, unread: [] });
  });

  const forbidden = () => new HostedProcessError("Forbidden", "HTTP 403", 1, 403);

  it("keeps a ruleset check when the classic status policy read fails", async () => {
    await expect(read({ branch: forbidden(), rulesets: [[rulesetWithCheck]] })).resolves.toEqual({
      ...noRules,
      requiredStatusCheck: "named",
      unread: [expect.stringMatching(/classic status checks.*HTTP 403/u)],
    });
  });

  it("reports unknown checks when the classic status policy read fails and no check is seen", async () => {
    await expect(read({ branch: forbidden() })).resolves.toEqual({
      ...noRules,
      requiredStatusCheck: "unknown",
      unread: [expect.stringMatching(/classic status checks.*HTTP 403/u)],
    });
  });

  it("keeps the classic rules and a classic check when the rulesets read fails", async () => {
    await expect(read({
      branch: branchWithCheck,
      rulesets: forbidden(),
      graph: graph({ ...classicRule, requiresLinearHistory: true, requiresStatusChecks: true,
        requiredStatusCheckContexts: ["build"] }),
    })).resolves.toEqual({
      requiredStatusCheck: "named",
      threadsMustBeResolved: null,
      mergeQueue: null,
      mergeMethods: { merge: false, rebase: null, squash: null },
      otherRules: ["required linear history"],
      unread: [expect.stringMatching(/rulesets.*HTTP 403/u)],
    });
  });

  it("keeps a ruleset check, thread rule, queue and excluded method when the GraphQL read fails", async () => {
    await expect(read({
      graph: forbidden(),
      rulesets: [[rulesetWithCheck, rulesetThreads, { type: "merge_queue" }, { type: "required_linear_history" }]],
    })).resolves.toEqual({
      requiredStatusCheck: "named",
      threadsMustBeResolved: true,
      mergeQueue: true,
      mergeMethods: { merge: false, rebase: true, squash: true },
      otherRules: ["merge queue", "required linear history"],
      unread: [expect.stringMatching(/classic protection and merge queue.*HTTP 403/u)],
    });
  });

  it("treats a malformed classic status check response as unread", async () => {
    await expect(read({
      branch: { protected: true, protection: { required_status_checks: { contexts: "build" } } },
    })).resolves.toEqual({
      ...noRules,
      requiredStatusCheck: "unknown",
      unread: [expect.stringMatching(/classic status checks.*contexts/u)],
    });
  });

  it("treats a malformed ruleset response as unread", async () => {
    await expect(read({
      rulesets: [[{ ...pullRequestRule, parameters: { allowed_merge_methods: ["rename"] } }]],
    })).resolves.toEqual({
      requiredStatusCheck: "unknown",
      threadsMustBeResolved: null,
      mergeQueue: null,
      mergeMethods: { merge: null, rebase: null, squash: null },
      otherRules: [],
      unread: [expect.stringMatching(/rulesets.*allowed_merge_methods/u)],
    });
  });

  it("treats a malformed GraphQL response as unread", async () => {
    await expect(read({
      graph: graph({ ...classicRule, requiresLinearHistory: null }),
    })).resolves.toEqual({
      ...noRules,
      threadsMustBeResolved: null,
      mergeQueue: null,
      mergeMethods: { merge: null, rebase: true, squash: true },
      unread: [expect.stringMatching(/classic protection and merge queue.*requiresLinearHistory/u)],
    });
  });

  it("reports timeout as unread when the caller's signal is live", async () => {
    await expect(read({ graph: new DOMException("Timed out", "TimeoutError") })).resolves.toMatchObject({
      mergeQueue: null, unread: [expect.stringMatching(/classic protection and merge queue.*Timed out/u)],
    });
  });

  it("throws on abort during a read", async () => {
    const controller = new AbortController();
    const reason = new Error("Canceled branch read");
    const runner = fakeRunner();
    const port = createGhBranchRulesPort({
      run: async (args, options) => {
        controller.abort(reason);
        return runner.run(args, options);
      },
    });

    await expect(port.read(repository, branch, controller.signal)).rejects.toBe(reason);
  });
});
