/** the checkpoint asks the host last: what each answer gives, and what each stop tells its reader */
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { readCommandResult } from "../../../../src/handlers/command-result-reading.js";
import { handleIntegrationCheckpoint } from "../../../../src/handlers/integration.js";
import { runWithResultOutput } from "../../../../src/lib/result-output-scope.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import type { BaseMergePort } from "../../../../src/scripts/base/merge.js";
import { checkpointIntegration, type IntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint.js";
import { continueCheckpoint } from "../../../../src/scripts/integration/checkpoint-continuation.js";
import { runIntegrationCheckpoint } from "../../../../src/scripts/integration/checkpoint-reconcile.js";
import type { BranchRules } from "../../../../src/scripts/review-gate/branch-rules.js";
import { HEAD_CHECKS_UNREPORTED_NOTE, type RequiredCheck, type RequiredChecksObservationResult } from
  "../../../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../../../src/scripts/review-gate/host-merge-verdict.js";
import { resolveMergeMethod, type MergeMethod, type MergeMethodPolicyPort } from "../../../../src/scripts/review-gate/merge-method.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { verificationTaskList } from "../../../fixtures/verification-task.js";
import { crowdedHold } from "../../../helpers/host-merge-answers.js";
import { checkpointDependencies, checkReading, checksReader, checkSummary, hostAnswering } from "../../../helpers/integration-checkpoint.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";

type Reading = Extract<HostMergeReading, { state: "read" }>;

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const BASE = oid("b"), HEAD = oid("c"), MERGED = oid("9");
const request = { schemaVersion: 1, workUnit: "example" } as const;
const rerun = ["arc", "integrate", "checkpoint", "example"];
const command = "`arc integrate checkpoint example`";

const facts = { state: "read", draft: false, rebaseable: true, baseRef: "main" } as const;
const allowed: Reading = { ...facts, verdict: "allowed" };
const held: Reading = { ...facts, verdict: "held" };
const behind: Reading = { ...facts, verdict: "behind" };
const rules: BranchRules = { requiredStatusCheck: "named", threadsMustBeResolved: false, mergeQueue: false,
  mergeMethods: { merge: true, rebase: true, squash: true }, otherRules: [], unread: [] };
const pending = checkReading("pending"), failed = checkReading("failed");
const unavailable: RequiredChecksObservationResult = { schemaVersion: 1, mode: "review-checks-observe", repository: "owner/repo",
  pullRequest: 42, headSha: HEAD, state: "unavailable", nextAction: "retry", cause: "provider",
  detail: "Required-check evidence was unavailable: the service answered 502.", checks: [], diagnosticFailures: [] };
const unreported: RequiredChecksObservationResult = { schemaVersion: 1, mode: "review-checks-observe", repository: "owner/repo",
  pullRequest: 42, headSha: HEAD, state: "unreported", nextAction: "complete", checks: [], detail: HEAD_CHECKS_UNREPORTED_NOTE };

const branchRules = (overrides: Partial<BranchRules>): Partial<HostHoldPorts> =>
  ({ rules: { read: async () => ({ ...rules, ...overrides }) } });
const namesNoCheck = branchRules({ requiredStatusCheck: "none" });

/** a host whose reads explain a hold: nothing holds it but what a case changes */
function explaining(overrides: Partial<HostHoldPorts> = {}, checks: RequiredCheck[] = [{ name: "CI", state: "green" }]): Partial<HostHoldPorts> {
  return {
    checks: { emptyRollupRequiresReport: true, resolveRepository: async () => "owner/repo", readHead: async () => HEAD,
      readRequiredChecks: async () => checks, readObservedChecks: async () => [] },
    review: { read: async () => ({ state: "clear" }) },
    ...branchRules({}),
    ...overrides,
  };
}

interface Arranged {
  reading?: HostMergeReading;
  ports?: Partial<HostHoldPorts>;
  mergeLock?: "draft" | "none";
  checks?: RequiredChecksObservationResult;
  /** the read at the checkpoint's last step, where it finds something other than `checks` */
  readChecks?: ReturnType<typeof checksReader>;
  method?: MergeMethod;
  overrides?: Partial<IntegrationCheckpointDependencies>;
}

/** a published design unit over a base that moved apart from it, at a host that answers as arranged */
function designUnit({ reading = allowed, ports = {}, mergeLock = "none", checks = checkReading("green"),
  readChecks = checksReader(checks), method = "merge", overrides = {} }: Arranged = {}) {
  const deps = checkpointDependencies();
  const handles: string[] = [];
  const dependencies: IntegrationCheckpointDependencies = { ...deps, boundarySchemaVersion: 2,
    readDrift: async workUnit => {
      const drift = await deps.readDrift(workUnit);
      if (drift.verdict !== "reconcile") throw new Error("expected healthy drift");
      return { ...drift, movement: "disjoint", overlap: { status: "available", substantivePaths: [], regenerablePaths: [] } };
    },
    readCandidate: async () => { throw new Error("a design unit reads no Candidate"); },
    readClosure: async () => ({ blockers: [], retired: [] }),
    readSingleton: async () => ({ readBoundary: async head => ({ composeReady: async (lifecycle, approvedBase) => ({
      readChecks, approvedHead: head, approvedBase, requirementSummary: { conclusion: "satisfied", requirements: [] },
      statusSummary: { lifecycle, ...checkSummary(checks), changeRequest: { repository: "owner/repo", pullRequest: 42,
        baseRef: "main", headRef: "feat/example", headSha: head, state: "open" } },
    }) }) }),
    resolveMergeMethod: async (repository, stackPosition) => ({ schemaVersion: 1, mode: "review-merge-method-resolve", repository,
      stackPosition, state: "validated", nextAction: "use-method", method, allowedMethods: [method], policyFingerprint: digest("d") }),
    hostMerge: { openPorts: () => hostAnswering(reading, ports), readMergeLock: async () => mergeLock },
    createHandle: async input => {
      const created = await deps.createHandle(input);
      if (created.status === "created") handles.push(created.handle);
      return created;
    },
    ...overrides };
  return { dependencies, handles };
}

async function checkpoint(arranged: Arranged = {}) {
  const { dependencies, handles } = designUnit(arranged);
  return { result: await checkpointIntegration(request, dependencies), handles };
}

const nothingFound = { findings: [], unread: [], otherRules: [] };

afterEach(() => { vi.restoreAllMocks(); });

describe("what the host's answer gives a checkpoint", () => {
  it("creates the handle once the host allows the merge", async () => {
    const { result, handles } = await checkpoint();
    expect(result).toMatchObject({ state: "ready", nextAction: "request-approval" });
    expect(handles).toHaveLength(1);
    expect(continueCheckpoint(result)).toMatchObject({
      continuation: { reference: { value: handles[0], lifetime: expect.stringContaining("merge method still match") } },
    });
  });

  it("asks to be run again where the host does not answer in time", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const { result, handles } = await checkpoint({ ports: { verdict: { read: async (_target, signal) => { signal.throwIfAborted(); return allowed; } } } });
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-pending", detail: "The host did not answer in time.",
      payload: { verdict: "pending", ...nothingFound }, remedy: { argv: rerun } });
    expect(handles).toEqual([]);
  });

  const unfinished = { kind: "check-unfinished", check: { name: "CI", state: "pending" } };
  const changesRequested = [{ reviewId: 7, author: "reviewer", commitSha: HEAD, submittedAt: "2026-12-01T00:00:00Z" }];
  const thread = "https://github.com/owner/repo/pull/42#discussion_r1";
  it.each([
    { name: "an unfinished check", ports: explaining({}, [{ name: "CI", state: "pending" }]),
      evidence: { ...nothingFound, findings: [unfinished] },
      says: ["Check CI is unfinished.", "Wait for the checks to finish"] },
    { name: "a failed check", ports: explaining({}, [{ name: "CI", state: "failed" }]),
      evidence: { ...nothingFound, findings: [{ kind: "check-failed", check: { name: "CI", state: "failed" } }] },
      says: ["Check CI failed. Fix the failure and rerun the check."] },
    { name: "a missing review", ports: explaining({ review: { read: async () => ({ state: "approval-required" }) } }),
      evidence: { ...nothingFound, findings: [{ kind: "review-required" }] },
      says: ["A review is required. Get approval on the pull request.", "whose account may bypass the branch's rules can merge",
        "resume the design unit's integration, which confirms the merge and says what is left"] },
    { name: "requested changes", evidence: { ...nothingFound, findings: [{ kind: "changes-requested", blockingReviews: changesRequested }] },
      ports: explaining({ review: { read: async () => ({ state: "changes-requested", blockingReviews: changesRequested }) } }),
      says: ["Changes requested by reviewer. Address the feedback and ask for another review."] },
    { name: "an open thread", evidence: { ...nothingFound, findings: [{ kind: "threads-open", urls: [thread], count: 1 }] },
      ports: explaining({ ...branchRules({ threadsMustBeResolved: true }), threads: { readOpen: async () => [{ url: thread }] } }),
      says: ["Resolve 1 open review thread on the pull request.", thread] },
    { name: "a rule ARC does not read", ports: explaining(branchRules({ otherRules: ["required signatures"] })),
      evidence: { ...nothingFound, otherRules: ["required signatures"] },
      says: ["ARC could not find what holds it", "required signatures"] },
    { name: "a running check and a missing review", evidence: { ...nothingFound, findings: [{ kind: "review-required" }, unfinished] },
      ports: explaining({ review: { read: async () => ({ state: "approval-required" }) } }, [{ name: "CI", state: "pending" }]),
      says: ["Check CI is unfinished.", "A review is required."] },
  ] as const)("stops on a merge held by $name, and says how to clear it", async ({ ports, evidence, says }) => {
    const { result, handles } = await checkpoint({ reading: held, ports });
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-rules-unmet",
      coordinates: { observedBaseOid: BASE, observedHeadOid: HEAD }, remedy: { argv: rerun },
      payload: { verdict: "held", ...evidence, detail: expect.any(String) } });
    if (result.state !== "blocked" || !("remedy" in result)) throw new Error("expected a stop with its remedy");
    for (const part of [...says, command]) expect(result.remedy.text).toContain(part);
    expect(handles).toEqual([]);
  });

  it.each([
    { reason: "host-state-unrecognized", reading: { ...facts, verdict: "unrecognized", hostValue: "new-host-state" }, method: "merge",
      says: ["\"new-host-state\"", "Check the pull request on GitHub"] },
    { reason: "pull-request-draft", reading: { ...allowed, draft: true }, method: "merge",
      says: ["still a draft", "Mark it ready for review on GitHub"] },
    { reason: "rebase-unavailable", reading: { ...allowed, rebaseable: false }, method: "rebase",
      says: ["cannot rebase this head", "`merge.strategy`"] },
  ] as const)("stops with $reason, and says how to clear it", async ({ reason, reading, method, says }) => {
    const { result, handles } = await checkpoint({ reading, method });
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason, remedy: { argv: rerun },
      payload: { verdict: reading.verdict, ...nothingFound, detail: expect.any(String) } });
    if (result.state !== "blocked" || !("remedy" in result)) throw new Error("expected a stop with its remedy");
    for (const part of [...says, command]) expect(result.remedy.text).toContain(part);
    expect(handles).toEqual([]);
  });

  it.each([
    { name: "a verdict still being computed", arranged: { reading: { ...facts, verdict: "pending", detail: "GitHub is still computing." } },
      evidence: { verdict: "pending", ...nothingFound }, says: "GitHub is still computing." },
    { name: "a conflict the base merge test did not find", arranged: { reading: { ...facts, verdict: "conflicted" } },
      evidence: { verdict: "conflicted", ...nothingFound }, says: "merge conflict" },
    { name: "a hold it could not explain in full", says: "Could not read the host review. Review service unavailable.",
      arranged: { reading: held, ports: explaining({ review: { read: async () => { throw new Error("Review service unavailable."); } } }) },
      evidence: { verdict: "held", ...nothingFound, unread: ["Could not read the host review. Review service unavailable."] } },
    { name: "rules it could not read while a check runs", says: "Rules service unavailable.",
      arranged: { checks: pending, ports: { rules: { read: async () => { throw new Error("Rules service unavailable."); } } } },
      evidence: { verdict: "allowed", ...nothingFound, unread: ["Could not read branch rules. Rules service unavailable."] } },
    { name: "checks and rules it could not read", says: "ARC could not tell whether the branch requires a check.",
      arranged: { checks: unavailable, ports: branchRules({ requiredStatusCheck: "unknown" }) },
      evidence: { verdict: "allowed", ...nothingFound, unread: [unavailable.detail] } },
  ] as { name: string; arranged: Arranged; evidence: object; says: string }[])(
    "stops for a later try on $name", async ({ arranged, evidence, says }) => {
      const { result, handles } = await checkpoint(arranged);
      expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-pending",
        payload: { ...evidence, detail: expect.stringContaining(says) },
        remedy: { text: expect.stringContaining(says), argv: rerun } });
      expect(handles).toEqual([]);
    });

  it("reads a pull request that moved as today's composition refusal, naming what the host reported", async () => {
    const { result, handles } = await checkpoint({ reading: { state: "target-mismatch", difference: "head",
      actual: { pullRequest: 42, headSha: oid("e"), baseRef: "main" } } });
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "composition-unavailable",
      detail: expect.stringContaining(oid("e")), remedy: { argv: rerun } });
    expect(handles).toEqual([]);
  });
});

