import { describe, expect, it } from "vitest";

import type { BranchRules } from "../../../../src/scripts/review-gate/branch-rules.js";
import {
  observeRequiredChecks,
  type RequiredCheck,
  type RequiredChecksObservationResult,
} from "../../../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import {
  HostMergeOutcomeSchema,
  readHostMerge,
  type HostMergeInput,
  type HostMergeOutcome,
} from "../../../../src/scripts/review-gate/host-merge-reading.js";
import type { HostMergeReading } from "../../../../src/scripts/review-gate/host-merge-verdict.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

const pull = { repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40) };
const target = { ...pull, baseRef: "main" };
const otherHead = "b".repeat(40);
const signal = new AbortController().signal;
const facts = { state: "read", draft: false, rebaseable: true, baseRef: target.baseRef } as const;
const allowed = { ...facts, verdict: "allowed" } as const;
const held = { ...facts, verdict: "held" } as const;
const behind = { ...facts, verdict: "behind" } as const;
const conflicted = { ...facts, verdict: "conflicted" } as const;
const pending = { ...facts, verdict: "pending", detail: "The host is still computing." } as const;
const unreadable = {
  state: "read", verdict: "pending", draft: null, rebaseable: null, baseRef: null, detail: "Pull request service unavailable.",
} as const;
const unrecognized = { ...facts, verdict: "unrecognized", hostValue: "new-host-state" } as const;
const rules: BranchRules = {
  requiredStatusCheck: "named",
  threadsMustBeResolved: false,
  mergeQueue: false,
  mergeMethods: { merge: true, rebase: true, squash: true },
  otherRules: [],
  unread: [],
};

function moved(difference: "change-request" | "head" | "base-ref", seen: object): HostMergeReading {
  const { pullRequest, headSha, baseRef } = target;
  return { state: "target-mismatch", difference, actual: { pullRequest, headSha, baseRef, ...seen } };
}

function checkPort(checks: RequiredCheck[]): HostHoldPorts["checks"] {
  return {
    emptyRollupRequiresReport: true,
    resolveRepository: async () => target.repository,
    readHead: async () => target.headSha,
    readRequiredChecks: async () => checks,
    readObservedChecks: async () => [],
  };
}

function unexpected(read: string) {
  return async () => { throw new Error(`Nothing here needs ${read}.`); };
}

/** a host that answers its verdict and refuses every other read a case does not arrange */
function hostWith(reading: HostMergeReading, overrides: Partial<HostHoldPorts> = {}): HostHoldPorts {
  return {
    verdict: { read: async () => reading },
    checks: { ...checkPort([]), resolveRepository: unexpected("the checks") },
    review: { read: unexpected("the host's review") },
    rules: { read: unexpected("the branch's rules") },
    threads: { readOpen: unexpected("the open threads") },
    wait: unexpected("a pause"),
    ...overrides,
  };
}

async function decide(ports: HostHoldPorts, input: Partial<HostMergeInput> = {}): Promise<HostMergeOutcome> {
  const outcome = await readHostMerge(
    { target, mergeLock: "none", method: "merge", headContainsBase: false, lockLifted: false, ...input }, ports, signal,
  );
  return assertSchemaAccepts(HostMergeOutcomeSchema, outcome);
}

const nothingFound = { findings: [], unread: [], otherRules: [] };

