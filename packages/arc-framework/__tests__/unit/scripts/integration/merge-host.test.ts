/** an approved merge asks the host last: before the draft lock is lifted, after it, and once more after a refusal */
import { describe, expect, it } from "vitest";
import { readCommandResult } from "../../../../src/handlers/command-result-reading.js";
import { IntegrationCheckpointCompositionRecordSchema } from "../../../../src/scripts/integration/checkpoint-store.js";
import {
  IntegrationBindingChangedError, IntegrationMergeResultSchema, mergeIntegration,
  type IntegrationFinalPlan, type IntegrationMergeDependencies, type IntegrationMergeResult, type IntegrationMergeTarget,
} from "../../../../src/scripts/integration/merge.js";
import { composeCanonicalSettlementPlan } from "../../../../src/scripts/integration/settlement-plan.js";
import type { BranchRules } from "../../../../src/scripts/review-gate/branch-rules.js";
import type { RequiredCheck, RequiredChecksObservationResult } from "../../../../src/scripts/review-gate/checks-await.js";
import type { HostHoldPorts } from "../../../../src/scripts/review-gate/host-hold.js";
import type { HostMergeReading } from "../../../../src/scripts/review-gate/host-merge-verdict.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";
import type { MergeMethod } from "../../../../src/scripts/review-gate/merge-method.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { checkReading, hostAnswering } from "../../../helpers/integration-checkpoint.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

type Reading = Extract<HostMergeReading, { state: "read" }>;

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const BASE = oid("b"), HEAD = oid("c");
const checkpointHandle = `checkpoint-v1:${HEAD}:${digest("e")}`;
const request = { schemaVersion: 1, workUnit: "example", checkpointHandle } as const;
const again = ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle];
const target: IntegrationMergeTarget = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: HEAD };

const facts = { state: "read", draft: false, rebaseable: true, baseRef: "main" } as const;
const allowed: Reading = { ...facts, verdict: "allowed" };
const held: Reading = { ...facts, verdict: "held" };
const behind: Reading = { ...facts, verdict: "behind" };
const rules: BranchRules = { requiredStatusCheck: "named", threadsMustBeResolved: false, mergeQueue: false,
  mergeMethods: { merge: true, rebase: true, squash: true }, otherRules: [], unread: [] };
const branchRules = (overrides: Partial<BranchRules>): Partial<HostHoldPorts> => ({ rules: { read: async () => ({ ...rules, ...overrides }) } });
const namesNoCheck = branchRules({ requiredStatusCheck: "none" });

const green: RequiredCheck = { name: "CI", state: "green" }, running: RequiredCheck = { name: "CI", state: "pending" };
const failedRun: RequiredCheck = { name: "CI", state: "failed", witness: { repository: "owner/repo", pullRequest: 42, headSha: HEAD,
  event: "pull_request", runId: 151, workflowId: 73, attempt: 2 } };
const observed = { schemaVersion: 1, mode: "review-checks-observe", repository: "owner/repo", pullRequest: 42, headSha: HEAD } as const;
const unavailable: RequiredChecksObservationResult = { ...observed, state: "unavailable", nextAction: "retry", cause: "deadline",
  detail: "Required-check evidence was unavailable: the read timed out.", checks: [], diagnosticFailures: [] };

/** a host whose reads explain a hold: nothing holds it but what a case changes */
function explaining(overrides: Partial<HostHoldPorts> = {}, checks: RequiredCheck[] = [green]): Partial<HostHoldPorts> {
  return {
    checks: { emptyRollupRequiresReport: true, resolveRepository: async () => "owner/repo", readHead: async () => HEAD,
      readRequiredChecks: async () => checks, readObservedChecks: async () => [] },
    review: { read: async () => ({ state: "clear" }) },
    ...branchRules({}),
    ...overrides,
  };
}
const missingReview = explaining({ review: { read: async () => ({ state: "approval-required" }) } });

