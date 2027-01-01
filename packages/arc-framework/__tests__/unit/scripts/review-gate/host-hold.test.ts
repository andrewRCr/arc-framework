import { describe, expect, it } from "vitest";

import type { BranchRules } from "../../../../src/scripts/review-gate/branch-rules.js";
import type { RequiredCheck } from "../../../../src/scripts/review-gate/checks-await.js";
import { explainHostHold, type HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../../../src/scripts/review-gate/host-merge-verdict.js";

const target = {
  repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40), baseRef: "main",
};
const held = { state: "read", verdict: "held", draft: false, rebaseable: true, baseRef: target.baseRef } as const satisfies HostMergeReading;
const defaultRules: BranchRules = {
  requiredStatusCheck: "named",
  threadsMustBeResolved: false,
  mergeQueue: false,
  mergeMethods: { merge: true, rebase: true, squash: true },
  otherRules: [],
  unread: [],
};
const pendingCheck = { name: "build", state: "pending" } as const;
const failedCheck = {
  name: "test",
  state: "failed",
  witness: {
    repository: target.repository, pullRequest: target.pullRequest, headSha: target.headSha,
    event: "pull_request", runId: 7, workflowId: 8, attempt: 1,
  },
} as const;
const greenCheck = { name: "lint", state: "green" } as const;
const review = {
  author: "octocat", reviewId: 10, commitSha: target.headSha, submittedAt: "2025-01-01T12:00:00Z",
};
const threadUrl = "https://github.com/owner/repo/pull/42#discussion_r123";

function portsWith(overrides: Partial<HostHoldPorts> = {}): HostHoldPorts {
  return {
    checks: checkPort([]),
    review: { read: async () => ({ state: "clear" }) },
    rules: { read: async () => defaultRules },
    threads: { readOpen: async () => [] },
    verdict: { read: async () => held },
    wait: async () => { throw new Error("The host hold already has evidence."); },
    ...overrides,
  };
}

function checkPort(checks: RequiredCheck[]): HostHoldPorts["checks"] {
  return {
    resolveRepository: async () => target.repository,
    readHead: async () => target.headSha,
    readRequiredChecks: async () => checks,
    readObservedChecks: async () => [],
  };
}

async function explain(ports: HostHoldPorts, flags = { draft: false, lockLifted: false }) {
  const explanation = await explainHostHold({ target, ...flags }, ports, new AbortController().signal);
  expect(explanation.kind).toBe("explained");
  if (explanation.kind !== "explained") throw new Error("The host verdict changed.");
  return explanation;
}

describe("explaining a held merge", () => {
  it("stops with every finding, keeping failed and unfinished checks and their witnesses distinct", async () => {
    const checks = [pendingCheck, failedCheck, greenCheck];
    const result = await explain(portsWith({
      checks: { ...checkPort(checks), emptyRollupRequiresReport: true },
      review: { read: async () => ({ state: "changes-requested", blockingReviews: [review] }) },
      rules: { read: async () => ({ ...defaultRules, threadsMustBeResolved: true, otherRules: ["merge queue"] }) },
      threads: { readOpen: async () => [{ url: threadUrl }, { url: null }] },
    }));

    expect(result).toMatchObject({
      effect: "stop",
      findings: [
        { kind: "changes-requested", blockingReviews: [review] },
        { kind: "threads-open", urls: [threadUrl, null], count: 2 },
        { kind: "check-failed", check: failedCheck },
        { kind: "check-unfinished", check: pendingCheck },
      ],
      unread: [],
      otherRules: [],
    });
    expect(result.detail).toContain("test failed");
    expect(result.detail).toContain("build is unfinished");
    expect(result.detail).toContain("Changes requested by octocat");
    expect(result.detail).toContain("2 open review threads");
    expect(result.detail).toContain(threadUrl);
    expect(result.detail).toContain("Resolve");
  });

  it("stops for a required review when the checks pass", async () => {
    const result = await explain(portsWith({
      checks: checkPort([greenCheck]),
      review: { read: async () => ({ state: "approval-required" }) },
    }));

    expect(result).toMatchObject({ effect: "stop", findings: [{ kind: "review-required" }] });
    expect(result.detail).toContain("A review is required");
    expect(result.detail).toContain("approval");
  });

  it("waits when only a check is unfinished", async () => {
    const checks: HostHoldPorts["checks"] = {
      ...checkPort([greenCheck, pendingCheck]),
      readObservedChecks: async () => [{ name: "optional", state: "failed" }],
    };
    const result = await explain(portsWith({ checks }));

    expect(result).toMatchObject({
      effect: "wait", findings: [{ kind: "check-unfinished", check: pendingCheck }], unread: [], otherRules: [],
    });
    expect(result.detail).toContain("build is unfinished");
    expect(result.detail).toContain("Wait");
  });

  it("waits for an exact head whose checks have yet to report", async () => {
    const checks = { ...checkPort([]), emptyRollupRequiresReport: true } as const;
    const result = await explain(portsWith({ checks }));

    expect(result).toMatchObject({ effect: "wait", findings: [{ kind: "check-unfinished", check: null }] });
    expect(result.detail).toContain("This head's checks have not reported");
  });
});