describe("a branch that names no check", () => {
  const waiting = "Check CI is unfinished. Wait for the checks to finish, then continue.";
  it.each([
    { name: "pending runs", checks: checkReading("pending", [{ name: "Lint", state: "pending" }, { name: "CI", state: "pending" }]),
      detail: `Check Lint is unfinished. ${waiting}` },
    { name: "a failed run", checks: failed, detail: "Check CI failed. Fix the failure and rerun the check." },
    { name: "unavailable runs", checks: unavailable, detail: `${unavailable.detail} Retry reading the host evidence.` },
    { name: "a draft waiting for a run", checks: pending, reading: { ...allowed, draft: true }, mergeLock: "draft",
      detail: `${waiting} If one runs only on a ready pull request, or starts again when it is marked ready, `
        + "mark the pull request ready on GitHub, let the checks finish, and continue." },
  ] as const)("explains a stop for $name and gives the checkpoint command", async ({ detail, ...arranged }) => {
    const { result, handles } = await checkpoint({ ...arranged, ports: namesNoCheck });
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "composition-unavailable", detail,
      payload: { detail }, remedy: { invariant: detail, text: `${detail} Run the checkpoint again: ${command}.`, argv: rerun } });
    expect(handles).toEqual([]);
  });

  /** a checkpoint whose runs changed while its merge gate ran, with each step it took from there */
  async function changedDuringGate(from: RequiredChecksObservationResult, to: RequiredChecksObservationResult, arranged: Arranged = {}) {
    const steps: string[] = [], tree = oid("d");
    const composed: unknown[] = [];
    const { dependencies } = designUnit({ ports: namesNoCheck, ...arranged, checks: from,
      readChecks: async () => { steps.push("checks"); return checksReader(to)(); } });
    const result = await checkpointIntegration(request, { ...dependencies,
      mergeGate: { readHeadTree: async () => tree,
        run: async () => { steps.push("gate"); return { kind: "result", exitCode: 0, result: { status: "none declared", tree, checks: [] } } as never; } },
      createHandle: async input => { composed.push(input.statusSummary); return dependencies.createHandle(input); } });
    return { result, steps, composed };
  }

  it("offers the merge where a run passed while the merge gate ran, and shows that reading alone", async () => {
    const { result, steps, composed } = await changedDuringGate({ ...pending, detail: "CI has not finished." } as typeof pending, checkReading("green"));
    expect(result).toMatchObject({ state: "ready", nextAction: "request-approval" });
    expect(steps).toEqual(["gate", "checks"]);
    expect(composed).toEqual([expect.objectContaining(checkSummary(checkReading("green")))]);
    expect(composed[0]).not.toHaveProperty("requiredChecksDetail");
  });

  it("stops where a run failed while the merge gate ran", async () => {
    const { result, composed } = await changedDuringGate(checkReading("green"), failed);
    expect(result).toMatchObject({ state: "blocked", reason: "composition-unavailable",
      detail: "Check CI failed. Fix the failure and rerun the check." });
    expect(composed).toEqual([]);
  });

  it("reads no run again where the host holds the merge", async () => {
    const { result, steps } = await changedDuringGate(checkReading("green"), failed,
      { reading: held, ports: explaining({ review: { read: async () => ({ state: "approval-required" }) } }) });
    expect(result).toMatchObject({ state: "blocked", reason: "host-rules-unmet" });
    expect(steps).toEqual(["gate"]);
  });
});