/** the pull request as the host holds it, and how often it was unlocked, read and asked to merge */
interface Host { locked: boolean; merged: boolean; head: string; baseRef: string; lifts: number; verdicts: number; merges: number }

interface Arranged {
  lock?: "draft" | "none";
  verdict?: (host: Host) => Reading;
  ports?: Partial<HostHoldPorts>;
  checks?: (host: Host) => RequiredChecksObservationResult;
  method?: MergeMethod;
  headContainsBase?: boolean | null;
  stackPosition?: "non-delivery" | "top";
  refusal?: string;
  /** what else changes as the lock comes off */
  onLift?: (host: Host) => void;
  overrides?: Partial<IntegrationMergeDependencies>;
}

function planned(current: IntegrationMergeTarget): Extract<IntegrationFinalPlan, { status: "available" }> {
  return { status: "available", target: current, baseOid: BASE, plan: { state: "proceed" },
    observation: { movement: "disjoint", integrationEvidenceComplete: true, feasibility: { state: "clean", base: BASE, head: current.headSha },
      admission: { state: "mergeable", repository: current.repository, changeRequest: current.pullRequest, baseRef: current.baseRef,
        base: BASE, head: current.headSha } } };
}

/** an approved design unit at a host that lifts and holds its draft lock, and merges whatever it is asked to unless it refuses */
function approvedUnit({ lock = "draft", verdict = () => allowed, ports = {}, checks = () => checkReading("green"), method = "merge",
  headContainsBase = false, stackPosition = "non-delivery", refusal, onLift = () => {}, overrides = {} }: Arranged = {}) {
  const host: Host = { locked: lock === "draft", merged: false, head: HEAD, baseRef: "main", lifts: 0, verdicts: 0, merges: 0 };
  const mergeMethod = { schemaVersion: 1, mode: "review-merge-method-resolve", repository: "owner/repo", stackPosition, state: "validated",
    nextAction: "use-method", method, allowedMethods: [method], policyFingerprint: digest("d") } as const;
  const readVerdict: HostHoldPorts["verdict"]["read"] = async asked => {
    host.verdicts += 1;
    const actual = { pullRequest: 42, headSha: host.head, baseRef: host.baseRef };
    if (asked.headSha !== host.head) return { state: "target-mismatch", difference: "head", actual };
    if (asked.baseRef !== undefined && asked.baseRef !== host.baseRef) return { state: "target-mismatch", difference: "base-ref", actual };
    const reading = verdict(host);
    return reading.verdict === "pending" ? reading : { ...reading, draft: reading.draft || host.locked };
  };
  const dependencies: IntegrationMergeDependencies = {
    readCheckpoint: async () => IntegrationCheckpointCompositionRecordSchema.parse({ schemaVersion: 1,
      semanticsVersion: "integration-checkpoint-composition/v1", checkpointId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
      workUnit: "example", approvedHead: HEAD, target, lifecycleVersion: "meta-example:v1",
      settlementPlan: composeCanonicalSettlementPlan([]), mergeMethod: { ...mergeMethod, allowedMethods: [method] }, compositionDigest: digest("e") }),
    executeSettlement: async () => ({ state: "settled", completedActions: 0 }),
    readStatus: async () => ({ actualHead: HEAD, lifecycleComplete: true, lifecycleVersion: "meta-example:v1", target }),
    readMerged: async () => host.merged ? { merged: true, providerMergeId: oid("d") } : { merged: false, providerMergeId: null },
    readConfiguredBase: async () => "main",
    refreshTarget: async asked => {
      if (asked.baseRef !== host.baseRef) {
        throw new IntegrationBindingChangedError("target", "The live target no longer identifies the checkpointed change request.");
      }
      return { ...asked, headSha: host.head };
    },
    releaseLock: async () => {
      if (!host.locked) return { state: "no-lock" };
      Object.assign(host, { locked: false, lifts: host.lifts + 1 });
      onLift(host);
      return { state: "released" };
    },
    holdLock: async asked => {
      if (lock === "none") return { state: "no-lock" };
      if (asked?.headSha !== host.head) return { state: "blocked" };
      host.locked = true;
      return { state: "held" };
    },
    createLockRequest: async asked => MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
      target: { repository: "owner/repo", pullRequest: 42, headSha: asked?.headSha ?? HEAD },
      vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } }),
    observeChecks: async () => checks(host),
    resolveMergeMethod: async () => ({ ...mergeMethod, allowedMethods: [method] }),
    hostMerge: {
      openPorts: () => hostAnswering(allowed, { ...ports, verdict: { read: readVerdict } }),
      readMergeLock: async () => lock,
      readHeadContainsBase: async () => headContainsBase,
    },
    readFinalPlan: async (current, refused) => refused === undefined ? planned(current)
      : { ...planned(current), plan: { state: "blocked", reason: "host-refused", detail: refused.detail } },
    mergePinned: async asked => {
      host.merges += 1;
      if (refusal !== undefined) return { state: "refused", target: asked, detail: refusal };
      host.merged = true;
      return { state: "merged", target: asked, providerMergeId: oid("d") };
    },
    ...overrides,
  };
  return { host, merge: () => mergeIntegration(request, dependencies) };
}