describe("a long list of what holds a merge", () => {
  const checksNamed = (state: "failed" | "pending", count: number): RequiredCheck[] =>
    Array.from({ length: count }, (_, index) => ({ name: `${state} ${index + 1}`, state }));
  const markReady = "mark the pull request ready on GitHub, let the checks finish, and continue";

  it("lists the first of each kind, says how many more there are, and keeps every instruction", async () => {
    const urls = Array.from({ length: 64 }, (_, index) => ({ url: `${threadUrl}${index + 100}` }));
    const blockingReviews = Array.from({ length: 40 }, (_, index) => ({ ...review, author: `reviewer-${index + 1}` }));
    const result = await explain(portsWith({
      checks: checkPort([...checksNamed("pending", 80), ...checksNamed("failed", 80)]),
      review: { read: async () => ({ state: "changes-requested", blockingReviews }) },
      rules: { read: async () => ({ ...defaultRules, threadsMustBeResolved: true }) },
      threads: { readOpen: async () => urls },
    }), { draft: true, lockLifted: false });

    expect(result.findings).toHaveLength(162);
    expect(result.detail.length).toBeLessThan(4_096);
    for (const says of [
      "reviewer-5, and 35 more. Address the feedback", "Resolve 64 open review threads", `${threadUrl}104 and 59 more.`,
      "Check failed 5 failed. Fix the failure and rerun the check. 75 more checks failed.",
      "Check pending 5 is unfinished. 75 more checks are unfinished.", markReady,
    ]) expect(result.detail).toContain(says);
    expect(result.detail).not.toContain("pending 6 is");
  });

  it("names every check where only a few hold the merge, and counts a single one left out", async () => {
    const listing = async (count: number) => (await explain(portsWith({ checks: checkPort(checksNamed("pending", count)) }))).detail;
    await expect(listing(5)).resolves.toMatch(/Check pending 5 is unfinished\. Wait for the checks/u);
    await expect(listing(6)).resolves.toMatch(/Check pending 5 is unfinished\. 1 more check is unfinished\. Wait for the checks/u);
  });
});

describe("unread evidence for a held merge", () => {
  it("retries when checks, host review, and branch rules could not be read", async () => {
    const checks = checkPort([]);
    checks.readRequiredChecks = async () => { throw new Error("Checks service unavailable."); };
    const result = await explain(portsWith({
      checks,
      review: { read: async () => { throw new Error("Review service unavailable."); } },
      rules: { read: async () => { throw new Error("Rules service unavailable."); } },
    }));

    expect(result).toMatchObject({ effect: "retry", findings: [], otherRules: [] });
    expect(result.unread).toEqual([
      expect.stringMatching(/required.check.*Checks service unavailable/iu),
      expect.stringMatching(/host review.*Review service unavailable/iu),
      expect.stringMatching(/branch rules.*Rules service unavailable/iu),
    ]);
    for (const unread of result.unread) expect(result.detail).toContain(unread);
    expect(result.detail).toContain("Retry");
  });

  it("retries ahead of an unfinished check when required review threads cannot be read", async () => {
    const result = await explain(portsWith({
      checks: checkPort([pendingCheck]),
      rules: { read: async () => ({ ...defaultRules, threadsMustBeResolved: true }) },
      threads: { readOpen: async () => { throw new Error("Threads service unavailable."); } },
    }));

    expect(result).toMatchObject({
      effect: "retry",
      findings: [{ kind: "check-unfinished", check: pendingCheck }],
      unread: [expect.stringMatching(/review threads.*Threads service unavailable/iu)],
    });
    expect(result.detail).toContain("build is unfinished");
    expect(result.detail).toContain("Threads service unavailable");
  });

  it("keeps branch-rule uncertainty in a stop that a failed check already settles", async () => {
    const unread = "Could not read classic protection and merge queue.";
    const result = await explain(portsWith({
      checks: { ...checkPort([failedCheck, pendingCheck]), emptyRollupRequiresReport: true },
      rules: { read: async () => ({ ...defaultRules, threadsMustBeResolved: null, mergeQueue: null, unread: [unread] }) },
      threads: { readOpen: async () => { throw new Error("Threads service unavailable."); } },
    }));

    expect(result).toMatchObject({
      effect: "stop",
      findings: [{ kind: "check-failed", check: failedCheck }, { kind: "check-unfinished", check: pendingCheck }],
      unread: [unread],
      otherRules: [],
    });
    expect(result.detail).toContain(unread);
    expect(result.detail).toContain("test failed");
    expect(result.detail).toContain("build is unfinished");
  });

  it("skips the thread read when resolution is optional", async () => {
    const result = await explain(portsWith({
      checks: checkPort([pendingCheck]),
      threads: { readOpen: async () => { throw new Error("Threads service unavailable."); } },
    }));

    expect(result).toMatchObject({
      effect: "wait", findings: [{ kind: "check-unfinished", check: pendingCheck }], unread: [],
    });
  });

  it.each([
    { state: "stale-target", actual: { actualHeadSha: "b".repeat(40) }, checkOverrides: { readHead: async () => "b".repeat(40) } },
    { state: "target-mismatch", actual: { actualRepository: "owner/other" },
      checkOverrides: { resolveRepository: async () => "owner/other" } },
  ])("returns $state when the checks are for a different target", async ({ state, actual, checkOverrides }) => {
    const checks = { ...checkPort([failedCheck]), ...checkOverrides };
    const result = await explainHostHold(
      { target, draft: false, lockLifted: false }, portsWith({ checks }), new AbortController().signal,
    );

    expect(result).toEqual({ kind: "target-moved", checks: {
      schemaVersion: 1, mode: "review-checks-observe", repository: actual.actualRepository ?? target.repository,
      pullRequest: target.pullRequest, headSha: target.headSha, state, nextAction: "stop", ...actual,
    } });
  });
});