describe("what stops a checkpoint before the host is asked", () => {
  const running = { checks: pending, ports: namesNoCheck };

  it("reports an open review while a check runs", async () => {
    const closure: ReviewClosure = { retired: [], blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: "Run the owed read." }] };
    const { result } = await checkpoint({ ...running, overrides: { readClosure: async () => closure } });
    expect(result).toMatchObject({ state: "blocked", reason: "review-closure-open", detail: "Run the owed read." });
  });

  it("reports an open verification task while a check runs", async () => {
    const store = createReviewHarness(), repository = "123e4567-e89b-42d3-a456-426614174099";
    await store.seedProject(repository);
    const meta = await store.seedMeta("example", { state: "Integrating", currentWorkflow: null }, { kind: "active" },
      { branches: [{ repository, ref: "feat/example", linkedAs: "created", excluded: [] }] });
    await store.seed(recordReferences["work-item/task-list"](meta.reference.owner), verificationTaskList(" "));
    const { result } = await checkpoint({ ...running, overrides: {
      verification: { cwd: "/checkout", store: store.store, projectId: store.projectId } } });
    expect(result).toMatchObject({ state: "blocked", reason: "composition-unavailable",
      detail: expect.stringMatching(/verification task.+open/iu) });
  });

  it("reports a merge method the branch does not allow while a check runs", async () => {
    const { result } = await checkpoint({ ...running, overrides: { resolveMergeMethod: async (repository, stackPosition, baseRef) =>
      resolveMergeMethod("squash", policy({ squash: false }), repository, stackPosition, baseRef) } });
    expect(result).toMatchObject({ state: "blocked", reason: "merge-method-blocked" });
  });
});