/** the command a stop prints, and the text around it */
function printed(result: IntegrationMergeResult): { argv: readonly string[]; text: string } {
  if (result.state === "awaiting-checks") return result.payload.retry;
  if (result.state !== "blocked") throw new Error(`Expected a stop, not ${JSON.stringify(result)}`);
  return result.remedy;
}

const nothingFound = { findings: [], unread: [], otherRules: [] };
const noNewApproval = { status: "observed", value: 0, changed: [] };

interface Stop {
  name: string;
  arranged: Arranged & { reading: Reading };
  /** where only the read before the lock is lifted can meet it */
  firstReadOnly?: true;
  expected: { nextAction: "retry" | "stop"; reason: string };
  evidence: object;
  says: string[];
}

const stops: Stop[] = [
  { name: "a required check that failed", arranged: { reading: held, ports: explaining({}, [failedRun]) },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "check-failed", check: failedRun }] },
    says: ["Check CI failed.", "run 151, attempt 2"] },
  { name: "a missing review", arranged: { reading: held, ports: missingReview },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "review-required" }] },
    says: ["A review is required.", "can merge the pull request on GitHub", "Mark it ready there first",
      "closing the design unit stops and keeps the checkout"] },
  { name: "a missing review beside an unfinished check", arranged: { reading: held,
    ports: explaining({ review: { read: async () => ({ state: "approval-required" }) } }, [running]) },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "check-unfinished", check: running }, { kind: "review-required" }] },
    says: ["Check CI is unfinished.", "A review is required."] },
  { name: "a rule ARC does not read", arranged: { reading: held, ports: explaining(branchRules({ otherRules: ["required signatures"] })) },
    expected: { nextAction: "retry", reason: "host-rules-unmet" },
    evidence: { verdict: "held", ...nothingFound, otherRules: ["required signatures"] }, says: ["required signatures"] },
  { name: "a failed run of its own", firstReadOnly: true,
    arranged: { reading: allowed, ports: namesNoCheck, checks: () => checkReading("failed", [failedRun]) },
    expected: { nextAction: "retry", reason: "checks-failed" },
    evidence: { verdict: "allowed", ...nothingFound, findings: [{ kind: "check-failed", check: failedRun }] },
    says: ["Check CI failed.", "run 151, attempt 2"] },
  { name: "a draft with no lock", firstReadOnly: true, arranged: { reading: { ...allowed, draft: true }, lock: "none" },
    expected: { nextAction: "retry", reason: "pull-request-draft" }, evidence: { verdict: "allowed", ...nothingFound },
    says: ["still a draft", "Mark it ready for review on GitHub."] },
  { name: "a state ARC does not know", arranged: { reading: { ...facts, verdict: "unrecognized", hostValue: "new-host-state" } },
    expected: { nextAction: "stop", reason: "host-state-unrecognized" }, evidence: { verdict: "unrecognized", ...nothingFound },
    says: ["\"new-host-state\"", "Check the pull request on GitHub"] },
  { name: "a head it cannot rebase", arranged: { reading: { ...allowed, rebaseable: false }, method: "rebase" },
    expected: { nextAction: "stop", reason: "rebase-unavailable" }, evidence: { verdict: "allowed", ...nothingFound },
    says: ["cannot rebase this head", "`merge.strategy`"] },
  { name: "a verdict still being computed", arranged: { reading: { ...facts, verdict: "pending", detail: "GitHub is still computing." } },
    expected: { nextAction: "retry", reason: "host-pending" }, evidence: { verdict: "pending", ...nothingFound },
    says: ["GitHub is still computing."] },
  { name: "a conflict the base merge test did not find", arranged: { reading: { ...facts, verdict: "conflicted" } },
    expected: { nextAction: "retry", reason: "host-pending" }, evidence: { verdict: "conflicted", ...nothingFound }, says: ["merge conflict"] },
  { name: "a hold it could not explain in full", arranged: { reading: held,
    ports: explaining({ review: { read: async () => { throw new Error("Review service unavailable."); } } }) },
    expected: { nextAction: "retry", reason: "host-pending" },
    evidence: { verdict: "held", ...nothingFound, unread: ["Could not read the host review. Review service unavailable."] },
    says: ["Could not read the host review. Review service unavailable."] },
  { name: "a behind head that already contains the base", arranged: { reading: behind, headContainsBase: true },
    expected: { nextAction: "retry", reason: "host-pending" }, evidence: { verdict: "behind", ...nothingFound },
    says: ["already contains the base"] },
  { name: "rules it could not read while a check runs", firstReadOnly: true, arranged: { reading: allowed, checks: () => checkReading("pending"),
    ports: { rules: { read: async () => { throw new Error("Rules service unavailable."); } } } },
    expected: { nextAction: "retry", reason: "host-pending" },
    evidence: { verdict: "allowed", ...nothingFound, unread: ["Could not read branch rules. Rules service unavailable."] },
    says: ["Rules service unavailable."] },
];