describe("deciding from the host's verdict", () => {
  it("proceeds where the host allows the merge, on the verdict alone when no check reading is given", async () => {
    expect(await decide(hostWith(allowed))).toEqual({ outcome: "proceed", verdict: "allowed" });
  });

  it.each([
    { name: "a conflict", reading: conflicted, says: "conflict" },
    { name: "a verdict still being computed", reading: pending, says: pending.detail },
    { name: "a verdict that could not be read", reading: unreadable, says: unreadable.detail },
  ])("retries $name", async ({ reading, says }) => {
    expect(await decide(hostWith(reading))).toEqual({
      outcome: "retry", verdict: reading.verdict, ...nothingFound, detail: expect.stringContaining(says),
    });
  });

  it.each([
    { reading: unrecognized, input: {}, reason: "host-state-unrecognized", says: unrecognized.hostValue },
    { reading: { ...held, draft: true }, input: {}, reason: "pull-request-draft", says: "draft" },
    { reading: { ...held, rebaseable: false }, input: { method: "rebase" }, reason: "rebase-unavailable", says: "rebase" },
  ] as const)("stops with $reason before anything else is read", async ({ reading, input, reason, says }) => {
    expect(await decide(hostWith(reading), input)).toEqual({
      outcome: "stop", reason, verdict: reading.verdict, ...nothingFound, detail: expect.stringContaining(says),
    });
  });

  it("reconciles a head that is behind its base, and retries where Git shows that it contains the base", async () => {
    expect(await decide(hostWith(behind))).toEqual({
      outcome: "reconcile", verdict: "behind", detail: expect.stringMatching(/base/iu),
    });
    expect(await decide(hostWith(behind), { headContainsBase: true })).toMatchObject({ outcome: "retry", verdict: "behind" });
  });

  it.each([
    { reading: moved("change-request", { pullRequest: 43 }), difference: "change-request", actual: 43 },
    { reading: moved("head", { headSha: otherHead }), difference: "head", actual: otherHead },
    { reading: moved("base-ref", { baseRef: "release/2" }), difference: "base-ref", actual: "release/2" },
  ])("says that the target moved where the host reports another $difference", async ({ reading, difference, actual }) => {
    expect(await decide(hostWith(reading))).toEqual({
      outcome: "target-moved", difference, actual, detail: expect.stringContaining(String(actual)),
    });
  });
});

describe("a draft shown after the lock was lifted", () => {
  it.each([allowed, held, behind, unrecognized])("retries whatever the verdict, here $verdict", async (reading) => {
    const shown = { ...reading, draft: true, rebaseable: false };
    const input = { mergeLock: "draft", method: "rebase", lockLifted: true } as const;
    expect(await decide(hostWith(shown), input)).toEqual({
      outcome: "retry", verdict: reading.verdict, ...nothingFound, detail: expect.stringMatching(/still .*draft/iu),
    });
  });
});

const failedCheck = { name: "test", state: "failed" } as const;
const pendingCheck = { name: "build", state: "pending" } as const;
const greenCheck = { name: "lint", state: "green" } as const;

/** a host that holds the merge, with every read that explains it answered */
function holdingHost(overrides: Partial<HostHoldPorts> = {}): HostHoldPorts {
  return hostWith(held, {
    checks: checkPort([greenCheck]),
    review: { read: async () => ({ state: "clear" }) },
    rules: { read: async () => rules },
    ...overrides,
  });
}

/** a host whose first verdict is held and whose next one, after the pause, is another */
function changingHost(next: HostMergeReading, overrides: Partial<HostHoldPorts> = {}): HostHoldPorts {
  let paused = false;
  return holdingHost({
    verdict: { read: async () => paused ? next : held },
    wait: async () => { paused = true; },
    ...overrides,
  });
}