function policy(overrides: Partial<Awaited<ReturnType<MergeMethodPolicyPort["readPolicy"]>>>): MergeMethodPolicyPort {
  return { resolveRepository: async () => "owner/repo",
    readPolicy: async () => ({ merge: true, rebase: true, squash: true, ...overrides }) };
}

describe("a head behind a base the branch must contain", () => {
  const checkout: BaseMergePort = { refreshBase: async () => BASE, refreshHead: async () => HEAD, isAncestor: async () => false,
    mergeAppendOnly: async () => ({ status: "merged", headOid: MERGED }), changedPaths: async () => [] };
  const admission = { state: "base-currentness-required", repository: "owner/repo", changeRequest: 42, baseRef: "main",
    base: BASE, head: HEAD, detail: expect.stringContaining("latest base") };

  it.each([
    { name: "a mergeable one", observed: { state: "mergeable" } },
    { name: "one whose test merge lags the base", observed: { state: "unresolved", condition: "stale-base-test-merge",
      detail: "The host has not recomputed its test merge.", evidenceRef: "github:test-merge:old" } },
  ] as const)("plans the base merge a branch that needs a current base gets, over $name", async ({ observed }) => {
    const { result, handles } = await checkpoint({ reading: behind, overrides: { readMovementObservation: async () => ({
      feasibility: { state: "clean", base: BASE, head: HEAD },
      admission: { repository: "owner/repo", changeRequest: 42, baseRef: "main", base: BASE, head: HEAD, ...observed },
    }) } });
    expect(result).toMatchObject({ state: "reconcile", nextAction: "reconcile-base", reason: "base-reconcile-required",
      detail: "Reconciliation rule: host base-currentness-required policy requires an ordinary base reconcile.",
      remedy: { argv: ["arc", "base", "merge", "--expected-base", BASE, "--expected-head", HEAD] },
      payload: { observation: { movement: "disjoint" }, approvedHead: HEAD } });
    if (result.state !== "reconcile") throw new Error("expected a reconcile");
    expect(result.payload.observation.admission).toEqual(admission);
    expect(handles).toEqual([]);
  });

  it("runs that base merge under the rule that called for it", async () => {
    const { dependencies } = designUnit({ reading: behind, overrides: { openBaseMerge: async () => checkout } });
    await expect(runIntegrationCheckpoint(request, dependencies)).resolves.toMatchObject({ state: "reconciled",
      payload: { expectedBase: BASE, expectedHead: HEAD, mergedHead: MERGED },
      overlappingReconcile: { status: "observed", value: 0, plan: { rule: "base-currentness-required", movement: "disjoint" } } });
  });

  it("stops for a later try where the head already contains the base", async () => {
    const { result } = await checkpoint({ reading: behind, overrides: { readDrift: async workUnit => {
      const drift = await checkpointDependencies().readDrift(workUnit);
      if (drift.verdict !== "reconcile") throw new Error("expected healthy drift");
      return { ...drift, verdict: "clean", behind: 0, movement: "disjoint" };
    } } });
    expect(result).toMatchObject({ state: "blocked", reason: "host-pending", payload: { verdict: "behind",
      detail: expect.stringContaining("already contains the base") } });
  });

  it("names a Candidate's own base merge", async () => {
    const { dependencies, handles } = designUnit({ reading: behind, overrides: { boundarySchemaVersion: 1, readSingleton: undefined,
      readCandidate: checkpointDependencies().readCandidate } });
    const result = await checkpointIntegration(request, dependencies);
    expect(result).toMatchObject({ state: "reconcile", nextAction: "reconcile-base",
      remedy: { argv: ["arc", "base", "merge", "--expected-base", BASE, "--expected-head", HEAD] }, payload: { candidateHead: HEAD } });
    if (result.state !== "reconcile") throw new Error("expected a reconcile");
    expect(result.payload.observation.admission).toEqual(admission);
    expect(handles).toEqual([]);
  });
});

