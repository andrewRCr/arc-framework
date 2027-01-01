/** Exact-effect Errand merge request and result contracts. */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { formatErrandMergeResult } from "../../../../src/handlers/errand-merge.js";
import { ErrandBaseReconcileInputSchema } from "../../../../src/scripts/integration/errand-base-reconcile.js";

import { publishedCheckHost, pullRequestRun } from "../../../helpers/github-published-checks.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { githubMergeLag } from "../../../helpers/github-merge-lag.js";
import { allowed } from "../../../helpers/approved-merge.js";
import { namesNoCheck } from "../../../helpers/host-merge-answers.js";
import { allowingHost, hostAnswering } from "../../../helpers/integration-checkpoint.js";

import {
  ErrandMergeRequestSchema,
  ErrandMergeResultSchema,
  mergeErrand,
  validateErrandMergeBinding,
  type ErrandMergeDependencies,
  type ErrandMergeFinalPlan,
} from "../../../../src/scripts/integration/errand-merge.js";
import { IntegrationBindingChangedError } from
  "../../../../src/scripts/integration/merge.js";
import { HEAD_CHECKS_UNREPORTED_NOTE, RequiredChecksObservationResultSchema } from
  "../../../../src/scripts/review-gate/checks-await.js";
import { composeErrandFinalPlan, createErrandMergeDependencies } from "../../../../src/scripts/integration/errand-merge-composition.js";
import type { CheckpointMovementPlan } from "../../../../src/scripts/integration/checkpoint.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";
import { ReviewClosureSchema } from "../../../../src/scripts/review-gate/review-closure-schema.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const identity = {
  slug: "example",
  claimId: "1234567890abcdef1234567890abcdef",
  branch: "chore/example",
  generation: "errand-v1/example/1234567890abcdef1234567890abcdef",
} as const;
const approvedTarget = {
  repository: "owner/repo",
  pullRequest: 42,
  baseRef: "main",
  headRef: "chore/example",
  headSha: oid("c"),
};
const request = ErrandMergeRequestSchema.parse({
  schemaVersion: 1,
  identity,
  approvedTarget,
  lane: "reviewed",
  mergeMethod: {
    method: "merge",
    policyFingerprint: digest("d"),
  },
});
const coordinates = {
  observedTarget: approvedTarget,
  observedBaseOid: oid("b"),
};
const continuation = {
  kind: "remedy" as const,
  remedy: {
    invariant: "The exact approved effect remains bound.",
    text: "Retry the exact request: `arc errand merge example - --json`.",
    argv: ["arc", "errand", "merge", "example", "-", "--json"],
    stdin: request,
  },
};
const resultBase = {
  schemaVersion: 1 as const,
  mode: "errand-merge" as const,
  identity,
  approvedTarget,
  lane: "reviewed" as const,
};