describe("explaining a held merge", () => {
  it("stops for a finding that needs action, with everything found and what could not be read", async () => {
    const unread = "Could not read classic protection.";
    const outcome = await decide(holdingHost({
      checks: checkPort([pendingCheck, greenCheck]),
      review: { read: async () => ({ state: "approval-required" }) },
      rules: { read: async () => ({ ...rules, threadsMustBeResolved: null, unread: [unread] }) },
    }));

    expect(outcome).toEqual({
      outcome: "stop", reason: "host-rules-unmet", verdict: "held",
      findings: [{ kind: "review-required" }, { kind: "check-unfinished", check: pendingCheck }],
      unread: [unread], otherRules: [],
      detail: expect.stringMatching(/A review is required.*build is unfinished/u),
    });
  });

  it("waits for a required check that has not finished", async () => {
    expect(await decide(holdingHost({ checks: checkPort([pendingCheck]) }))).toEqual({
      outcome: "wait", reason: "host-rules-unmet", verdict: "held",
      findings: [{ kind: "check-unfinished", check: pendingCheck }], unread: [], otherRules: [],
      detail: expect.stringContaining("build is unfinished"),
    });
  });

  it("retries where what holds the merge could not be read", async () => {
    const review = { read: async () => { throw new Error("Review service unavailable."); } };
    expect(await decide(holdingHost({ review }))).toEqual({
      outcome: "retry", verdict: "held", findings: [], unread: [expect.stringContaining("Review service unavailable")],
      otherRules: [], detail: expect.stringContaining("Review service unavailable"),
    });
  });

  it("names the branch's other rules where nothing explains a hold that stays", async () => {
    const otherRules = ["required signatures"];
    expect(await decide(changingHost(held, { rules: { read: async () => ({ ...rules, otherRules }) } }))).toEqual({
      outcome: "stop", reason: "host-rules-unmet", verdict: "held", findings: [], unread: [], otherRules,
      detail: expect.stringContaining("required signatures"),
    });
  });

  it.each([
    { draft: true, lockLifted: false },
    { draft: false, lockLifted: true },
  ])("adds the way out of an unfinished check with draft=$draft and lockLifted=$lockLifted", async ({ draft, lockLifted }) => {
    const ports = holdingHost({ checks: checkPort([pendingCheck]), verdict: { read: async () => ({ ...held, draft }) } });
    expect(await decide(ports, { mergeLock: "draft", lockLifted })).toMatchObject({
      outcome: "wait", detail: expect.stringContaining("mark the pull request ready on GitHub"),
    });
  });

  it("explains the branch that the host reports where the step names none", async () => {
    const branch = "release/2";
    const ports = holdingHost({
      verdict: { read: async () => ({ ...held, baseRef: branch }) },
      rules: { read: async (_repository, asked) => ({ ...rules, threadsMustBeResolved: asked === branch }) },
      threads: { readOpen: async () => [{ url: null }] },
    });
    expect(await decide(ports, { target: pull })).toMatchObject({
      outcome: "stop", findings: [{ kind: "threads-open", urls: [null], count: 1 }],
    });
  });
});

const laterRestrictions = [
  { rule: { mergeMethods: { ...rules.mergeMethods, merge: false } }, says: "no longer allows this merge method" },
  { rule: { mergeQueue: true }, says: "merges through a queue" },
];

describe("a branch rule found after the method was resolved", () => {
  it.each(laterRestrictions)("retries when weighing checks finds the branch $says", async ({ rule, says }) => {
    const ports = hostWith(allowed, { rules: { read: async () => ({ ...rules, ...rule }) } });
    expect(await decide(ports, { checks: await checkReading("failed") })).toEqual({
      outcome: "retry", verdict: "allowed", ...nothingFound, detail: expect.stringContaining(says),
    });
  });

  it.each(laterRestrictions)("retries when explaining a hold finds the branch $says", async ({ rule, says }) => {
    const ports = changingHost(allowed, { rules: { read: async () => ({ ...rules, ...rule }) } });
    const outcome = await decide(ports);
    expect(outcome).toEqual({
      outcome: "retry", verdict: "allowed", ...nothingFound, detail: expect.stringContaining(says),
    });
    expect(outcome).toHaveProperty("detail", expect.stringContaining("Run the command again."));
  });

  it.each([
    { method: "merge", allowedMethod: null },
    { method: null, allowedMethod: false },
  ] as const)("proceeds for method $method with merge rule $allowedMethod", async ({ method, allowedMethod }) => {
    const ports = changingHost(allowed, {
      rules: { read: async () => ({ ...rules, mergeMethods: { ...rules.mergeMethods, merge: allowedMethod } }) },
    });
    expect(await decide(ports, { method })).toEqual({ outcome: "proceed", verdict: "allowed" });
  });
});