function expectStop(result: IntegrationMergeResult, { expected, evidence, says }: Stop): void {
  expect(result).toMatchObject({ state: "blocked", ...expected, approvalAskedAgain: noNewApproval,
    coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: BASE },
    payload: { checkpointHandle, ...evidence, detail: expect.any(String) } });
  const { argv, text } = printed(result);
  expect(argv).toEqual(again);
  for (const part of says) expect(text).toContain(part);
}

describe("the host's answer before the lock is lifted", () => {
  it("merges once the host allows it", async () => {
    const { host, merge } = approvedUnit();
    await expect(merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
    expect(host).toMatchObject({ locked: false, merges: 1 });
  });

  it.each(stops)("never sends a merge the host would accept past $name", async stop => {
    const { reading, ...arranged } = stop.arranged;
    const { host, merge } = approvedUnit({ ...arranged, verdict: () => reading });
    expectStop(await merge(), stop);
    expect(host).toMatchObject({ locked: arranged.lock !== "none", lifts: 0, merges: 0 });
  });

  it.each([
    { name: "a required check the host waits for", arranged: { verdict: () => held, ports: explaining({}, [running, green]) }, verdict: "held" },
    { name: "a run of its own", arranged: { checks: () => checkReading("pending", [running, green]), ports: namesNoCheck }, verdict: "allowed" },
  ] as { name: string; arranged: Arranged; verdict: string }[])("waits for $name", async ({ arranged, verdict }) => {
    const { host, merge } = approvedUnit(arranged);
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", approvalAskedAgain: noNewApproval,
      detail: expect.stringContaining("Check CI is unfinished."),
      payload: { checkpointHandle, approvedHead: HEAD, approvedTarget: target, observationKind: "pending", checks: [running],
        diagnosticFailures: [], verdict, ...nothingFound, findings: [{ kind: "check-unfinished", check: running }] } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  });

  it("waits for a head whose checks have not reported, naming no check", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: explaining({}, []) });
    await expect(merge()).resolves.toMatchObject({ state: "awaiting-checks", reason: "checks-pending",
      detail: expect.stringContaining("checks have not reported"),
      payload: { checks: [], findings: [{ kind: "check-unfinished", check: null }] } });
  });

  it("asks for another try where its own runs could not be read", async () => {
    const { host, merge } = approvedUnit({ checks: () => unavailable, ports: namesNoCheck });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-unavailable", detail: unavailable.detail,
      approvalAskedAgain: noNewApproval, payload: { checkpointHandle, observationKind: "unavailable", cause: "deadline",
        detail: unavailable.detail, checks: [], diagnosticFailures: [], verdict: "allowed", ...nothingFound, unread: [unavailable.detail] } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it.each(["pending", "failed"] as const)("merges past a %s reading of a check the host counts as met", async state => {
    const { host, merge } = approvedUnit({ checks: () => checkReading(state), ports: branchRules({}) });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host.merges).toBe(1);
  });

  it.each([true, null, false])("names the base merge a branch that needs a current base gets, where Git shows the head contains it: %s", async contains => {
    const { host, merge } = approvedUnit({ verdict: () => behind, headContainsBase: contains });
    const result = await merge();
    if (contains === true) expect(result).toMatchObject({ reason: "host-pending" });
    else {
      expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "base-reconcile-required",
        coordinates: { observedBaseOid: BASE }, approvalAskedAgain: { value: 1, changed: ["head"] },
        remedy: { argv: ["arc", "base", "merge", "--expected-base", BASE, "--expected-head", HEAD] },
        payload: { checkpointHandle, plan: { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
          observation: { movement: "disjoint", admission: { state: "base-currentness-required", base: BASE, head: HEAD } } } });
    }
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
  });

  it("sends a unit whose records are on its branch back to the checkpoint for that base merge", async () => {
    const { merge } = approvedUnit({ verdict: () => behind, overrides: { stateOffBranch: false } });
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", reason: "drift-reconcile",
      payload: { final: { plan: { rule: "base-currentness-required" } } } });
  });

  it.each([
    { name: "another head in the check reading", changed: ["head"], liveTarget: { ...target, headSha: oid("f") },
      arranged: { checks: () => ({ ...observed, state: "stale-target", nextAction: "stop", actualHeadSha: oid("f") }) },
      payload: { approvedHead: HEAD, actualHead: oid("f") } },
    { name: "another repository in the check reading", changed: ["target"], liveTarget: { ...target, repository: "owner/other" },
      arranged: { checks: () => ({ ...observed, state: "target-mismatch", nextAction: "stop", actualRepository: "owner/other" }) },
      payload: { approvedRepository: "owner/repo", actualRepository: "owner/other" } },
    { name: "another head in the verdict", changed: ["head"], liveTarget: { ...target, headSha: oid("f") }, moved: { head: oid("f") },
      payload: { approvedHead: HEAD, actualHead: oid("f") } },
    { name: "another target branch in the verdict", changed: ["target"], liveTarget: { ...target, baseRef: "release" },
      moved: { baseRef: "release" }, payload: {} },
  ] as { name: string; changed: string[]; liveTarget: IntegrationMergeTarget; arranged?: Arranged; moved?: Partial<Host>; payload: object }[])(
    "ends the approval on $name", async ({ changed, liveTarget, arranged, moved, payload }) => {
      const { host, merge } = approvedUnit(arranged);
      Object.assign(host, moved);
      await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
        coordinates: { approvedTarget: target, observedTarget: liveTarget }, payload: { ...payload, liveTarget },
        remedy: { argv: ["arc", "integrate", "checkpoint", "example"] }, approvalAskedAgain: { value: 1, changed } });
      expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
    });
});