describe("Errand merge contract", () => {
  it("binds the complete approved merge request", () => {
    expect(ErrandMergeRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    { ...request, identity: { ...identity, generation: "errand-v1/example/ffffffffffffffffffffffffffffffff" } },
    { ...request, approvedTarget: { ...approvedTarget, headRef: "chore/other" } },
    { ...request, lane: "native-auto-merge" },
    { ...request, lane: "auto" },
    { ...request, unapproved: true },
  ])("rejects an unbound identity, target, lane, or field", (invalid) => {
    expect(() => ErrandMergeRequestSchema.parse(invalid)).toThrow();
  });

  it("requires the reviewed lane in a merge result", () => {
    expect(ErrandMergeResultSchema.safeParse({
      ...resultBase, lane: "auto", state: "merged", nextAction: "complete", providerMergeId: oid("d"),
    }).success).toBe(false);
  });

  it("accepts confirmed success without a native auto-merge arm", () => {
    expect(ErrandMergeResultSchema.parse({
      ...resultBase,
      state: "merged",
      nextAction: "complete",
      providerMergeId: oid("d"),
    })).toMatchObject({ state: "merged", nextAction: "complete" });
  });

  it.each([
    {
      state: "awaiting-checks",
      nextAction: "retry",
      reason: "checks-pending",
      detail: "Required checks are pending.",
      coordinates,
      availabilityCause: null,
      checks: [{ name: "build", state: "pending" }],
      diagnosticFailures: [],
      verdict: "held",
      findings: [{ kind: "check-unfinished", check: { name: "build", state: "pending" } }],
      unread: [],
      otherRules: [],
      continuation,
    },
    {
      state: "reconcile-base",
      nextAction: "reconcile-base",
      reason: "base-reconcile-required",
      detail: "The current plan requires an ordinary base reconcile.",
      coordinates,
      continuation,
    },
    {
      state: "reconcile-regenerable",
      nextAction: "reconcile-regenerable",
      reason: "regenerable-reconcile-required",
      detail: "The current plan admits only the determinate regenerable reconcile.",
      coordinates,
      continuation,
    },
    {
      state: "conflict",
      nextAction: "stop",
      reason: "substantive-conflict",
      detail: "The exact merge has substantive conflicts.",
      coordinates,
      paths: ["src/index.ts"],
      continuation: {
        kind: "terminal-explanation",
        terminalExplanation: "No safe automated continuation exists for a substantive conflict.",
      },
    },
    {
      state: "host-pending",
      nextAction: "retry",
      reason: "host-admission-unresolved",
      detail: "Host admission is still computing.",
      coordinates,
      continuation,
    },
    {
      state: "host-refused",
      nextAction: "stop",
      reason: "host-refused",
      detail: "The host refused the exact merge.",
      coordinates,
      continuation,
    },
    {
      state: "invalidated",
      nextAction: "request-approval",
      reason: "target-moved",
      detail: "The approved target moved.",
      coordinates: { ...coordinates, observedTarget: { ...approvedTarget, headSha: oid("f") } },
      continuation: {
        kind: "terminal-explanation",
        terminalExplanation: "Recompose the exact request and obtain fresh approval.",
      },
    },
    {
      state: "merge-outcome-unknown",
      nextAction: "retry",
      reason: "mutation-outcome-unknown",
      detail: "The merge effect could not be confirmed.",
      coordinates,
      mutationDetail: "The mutation timed out.",
      confirmationDetail: "Confirmation was unavailable.",
      continuation,
    },
    {
      state: "operation-failed",
      nextAction: "stop",
      reason: "provider-operation-failed",
      detail: "The provider operation failed before mutation.",
      coordinates,
      continuation,
    },
  ] as const)("accepts a complete $state result", (result) => {
    expect(ErrandMergeResultSchema.parse({ ...resultBase, ...result })).toMatchObject({
      state: result.state,
      nextAction: result.nextAction,
      reason: result.reason,
      detail: result.detail,
      coordinates: result.coordinates,
      continuation: result.continuation,
    });
  });

  it("rejects a native auto-merge outcome", () => {
    expect(() => ErrandMergeResultSchema.parse({
      ...resultBase,
      state: "auto-merge-armed",
      nextAction: "await",
      providerMergeId: null,
    })).toThrow();
  });

  it("invalidates approval when the observed target changes", () => {
    expect(validateErrandMergeBinding(request, {
      identity: request.identity,
      target: { ...approvedTarget, headSha: oid("f") },
      baseOid: oid("b"),
    })).toMatchObject({
      state: "invalidated",
      nextAction: "request-approval",
      reason: "target-moved",
      coordinates: {
        observedTarget: { ...approvedTarget, headSha: oid("f") },
        observedBaseOid: oid("b"),
      },
      continuation: {
        kind: "terminal-explanation",
        terminalExplanation: expect.stringContaining("fresh approval"),
      },
    });
  });
});

function directPlan(): Extract<ErrandMergeFinalPlan, { status: "available" }> {
  return {
    status: "available",
    target: approvedTarget,
    baseOid: oid("b"),
    baseBranch: "main",
    observation: {
      movement: "disjoint",
      integrationEvidenceComplete: true,
      feasibility: { state: "clean", base: oid("b"), head: approvedTarget.headSha },
      admission: {
        state: "mergeable",
        repository: approvedTarget.repository,
        changeRequest: approvedTarget.pullRequest,
        baseRef: approvedTarget.baseRef,
        base: oid("b"),
        head: approvedTarget.headSha,
      },
    },
    plan: { state: "proceed" },
  };
}

function dependencies(): {
  value: ErrandMergeDependencies;
  state: { held: boolean; merged: boolean; mergeCalls: number };
} {
  const state = { held: true, merged: false, mergeCalls: 0 };
  return {
    state,
    value: {
      readCurrentIdentity: async () => request.identity,
      readClosure: async () => undefined,
      readMerged: async () => ({ merged: state.merged, providerMergeId: state.merged ? oid("d") : null }),
      refreshTarget: async (target) => target,
      observeChecks: async () => ({
        schemaVersion: 1,
        mode: "review-checks-observe",
        repository: approvedTarget.repository,
        pullRequest: approvedTarget.pullRequest,
        headSha: approvedTarget.headSha,
        state: "not-required",
        nextAction: "complete",
        checks: [],
      }),
      resolveMergeMethod: async () => ({
        schemaVersion: 1,
        mode: "review-merge-method-resolve",
        repository: approvedTarget.repository,
        stackPosition: "non-delivery",
        state: "validated",
        nextAction: "use-method",
        method: "merge",
        allowedMethods: ["merge"],
        policyFingerprint: digest("d"),
      }),
      readFinalPlan: async () => directPlan(),
      hostMerge: allowingHost,
      createLockRequest: async (target) => MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
        target: { repository: target.repository, pullRequest: target.pullRequest, headSha: target.headSha },
        vehicle: { kind: "errand", slug: identity.slug } }),
      releaseLock: async () => {
        state.held = false;
        return { state: "released", diagnostics: [] };
      },
      holdLock: async () => {
        state.held = true;
        return { state: "held" };
      },
      mergePinned: async (target) => {
        state.mergeCalls += 1;
        state.merged = true;
        return { state: "merged", target, providerMergeId: oid("d") };
      },
    },
  };
}

const closeRemedy = { argv: ["arc", "errand", "close", request.identity.slug, "--confirm-foreign-generation", request.identity.generation, "--json"] };