describe("a verdict that changes while ARC explains it", () => {
  it("uses the newer failed run on a branch that names no check", async () => {
    const host = changingHost(allowed, {
      checks: checkPort([failedCheck]),
      rules: { read: async () => ({ ...rules, requiredStatusCheck: "none" }) },
    });
    expect(await decide(host, { checks: await checkReading("green") })).toMatchObject({
      outcome: "stop", reason: "checks-failed", detail: expect.stringContaining("test failed"),
    });
  });

  it("uses the newer passing checks in place of an older failed run", async () => {
    expect(await decide(changingHost(allowed), { checks: await checkReading("failed") }))
      .toEqual({ outcome: "proceed", verdict: "allowed" });
  });

  it("ignores checks found while explaining a hold if the step passes no checks", async () => {
    const host = changingHost(allowed, {
      checks: checkPort([failedCheck]),
      rules: { read: async () => ({ ...rules, requiredStatusCheck: "none" }) },
    });
    expect(await decide(host)).toEqual({ outcome: "proceed", verdict: "allowed" });
  });

  it("keeps the step's own reading when the explanation finds no reported checks", async () => {
    const host = changingHost(allowed, {
      checks: checkPort([]),
      rules: { read: async () => ({ ...rules, requiredStatusCheck: "none" }) },
    });
    expect(await decide(host, { checks: await checkReading("failed") })).toMatchObject({
      outcome: "stop", reason: "checks-failed",
    });
  });

  it("retries when the explanation's later read of the checks failed on a branch that names no check", async () => {
    const host = changingHost(allowed, {
      checks: { ...checkPort([]), readRequiredChecks: unexpected("the check run") },
      rules: { read: async () => ({ ...rules, requiredStatusCheck: "none" }) },
    });
    expect(await decide(host, { checks: await checkReading("green") })).toMatchObject({
      outcome: "retry", reason: "checks-unavailable", unread: [expect.stringContaining("the check run")],
    });
  });

  it("calls the step's reader after the explanation's checks", async () => {
    const host = changingHost(allowed, {
      checks: checkPort([failedCheck]),
      rules: { read: async () => ({ ...rules, requiredStatusCheck: "none" }) },
    });
    expect(await decide(host, { checks: () => checkReading("green") })).toEqual({ outcome: "proceed", verdict: "allowed" });
  });

  it.each([
    { name: "allowed", next: allowed, outcome: { outcome: "proceed", verdict: "allowed" } },
    { name: "behind", next: behind, outcome: { outcome: "reconcile", verdict: "behind" } },
    { name: "a draft", next: { ...allowed, draft: true }, outcome: { outcome: "stop", reason: "pull-request-draft" } },
    { name: "another head", next: moved("head", { headSha: otherHead }), outcome: { outcome: "target-moved", difference: "head" } },
  ])("decides once more on the new answer: $name", async ({ next, outcome }) => {
    expect(await decide(changingHost(next))).toMatchObject(outcome);
  });
});

type CheckState = RequiredChecksObservationResult["state"];

/** the reading a step takes for itself, made by the observer it uses, from what the host answers about the checks */
async function checkReading(state: CheckState): Promise<RequiredChecksObservationResult> {
  const answers: Record<CheckState, Partial<HostHoldPorts["checks"]>> = {
    green: checkPort([greenCheck]),
    failed: checkPort([failedCheck, pendingCheck, greenCheck]),
    pending: checkPort([pendingCheck, greenCheck]),
    unreported: {},
    "not-required": { emptyRollupRequiresReport: undefined },
    unavailable: { readRequiredChecks: async () => { throw new Error("Checks service unavailable."); } },
    "stale-target": { readHead: async () => otherHead },
    "target-mismatch": { resolveRepository: async () => "owner/other" },
  };
  const reading = await observeRequiredChecks(pull, {
    port: { ...checkPort([]), ...answers[state] }, signal, waitForFirstReport: async () => {},
  });
  expect(reading.state).toBe(state);
  return reading;
}

/** a host that allows the merge, on a branch that answers whether it names a required check */
function allowingHost(requiredStatusCheck: BranchRules["requiredStatusCheck"], unread: string[] = []): HostHoldPorts {
  return hostWith(allowed, { rules: { read: async () => ({ ...rules, requiredStatusCheck, unread }) } });
}