describe("what a merge reports before the host is asked", () => {
  const waiting = { checks: () => checkReading("pending"), ports: namesNoCheck };

  it("reports an open review while a check runs", async () => {
    const closure: ReviewClosure = { retired: [], blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: "Run the owed read." }] };
    const { merge } = approvedUnit({ ...waiting, overrides: { readClosure: async () => closure } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "review-closure-open",
      detail: "Run the owed read." });
  });

  it("reports a base that needs a merge while a check runs", async () => {
    const { merge } = approvedUnit({ ...waiting, overrides: { readFinalPlan: async current => ({ ...planned(current),
      plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } }) } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", reason: "base-reconcile-required", payload: { plan: { rule: "overlapping" } } });
  });

  it("answers a base that moved under a refusal before it asks the host again", async () => {
    let refused = false;
    const { host, merge } = approvedUnit({ verdict: state => state.merges === 0 ? allowed : held, refusal: "Base branch was modified.",
      overrides: { readFinalPlan: async (current, refusal) => {
        refused ||= refusal !== undefined;
        const plan = planned(current);
        return refused ? { ...plan, baseOid: oid("a"), observation: { ...plan.observation,
          feasibility: { state: "clean", base: oid("a"), head: HEAD }, admission: { ...plan.observation.admission, base: oid("a") } } } : plan;
      } } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "base-observation-changed",
      coordinates: { observedBaseOid: oid("a") }, remedy: { argv: again } });
    expect(host).toMatchObject({ locked: true, merges: 1 });
  });
});