describe("Errand merge operation", () => {
  it.each([
    [{ state: "blocked", reason: "host-pending" }, "host-pending"],
    [{ state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" }, "reconcile-base"],
    [{ state: "proceed" }, "review-closure-open"],
  ] as const)("reads the comparison only for a direct plan (%j)", async (plan, expected) => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => ({ ...directPlan(), plan });
    value.readClosure = async () => ReviewClosureSchema.parse({
      blockers: [{ kind: "code-read-owed", headSha: approvedTarget.headSha, remedy: "Read the difference." }],
      retired: [],
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: expected });
    expect(state.mergeCalls).toBe(0);
  });

  it("waits for an owed pull-request read before invoking the approved merge", async () => {
    const { value, state } = dependencies();
    const closure = ReviewClosureSchema.parse({ blockers: [{ kind: "code-read-owed",
      launchId: "5c66153d-04ae-4c55-940e-792b12086a39", headSha: approvedTarget.headSha,
      remedy: "Conclude the owed pull-request review, then retry." }], retired: [] });
    const blocked = await mergeErrand(request, { ...value, readClosure: () => Promise.resolve(closure) });
    expect(blocked).toMatchObject({ state: "review-closure-open", nextAction: "retry", closure });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
    expect(await mergeErrand(request, { ...value, readClosure: () => Promise.resolve({ blockers: [], retired: [] }) }))
      .toMatchObject({ state: "merged" });
  });

  it("directly merges only the exact approved head", async () => {
    const { value, state } = dependencies();

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "merged",
      nextAction: "complete",
      identity: request.identity,
      approvedTarget,
      providerMergeId: oid("d"),
    });
    expect(state).toEqual({ held: false, merged: true, mergeCalls: 1 });
  });

  it("confirms an already-merged exact head before requiring an open live target", async () => {
    const { value, state } = dependencies();
    state.merged = true;
    value.refreshTarget = async () => {
      throw new Error("The merged change request is no longer open.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "merged",
      nextAction: "complete",
      providerMergeId: oid("d"),
      approvalAskedAgain: { producer: "arc errand merge", status: "observed", value: 0, changed: [] },
    });
    expect(state).toEqual({ held: true, merged: true, mergeCalls: 0 });
  });

  it("reports a head merged before its Errand closed without needing the closed identity", async () => {
    const { value, state } = dependencies();
    state.merged = true;
    value.readCurrentIdentity = async () => {
      throw new Error("The Errand is finalized, so no current identity reads.");
    };
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", nextAction: "complete" });
    expect(state.mergeCalls).toBe(0);
  });

  it("carries the queued entries that the close finished", async () => {
    const { value } = dependencies(), finished = [{ inbox: "project" as const, id: "12345678" }];
    value.closeGeneration = async () => ({ outcome: "applied", finished });
    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({ state: "merged", nextAction: "complete" });
    expect(result.state === "merged" ? result.close : undefined).toEqual({ state: "closed", outcome: "applied", finished });
  });

  it("closes the exact merged generation on the merge's own answer, and closes it again idempotently on a replay", async () => {
    const { value, state } = dependencies();
    const closed: unknown[] = [];
    value.closeGeneration = async (identity, landed) => {
      closed.push({ generation: identity.generation, landed });
      return { outcome: closed.length === 1 ? "applied" : "idempotent" };
    };
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", close: { state: "closed", outcome: "applied" } });
    value.readCurrentIdentity = async () => {
      throw new Error("The Errand is finalized, so no current identity reads.");
    };
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", close: { state: "closed", outcome: "idempotent" } });
    const landed = { generation: request.identity.generation, landed: { target: request.approvedTarget, mergeCommitSha: oid("d") } };
    expect(closed).toEqual([landed, landed]);
    value.readMerged = async () => ({ merged: true, providerMergeId: null, confirmationDetail: "Host unavailable." });
    value.readGenerationClosed = async generation => generation.claimId === request.identity.claimId;
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", close: { state: "closed", outcome: "idempotent" } });
    expect(closed).toEqual([landed, landed]);
    expect(state.mergeCalls).toBe(1);
  });

  it.each([
    "Exact merged-state confirmation was unavailable: host unavailable",
    "The change-request head moved before exact merge confirmation.",
    undefined,
  ])("leaves a live Errand open until the host confirms its landing commit (%s)", async confirmationDetail => {
    const { value, state } = dependencies();
    const closeGeneration = vi.fn<NonNullable<ErrandMergeDependencies["closeGeneration"]>>()
      .mockResolvedValue({ outcome: "applied" });
    value.closeGeneration = closeGeneration;
    value.readMerged = async () => ({ merged: true, providerMergeId: null, confirmationDetail });
    const stopped = await mergeErrand(request, value);
    expect(closeGeneration).not.toHaveBeenCalled();
    expect(stopped).toMatchObject({ state: "merged", providerMergeId: null, nextAction: "retry",
      continuation: closeRemedy, close: { state: "not-run",
      detail: confirmationDetail ?? "The host did not report the Errand's landing commit.", remedy: closeRemedy } });
    expect(stopped).not.toHaveProperty("continuation.stdin");
    expect(formatErrandMergeResult(stopped, false)).toMatchObject({ stream: "stdout", exitCode: 0,
      text: expect.stringContaining("Next: retry\nRemedy: The pull request has merged. Resolve the reported confirmation condition, "
        + "then close the Errand from its own checkout, or from the primary one if it is gone.\n"
        + `Run: arc errand close example --confirm-foreign-generation ${request.identity.generation} --json`) });
    // the approved request still confirms the landing where a session runs it again
    value.readMerged = async () => ({ merged: true, providerMergeId: oid("c") });
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", close: { state: "closed" } });
    expect(closeGeneration).toHaveBeenCalledOnce();
    expect(state.mergeCalls).toBe(0);
  });

  it("keeps a merge whose close stopped, naming the close, and closes when the merge is run again instead", async () => {
    const { value } = dependencies();
    let refused = true;
    value.closeGeneration = async () => refused ? { outcome: "refused", detail: "The Errand checkout has uncommitted changes." }
      : { outcome: "applied", notice: "The next queued Errand is ready." };
    const stopped = await mergeErrand(request, value);
    expect(stopped).toMatchObject({ state: "merged", nextAction: "retry", close: { state: "blocked",
      detail: "The Errand checkout has uncommitted changes.", remedy: closeRemedy } });
    expect(formatErrandMergeResult(stopped, false)).toMatchObject({ stream: "stdout", exitCode: 0,
      text: expect.stringMatching(/merged: Errand close: The Errand checkout has uncommitted changes\.\nNext: retry\nRemedy: The pull request has merged\. .*\nRun: arc errand close example --confirm-foreign-generation \S+ --json/u) });
    refused = false;
    const settled = await mergeErrand(request, value);
    expect(settled).toMatchObject({ state: "merged", nextAction: "complete", close: { state: "closed" } });
    expect(formatErrandMergeResult(settled, false).text).toContain("The next queued Errand is ready.");
  });

  it.each([
    ["a stopped close's long error", { outcome: "error", detail: "x".repeat(5_000) }, { state: "blocked", detail: "x".repeat(4_096) }],
    ["a stopped close that gave no reason", { outcome: "error", detail: "" }, { state: "blocked", detail: expect.any(String) }],
    ["a finished close's long notice", { outcome: "applied", notice: "x".repeat(5_000) }, { state: "closed", notice: "x".repeat(4_096) }],
  ] as const)("keeps the landing it reports beside %s", async (_label, answer, close) => {
    const { value } = dependencies();
    value.closeGeneration = async () => answer;
    expect(await mergeErrand(request, value)).toMatchObject({ state: "merged", close });
  });

  it("closes after an interrupted close when the merge is run again, without merging twice", async () => {
    const { value, state } = dependencies();
    let interrupted = true;
    value.closeGeneration = async () => {
      if (interrupted) throw new Error("The close was interrupted before it read the Errand identity.");
      return { outcome: "applied" };
    };
    const stopped = await mergeErrand(request, value);
    expect(stopped).toMatchObject({ state: "merged", close: { state: "blocked",
      detail: "The close was interrupted before it read the Errand identity." } });
    interrupted = false;
    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "merged", close: { state: "closed", outcome: "applied" } });
    expect(state.mergeCalls).toBe(1);
  });

  it("never closes a generation claimed under the slug since the merge", async () => {
    const { value, state } = dependencies();
    state.merged = true;
    const later = { ...request.identity, claimId: "later-claim", generation: `errand-v1/${request.identity.slug}/later-claim` };
    value.readCurrentIdentity = async () => later;
    let closes = 0;
    value.closeGeneration = async () => {
      closes++;
      return { outcome: "applied" };
    };
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", close: { state: "not-run",
      detail: expect.stringContaining(later.generation) } });
    expect(closes).toBe(0);
  });

  it("returns a typed failure when the current Errand identity is unavailable", async () => {
    const { value, state } = dependencies();
    value.readCurrentIdentity = async () => {
      throw new Error("The entering Errand identity could not be resolved.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "identity-observation-failed",
      detail: "The entering Errand identity could not be resolved.",
      coordinates: { observedTarget: null, observedBaseOid: null },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("invalidates approval when the current Errand generation is known to have changed", async () => {
    const { value, state } = dependencies();
    value.readCurrentIdentity = async () => {
      throw new IntegrationBindingChangedError("identity", "The current Errand generation changed.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "request-approval",
      reason: "identity-moved",
      approvalAskedAgain: { status: "observed", value: 1, changed: ["target"] },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("invalidates approval when an authoritative host read no longer finds the bound request", async () => {
    const { value, state } = dependencies();
    value.refreshTarget = async () => {
      throw new IntegrationBindingChangedError("target", "The approved change request is no longer open.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "request-approval",
      reason: "target-moved",
      approvalAskedAgain: { status: "observed", value: 1, changed: ["target"] },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("keeps a later unavailable identity read distinct from a provider failure", async () => {
    const { value, state } = dependencies();
    let reads = 0;
    value.readCurrentIdentity = async () => {
      reads += 1;
      if (reads === 2) throw new Error("The identity observation is unavailable.");
      return request.identity;
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "identity-observation-failed",
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("retains approval and the lock when required checks are pending", async () => {
    const { value, state } = dependencies();
    value.observeChecks = async () => ({
      schemaVersion: 1,
      mode: "review-checks-observe",
      repository: approvedTarget.repository,
      pullRequest: approvedTarget.pullRequest,
      headSha: approvedTarget.headSha,
      state: "pending",
      nextAction: "retry",
      checks: [{ name: "merge-ok", state: "pending" }],
      diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
    });
    // a branch that names no check leaves the pull request's own runs to decide
    const hostMerge = { ...allowingHost, openPorts: () => hostAnswering(allowed, namesNoCheck) };

    await expect(mergeErrand(request, { ...value, hostMerge })).resolves.toMatchObject({
      state: "awaiting-checks",
      nextAction: "retry",
      reason: "checks-pending",
      availabilityCause: null,
      checks: [{ name: "merge-ok", state: "pending" }],
      diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
      approvalAskedAgain: { status: "observed", value: 0 },
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", "example", "-", "--json"],
          stdin: request,
        },
      },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("invalidates a stale head in the check evidence before mutation", async () => {
    const { value, state } = dependencies();
    value.observeChecks = async () => RequiredChecksObservationResultSchema.parse({
      schemaVersion: 1,
      mode: "review-checks-observe",
      repository: approvedTarget.repository,
      pullRequest: approvedTarget.pullRequest,
      headSha: approvedTarget.headSha,
      state: "stale-target",
      nextAction: "stop",
      actualHeadSha: oid("f"),
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "request-approval",
      reason: "target-moved",
      continuation: {
        kind: "terminal-explanation",
        terminalExplanation: expect.stringContaining("fresh approval"),
      },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("invalidates a changed merge method before mutation", async () => {
    const { value, state } = dependencies();
    value.resolveMergeMethod = async () => ({
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository: approvedTarget.repository,
      stackPosition: "non-delivery",
      state: "validated",
      nextAction: "use-method",
      method: "squash",
      allowedMethods: ["squash"],
      policyFingerprint: digest("e"),
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "request-approval",
      reason: "merge-method-moved",
      approvalAskedAgain: { status: "observed", value: 1, changed: ["method"] },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("returns typed unavailable drift evidence before mutation", async () => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => ({
      status: "unavailable",
      target: approvedTarget,
      baseOid: null,
      detail: "The exact base observation was unavailable.",
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "drift-observation-failed",
      detail: "The exact base observation was unavailable.",
      coordinates: { observedBaseOid: null, observedTarget: approvedTarget },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it.each([
    ["reconcile-base", "reconcile-base", "base-reconcile-required"],
    ["reconcile-regenerable", "reconcile-regenerable", "regenerable-reconcile-required"],
  ] as const)("returns %s from the shared final plan", async (stateName, nextAction, reason) => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => composeErrandFinalPlan({
      target: approvedTarget,
      baseBranch: "main",
      drift: {
        verdict: "reconcile", baseOid: oid("b"), headOid: approvedTarget.headSha,
        movement: stateName === "reconcile-regenerable" ? "disjoint" : "overlapping",
        integrationEvidence: {
          coverage: "complete", scannedCommitCount: 1, events: [], unclassifiedCommitCount: 0,
          truncated: false, limitations: [],
        },
        overlap: { status: "available", substantivePaths: [], regenerablePaths: [".arc/backlog/ROADMAP.md"] },
      },
      feasibility: stateName === "reconcile-regenerable"
        ? {
            state: "regenerable-conflict", base: oid("b"), head: approvedTarget.headSha,
            paths: [".arc/backlog/ROADMAP.md"],
          }
        : directPlan().observation.feasibility,
      admission: stateName === "reconcile-regenerable"
        ? {
            ...directPlan().observation.admission, state: "refused", condition: "not-mergeable", detail: "Conflicted.",
          }
        : {
            ...directPlan().observation.admission, state: "unresolved", condition: "stale-base-test-merge",
            detail: "The test merge covers a different base.",
          },
    });

    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({
      state: stateName,
      nextAction,
      reason,
      detail: expect.stringContaining(stateName === "reconcile-regenerable" ? "regenerable-conflict" : "overlapping"),
      coordinates: { observedBaseOid: oid("b"), observedTarget: approvedTarget },
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", identity.slug, "-", "--json"],
          stdin: { kind: "reconcile-base", request, expectedBase: oid("b"), manual: stateName === "reconcile-regenerable" },
        },
      },
    });
    if (result.state !== "reconcile-base" && result.state !== "reconcile-regenerable") throw new Error("Expected the reconcile");
    if (result.continuation.kind !== "remedy") throw new Error("Expected the exact reconcile request");
    expect(ErrandBaseReconcileInputSchema.parse(result.continuation.remedy.stdin)).toMatchObject({ kind: "reconcile-base" });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it.each([
    {
      overlap: { status: "ambiguous" },
      coverage: "complete",
      expected: {
        state: "reconcile-base",
        nextAction: "reconcile-base",
        reason: "base-reconcile-required",
        detail: expect.stringContaining("ambiguous merge base"),
        continuation: {
          kind: "remedy",
          remedy: {
            argv: ["arc", "errand", "merge", identity.slug, "-", "--json"],
            stdin: { kind: "reconcile-base", request, expectedBase: oid("b"), manual: false },
          },
        },
      },
    },
    {
      overlap: { status: "ambiguous" },
      coverage: "partial",
      expected: {
        state: "reconcile-base",
        nextAction: "reconcile-base",
        reason: "base-reconcile-required",
        detail: expect.stringContaining("ambiguous merge base"),
        continuation: {
          kind: "remedy",
          remedy: {
            argv: ["arc", "errand", "merge", identity.slug, "-", "--json"],
            stdin: { kind: "reconcile-base", request, expectedBase: oid("b"), manual: false },
          },
        },
      },
    },
    {
      overlap: { status: "unrelated" },
      coverage: "complete",
      expected: {
        state: "conflict",
        nextAction: "stop",
        reason: "unsafe-reconcile",
        detail: expect.stringContaining("no common ancestor"),
        continuation: { kind: "terminal-explanation" },
      },
    },
    {
      overlap: { status: "unavailable", reason: "merge-base-failed" },
      coverage: "complete",
      expected: {
        state: "operation-failed",
        nextAction: "retry",
        reason: "drift-observation-failed",
        detail: "Base movement is unknown.",
        continuation: { kind: "remedy", remedy: { stdin: request } },
      },
    },
  ] as const)("handles $overlap.status overlap with $coverage integration evidence", async ({ overlap, coverage, expected }) => {
    const { value, state } = dependencies();
    const { feasibility, admission } = directPlan().observation;
    value.readFinalPlan = async () => composeErrandFinalPlan({
      target: approvedTarget,
      baseBranch: "main",
      drift: {
        verdict: "reconcile", baseOid: oid("b"), headOid: approvedTarget.headSha,
        movement: "unknown",
        integrationEvidence: {
          coverage, scannedCommitCount: 1, events: [], unclassifiedCommitCount: 0,
          truncated: false, limitations: [],
        },
        overlap,
      },
      feasibility,
      admission,
    });

    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({ ...expected, coordinates });
    expect(result).not.toHaveProperty("applicability");
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("reconciles a substantive overlap the host would merge", async () => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => composeErrandFinalPlan({
      target: approvedTarget,
      baseBranch: "main",
      drift: {
        verdict: "reconcile", baseOid: oid("b"), headOid: approvedTarget.headSha, movement: "overlapping",
        integrationEvidence: {
          coverage: "complete", scannedCommitCount: 1, events: [], unclassifiedCommitCount: 0,
          truncated: false, limitations: [],
        },
        overlap: { status: "available", substantivePaths: ["eslint.config.js"], regenerablePaths: [] },
      },
      feasibility: directPlan().observation.feasibility,
      admission: directPlan().observation.admission,
    });

    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({
      state: "reconcile-base",
      nextAction: "reconcile-base",
      detail: expect.stringContaining("overlapping"),
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", identity.slug, "-", "--json"],
          stdin: { kind: "reconcile-base", request, expectedBase: oid("b"), manual: false,
            plan: { rule: "overlapping", movement: "overlapping" } },
        },
      },
    });
    expect(result).not.toHaveProperty("applicability");
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("merges across disjoint movement without reconciliation while GitHub's test merge lags the base", async () => {
    const { value, state } = dependencies();
    const host = githubMergeLag({
      repository: approvedTarget.repository, changeRequest: approvedTarget.pullRequest,
      baseRef: approvedTarget.baseRef, base: oid("b"), head: approvedTarget.headSha,
    });
    value.readFinalPlan = async () => composeErrandFinalPlan({
      target: approvedTarget,
      baseBranch: "main",
      drift: {
        verdict: "clean", baseOid: oid("b"), headOid: approvedTarget.headSha, movement: "disjoint",
        integrationEvidence: {
          coverage: "complete", scannedCommitCount: 1, events: [], unclassifiedCommitCount: 0,
          truncated: false, limitations: [],
        },
        overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
      },
      feasibility: directPlan().observation.feasibility,
      admission: await host.observe(),
    });
    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({ state: "merged", approvedTarget, approvalAskedAgain: { value: 0 } });
    expect(state).toEqual({ held: false, merged: true, mergeCalls: 1 });
    expect(host.reads()).toBe(1);
  });

  it("returns unresolved host admission as a retryable exact request", async () => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => ({
      ...directPlan(),
      plan: { state: "blocked", reason: "host-pending", detail: "Host admission is still computing." },
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "host-pending",
      nextAction: "retry",
      reason: "host-admission-unresolved",
      detail: "Host admission is still computing.",
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", "example", "-", "--json"],
          stdin: request,
        },
      },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it.each([
    [
      { state: "blocked", reason: "host-refused", detail: "Configured policy refused the merge." } as const,
      "host-refused",
      "host-refused",
      "remedy",
    ],
    [
      { state: "blocked", reason: "conflict", paths: ["src/index.ts"] } as const,
      "conflict",
      "substantive-conflict",
      "terminal-explanation",
    ],
    [
      { state: "blocked", reason: "base-unrelated", detail: "The base and the head share no history." } as const,
      "conflict",
      "unsafe-reconcile",
      "terminal-explanation",
    ],
  ] as const)("projects a blocked final plan as %s", async (plan, stateName, reason, continuationKind) => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => ({
      ...directPlan(),
      plan: "paths" in plan ? { ...plan, paths: [...plan.paths] } : plan,
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: stateName,
      nextAction: stateName === "host-refused" ? "retry" : "stop",
      reason,
      coordinates: { observedBaseOid: oid("b"), observedTarget: approvedTarget },
      continuation: { kind: continuationKind },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it.each([
    [undefined, "Resolve the refusal, then retry the same approved request"],
    ["head-moved", "or recompose over the head it now carries, then retry the same approved request"],
    ["not-mergeable", "resolve the conflicts the host reports, then retry the same approved request"],
  ] as const)("keys a host admission refusal's continuation on its %s condition", async (condition, correction) => {
    const reapproval = " if the head is unchanged, or compose a new request and obtain fresh approval if the correction "
      + "moved it";
    const { value, state } = dependencies();
    value.readFinalPlan = async () => ({
      ...directPlan(),
      observation: {
        ...directPlan().observation,
        admission: {
          repository: approvedTarget.repository,
          changeRequest: approvedTarget.pullRequest,
          baseRef: approvedTarget.baseRef,
          base: oid("b"),
          head: approvedTarget.headSha,
          state: "refused",
          detail: "The host refused the merge.",
          ...(condition === undefined ? {} : { condition }),
        },
      },
      plan: { state: "blocked", reason: "host-refused", detail: "The host refused the merge." },
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "host-refused",
      nextAction: "retry",
      continuation: {
        kind: "remedy",
        remedy: {
          text: expect.stringContaining(`${correction}${reapproval}`),
          argv: ["arc", "errand", "merge", "example", "-", "--json"],
          stdin: request,
        },
      },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it.each([true, false])("routes an exact planning conflict to the manual base merge (integration evidence complete: %s)",
    async (integrationEvidenceComplete) => {
    const { value, state } = dependencies();
    value.readFinalPlan = async () => ({
      ...directPlan(),
      observation: { ...directPlan().observation, movement: "overlapping", integrationEvidenceComplete,
        feasibility: { state: "substantive-conflict", base: oid("b"), head: approvedTarget.headSha,
          paths: ["src/index.ts"] } },
      plan: { state: "blocked", reason: "conflict", paths: ["src/index.ts"] },
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "conflict",
      nextAction: "stop",
      reason: "substantive-conflict",
      paths: ["src/index.ts"],
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", "example", "-", "--json"],
          stdin: { kind: "reconcile-base", request, expectedBase: oid("b"), manual: true },
        },
      },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
    });

  it("reports a merge the host confirmed without a landing, and leaves the close to the command that reads one", async () => {
    const { value, state } = dependencies();
    const closeGeneration = vi.fn(value.closeGeneration);
    value.closeGeneration = closeGeneration;
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "merge-outcome-unknown", target, hostMerged: true, mutationDetail: "merged", confirmationDetail: "The read timed out." };
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged", providerMergeId: null, nextAction: "retry",
      close: { state: "not-run", detail: "The read timed out.", remedy: closeRemedy }, continuation: closeRemedy });
    expect(closeGeneration).not.toHaveBeenCalled();
    expect(state.mergeCalls).toBe(1);
  });

  it("preserves approval without re-locking when the merge outcome is unknown", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return {
        state: "merge-outcome-unknown",
        target,
        mutationDetail: "The host request timed out.",
        confirmationDetail: "Exact merge confirmation was unavailable.",
      };
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "merge-outcome-unknown",
      nextAction: "retry",
      reason: "mutation-outcome-unknown",
      mutationDetail: "The host request timed out.",
      confirmationDetail: "Exact merge confirmation was unavailable.",
      approvalAskedAgain: { status: "observed", value: 0 },
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", "example", "-", "--json"],
          stdin: request,
        },
      },
    });
    expect(state).toEqual({ held: false, merged: false, mergeCalls: 1 });
  });

  it("re-holds the moved target after a definitive head-moved result", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return {
        state: "head-moved",
        target,
        actualHead: oid("f"),
        detail: "The change-request head moved before the host merge.",
      };
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "request-approval",
      reason: "target-moved",
      detail: "The change-request head moved before the host merge.",
      coordinates: {
        observedTarget: { ...approvedTarget, headSha: oid("f") },
        observedBaseOid: oid("b"),
      },
      approvalAskedAgain: { status: "observed", value: 1, changed: ["head"] },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
  });

  it("reclassifies a definitive host refusal and re-holds the exact target", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "refused", target, detail: "Configured host policy refused the merge." };
    };
    value.readFinalPlan = async (_target, override) => override?.state === "refused"
      ? {
          ...directPlan(),
          observation: {
            ...directPlan().observation,
            admission: {
              state: "refused",
              repository: approvedTarget.repository,
              changeRequest: approvedTarget.pullRequest,
              baseRef: approvedTarget.baseRef,
              base: oid("b"),
              head: approvedTarget.headSha,
              detail: override.detail,
            },
          },
          plan: { state: "blocked", reason: "host-refused", detail: override.detail },
        }
      : directPlan();

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "host-refused",
      nextAction: "retry",
      reason: "host-refused",
      detail: "Configured host policy refused the merge.",
      coordinates: { observedTarget: approvedTarget, observedBaseOid: oid("b") },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
  });

  it.each(["refused", "base-currentness-required"] as const)(
    "reobserves the approved Errand when the base moves during %s",
    async (outcome) => {
      const { value, state } = dependencies();
      const merge = value.mergePinned;
      value.mergePinned = async (target, method) => {
        if (state.mergeCalls > 0) return merge(target, method);
        state.mergeCalls += 1;
        return outcome === "refused"
          ? { state: "refused", target, detail: "The host refused the merge." }
          : { state: "base-currentness-required", target, detail: "The host requires the current base." };
      };
      value.readFinalPlan = async (_target, override) => {
        if (state.mergeCalls === 0) return directPlan();
        const moved = directPlan();
        const baseOid = oid("d");
        return {
          ...moved,
          baseOid,
          observation: {
            ...moved.observation,
            movement: "overlapping",
            feasibility: { state: "clean", base: baseOid, head: approvedTarget.headSha },
            admission: {
              ...moved.observation.admission,
              ...override,
              repository: approvedTarget.repository,
              changeRequest: approvedTarget.pullRequest,
              base: baseOid,
              head: approvedTarget.headSha,
            },
          },
          plan: override?.state === "refused"
            ? { state: "blocked", reason: "host-refused", detail: override.detail }
            : override === undefined ? moved.plan
              : { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
        } as ErrandMergeFinalPlan;
      };

      await expect(mergeErrand(request, value)).resolves.toMatchObject({
        state: "merge-retry",
        nextAction: "retry",
        reason: "base-observation-changed",
        detail: expect.stringContaining("base moved"),
        coordinates: { observedTarget: approvedTarget, observedBaseOid: oid("d") },
        continuation: { kind: "remedy", remedy: { stdin: request } },
      });
      expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
      await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged" });
    },
  );

  it("re-holds when refusal reclassification is unavailable", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "refused", target, detail: "The host refused the merge." };
    };
    value.readFinalPlan = async (_target, override) => {
      if (override !== undefined) throw new Error("Final coordinate observation failed.");
      return directPlan();
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "drift-observation-failed",
      detail: "The host refused the merge. ARC could not plan the merge again: Final coordinate observation failed.",
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
  });

  it("returns a planner-authorized reconcile after host currentness refusal and re-holds", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "base-currentness-required", target, detail: "The host requires the current base." };
    };
    value.readFinalPlan = async (_target, override) => override?.state === "base-currentness-required"
      ? {
          ...directPlan(),
          observation: {
            ...directPlan().observation,
            movement: "overlapping",
            admission: {
              state: "base-currentness-required",
              repository: approvedTarget.repository,
              changeRequest: approvedTarget.pullRequest,
              baseRef: approvedTarget.baseRef,
              base: oid("b"),
              head: approvedTarget.headSha,
              detail: override.detail,
            },
          },
          plan: { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
        }
      : directPlan();

    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({
      state: "reconcile-base",
      nextAction: "reconcile-base",
      reason: "base-reconcile-required",
      coordinates: { observedTarget: approvedTarget, observedBaseOid: oid("b") },
      continuation: {
        kind: "remedy",
        remedy: {
          argv: ["arc", "errand", "merge", identity.slug, "-", "--json"],
          stdin: { kind: "reconcile-base", request, expectedBase: oid("b"), manual: false,
            plan: { rule: "base-currentness-required", movement: "overlapping" } },
        },
      },
    });
    expect(result).not.toHaveProperty("applicability");
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
  });

  it("keeps the approval after host currentness when exact overlap is unavailable", async () => {
    const { value, state } = dependencies();
    const merge = value.mergePinned;
    value.readClosure = async () => ({ blockers: [], retired: [] });
    value.mergePinned = async (target, method) => {
      if (state.mergeCalls > 0) return merge(target, method);
      state.mergeCalls += 1;
      return { state: "base-currentness-required", target, detail: "The host requires the current base." };
    };
    value.readFinalPlan = async (_target, override) => override === undefined ? directPlan() : composeErrandFinalPlan({
      target: approvedTarget,
      baseBranch: "main",
      drift: {
        verdict: "reconcile", baseOid: oid("b"), headOid: approvedTarget.headSha,
        movement: "unknown",
        integrationEvidence: {
          coverage: "complete", scannedCommitCount: 1, events: [{ commits: [oid("b")], proof: "topology" }],
          unclassifiedCommitCount: 0, truncated: false, limitations: [],
        },
        overlap: { status: "unavailable", reason: "merge-base-failed" },
      },
      feasibility: directPlan().observation.feasibility,
      admission: {
        repository: approvedTarget.repository, changeRequest: approvedTarget.pullRequest, baseRef: approvedTarget.baseRef,
        base: oid("b"), head: approvedTarget.headSha, ...override,
      },
    });

    const result = await mergeErrand(request, value);
    expect(result).toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "drift-observation-failed",
      detail: "The host requires the current base. ARC could not plan the merge again: Base movement is unknown.",
      continuation: { kind: "remedy", remedy: { stdin: request } },
    });
    expect(result).not.toHaveProperty("applicability");
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
    await expect(mergeErrand(request, value)).resolves.toMatchObject({ state: "merged" });
  });

  it.each<{ plan: CheckpointMovementPlan; explanation: string }>([
    { plan: { state: "blocked", reason: "base-unrelated", detail: "The two share no history." }, explanation: "The two share no history." },
    { plan: { state: "blocked", reason: "conflict", paths: ["a.ts"] }, explanation: "the base or the merge could not be read, the two share no history, or they conflict." },
  ])("says why a base the host requires cannot be merged in when the plan is $plan", async ({ plan, explanation }) => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "base-currentness-required", target, detail: "The host requires the current base." };
    };
    value.readFinalPlan = async (_target, override) => override?.state === "base-currentness-required"
      ? { ...directPlan(), plan }
      : directPlan();

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "stop",
      reason: "provider-operation-failed",
      detail: `The host requires the current base, but ARC could not safely merge it in: ${explanation}`,
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
  });

  it("re-holds after a definitive provider operation failure", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "operation-failed", target, detail: "The provider rejected the request before mutation." };
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "provider-operation-failed",
      detail: "The provider rejected the request before mutation.",
      coordinates: { observedTarget: approvedTarget, observedBaseOid: oid("b") },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 1 });
  });

  it("returns a typed lock failure when the exact hold cannot be released", async () => {
    const { value, state } = dependencies();
    value.releaseLock = async () => ({
      state: "blocked", diagnostics: [{ code: "transition-failed", message: "The release transition failed." }],
    });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "lock-operation-failed",
      detail: "The exact Errand merge lock could not be released.",
      diagnostics: [{ code: "transition-failed", message: "The release transition failed." }],
      coordinates: { observedTarget: approvedTarget, observedBaseOid: oid("b") },
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("re-holds and types an unexpected lock-release exception", async () => {
    const { value, state } = dependencies();
    value.releaseLock = async () => {
      state.held = false;
      throw new Error("The lock transition response was malformed.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "lock-operation-failed",
      detail: "The lock transition response was malformed.",
    });
    expect(state).toEqual({ held: true, merged: false, mergeCalls: 0 });
  });

  it("reports the re-hold failure after a definitively unapproved exit", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => {
      state.mergeCalls += 1;
      return { state: "operation-failed", target, detail: "The provider refused before mutation." };
    };
    value.holdLock = async () => ({ state: "blocked" });

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "lock-operation-failed",
      detail: expect.stringContaining("may still be unlocked"),
      coordinates: { observedTarget: approvedTarget, observedBaseOid: oid("b") },
    });
    expect(state).toEqual({ held: false, merged: false, mergeCalls: 1 });
  });

  it("confirms exact success after an unexpected mutating adapter exception", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async () => {
      state.mergeCalls += 1;
      state.merged = true;
      throw new Error("The provider response was malformed.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "merged",
      nextAction: "complete",
      providerMergeId: oid("d"),
    });
    expect(state).toEqual({ held: false, merged: true, mergeCalls: 1 });
  });

  it("preserves approval when an unexpected mutating exception cannot be confirmed", async () => {
    const { value, state } = dependencies();
    let initialRead = true;
    value.readMerged = async () => {
      if (initialRead) {
        initialRead = false;
        return { merged: false, providerMergeId: null };
      }
      throw new Error("Exact confirmation was unavailable.");
    };
    value.mergePinned = async () => {
      state.mergeCalls += 1;
      throw new Error("The provider response was malformed.");
    };

    await expect(mergeErrand(request, value)).resolves.toMatchObject({
      state: "merge-outcome-unknown",
      nextAction: "retry",
      reason: "mutation-outcome-unknown",
      mutationDetail: "The provider response was malformed.",
      confirmationDetail: "Exact confirmation was unavailable.",
    });
    expect(state).toEqual({ held: false, merged: false, mergeCalls: 1 });
  });
});


it.each([
  [null, [], "merged", "unreported"], ["workflow_dispatch", [], "merged", "unreported"],
  [null, ["ci-ok"], "awaiting-checks", "pending"], ["pull_request", [], "merged", "green"],
] as const)("lets the Errand merge observe %s checks with %j configured before landing", async (event, contexts, state, checks) => {
  const { value, state: effects } = dependencies();
  const runner = publishedCheckHost({ contexts: [...contexts], runs: () => event === null ? [] : [pullRequestRun({ event })],
    mergeState: () => state === "merged" ? "clean" : "blocked" });
  const cwd = await mkdtemp(join(tmpdir(), "arc-errand-checks-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "review.checks_await_initial_poll_interval_seconds: 1\n");
  const composed = createErrandMergeDependencies({ cwd, exec: scriptGitExec([]).exec,
    slug: identity.slug, identity: "andrew", hostedRunner: runner });
  const result = await mergeErrand(request, { ...value, observeChecks: composed.observeChecks, hostMerge: composed.hostMerge });
  expect(result).toMatchObject({
    state, ...(state === "awaiting-checks" ? { reason: "checks-pending", checks: [{ name: "ci-ok", state: "pending" }] } : {}),
  });
  expect(effects.mergeCalls).toBe(state === "merged" ? 1 : 0);
  await expect(composed.observeChecks(approvedTarget)).resolves.toMatchObject({ state: checks, ...{
    unreported: { checks: [], detail: HEAD_CHECKS_UNREPORTED_NOTE },
    pending: { checks: [{ name: "ci-ok", state: "pending" }] },
    green: { checks: [{ witness: { event: "pull_request", runId: 151 } }] },
  }[checks] });
});

it("states the tree each run its own check read witnessed exercised, by the checkpoint's rule", async () => {
  const { value } = dependencies();
  const base = oid("b");
  const runner = publishedCheckHost({ contexts: [], runs: () => [pullRequestRun({ pull_requests: [{ number: 42,
    head: { sha: approvedTarget.headSha }, base: { sha: base, repo: { id: 49 } } }] })] });
  const cwd = await mkdtemp(join(tmpdir(), "arc-errand-runs-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "review.checks_await_initial_poll_interval_seconds: 1\n");
  const { exec, calls } = scriptGitExec([
    { match: ["merge-base", "--is-ancestor", base, approvedTarget.headSha], responses: [{ stdout: "", stderr: "" }] },
    { match: ["rev-parse", "--verify", `${approvedTarget.headSha}^{tree}`], responses: [{ stdout: `${oid("7")}\n`, stderr: "" }] },
  ]);
  const composed = createErrandMergeDependencies({ cwd, exec, slug: identity.slug, identity: "andrew", hostedRunner: runner });
  const result = await mergeErrand(request, { ...value, observeChecks: composed.observeChecks, observeHostRuns: composed.observeHostRuns });
  expect(result).toMatchObject({ state: "merged",
    hostRuns: [{ runId: 151, workflowId: 73, attempt: 1, baseSha: base, tree: { state: "head", oid: oid("7") } }] });
  expect(calls.map(call => call.args[0])).toEqual(["merge-base", "rev-parse"]);
});

it("states no tree where the run read no checks, as a replay of a landed Errand does", async () => {
  const { value, state } = dependencies();
  state.merged = true;
  value.observeHostRuns = async () => {
    throw new Error("a landed Errand's replay reads no checks, so it has no runs to state");
  };
  const result = await mergeErrand(request, value);
  expect(result).toMatchObject({ state: "merged" });
  expect(result).not.toHaveProperty("hostRuns");
});