describe("what a stop's text adds", () => {
  const missingReview = explaining({ review: { read: async () => ({ state: "approval-required" }) } });
  const markReady = "Mark it ready there first if it is a draft.";

  it.each([{ mergeLock: "draft", says: true }, { mergeLock: "none", says: false }] as const)(
    "says that a draft is marked ready before a person merges it, under lock $mergeLock: $says", async ({ mergeLock, says }) => {
      const { result } = await checkpoint({ reading: held, ports: missingReview, mergeLock });
      if (result.state !== "blocked" || !("remedy" in result)) throw new Error("expected a stop with its remedy");
      expect(result.remedy.text.includes(markReady)).toBe(says);
    });

  it("says how a check that waits for a ready pull request can finish under the draft lock", async () => {
    const { result } = await checkpoint({ reading: { ...held, draft: true }, mergeLock: "draft",
      ports: explaining({}, [{ name: "CI", state: "pending" }]) });
    expect(result).toMatchObject({ reason: "host-rules-unmet", remedy: { text: expect.stringContaining("mark the pull request ready") } });
  });

  it("prints the missing review and open thread even with eighty running checks", async () => {
    const { result } = await checkpoint({ reading: held, ports: crowdedHold });
    const keepsReview = /A review is required.*Resolve 1 open review thread.*runner 1 is unfinished/u;
    expect(result).toMatchObject({ detail: expect.stringMatching(keepsReview), remedy: { text: expect.stringMatching(keepsReview) } });
    expect(readCommandResult(result).text).toMatch(keepsReview);
  });

  it("prints each finding once, then the command to run again", async () => {
    const { result } = await checkpoint({ reading: held, ports: missingReview });
    const { stream, text } = readCommandResult(result);
    expect(stream).toBe("stderr");
    expect(text.split("A review is required.")).toHaveLength(2);
    expect(text).toContain("can merge the pull request on GitHub");
    expect(text).toContain("Run: arc integrate checkpoint example");
  });
});