function timedVerdict(reading: HostMergeReading): Pick<HostHoldPorts, "verdict" | "wait"> {
  let elapsed = 0;
  let read = false;
  return {
    wait: async (milliseconds) => { elapsed += milliseconds; },
    verdict: {
      async read() {
        if (elapsed !== 2_000 || read) throw new Error("Expected one verdict after the recomputation pause.");
        read = true;
        return reading;
      },
    },
  };
}

describe("recomputing an unexplained hold", () => {
  const otherRules = ["required signatures", "merge queue"];

  it("names possible causes if the verdict stays held and every required check passes", async () => {
    const result = await explain(portsWith({
      ...timedVerdict(held),
      checks: checkPort([greenCheck]),
      rules: { read: async () => ({ ...defaultRules, threadsMustBeResolved: true, otherRules }) },
    }));

    expect(result).toMatchObject({ effect: "stop", findings: [], unread: [], otherRules });
    expect(result.detail).toContain("required signatures");
    expect(result.detail).toContain("merge queue");
    expect(result.detail).toContain("A check ARC reads as passed may not satisfy the branch's rule");
  });

  it.each([
    { name: "a head with no runs", checks: { ...checkPort([]), emptyRollupRequiresReport: true } as const },
    { name: "a run in progress", checks: checkPort([pendingCheck]) },
    { name: "a failed run", checks: checkPort([failedCheck]) },
    { name: "runs that cannot be read", checks: {
      ...checkPort([]), readRequiredChecks: async () => { throw new Error("Checks service unavailable."); },
    } },
  ])("never blames $name where the branch requires no check", async ({ checks }) => {
    const result = await explain(portsWith({
      ...timedVerdict(held),
      checks,
      rules: { read: async () => ({ ...defaultRules, requiredStatusCheck: "none", otherRules }) },
    }));

    expect(result).toMatchObject({ effect: "stop", findings: [], unread: [], otherRules });
    expect(result.detail).toContain("required signatures");
    expect(result.detail).not.toMatch(/checks? (?:ARC|service|build|test)|Wait/u);
  });

  it.each([
    { ...held, verdict: "allowed" },
    { state: "target-mismatch", difference: "head", actual: { pullRequest: 42, headSha: "b".repeat(40), baseRef: "main" } },
  ] satisfies HostMergeReading[])("returns the changed reading ($state) for the caller to decide", async (reading) => {
    const ports = portsWith(timedVerdict(reading));
    const result = await explainHostHold(
      { target, draft: false, lockLifted: false }, ports, new AbortController().signal,
    );

    expect(result).toEqual({ kind: "verdict-changed", reading, rules: defaultRules, checks: {
      schemaVersion: 1, mode: "review-checks-observe", repository: target.repository, pullRequest: target.pullRequest,
      headSha: target.headSha, state: "not-required", nextAction: "complete", checks: [],
    } });
  });
});

describe("an unfinished check around a draft lock", () => {
  it.each([
    { draft: true, lockLifted: false },
    { draft: false, lockLifted: true },
  ])("gives the way out once with draft=$draft and lockLifted=$lockLifted", async (flags) => {
    const second = { ...pendingCheck, name: "style" };
    const result = await explain(portsWith({ checks: checkPort([pendingCheck, second]) }), flags);

    expect(result.effect).toBe("wait");
    expect(result.detail).toContain("build is unfinished");
    expect(result.detail).toContain("style is unfinished");
    expect(result.detail).toContain("Wait for the checks to finish");
    expect(result.detail.match(/mark the pull request ready on GitHub, let the checks finish, and continue/gu))
      .toHaveLength(1);
  });
});