describe("weighing the step's own check reading on an allowed merge", () => {
  it.each(["green", "not-required"] as const)("adds nothing for a %s reading and reads no rules", async (state) => {
    expect(await decide(hostWith(allowed), { checks: await checkReading(state) }))
      .toEqual({ outcome: "proceed", verdict: "allowed" });
  });

  it("proceeds with the note of a head whose checks have not reported, and reads no rules", async () => {
    expect(await decide(hostWith(allowed), { checks: await checkReading("unreported") })).toEqual({
      outcome: "proceed", verdict: "allowed", note: expect.stringContaining("ARC found no required status check"),
    });
  });

  it.each([
    { state: "pending", says: /allows the merge.*build is unfinished/u },
    { state: "failed", says: /allows the merge.*test failed.*build is unfinished/u },
    { state: "unavailable", says: /allows the merge.*Checks service unavailable/u },
  ] as const)("makes a $state reading a note where the branch names a required check", async ({ state, says }) => {
    expect(await decide(allowingHost("named"), { checks: await checkReading(state) })).toEqual({
      outcome: "proceed", verdict: "allowed", note: expect.stringMatching(says),
    });
  });

  it("waits for a run in progress where the branch names no check", async () => {
    expect(await decide(allowingHost("none"), { checks: await checkReading("pending") })).toEqual({
      outcome: "wait", reason: "checks-pending", verdict: "allowed",
      findings: [{ kind: "check-unfinished", check: pendingCheck }], unread: [], otherRules: [],
      detail: expect.stringContaining("build is unfinished"),
    });
  });

  it("stops for a failed run where the branch names no check, with every check that is not green", async () => {
    expect(await decide(allowingHost("none"), { checks: await checkReading("failed") })).toEqual({
      outcome: "stop", reason: "checks-failed", verdict: "allowed",
      findings: [{ kind: "check-failed", check: failedCheck }, { kind: "check-unfinished", check: pendingCheck }],
      unread: [], otherRules: [], detail: expect.stringMatching(/test failed.*build is unfinished/u),
    });
  });

  it("retries an unavailable reading where the branch names no check", async () => {
    expect(await decide(allowingHost("none"), { checks: await checkReading("unavailable") })).toEqual({
      outcome: "retry", reason: "checks-unavailable", verdict: "allowed", findings: [],
      unread: [expect.stringContaining("Checks service unavailable")], otherRules: [], detail: expect.stringContaining("Checks service unavailable"),
    });
  });

  it.each(["pending", "failed", "unavailable"] as const)(
    "retries a %s reading where the branch's rules cannot be read", async (state) => {
      const checks = await checkReading(state);
      const unread = "Could not read rulesets.";
      const failing = hostWith(allowed, { rules: { read: async () => { throw new Error("Rules service unavailable."); } } });
      for (const [ports, says] of [[allowingHost("unknown", [unread]), unread], [failing, "Rules service unavailable"]] as const) {
        const outcome = await decide(ports, { checks });
        expect(outcome).toMatchObject({ outcome: "retry", verdict: "allowed", findings: [], otherRules: [] });
        expect(outcome).not.toHaveProperty("reason");
        expect(outcome).toMatchObject({
          unread: expect.arrayContaining([expect.stringContaining(says)]), detail: expect.stringContaining(says),
        });
      }
    },
  );

  it.each([
    { draft: true, lockLifted: false },
    { draft: false, lockLifted: true },
  ])("adds the way out of an unfinished run with draft=$draft and lockLifted=$lockLifted", async ({ draft, lockLifted }) => {
    const ports = { ...allowingHost("none"), verdict: { read: async () => ({ ...allowed, draft }) } };
    const checks = await checkReading("pending");
    expect(await decide(ports, { mergeLock: "draft", lockLifted, checks })).toMatchObject({
      outcome: "wait", detail: expect.stringContaining("mark the pull request ready on GitHub"),
    });
  });

  it("asks the rules of the branch that the host reports where the step names none", async () => {
    const branch = "release/2";
    const ports = hostWith({ ...allowed, baseRef: branch }, { rules: { read: async (_repository, asked) => ({
      ...rules, requiredStatusCheck: asked === branch ? "named" : "none",
    }) } });
    expect(await decide(ports, { target: pull, checks: await checkReading("failed") }))
      .toMatchObject({ outcome: "proceed", note: expect.stringContaining("test failed") });
  });

  it("weighs the reading on a verdict that became allowed while ARC explained the hold", async () => {
    const host = changingHost(allowed, { rules: { read: async () => ({ ...rules, requiredStatusCheck: "none" }) } });
    expect(await decide(host, { checks: () => checkReading("failed") })).toMatchObject({
      outcome: "stop", reason: "checks-failed", verdict: "allowed",
    });
  });
});