describe("the last read, after the lock is lifted", () => {
  it.each(stops.filter(({ firstReadOnly }) => firstReadOnly !== true))("puts the lock back on $name", async stop => {
    const { reading, ...arranged } = stop.arranged;
    const { host, merge } = approvedUnit({ ...arranged, verdict: ({ locked }) => locked ? { ...allowed, rebaseable: true } : reading });
    expectStop(await merge(), stop);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("names a required check that lifting the lock restarted, with the way out", async () => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => locked ? allowed : held, ports: explaining({}, [running]) });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", nextAction: "retry", reason: "checks-pending", approvalAskedAgain: noNewApproval,
      detail: expect.stringContaining("mark the pull request ready on GitHub"), payload: { checks: [running], verdict: "held" } });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("reads only the verdict again where the branch requires no check", async () => {
    const { host, merge } = approvedUnit({ ports: namesNoCheck, checks: ({ locked }) => checkReading(locked ? "green" : "pending") });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 2, merges: 1 });
  });

  it("asks for another try where the host still shows a draft", async () => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => ({ ...allowed, draft: !locked }) });
    const result = await merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-pending",
      detail: expect.stringContaining("still shows the pull request as a draft") });
    expect(printed(result).argv).toEqual(again);
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("puts the lock back before it names a base merge", async () => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => locked ? allowed : behind });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "base-reconcile-required",
      approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it.each([
    { name: "head", moved: { head: oid("f") }, liveTarget: { ...target, headSha: oid("f") }, changed: ["head"] },
    { name: "target branch", moved: { baseRef: "release" }, liveTarget: { ...target, baseRef: "release" }, changed: ["target"] },
  ])("puts the lock back and ends the approval on another $name", async ({ moved, liveTarget, changed }) => {
    const { host, merge } = approvedUnit({ onLift: state => { Object.assign(state, moved); } });
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "head-mismatch",
      coordinates: { approvedTarget: target, observedTarget: liveTarget }, approvalAskedAgain: { value: 1, changed } });
    expect(host).toMatchObject({ locked: true, lifts: 1, merges: 0 });
  });

  it("does not read again where no lock was lifted", async () => {
    const { host, merge } = approvedUnit({ lock: "none", verdict: ({ verdicts }) => verdicts === 1 ? allowed : held, ports: missingReview });
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 1, merges: 1 });
  });

  it.each([
    { name: "a hold", verdict: held, ports: missingReview, invalidationReason: "merge-blocked", value: 0 },
    { name: "a base merge", verdict: behind, ports: {}, invalidationReason: "base-currentness-required", value: 1 },
  ])("reports a lock it could not put back after $name", async ({ verdict, ports, invalidationReason, value }) => {
    const { host, merge } = approvedUnit({ verdict: ({ locked }) => locked ? allowed : verdict, ports,
      overrides: { holdLock: async () => { throw new Error("The host refused the lock."); } } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "stop", reason: "relock-failed",
      payload: { invalidationReason }, remedy: { argv: ["arc", "merge", "lock", "hold", "-"] }, approvalAskedAgain: { value } });
    expect(host).toMatchObject({ locked: false, merges: 0 });
  });
});