describe("the merge method's own remedy", () => {
  it.each([
    { name: "a merge queue", configured: "merge", rule: { mergeQueue: true }, says: "Add the pull request to the queue on GitHub" },
    { name: "a method the branch forbids", configured: "squash", rule: { squash: false }, says: "Check the branch rules" },
  ] as const)("reaches the reader for $name", async ({ configured, rule, says }) => {
    const resolve = (repository: string, stackPosition: "non-delivery" | "intermediate" | "top", baseRef?: string) =>
      resolveMergeMethod(configured, policy(rule), repository, stackPosition, baseRef);
    const resolved = await resolve("owner/repo", "non-delivery", "main");
    if (resolved.state !== "blocked") throw new Error("expected a blocked method");
    const { result } = await checkpoint({ overrides: { resolveMergeMethod: resolve } });
    expect(result).toMatchObject({ state: "blocked", reason: "merge-method-blocked",
      remedy: { text: expect.stringContaining(says), argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] } });
    expect(result).toHaveProperty("remedy", resolved.remedy);
  });
});

describe("the ready checkpoint's check line", () => {
  it("stays in the clean count where the host allows the merge and ARC reads nothing different", async () => {
    const { result } = await checkpoint();
    expect(result).toMatchObject({ state: "ready", payload: { interlockSurface: { machineEvidence: {
      state: "clean", text: expect.stringContaining("Machine evidence: 9 checks clean.") } } } });
  });

  it.each([
    { name: "ARC reads a required check as unfinished", checks: pending, ports: branchRules({}),
      line: "- Required checks: The host allows the merge. ARC reads its checks differently: CI is unfinished." },
    { name: "ARC reads a required check as failed", checks: failed, ports: branchRules({}),
      line: "- Required checks: The host allows the merge. ARC reads its checks differently: CI failed." },
    { name: "no check has reported", checks: unreported, ports: {},
      line: `- Required checks: The host allows the merge. ${HEAD_CHECKS_UNREPORTED_NOTE}` },
  ])("shows the host's verdict with a note where $name", async ({ checks, ports, line }) => {
    const { result, handles } = await checkpoint({ checks, ports });
    expect(result).toMatchObject({ state: "ready", payload: { interlockSurface: { machineEvidence: { state: "exceptions" } } } });
    if (result.state !== "ready") throw new Error("expected a ready checkpoint");
    expect(result.payload.interlockSurface.machineEvidence.text.split("\n").filter(text => text.startsWith("- "))).toEqual([line]);
    expect(handles).toHaveLength(1);
  });

  it.each([{ name: "no check has reported", checks: unreported, notes: [`Note: ${HEAD_CHECKS_UNREPORTED_NOTE}`] },
    { name: "every check passed", checks: checkReading("green"), notes: [] }])("prints $notes.length notes where $name", async ({ checks, notes }) => {
    const { result } = await checkpoint({ checks });
    expect(result).toMatchObject({ state: "ready" });
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    onTestFinished(() => { write.mockRestore(); });
    await runWithResultOutput("reading", () => handleIntegrationCheckpoint("example", {}, undefined, { checkpoint: async () => result }));
    expect(String(write.mock.calls[0]?.[0]).split("\n").filter(line => line.startsWith("Note: "))).toEqual(notes);
  });
});