describe("when the step's own check reading is taken", () => {
  it("takes one from a function where the host allows the merge", async () => {
    expect(await decide(allowingHost("none"), { checks: () => checkReading("pending") }))
      .toMatchObject({ outcome: "wait", reason: "checks-pending" });
  });

  it.each([
    { reading: held, outcome: "wait" },
    { reading: behind, outcome: "reconcile" },
    { reading: conflicted, outcome: "retry" },
    { reading: pending, outcome: "retry" },
    { reading: unrecognized, outcome: "stop" },
  ])("takes none from a function on a $reading.verdict verdict", async ({ reading, outcome }) => {
    const ports = holdingHost({ checks: checkPort([pendingCheck]), verdict: { read: async () => reading } });
    expect(await decide(ports, { checks: unexpected("the step's checks") })).toMatchObject({ outcome });
  });

  it.each([
    { reading: held, outcome: "wait" },
    { reading: behind, outcome: "reconcile" },
    { reading: conflicted, outcome: "retry" },
    { reading: pending, outcome: "retry" },
    { reading: unrecognized, outcome: "stop" },
  ])("never permits a $reading.verdict merge for a green reading", async ({ reading, outcome }) => {
    const ports = holdingHost({ checks: checkPort([pendingCheck]), verdict: { read: async () => reading } });
    expect(await decide(ports, { checks: await checkReading("green") })).toMatchObject({ outcome });
  });
});

describe("a check reading about another target", () => {
  const cases = [
    { state: "stale-target", difference: "head", actual: otherHead },
    { state: "target-mismatch", difference: "repository", actual: "owner/other" },
  ] as const;

  it.each([
    { difference: "head", actual: otherHead, checkOverrides: { readHead: async () => otherHead } },
    { difference: "repository", actual: "owner/other", checkOverrides: { resolveRepository: async () => "owner/other" } },
  ])("says that the $difference moved even when a held merge needs review", async ({ difference, actual, checkOverrides }) => {
    const ports = holdingHost({
      checks: { ...checkPort([]), ...checkOverrides },
      review: { read: async () => ({ state: "approval-required" }) },
    });
    expect(await decide(ports)).toEqual({
      outcome: "target-moved", difference, actual, detail: expect.stringContaining(actual),
    });
  });

  it.each(cases)("says that the $difference moved, whatever the verdict is, for a reading it is given", async (
    { state, difference, actual },
  ) => {
    const checks = await checkReading(state);
    for (const reading of [allowed, held, behind, conflicted, pending, unrecognized]) {
      expect(await decide(hostWith(reading), { checks })).toEqual({
        outcome: "target-moved", difference, actual, detail: expect.stringContaining(actual),
      });
    }
  });

  it.each(cases)("says that the $difference moved for a reading it takes on an allowed merge", async ({ state, difference, actual }) => {
    expect(await decide(hostWith(allowed), { checks: () => checkReading(state) })).toEqual({
      outcome: "target-moved", difference, actual, detail: expect.stringContaining(actual),
    });
  });
});

describe("host merge outcome schema", () => {
  const evidence = { verdict: "allowed", ...nothingFound, detail: "Check build is unfinished." };

  it("ties each reason to its outcome", () => {
    assertSchemaAccepts(HostMergeOutcomeSchema, { ...evidence, outcome: "wait", reason: "checks-pending" });
    assertSchemaRefuses(HostMergeOutcomeSchema, { ...evidence, outcome: "wait", reason: "checks-failed" }, ["reason"]);
    assertSchemaAccepts(HostMergeOutcomeSchema, { ...evidence, outcome: "stop", reason: "checks-failed" });
    assertSchemaRefuses(HostMergeOutcomeSchema, { ...evidence, outcome: "stop", reason: "checks-pending" }, ["reason"]);
    assertSchemaAccepts(HostMergeOutcomeSchema, { ...evidence, outcome: "retry", reason: "checks-unavailable" });
    assertSchemaRefuses(HostMergeOutcomeSchema, { ...evidence, outcome: "retry", reason: "checks-failed" }, ["reason"]);
  });
});