describe("a merge the host refused with nothing moved", () => {
  const refusal = "gh: Merge refused (HTTP 405)";
  const afterRefusal = (reading: Reading) => ({ merges }: Host) => merges === 0 ? allowed : reading;

  it.each([
    { name: "a missing review", reading: held, ports: missingReview, nextAction: "retry",
      evidence: { verdict: "held", ...nothingFound, findings: [{ kind: "review-required" }] },
      says: ["A review is required.", "can merge the pull request on GitHub"] },
    { name: "nothing", reading: allowed, ports: {}, nextAction: "retry", evidence: { verdict: "allowed", ...nothingFound }, says: [] },
    { name: "a head behind its base", reading: behind, ports: {}, nextAction: "retry", evidence: { verdict: "behind", ...nothingFound },
      says: ["latest base"] },
    { name: "a state ARC does not know", reading: { ...facts, verdict: "unrecognized", hostValue: "new-host-state" }, ports: {},
      nextAction: "stop", evidence: { verdict: "unrecognized", ...nothingFound }, says: ["\"new-host-state\""] },
  ] as { name: string; reading: Reading; ports: Partial<HostHoldPorts>; nextAction: string; evidence: object; says: string[] }[])(
    "gives the host's message and finds $name", async ({ reading, ports, nextAction, evidence, says }) => {
      const { host, merge } = approvedUnit({ refusal, verdict: afterRefusal(reading), ports });
      const result = await merge();
      expect(result).toMatchObject({ state: "blocked", nextAction, reason: "host-refused", detail: refusal, approvalAskedAgain: noNewApproval,
        coordinates: { approvedTarget: target, observedTarget: target, observedBaseOid: BASE },
        payload: { checkpointHandle, target, baseOid: BASE, detail: refusal, ...evidence } });
      const { argv, text } = printed(result);
      expect(argv).toEqual(again);
      for (const part of says) expect(text).toContain(part);
      // read once before the lock is lifted, once after it, and once behind the lock again
      expect(host).toMatchObject({ locked: true, lifts: 1, verdicts: 3, merges: 1 });
    });

  it("calls for a head it cannot rebase to stop", async () => {
    const { merge } = approvedUnit({ refusal, method: "rebase", verdict: afterRefusal({ ...allowed, rebaseable: false }) });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-refused", detail: refusal,
      remedy: { argv: again, text: expect.stringContaining("cannot rebase this head") } });
  });

  it("leaves a pull request that then moved for the next attempt to compare", async () => {
    const { host, merge } = approvedUnit({ refusal, overrides: { createLockRequest: async asked => {
      const lockRequest = MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
        target: { repository: "owner/repo", pullRequest: 42, headSha: asked?.headSha ?? HEAD },
        vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } });
      host.baseRef = "release";
      return lockRequest;
    } } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-refused", detail: refusal,
      remedy: { argv: again, text: expect.stringContaining("release") }, payload: nothingFound });
  });

  it("keeps the host's message where the verdict cannot be read after it", async () => {
    const { merge } = approvedUnit({ refusal, verdict: ({ merges }) => {
      if (merges > 0) throw new Error("The read timed out.");
      return allowed;
    } });
    await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "host-refused", detail: refusal,
      remedy: { argv: again, text: expect.stringContaining("The read timed out.") },
      payload: { ...nothingFound, unread: [expect.stringContaining("The read timed out.")] } });
  });
});