describe("a delivery's checkpoint", () => {
  /** a delivery ready for its checkpoint, at a host that must not be asked */
  function delivery(checks: RequiredChecksObservationResult, overrides: Partial<IntegrationCheckpointDependencies> = {}) {
    const deps = checkpointDependencies();
    const step = { predecessor: { head: oid("a"), tree: oid("b") }, member: { head: HEAD, tree: oid("d") } };
    return checkpointIntegration(request, { ...deps,
      readDrift: async workUnit => {
        const drift = await deps.readDrift(workUnit);
        if (drift.verdict !== "reconcile") throw new Error("expected healthy drift");
        return { ...drift, verdict: "clean", behind: 0, movement: "disjoint" };
      },
      composeDelivery: async () => ({ status: "ready",
        claim: { status: "composed", candidateId: digest("c"), endpoints: { before: step, after: step }, proof: { status: "accepted", proof: "tree-equality" } },
        checks: { status: "ready", candidateId: digest("c"), targets: [] },
        top: { status: "ready", request: { binding: { providerId: "github", changeRequestId: "42" }, repository: "owner/repo",
          headRef: "feat/example", headSha: HEAD, baseRef: "main", state: "open" } } }),
      composeReady: async input => {
        const ready = await deps.composeReady(input);
        return { ...ready, readChecks: async () => { throw new Error("A delivery reads its checks once."); },
          statusSummary: { ...ready.statusSummary, requiredChecks: checkSummary(checks).requiredChecks } };
      },
      hostMerge: { openPorts: () => { throw new Error("A delivery does not ask for the host's verdict."); },
        readMergeLock: async () => { throw new Error("A delivery reads no lock here."); } },
      ...overrides });
  }

  it.each([
    { checks: checkReading("green"), line: "Machine evidence: 9 checks clean." },
    { checks: pending, line: "- Required checks: Required-check state is pending on the exact approved head." },
  ])("shows ARC's own $checks.state reading and asks the host nothing", async ({ checks, line }) => {
    await expect(delivery(checks)).resolves.toMatchObject({ state: "ready", payload: { interlockSurface: { machineEvidence: {
      text: expect.stringContaining(line) } } } });
  });

  it("says that a change to merge policy ends the checkpoint", async () => {
    const result = await delivery(checkReading("green"));
    expect(result).toMatchObject({ state: "ready", payload: { mergeMethod: { stackPosition: "top" } } });
    expect(continueCheckpoint(result)).toMatchObject({
      continuation: { reference: { lifetime: expect.stringContaining("merge policy still match") } },
    });
  });

  it("keeps the checkpoint's own remedy for a method the repository forbids", async () => {
    const result = await delivery(checkReading("green"), { resolveMergeMethod: async (repository, stackPosition, baseRef) =>
      resolveMergeMethod("squash", policy({ squash: false }), repository, stackPosition, baseRef) });
    expect(result).toMatchObject({ state: "blocked", reason: "merge-method-blocked", remedy: {
      argv: ["arc", "review", "merge-method", "resolve"],
      text: "The configured merge method is allowed by host policy. Align the configured `merge.strategy` with the repository's "
        + "allowed methods, then re-resolve: `arc review merge-method resolve`." } });
  });
});