describe("a delivery's merge", () => {
  const delivery = { stackPosition: "top", verdict: () => held, ports: missingReview } as const;

  it("asks the host nothing and merges", async () => {
    const { host, merge } = approvedUnit(delivery);
    await expect(merge()).resolves.toMatchObject({ state: "merged" });
    expect(host).toMatchObject({ verdicts: 0, merges: 1 });
  });

  it("still ends its approval on a failed check", async () => {
    const { host, merge } = approvedUnit({ ...delivery, checks: () => checkReading("failed") });
    await expect(merge()).resolves.toMatchObject({ state: "invalidated", nextAction: "checkpoint", reason: "checks-failed",
      payload: { checks: [{ name: "CI", state: "failed" }] }, approvalAskedAgain: { value: 1, changed: ["head"] } });
    expect(host).toMatchObject({ verdicts: 0, merges: 0 });
  });

  it("reports a running check before anything else, with no answer from the host", async () => {
    const { host, merge } = approvedUnit({ ...delivery, checks: () => checkReading("pending"),
      overrides: { resolveMergeMethod: async () => { throw new Error("A delivery reads its checks first."); } } });
    const result = await merge();
    expect(result).toMatchObject({ state: "awaiting-checks", reason: "checks-pending", coordinates: { observedBaseOid: null },
      detail: "Required checks are still pending on the exact approved target." });
    expect(Object.keys(result.payload).sort()).toEqual(["approvedHead", "approvedTarget", "checkpointHandle", "checks", "diagnosticFailures",
      "observationKind", "retry"]);
    expect(host.verdicts).toBe(0);
  });

  it("still stops on a refusal, with a new checkpoint", async () => {
    const { host, merge } = approvedUnit({ ...delivery, refusal: "Merge refused." });
    const result = await merge();
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "host-refused",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
    expect(Object.keys(result.payload).sort()).toEqual(["baseOid", "detail", "observation", "target"]);
    expect(host).toMatchObject({ locked: true, verdicts: 0, merges: 1 });
  });
});

describe("the printed result", () => {
  it("prints each finding once, then the command to run again", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: missingReview });
    const { stream, text } = readCommandResult(await merge());
    expect(stream).toBe("stderr");
    expect(text.split("A review is required.")).toHaveLength(2);
    expect(text).toContain("can merge the pull request on GitHub");
    expect(text).toContain(`Run: ${again.join(" ")}`);
  });

  it("prints the host's own message, then what explains it", async () => {
    const { merge } = approvedUnit({ refusal: "gh: Merge refused (HTTP 405)", ports: missingReview,
      verdict: ({ merges }) => merges === 0 ? allowed : held });
    const { text } = readCommandResult(await merge());
    expect(text).toMatch(/^blocked: gh: Merge refused \(HTTP 405\)\nNext: retry\nRemedy: A review is required\./u);
  });

  it("ties each reason to its next action, and lets a refusal retry or stop", async () => {
    const { merge } = approvedUnit({ verdict: () => held, ports: missingReview });
    const result = await merge();
    const other = (nextAction: string) => nextAction === "retry" ? "stop" : "retry";
    for (const { expected } of stops) {
      assertSchemaAccepts(IntegrationMergeResultSchema, { ...result, ...expected });
      assertSchemaRefuses(IntegrationMergeResultSchema, { ...result, ...expected, nextAction: other(expected.nextAction) });
    }
    for (const nextAction of ["retry", "stop"]) {
      assertSchemaAccepts(IntegrationMergeResultSchema, { ...result, reason: "host-refused", nextAction });
    }
  });
});
