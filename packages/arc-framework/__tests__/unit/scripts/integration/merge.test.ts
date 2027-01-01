/** Pinned integration merge behavior and fail-closed exits. */

import { storeRepairCases } from "../../../fixtures/store-repair-remedies.js";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { readCommandResult } from "../../../../src/handlers/command-result-reading.js";
import { checkpointIntegration } from "../../../../src/scripts/integration/checkpoint.js";
import { continueCheckpoint } from "../../../../src/scripts/integration/checkpoint-continuation.js";
import { approvedUnit } from "../../../helpers/approved-merge.js";
import { allowingHost, checkpointDependencies, checkReading, checksReader } from "../../../helpers/integration-checkpoint.js";

import {
  mergeIntegration,
  type IntegrationFinalPlan,
  type IntegrationMergeDependencies,
  type IntegrationMergeTarget,
} from "../../../../src/scripts/integration/merge.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { BaseMergeInputSchema } from "../../../../src/scripts/base/merge.js";
import { IntegrationCheckpointCompositionRecordSchema, persistIntegrationCheckpointComposition,
  readIntegrationCheckpointComposition } from "../../../../src/scripts/integration/checkpoint-store.js";
import { createIntegrationMergeDependencies } from "../../../../src/scripts/integration/merge-composition.js";
import type { CheckpointMovementPlan } from "../../../../src/scripts/integration/checkpoint.js";
import { createStoreLifecycleStorage } from "../../../../src/lib/store/lifecycle-storage.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/index.js";
import { writeMetaPriority } from "../../../../src/lib/store/kinds/meta/writers.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { adversarialPassFixture } from "../../../fixtures/review-adversarial-pass.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";
import { composeCanonicalSettlementPlan } from "../../../../src/scripts/integration/settlement-plan.js";
import { ProjectIdentityError } from "../../../../src/lib/store/project-identity.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
import { FrontlineReviewWorkError } from "../../../../src/lib/store/kinds/review/stored-frontline.js";
import { frontlineSettlementCheckpoint } from "../../../fixtures/stored-frontline/checkpoints.js";
import { responsePolicyRequestFixture } from "../../../fixtures/review-response-policy.js";
import { approveDispositionState, createDispositionSet, proposeDispositionSet } from
  "../../../../src/scripts/review-gate/core/dispositions.js";
import { composeReviewResponseSettlementAction } from "../../../../src/scripts/review-gate/core/response-plan.js";
import { bindReviewSourceReference } from "../../../../src/scripts/review-gate/core/review-source-reference.js";
import { ChangeRequestMergeObservationSchema } from "../../../../src/scripts/review-gate/change-request.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const checkpointHandle = `checkpoint-v1:${oid("c")}:${digest("e")}`;

function directFinalPlan(
  target: IntegrationMergeTarget,
): Extract<IntegrationFinalPlan, { status: "available" }> {
  const baseOid = oid("b");
  return {
    status: "available",
    target,
    baseOid,
    observation: {
      movement: "disjoint",
      integrationEvidenceComplete: true,
      feasibility: { state: "clean", base: baseOid, head: target.headSha },
      admission: {
        state: "mergeable",
        repository: target.repository,
        changeRequest: target.pullRequest,
        baseRef: target.baseRef,
        base: baseOid,
        head: target.headSha,
      },
    },
    plan: { state: "proceed" },
  };
}

function dependencies() {
  const state = { held: true, merged: false };
  const value: IntegrationMergeDependencies = {
    readCheckpoint: async () => IntegrationCheckpointCompositionRecordSchema.parse({
      schemaVersion: 1,
      semanticsVersion: "integration-checkpoint-composition/v1",
      checkpointId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
      workUnit: "example",
      approvedHead: oid("c"),
      target: {
        repository: "owner/repo",
        pullRequest: 42,
        baseRef: "main",
        headRef: "feat/example",
        headSha: oid("c"),
      },
      lifecycleVersion: "meta-example:v1",
      settlementPlan: composeCanonicalSettlementPlan([]),
      mergeMethod: {
        schemaVersion: 1,
        mode: "review-merge-method-resolve",
        repository: "owner/repo",
        stackPosition: "top",
        state: "validated",
        nextAction: "use-method",
        method: "merge",
        allowedMethods: ["merge"],
        policyFingerprint: digest("d"),
      },
      compositionDigest: digest("e"),
    }),
    executeSettlement: async () => ({ state: "settled", completedActions: 0 }),
    readStatus: async () => ({
      actualHead: oid("c"),
      lifecycleComplete: true,
      lifecycleVersion: "meta-example:v1",
      target: {
        repository: "owner/repo",
        pullRequest: 42,
        baseRef: "main",
        headRef: "feat/example",
        headSha: oid("c"),
      },
    }),
    readMerged: async () => state.merged
      ? { merged: true, providerMergeId: "merge-123" } : { merged: false, providerMergeId: null },
    readConfiguredBase: async () => "main",
    refreshTarget: async (target) => target,
    releaseLock: async () => {
      state.held = false;
      return { state: "released" };
    },
    holdLock: async () => {
      state.held = true;
      return { state: "held" };
    },
    createLockRequest: async (target) => MergeLockTransitionRequestSchema.parse({
      schemaVersion: 1,
      treeRoot: "/candidate",
      target: {
        repository: (target?.repository ?? "owner/repo"),
        pullRequest: (target?.pullRequest ?? 42),
        headSha: (target?.headSha ?? oid("c")),
      },
      vehicle: { kind: "work-unit", slug: "example", archiveCadence: "with-integration" },
    }),
    observeChecks: async () => ({
      schemaVersion: 1,
      mode: "review-checks-observe",
      repository: "owner/repo",
      pullRequest: 42,
      headSha: oid("c"),
      state: "not-required",
      nextAction: "complete",
      checks: [],
    }),
    hostMerge: allowingHost,
    resolveMergeMethod: async (_repository, stackPosition) => ({
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository: "owner/repo",
      stackPosition,
      state: "validated",
      nextAction: "use-method",
      method: "merge",
      allowedMethods: ["merge"],
      policyFingerprint: digest("d"),
    }),
    readFinalPlan: async (target, admissionOverride) => {
      const direct = directFinalPlan(target);
      if (admissionOverride === undefined) return direct;
      const observation = {
        ...direct.observation,
        admission: {
          ...admissionOverride,
          repository: target.repository,
          changeRequest: target.pullRequest,
          base: direct.baseOid,
          head: target.headSha,
        },
      };
      return {
        ...direct,
        observation,
        plan: admissionOverride.state === "refused"
          ? { state: "blocked", reason: "host-refused", detail: admissionOverride.detail }
          : { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
      } as IntegrationFinalPlan;
    },
    mergePinned: async (target) => {
      state.merged = true;
      return { state: "merged", target, providerMergeId: "merge-123" };
    },
  };
  return { value, state };
}

const request = { schemaVersion: 1 as const, workUnit: "example", checkpointHandle };

async function storedLifecycleMerge() {
  const root = await mkdtemp(join(tmpdir(), "arc-merge-lifecycle-"));
  onTestFinished(async () => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".arc/system"), { recursive: true });
  await writeFile(join(root, ".arc/system/arc-config.yml"), "archive.cadence: manual\n");
  const h = createLifecycleHarness();
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
  const meta = await h.seed(recordReferences["work-item/meta"](owner),
    makeMetaFixture("example", { state: "Integrating", currentWorkflow: null })
      + "\n## Completion Notes\n\nDelivered the work unit.\n", { kind: "active" });
  const storage = createStoreLifecycleStorage({ store: h.store, checkoutRoot: root });
  let actualHead = oid("c");
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: "feat/example\n", stderr: "" }] },
    { match: ["rev-parse", "HEAD"], responses: [() => ({ stdout: `${actualHead}\n`, stderr: "" })] },
  ]);
  const { value, state } = dependencies();
  const initial = await value.readCheckpoint("example", checkpointHandle);
  if (initial === null) throw new Error("Missing initial checkpoint fixture");
  const { workUnit, approvedHead, target, settlementPlan, mergeMethod } = initial;
  const checkpoint = async (lifecycleVersion: string) => ({ schemaVersion: 1 as const, workUnit,
    checkpointHandle: await persistIntegrationCheckpointComposition({ kind: "workspace", root, workUnit },
      { workUnit, approvedHead, target, settlementPlan, mergeMethod, lifecycleVersion }) });
  value.readCheckpoint = (workUnit, handle) => readIntegrationCheckpointComposition({ kind: "workspace", root, workUnit }, handle);
  value.readStatus = createIntegrationMergeDependencies({ cwd: root, exec, workUnit: "example",
    store: h.store, workItem: meta.reference.owner,
    changeRequestPort: { resolveRepository: async () => target.repository,
      readHeadRef: async () => ({ local: null, remote: target.headSha }), searchByHeadSha: async () => [],
      isAncestor: async () => false,
      listByHead: async () => [{ number: target.pullRequest, url: "https://example.test/owner/repo/pull/42", state: "OPEN",
        baseRefName: target.baseRef, headRefName: target.headRef, headRefOid: target.headSha }] } }).readStatus;
  return { h, meta, storage, value, state, checkpoint, request: await checkpoint(meta.version),
    moveHead: (head: string) => { actualHead = head; } };
}

describe("integration merge lifecycle binding", () => {
  it("invalidates a moved meta record and resumes with a checkpoint of its new version", async () => {
    const t = await storedLifecycleMerge();
    await expect(mergeIntegration(t.request, t.value)).resolves.toMatchObject({ state: "merged" });
    t.state.merged = false;
    const moved = lifecycleSuccess(await t.h.store.write({ action: "put", reference: t.meta.reference,
      expected: t.meta.version, placement: { kind: "active" }, content: writeMetaPriority(t.meta.content, "P1"),
      provenance: { verb: "set-priority", lifecycleAction: "edit" } }));
    await expect(mergeIntegration(t.request, t.value)).resolves.toMatchObject({ state: "invalidated",
      reason: "head-mismatch", nextAction: "checkpoint", payload: { checkpointLifecycleVersion: t.meta.version,
        liveLifecycleVersion: moved.version } });
    expect(t.state).toEqual({ held: true, merged: false });
    if (moved.version === undefined) throw new Error("Missing written meta version");
    await expect(mergeIntegration(await t.checkpoint(moved.version), t.value)).resolves.toMatchObject({ state: "merged" });
  });

  it("invalidates a moved code head independently of the unchanged meta version", async () => {
    const t = await storedLifecycleMerge();
    t.moveHead(oid("d"));
    await expect(mergeIntegration(t.request, t.value)).resolves.toMatchObject({ state: "invalidated",
      reason: "head-mismatch", nextAction: "checkpoint", payload: { actualHead: oid("d"),
        checkpointLifecycleVersion: t.meta.version, liveLifecycleVersion: t.meta.version } });
    expect(t.state).toEqual({ held: true, merged: false });
  });

  it.each(["another meta", "a review record"])("merges when only %s advances the namespace", async (record) => {
    const t = await storedLifecycleMerge();
    const before = await t.storage.readSnapshot();
    if (record === "another meta") await t.h.seedMeta("unrelated");
    else {
      const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "example" });
      await t.h.seed(recordReferences["review/adversarial-pass"](owner, { activity: "draft-readiness", number: 1 }),
        JSON.stringify(adversarialPassFixture()));
    }
    expect((await t.storage.readSnapshot()).version).not.toBe(before.version);
    await expect(mergeIntegration(t.request, t.value)).resolves.toMatchObject({ state: "merged" });
    expect(t.state).toEqual({ held: false, merged: true });
  });

  it("invalidates an old HEAD-bound checkpoint and resumes after checkpointing the meta version", async () => {
    const t = await storedLifecycleMerge();
    await expect(mergeIntegration(await t.checkpoint(oid("c")), t.value)).resolves.toMatchObject({ state: "invalidated",
      reason: "head-mismatch", nextAction: "checkpoint", payload: { checkpointLifecycleVersion: oid("c"),
        liveLifecycleVersion: t.meta.version } });
    expect(t.state).toEqual({ held: true, merged: false });
    await expect(mergeIntegration(t.request, t.value)).resolves.toMatchObject({ state: "merged" });
  });

  it("invalidates an absent meta binding without a parsing failure", async () => {
    const t = await storedLifecycleMerge();
    lifecycleSuccess(await t.h.store.write({ action: "remove", reference: t.meta.reference, expected: t.meta.version,
      provenance: { verb: "remove-meta", lifecycleAction: "edit" } }));
    await expect(mergeIntegration(t.request, t.value)).resolves.toMatchObject({ state: "invalidated",
      reason: "head-mismatch", nextAction: "checkpoint", payload: { liveLifecycleVersion: null } });
    expect(t.state).toEqual({ held: true, merged: false });
  });
});


describe("integration merge", () => {
  it("keeps singleton approval while fresh base evidence calls for a reconcile", async () => {
    const { value, state } = dependencies();
    const readCheckpoint = value.readCheckpoint;
    value.readCheckpoint = async (workUnit, handle) => {
      const checkpoint = await readCheckpoint(workUnit, handle);
      if (checkpoint === null) throw new Error("Missing checkpoint");
      return { ...checkpoint, mergeMethod: { ...checkpoint.mergeMethod, stackPosition: "non-delivery" } };
    };
    const readFinalPlan = value.readFinalPlan;
    value.readFinalPlan = async target => {
      const direct = directFinalPlan(target);
      const baseOid = oid("d");
      return {
        ...direct, baseOid,
        observation: { ...direct.observation, movement: "overlapping",
          feasibility: { state: "clean", base: baseOid, head: target.headSha },
          admission: { ...direct.observation.admission, base: baseOid } },
        plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" },
      };
    };
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked", nextAction: "retry", reason: "base-reconcile-required",
      coordinates: { observedBaseOid: oid("d") },
      remedy: { argv: ["arc", "base", "merge", "--expected-base", oid("d"), "--expected-head", oid("c")] },
      payload: { checkpointHandle },
      approvalAskedAgain: { producer: "arc integrate merge", status: "observed", value: 1, changed: ["head"] },
    });
    expect(state).toEqual({ held: true, merged: false });
    // a retry on the same stale handle asks the same approval again, so it is the same count
    const first = await mergeIntegration(request, value), retried = await mergeIntegration(request, value);
    expect(retried.approvalAskedAgain?.identity).toBe(first.approvalAskedAgain?.identity);
    value.readFinalPlan = readFinalPlan;
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged",
      approvalAskedAgain: { value: 0 } });
  });

  it("keeps the frontline remedy and checkpoint when settlement refuses", async () => {
    const { value, state } = dependencies();
    const error = new FrontlineReviewWorkError("unit");
    value.executeSettlement = async () => { throw error; };
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked", reason: "operation-failed", nextAction: "stop",
      remedy: { text: error.remedy.text, argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("merges only the checkpointed head", async () => {
    const { value, state } = dependencies();

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "merged",
      payload: {
        approvedHead: oid("c"),
        pullRequest: 42,
        target: { repository: "owner/repo", baseRef: "main", headSha: oid("c") },
        providerMergeId: "merge-123",
      },
    });
    expect(state).toEqual({ held: false, merged: true });
  });

  it("re-locks when the persisted checkpoint is missing", async () => {
    const { value, state } = dependencies();
    state.held = false;
    value.readCheckpoint = async () => null;

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      reason: "checkpoint-missing",
      approvalAskedAgain: { status: "unavailable", reason: expect.stringContaining("checkpoint") },
    });
    expect(state.held).toBe(true);
  });

  it("reports success when the host merged before its command failure surfaced", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async () => {
      state.merged = true;
      throw new Error("host command lost its response");
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "merged",
      payload: { approvedHead: oid("c"), pullRequest: 42 },
    });
    expect(state).toEqual({ held: false, merged: true });
  });

  it("converges an already-merged retry before replaying settlement", async () => {
    const { value, state } = dependencies();
    state.merged = true;
    value.executeSettlement = async () => {
      throw new Error("settlement must not replay after the exact target merged");
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "merged",
      payload: { approvedHead: oid("c"), pullRequest: 42 },
      approvalAskedAgain: { status: "observed", value: 0 },
    });
  });

  it("compensates a checkpoint read failure with a lock hold", async () => {
    const { value, state } = dependencies();
    state.held = false;
    value.readCheckpoint = async () => {
      throw new Error("checkpoint storage unavailable");
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      reason: "operation-failed",
    });
    expect(state.held).toBe(true);
  });

  it("refreshes and re-locks the same live change request after a head move", async () => {
    const { value } = dependencies();
    const liveTarget = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("f"),
    };
    const refreshedTarget = { ...liveTarget, headSha: oid("e") };
    let heldTarget: typeof refreshedTarget | undefined;
    value.readStatus = async () => ({
      actualHead: liveTarget.headSha,
      lifecycleComplete: true,
      lifecycleVersion: "meta-example:v1",
      target: liveTarget,
    });
    value.refreshTarget = async (target) => {
      expect(target).toEqual({
        repository: "owner/repo",
        pullRequest: 42,
        baseRef: "main",
        headRef: "feat/example",
        headSha: oid("c"),
      });
      return refreshedTarget;
    };
    value.holdLock = async (target) => {
      heldTarget = target;
      return { state: "held" };
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      reason: "head-mismatch",
    });
    expect(heldTarget).toEqual(refreshedTarget);
  });

  it("re-locks the refreshed live head when an unexpected post-check operation fails", async () => {
    const { value } = dependencies();
    const movedTarget = {
      repository: "owner/repo",
      pullRequest: 42,
      baseRef: "main",
      headRef: "feat/example",
      headSha: oid("f"),
    };
    let heldTarget: typeof movedTarget | undefined;
    value.readFinalPlan = async () => {
      throw new Error("drift reader unavailable");
    };
    let refreshes = 0;
    value.refreshTarget = async (target) => {
      refreshes += 1;
      return refreshes === 1 ? target : movedTarget;
    };
    value.holdLock = async (target) => {
      heldTarget = target;
      return { state: "held" };
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      reason: "operation-failed",
    });
    expect(heldTarget).toEqual(movedTarget);
  });

  it("refuses a configured-base move before releasing the merge lock", async () => {
    const { value, state } = dependencies();
    value.readConfiguredBase = async () => "release";

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      reason: "head-mismatch",
      payload: { configuredBase: "release", targetBase: "main" },
      approvalAskedAgain: { status: "observed", value: 1, changed: ["target"] },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("keeps the lock held when the pull-request head moves after checks complete", async () => {
    const { value, state } = dependencies();
    value.refreshTarget = async (target) => ({ ...target, headSha: oid("f") });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      reason: "head-mismatch",
      payload: { approvedHead: oid("c"), actualHead: oid("f") },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("keeps the lock held when the configured base moves after checks complete", async () => {
    const { value, state } = dependencies();
    let reads = 0;
    value.readConfiguredBase = async () => {
      reads += 1;
      return reads === 1 ? "main" : "release";
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      reason: "head-mismatch",
      payload: { configuredBase: "release", targetBase: "main" },
    });
    expect(reads).toBe(2);
    expect(state).toEqual({ held: true, merged: false });
  });

  it("invalidates and re-locks when the checks observation sees a moved head", async () => {
    const { value, state } = dependencies();
    state.held = false;
    value.observeChecks = async () => ({
      schemaVersion: 1,
      mode: "review-checks-observe",
      repository: "owner/repo",
      pullRequest: 42,
      headSha: oid("c"),
      state: "stale-target",
      nextAction: "stop",
      actualHeadSha: oid("f"),
    });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "checkpoint",
      reason: "head-mismatch",
      payload: { approvedHead: oid("c"), actualHead: oid("f") },
      approvalAskedAgain: { status: "observed", value: 1, changed: ["head"] },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("returns an opaque host refusal without selecting reconciliation and re-locks the candidate", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => ({
      state: "refused",
      target,
      detail: "The host rejected the exact merge without establishing a stricter cause.",
    });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "host-refused",
      payload: {
        target: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: oid("c"),
        },
        detail: "The host rejected the exact merge without establishing a stricter cause.",
      },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("preserves approval and does not re-lock when the mutating outcome is unknown", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => ({
      state: "merge-outcome-unknown",
      target,
      mutationDetail: "The mutating request timed out.",
      confirmationDetail: "The exact merged state could not be read.",
    });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "retry",
      reason: "merge-outcome-unknown",
      payload: {
        checkpointHandle,
        target: { headSha: oid("c") },
        mutationDetail: "The mutating request timed out.",
        confirmationDetail: "The exact merged state could not be read.",
      },
    });
    expect(state).toEqual({ held: false, merged: false });
  });

  it("returns a typed base reconcile only for independently established strict currency", async () => {
    const { value, state } = dependencies();
    value.readFinalPlan = async (target, admissionOverride) => {
      const direct = directFinalPlan(target);
      if (admissionOverride === undefined) return direct;
      const observation = {
        ...direct.observation,
        admission: {
          state: "base-currentness-required" as const,
          repository: target.repository,
          changeRequest: target.pullRequest,
          baseRef: target.baseRef,
          base: direct.baseOid,
          head: target.headSha,
          detail: admissionOverride.detail,
        },
      };
      return {
        ...direct,
        observation,
        plan: { state: "reconcile" as const, nextAction: "reconcile-base" as const, rule: "base-currentness-required" as const },
      };
    };
    value.mergePinned = async (target) => ({
      state: "base-currentness-required",
      target,
      detail: "Applicable target policy requires the head to include the current base.",
    });

    const result = await mergeIntegration(request, value);
    expect(result).toMatchObject({
      state: "invalidated",
      nextAction: "reconcile-base",
      reason: "base-currentness-required",
      approvalAskedAgain: { status: "observed", value: 1, changed: ["head"] },
      remedy: {
        argv: [
          "arc", "base", "merge",
          "--expected-base", oid("b"),
          "--expected-head", oid("c"),
        ],
      },
      payload: {
        target: { headSha: oid("c") },
        baseOid: oid("b"),
        detail: "Applicable target policy requires the head to include the current base.",
      },
    });
    if (result.state !== "invalidated") throw new Error("expected typed base reconciliation");
    expect(BaseMergeInputSchema.parse({
      expectedBase: result.remedy.argv[4],
      expectedHead: result.remedy.argv[6],
    })).toEqual({ expectedBase: oid("b"), expectedHead: oid("c") });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("sends a late singleton roadmap conflict to the checkpoint's hand-merge route", async () => {
    const { value, state } = dependencies();
    const readCheckpoint = value.readCheckpoint;
    value.readCheckpoint = async (workUnit, handle) => {
      const checkpoint = await readCheckpoint(workUnit, handle);
      if (checkpoint === null) throw new Error("Missing checkpoint");
      return { ...checkpoint, mergeMethod: { ...checkpoint.mergeMethod, stackPosition: "non-delivery" } };
    };
    value.readFinalPlan = async target => {
      const direct = directFinalPlan(target), baseOid = oid("e");
      return { ...direct, baseOid, observation: { ...direct.observation, admission: { ...direct.observation.admission, base: baseOid },
        feasibility: { state: "regenerable-conflict", base: baseOid, head: target.headSha, paths: ["ROADMAP.md"] } },
        plan: { state: "reconcile", nextAction: "reconcile-regenerable", rule: "regenerable-conflict" } };
    };
    const result = await mergeIntegration(request, value);
    expect(result).toMatchObject({ state: "blocked", reason: "base-reconcile-required",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] },
      payload: { observation: { feasibility: { paths: ["ROADMAP.md"] } } } });
    expect(readCommandResult(result).text).toContain("Run: arc integrate checkpoint example");
    expect(state).toEqual({ held: true, merged: false });
  });

  it.each(["refused", "base-currentness-required"] as const)(
    "reobserves singleton approval when the base moves during %s",
    async outcome => {
      const checkpointReads = checkpointDependencies();
      const approved = await checkpointIntegration({ schemaVersion: 1, workUnit: request.workUnit }, { ...checkpointReads,
        readDrift: async workUnit => {
          const drift = await checkpointReads.readDrift(workUnit);
          if (drift.verdict !== "reconcile") throw new Error("Expected fixture drift");
          return { ...drift, verdict: "clean", movement: "disjoint" };
        },
        readSingleton: async () => ({ readBoundary: async head => ({ composeReady: async (lifecycle, approvedBase) => ({
          readChecks: checksReader(checkReading("green")), approvedHead: head, approvedBase,
          requirementSummary: { conclusion: "satisfied", requirements: [] },
          statusSummary: { lifecycle, requiredChecks: "green", changeRequest: { repository: "owner/repo", pullRequest: 42,
            baseRef: "main", headRef: "feat/example", headSha: head, state: "open" } },
        }) }) }),
      });
      expect(continueCheckpoint(approved)).toMatchObject({ state: "ready", continuation: { reference: {
        value: request.checkpointHandle, lifetime: expect.stringContaining("Merge rechecks base movement"),
      } } });
      const { value, state } = dependencies();
      const readCheckpoint = value.readCheckpoint;
      value.readCheckpoint = async (workUnit, handle) => {
        const checkpoint = await readCheckpoint(workUnit, handle);
        if (checkpoint === null) throw new Error("Missing checkpoint");
        return { ...checkpoint, mergeMethod: { ...checkpoint.mergeMethod, stackPosition: "non-delivery" } };
      };
      let moved = false;
      const merge = value.mergePinned;
      value.mergePinned = async (target, method) => {
        if (moved) return merge(target, method);
        moved = true;
        return { state: outcome, target, detail: "The host rejected the previous base." };
      };
      value.readFinalPlan = async (target, override) => {
        const direct = directFinalPlan(target);
        if (!moved) return direct;
        const baseOid = oid("d");
        return {
          ...direct, baseOid,
          observation: { ...direct.observation,
            feasibility: { state: "clean", base: baseOid, head: target.headSha },
            admission: ChangeRequestMergeObservationSchema.parse({ ...direct.observation.admission, ...override, base: baseOid }) },
          plan: override?.state === "refused" ? { state: "blocked", reason: "host-refused", detail: override.detail }
            : override === undefined ? direct.plan
              : { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
        };
      };
      await expect(mergeIntegration(request, value)).resolves.toMatchObject({
        state: "blocked", nextAction: "retry", reason: "base-observation-changed",
        coordinates: { observedBaseOid: oid("d") },
        payload: { checkpointHandle, observation: { admission: { state: "mergeable", base: oid("d") } } },
        remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] },
        approvalAskedAgain: { status: "observed", value: 0, changed: [] },
      });
      expect(state).toEqual({ held: true, merged: false });
      await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged" });
    },
  );

  it.each(["refused", "base-currentness-required"] as const)(
    "invalidates when the base moves while %s is classified",
    async (outcome) => {
      const { value, state } = dependencies();
      value.mergePinned = async (target) => outcome === "refused"
        ? { state: "refused", target, detail: "The host refused the merge." }
        : { state: "base-currentness-required", target, detail: "The host requires the current base." };
      value.readFinalPlan = async (target, admissionOverride) => {
        const direct = directFinalPlan(target);
        if (admissionOverride === undefined) return direct;
        const baseOid = oid("d");
        return {
          ...direct,
          baseOid,
          observation: {
            ...direct.observation,
            movement: "overlapping",
            feasibility: { state: "clean", base: baseOid, head: target.headSha },
            admission: {
              ...admissionOverride,
              repository: target.repository,
              changeRequest: target.pullRequest,
              base: baseOid,
              head: target.headSha,
            },
          },
          plan: admissionOverride.state === "refused"
            ? { state: "blocked", reason: "host-refused", detail: admissionOverride.detail }
            : { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" },
        } as IntegrationFinalPlan;
      };

      await expect(mergeIntegration(request, value)).resolves.toMatchObject({
        state: "invalidated",
        nextAction: "checkpoint",
        reason: "drift-reconcile",
        detail: expect.stringContaining("base moved"),
        coordinates: { observedBaseOid: oid("d") },
      });
      expect(state).toEqual({ held: true, merged: false });
    },
  );

  it.each<{ plan: CheckpointMovementPlan; nextAction: string; explanation?: string }>([
    { plan: { state: "reconcile", nextAction: "reconcile-base", rule: "base-currentness-required" }, nextAction: "reconcile-base" },
    { plan: { state: "blocked", reason: "unsafe-reconcile", detail: "Git unavailable." }, nextAction: "checkpoint", explanation: "Git unavailable." },
    { plan: { state: "blocked", reason: "conflict", paths: ["a.ts"] }, nextAction: "checkpoint",
      explanation: "the pull request changed, the base or the merge could not be read, the two share no history, or they conflict." },
  ])("answers a host that requires the current base with $nextAction when the final plan is $plan", async ({ plan, nextAction, explanation }) => {
    const { value, state } = dependencies();
    value.readFinalPlan = async (target, admissionOverride) => {
      const direct = directFinalPlan(target);
      if (admissionOverride === undefined) return direct;
      return {
        ...direct,
        observation: {
          ...direct.observation,
          integrationEvidenceComplete: false,
          admission: {
            state: "base-currentness-required",
            repository: target.repository,
            changeRequest: target.pullRequest,
            baseRef: target.baseRef,
            base: direct.baseOid,
            head: target.headSha,
            detail: admissionOverride.detail,
          },
        },
        plan,
      };
    };
    value.mergePinned = async (target) => ({
      state: "base-currentness-required",
      target,
      detail: "Applicable target policy requires the head to include the current base.",
    });

    const result = await mergeIntegration(request, value);
    expect(result).toMatchObject({ state: "invalidated", nextAction, reason: "base-currentness-required" });
    if (explanation === undefined) expect(result).not.toHaveProperty("payload.terminalExplanation");
    else expect(result).toHaveProperty("payload.terminalExplanation",
      `The host requires the current base, but ARC could not safely merge it in: ${explanation}`);
    expect(state).toEqual({ held: true, merged: false });
  });

  it.each([
    { baseOid: null, detail: "Base fetch failed." },
    { baseOid: oid("e"), detail: "The authoritative drift head does not match the refreshed host head." },
  ])("reports why the final plan is unavailable, not a moved base, after the host requires the current base: $detail", async ({ baseOid, detail }) => {
    const { value, state } = dependencies();
    value.readFinalPlan = async (target, admissionOverride) => admissionOverride === undefined
      ? directFinalPlan(target)
      : { status: "unavailable", target, baseOid, detail };
    value.mergePinned = async (target) => ({
      state: "base-currentness-required",
      target,
      detail: "Applicable target policy requires the head to include the current base.",
    });

    const result = await mergeIntegration(request, value);
    expect(result).toMatchObject({
      state: "invalidated",
      nextAction: "checkpoint",
      reason: "base-currentness-required",
      payload: { terminalExplanation: `The host requires the current base, but ARC could not confirm the current base and head: ${detail}` },
    });
    expect(result).not.toHaveProperty("payload.previousBaseOid");
    expect(state).toEqual({ held: true, merged: false });
  });

  it("invalidates and re-locks when the host reports native head movement", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => ({
      state: "head-moved",
      target,
      actualHead: oid("f"),
      detail: "The change-request head moved before merge.",
    });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      nextAction: "checkpoint",
      reason: "head-moved",
      payload: {
        target: { headSha: oid("c") },
        actualHead: oid("f"),
        detail: "The change-request head moved before merge.",
      },
      approvalAskedAgain: { status: "observed", value: 1, changed: ["head"] },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("returns an established operation failure and re-locks the exact target", async () => {
    const { value, state } = dependencies();
    value.mergePinned = async (target) => ({
      state: "operation-failed",
      target,
      detail: "The host confirmed that the mutating request did not merge.",
    });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "operation-failed",
      payload: {
        target: { headSha: oid("c") },
        detail: "The host confirmed that the mutating request did not merge.",
      },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("returns prompt host-pending detail before releasing the merge lock", async () => {
    const { value, state } = dependencies();
    value.readFinalPlan = async (target) => ({
      status: "available",
      target,
      baseOid: oid("b"),
      observation: {
        movement: "disjoint",
        integrationEvidenceComplete: true,
        feasibility: { state: "clean", base: oid("b"), head: target.headSha },
        admission: {
          state: "unresolved",
          repository: target.repository,
          changeRequest: target.pullRequest,
          baseRef: target.baseRef,
          base: oid("b"),
          head: target.headSha,
          detail: "The host is still computing exact merge admission.",
        },
      },
      plan: {
        state: "blocked",
        reason: "host-pending",
        detail: "The host is still computing exact merge admission.",
      },
    });

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "retry",
      reason: "host-pending",
      approvalAskedAgain: { status: "observed", value: 0, changed: [] },
      payload: {
        checkpointHandle,
        target: { headSha: oid("c") },
        baseOid: oid("b"),
        detail: "The host is still computing exact merge admission.",
      },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("returns an exact host refusal before releasing the merge lock", async () => {
    const { value, state } = dependencies();
    value.readFinalPlan = async (target) => {
      const direct = directFinalPlan(target);
      return {
        ...direct,
        observation: {
          ...direct.observation,
          admission: {
            state: "refused",
            repository: target.repository,
            changeRequest: target.pullRequest,
            baseRef: target.baseRef,
            base: direct.baseOid,
            head: target.headSha,
            detail: "Repository policy refused this exact request.",
          },
        },
        plan: { state: "blocked", reason: "host-refused", detail: "Repository policy refused this exact request." },
      };
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      nextAction: "stop",
      reason: "host-refused",
      payload: {
        target: { headSha: oid("c") },
        baseOid: oid("b"),
        detail: "Repository policy refused this exact request.",
      },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it.each(([
    [undefined, "Resolve the reported host refusal"],
    ["not-mergeable", "resolve the conflicts the host reports"],
    ["base-ref-mismatch", "Retarget the change request to the approved base branch"],
  ] as const).flatMap(([condition, correction]) => (["non-delivery", "top"] as const)
    .map(stackPosition => ({ condition, correction, stackPosition }))))(
    "keys a host admission refusal's remedy on its $condition condition ($stackPosition)", async ({ condition, correction, stackPosition }) => {
      const { dependencies: value, host, merge } = approvedUnit({ stackPosition });
      const readPlan = value.readFinalPlan;
      const retry = stackPosition === "non-delivery";
      value.readFinalPlan = async (target) => {
        const direct = directFinalPlan(target);
        return {
          ...direct,
          observation: {
            ...direct.observation,
            admission: {
              state: "refused",
              repository: target.repository,
              changeRequest: target.pullRequest,
              baseRef: target.baseRef,
              base: direct.baseOid,
              head: target.headSha,
              detail: "The host refused this exact request.",
              ...(condition === undefined ? {} : { condition }),
            },
          },
          plan: { state: "blocked", reason: "host-refused", detail: "The host refused this exact request." },
        };
      };

      await expect(merge()).resolves.toMatchObject({
        state: "blocked",
        nextAction: retry ? "retry" : "stop",
        reason: "host-refused",
        approvalAskedAgain: { status: "observed", value: 0, changed: [] },
        ...(retry ? { payload: { checkpointHandle } } : {}),
        remedy: {
          text: expect.stringContaining(`${correction}, then ${retry ? "run the merge again" : "re-checkpoint"}`),
          argv: retry ? ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle]
            : ["arc", "integrate", "checkpoint", "example"],
        },
      });
      expect(host).toMatchObject({ locked: true, merged: false, lifts: 0, merges: 0 });
      if (retry) {
        value.readFinalPlan = readPlan;
        await expect(merge()).resolves.toMatchObject({ state: "merged" });
      }
    });

  it.each([
    ["lifecycle-moved", (deps: IntegrationMergeDependencies) => {
      deps.readStatus = async () => ({
        actualHead: oid("c"),
        lifecycleComplete: false,
        lifecycleVersion: "meta-example:v1",
        target: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: oid("c"),
        },
      });
    }],
    ["release-blocked", (deps: IntegrationMergeDependencies) => {
      deps.releaseLock = async () => ({ state: "blocked" });
    }],
  ] as const)("re-locks the candidate after %s invalidates the merge", async (reason, arrange) => {
    const { value, state } = dependencies();
    arrange(value);

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "invalidated", reason });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("returns the exact lock request when compensating re-lock fails", async () => {
    const { value, state } = dependencies();
    value.readStatus = async () => ({
      actualHead: oid("c"),
      lifecycleComplete: false,
      lifecycleVersion: "meta-example:v1",
      target: {
        repository: "owner/repo",
        pullRequest: 42,
        baseRef: "main",
        headRef: "feat/example",
        headSha: oid("c"),
      },
    });
    value.holdLock = async () => {
      throw new Error("host refused lock hold");
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "blocked",
      reason: "relock-failed",
      payload: { invalidationReason: "lifecycle-moved" },
      remedy: {
        argv: ["arc", "merge", "lock", "hold", "-"],
        stdin: {
          target: { repository: "owner/repo", pullRequest: 42, headSha: oid("c") },
          vehicle: { kind: "work-unit", slug: "example" },
        },
      },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it("rejects merge-method policy resolved for a different repository", async () => {
    const { value, state } = dependencies();
    value.resolveMergeMethod = async (repository, stackPosition) => {
      expect(repository).toBe("owner/repo");
      return {
        schemaVersion: 1,
        mode: "review-merge-method-resolve",
        repository: "other/repo",
        stackPosition,
        state: "validated",
        nextAction: "use-method",
        method: "merge",
        allowedMethods: ["merge"],
        policyFingerprint: digest("d"),
      };
    };

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({
      state: "invalidated",
      reason: "merge-method-moved",
      approvalAskedAgain: { status: "observed", value: 1, changed: ["policy"] },
    });
    expect(state).toEqual({ held: true, merged: false });
  });

  it.each([
    ["settlement-invalidated", (deps: IntegrationMergeDependencies) => {
      deps.executeSettlement = async () => ({
        state: "invalidated",
        reason: "stale",
        dispositionId: digest("1"),
        completedActions: 0,
      });
    }],
    ["head-mismatch", (deps: IntegrationMergeDependencies) => {
      deps.readStatus = async () => ({
        actualHead: oid("f"),
        lifecycleComplete: true,
        lifecycleVersion: "meta-example:v1",
        target: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: oid("f"),
        },
      });
    }],
    ["merge-method-moved", (deps: IntegrationMergeDependencies) => {
      deps.resolveMergeMethod = async () => ({
        schemaVersion: 1,
        mode: "review-merge-method-resolve",
        repository: "owner/repo",
        stackPosition: "top",
        state: "validated",
        nextAction: "use-method",
        method: "squash",
        allowedMethods: ["merge", "squash"],
        policyFingerprint: digest("f"),
      });
    }],
    ["checks-failed", (deps: IntegrationMergeDependencies) => {
      deps.observeChecks = async () => ({
        schemaVersion: 1,
        mode: "review-checks-observe",
        repository: "owner/repo",
        pullRequest: 42,
        headSha: oid("c"),
        state: "failed",
        nextAction: "stop",
        checks: [{ name: "test", state: "failed" }],
      });
    }],
    ["drift-reconcile", (deps: IntegrationMergeDependencies) => {
      deps.readFinalPlan = async (target) => ({
        ...directFinalPlan(target),
        observation: { ...directFinalPlan(target).observation, movement: "overlapping" },
        plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" },
      });
    }],
  ] as const)("re-locks before returning %s", async (reason, arrange) => {
    const { value, state } = dependencies();
    arrange(value);
    const changed = { "head-mismatch": ["head"], "merge-method-moved": ["method", "policy"], "checks-failed": ["head"],
      "drift-reconcile": ["head"] }[reason as string] ?? [];

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "invalidated", reason,
      approvalAskedAgain: { status: "observed", value: changed.length > 0 ? 1 : 0, changed } });
    expect(state.held).toBe(true);
    expect(state.merged).toBe(false);
  });

  it("returns the same checkpoint authorization after one pending observation", async () => {
    const { value, state } = dependencies();
    let attempts = 0;
    value.observeChecks = async () => {
      attempts += 1;
      if (attempts === 1) {
        return {
          schemaVersion: 1,
          mode: "review-checks-observe",
          repository: "owner/repo",
          pullRequest: 42,
          headSha: oid("c"),
          state: "pending",
          nextAction: "retry",
          checks: [{ name: "merge-ok", state: "pending" }],
          diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
        };
      }
      return {
        schemaVersion: 1,
        mode: "review-checks-observe",
        repository: "owner/repo",
        pullRequest: 42,
        headSha: oid("c"),
        state: "not-required",
        nextAction: "complete",
        checks: [],
      };
    };

    const pending = await mergeIntegration(request, value);
    expect(pending).toMatchObject({
      state: "awaiting-checks",
      payload: {
        checkpointHandle,
        approvedHead: oid("c"),
        approvedTarget: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: oid("c"),
        },
        observationKind: "pending",
        checks: [{ name: "merge-ok", state: "pending" }],
        diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
        retry: {
          argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle],
        },
      },
    });
    expect(pending.payload).not.toHaveProperty("elapsedMs");
    expect(attempts).toBe(1);
    expect(state.held).toBe(true);
    expect(state.merged).toBe(false);

    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged" });
    expect(state.held).toBe(false);
    expect(state.merged).toBe(true);
  });

  it("preserves authorization and diagnostics when required-check evidence is unavailable", async () => {
    const { value, state } = dependencies();
    value.observeChecks = async () => ({
      schemaVersion: 1,
      mode: "review-checks-observe",
      repository: "owner/repo",
      pullRequest: 42,
      headSha: oid("c"),
      state: "unavailable",
      nextAction: "retry",
      cause: "deadline",
      detail: "Required-check evidence was unavailable: hosted process timed out",
      checks: [{ name: "merge-ok", state: "pending" }],
      diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
    });

    const unavailable = await mergeIntegration(request, value);

    expect(unavailable).toMatchObject({
      state: "awaiting-checks",
      nextAction: "retry",
      payload: {
        checkpointHandle,
        approvedHead: oid("c"),
        approvedTarget: {
          repository: "owner/repo",
          pullRequest: 42,
          baseRef: "main",
          headRef: "feat/example",
          headSha: oid("c"),
        },
        observationKind: "unavailable",
        cause: "deadline",
        detail: "Required-check evidence was unavailable: hosted process timed out",
        checks: [{ name: "merge-ok", state: "pending" }],
        diagnosticFailures: [{ name: "E2E shard 3", state: "failed" }],
        retry: {
          argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle],
        },
      },
    });
    expect(unavailable.payload).not.toHaveProperty("elapsedMs");
    expect(state).toEqual({ held: true, merged: false });
  });
});

async function nativeLandingMerge(completed = false, readProjectId?: () => Promise<string>) {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const links = { branches: [{ repository: projectId, ref: "topic/opaque", linkedAs: "adopted" as const, excluded: [] }],
    changeRequest: { repository: projectId, number: 42 } };
  const meta = await h.seedMeta("example", { state: completed ? "Shipped" : "Integrating",
    currentWorkflow: completed ? null : "integrate-work-unit" },
    completed ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" }, links);
  const uid = meta.reference.owner.type === "work-item" ? meta.reference.owner.uid : undefined;
  if (uid === undefined) throw new Error("Expected work-item UID");
  const production = createIntegrationMergeDependencies({ cwd: "/unused", exec: scriptGitExec([]).exec,
    workUnit: "example", store: h.store, projectId: readProjectId ?? h.projectId, workItem: meta.reference.owner });
  const { value, state } = dependencies();
  const readCheckpoint = value.readCheckpoint;
  value.readCheckpoint = async (...args) => {
    const checkpoint = await readCheckpoint(...args);
    return checkpoint === null ? null : { ...checkpoint, nativeOwnership: { projectId, workItemUid: uid } };
  };
  value.writeLandingCommit = production.writeLandingCommit;
  value.readMerged = async () => state.merged
    ? { merged: true, providerMergeId: oid("d") } : { merged: false, providerMergeId: null };
  value.mergePinned = async target => { state.merged = true; return { state: "merged", target, providerMergeId: oid("d") }; };
  return { ...h, meta, projectId, links, value, state, production, uid };
}

it.each(["review-response", "candidate-response-confirmation", "frontline ceiling override", "coderabbit-cli attempt",
  "forced coderabbit-cli source"] as const)(
  "refuses a saved %s before starting the preceding standard settlement", async channel => {
    let reviewOwnerReads = 0;
    const fixture = IntegrationCheckpointCompositionRecordSchema.parse(frontlineSettlementCheckpoint.expected);
    const h = await nativeLandingMerge(false, async () => {
      reviewOwnerReads += 1;
      return frontlineSettlementCheckpoint.expected.nativeOwnership.projectId;
    });
    const response = fixture.settlementPlan.actions.find(action => action.channel === "review-response");
    const owner = h.meta.reference.owner;
    if (response === undefined || owner.type !== "work-item") throw new Error("Missing saved settlement or its owner");
    const set = response.request.dispositions.dispositionSet;
    const standardAction = (producerId: string, retired?: typeof channel) => {
      const fixtureRequest = responsePolicyRequestFixture({ headSha: response.originTarget.headSha, reviewOperationId: producerId });
      const policyRequest = retired === "coderabbit-cli attempt" ? { ...fixtureRequest,
        attempts: fixtureRequest.attempts.map(attempt => ({ ...attempt, sourceId: "coderabbit-cli" })) }
        : retired === "forced coderabbit-cli source" ? { ...fixtureRequest, invocation: { mode: "force" as const, sourceId: "coderabbit-cli" } }
          : fixtureRequest;
      const dispositions = approveDispositionState({
        proposed: proposeDispositionSet(createDispositionSet({ schemaVersion: set.schemaVersion, semanticsVersion: set.semanticsVersion,
          targetId: set.targetId, resultDigest: set.resultDigest, policyVersion: set.policyVersion, producerId,
          proposedBy: set.proposedBy, proposedVerification: set.proposedVerification, findings: set.findings,
          rubricVersion: policyRequest.standardReview.rubricVersion, rubricDigest: policyRequest.standardReview.rubricDigest })),
        approvedBy: "aaron", approvedAt: response.request.dispositions.approval.approvedAt,
      });
      return composeReviewResponseSettlementAction({ originTarget: response.originTarget, fixTarget: response.fixTarget,
        request: { schemaVersion: 1, dispositions,
          source: { kind: "attested-local", receiptRef: bindReviewSourceReference({ kind: "attested-local",
            operationId: producerId, durableRef: `${producerId}-receipt`, repositoryId: h.projectId, workItem: owner }) },
          policyRequest: retired !== "frontline ceiling override" ? policyRequest : { ...policyRequest, ceilingOverride: {
            target: policyRequest.target, lane: "frontline", exhaustedPassCount: 1, nextPass: 2 } } },
      });
    };
    const standard = standardAction("standard-producer");
    // A standard response whose saved request names the frontline lane or its source still carries frontline work.
    const retired = channel === "review-response" || channel === "candidate-response-confirmation"
      ? fixture.settlementPlan.actions.find(action => action.channel === channel) : standardAction("retired-producer", channel);
    if (retired === undefined) throw new Error("Missing saved settlement");
    const settlementPlan = composeCanonicalSettlementPlan([retired, standard]);
    if (channel === "review-response" || channel === "candidate-response-confirmation") {
      expect(settlementPlan.actions).toEqual([standard, retired]);
    }
    const root = await mkdtemp(join(tmpdir(), "arc-merge-checkpoint-"));
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    const location = { kind: "workspace", root, workUnit: "example" } as const;
    const handle = await persistIntegrationCheckpointComposition(location, { ...fixture, settlementPlan });
    h.value.readCheckpoint = (_workUnit, saved) => readIntegrationCheckpointComposition(location, saved);
    h.value.executeSettlement = h.production.executeSettlement;

    const result = await mergeIntegration({ ...request, checkpointHandle: handle }, h.value);
    const error = new FrontlineReviewWorkError("unit");
    expect.soft(result).toMatchObject({ state: "blocked", reason: "operation-failed", detail: error.message,
      remedy: { text: error.remedy.text, argv: ["arc", "integrate", "merge", "example", "--checkpoint", handle] } });
    expect(reviewOwnerReads).toBe(0);
  },
);

it.each([false, true])("retains project repair argv through merge ownership and landing-link refusals (already merged: %s)", async merged => {
  let repaired = false;
  const h = await nativeLandingMerge(false, async () => {
    if (!repaired) throw new ProjectIdentityError({ status: "unavailable", reason: "Project objects are missing.",
      remedy: { text: "Fetch the project state and retry.", argv: ["git", "fetch", "origin", "refs/arc/project/registry"] } });
    return "123e4567-e89b-42d3-a456-426614174099";
  });
  h.value.validateCheckpointOwnership = h.production.validateCheckpointOwnership;
  h.state.merged = merged;
  const refused = await mergeIntegration(request, h.value);
  expect(refused).toMatchObject(merged ? { state: "merged", payload: { landingLink: { state: "not-written",
    detail: expect.stringContaining("git fetch origin refs/arc/project/registry") } } }
    : { state: "blocked", reason: "operation-failed", detail: expect.stringContaining("git fetch origin refs/arc/project/registry") });
  expect(h.state).toEqual({ held: true, merged });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  repaired = true;
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).links?.landingCommit)
    .toEqual({ repository: h.projectId, sha: oid("d") });
});

it.each(["read", "write"] as const)("retains store repair argv after a landed merge's metadata %s refusal", async method => {
  const h = await nativeLandingMerge(), read = h.store.read.bind(h.store), write = h.store.write.bind(h.store);
  const refusal = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "Landing metadata objects are missing.", remedy: { text: "Fetch metadata and retry.",
      argv: ["git", "fetch", "origin", "refs/arc/meta/exact"] } });
  let broken = true;
  if (method === "read") h.store.read = async input => broken && input.reference.kind === "work-item/meta"
    ? { status: "refused", refusal } : read(input);
  else h.store.write = async input => broken && input.action === "put" && input.links?.landingCommit !== undefined
    ? { status: "refused", refusal } : write(input);
  const result = await mergeIntegration(request, h.value);
  expect(result).toMatchObject({ state: "merged", payload: { landingLink: { state: "not-written",
    detail: expect.stringContaining("git fetch origin refs/arc/meta/exact") } } });
  expect(h.state.merged).toBe(true);
  expect(lifecycleSuccess(await read({ reference: h.meta.reference }))).toEqual(h.meta);
  broken = false;
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await read({ reference: h.meta.reference })).links?.landingCommit)
    .toEqual({ repository: h.projectId, sha: oid("d") });
});

it.each([false, true])("records the native landing commit with project identity and retained links (completed: %s)", async completed => {
  const h = await nativeLandingMerge(completed);
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).links).toEqual({ ...h.links,
    landingCommit: { repository: h.projectId, sha: oid("d") } });
});

it.each(["already-merged", "recovered"] as const)("records the native landing link for %s success", async route => {
  const h = await nativeLandingMerge();
  if (route === "already-merged") h.state.merged = true;
  else h.value.mergePinned = async () => { h.state.merged = true; throw new Error("The host response was lost."); };
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged",
    payload: { providerMergeId: oid("d"), landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).links).toEqual({ ...h.links,
    landingCommit: { repository: h.projectId, sha: oid("d") } });
});

it("refuses an unrelated work unit's landed checkpoint after the first host read fails", async () => {
  const h = await nativeLandingMerge();
  const other = await h.seedMeta("other");
  h.value.validateCheckpointOwnership = createIntegrationMergeDependencies({ cwd: "/unused", exec: scriptGitExec([]).exec,
    workUnit: "other", store: h.store, projectId: async () => h.projectId }).validateCheckpointOwnership;
  const readMerged = h.value.readMerged;
  h.value.readMerged = vi.fn(readMerged).mockRejectedValueOnce(new Error("The first host read failed."));
  h.state.merged = true;

  expect(await mergeIntegration({ ...request, workUnit: "other" }, h.value)).toMatchObject({
    workUnit: "other", state: "blocked", reason: "operation-failed",
    detail: expect.stringContaining("generation differs from the checkpoint"),
    remedy: { argv: ["arc", "integrate", "checkpoint", "other"] },
  });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  expect(lifecycleSuccess(await h.store.read({ reference: other.reference }))).toEqual(other);
  expect(await mergeIntegration(request, h.value)).toMatchObject({ workUnit: "example", state: "merged",
    nextAction: "complete", payload: { landingLink: { state: "written" } } });
});

it("reports a landed merge when its link write fails and repairs the link on an already-merged retry", async () => {
  const h = await nativeLandingMerge(), write = h.store.write.bind(h.store);
  h.store.write = async input => input.action === "put" && input.links?.landingCommit !== undefined
    ? { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [h.meta.reference],
        condition: "Metadata changed before its landing link was saved.", remedy: { text: "Reread metadata and retry." } } }
    : write(input);
  const result = await mergeIntegration(request, h.value);
  expect(result).toMatchObject({ state: "merged", nextAction: "retry",
    continuation: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] }, payload: {
    landingLink: { state: "not-written", detail: expect.stringContaining("Metadata changed"),
      remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] } } } });
  expect(readCommandResult(result)).toMatchObject({ stream: "stdout",
    text: expect.stringMatching(/merged: Landing link: .*Metadata changed.*\nNext: retry\nRemedy: Repair the reported condition .*\nRun: arc integrate merge/u) });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  h.store.write = write;
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).links).toEqual({ ...h.links,
    landingCommit: { repository: h.projectId, sha: oid("d") } });
});

it.each(["blocked", "not-run"] as const)("promotes a delivery closeout that is %s before naming archive", async status => {
  const { value } = dependencies();
  const merge = vi.fn(value.mergePinned);
  value.mergePinned = merge;
  const detail = "Restore the delivery records.";
  value.closeoutDelivery = async () => status === "blocked"
    ? { status, reason: "record-unavailable", recommendedActionText: detail } : { status, detail };
  value.readArchiveContinuation = async () => ({ prUrl: "https://example.test/owner/repo/pull/42" });
  const result = await mergeIntegration(request, value);
  expect(result).toMatchObject({ state: "merged", nextAction: "retry",
    continuation: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] },
    payload: { closeout: { state: status, detail } } });
  const correction = status === "blocked" ? "re-run the merge, which resumes the closeout without merging again." : "re-run the merge.";
  expect(readCommandResult(result)).toEqual({ stream: "stdout",
    text: `merged: Delivery closeout: ${detail}\nNext: retry\nRemedy: Resolve the reported condition, then ${correction}\n`
      + `Run: arc integrate merge example --checkpoint ${checkpointHandle}` });
  value.closeoutDelivery = async () => ({ status: "closed-out", planIds: [], workUnitId: "example", recommendedActionText: "" });
  await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", nextAction: "archive" });
  expect(merge).toHaveBeenCalledOnce();
});

it("reports the link unwritten when a successful merge has no reported merge commit", async () => {
  const h = await nativeLandingMerge();
  h.value.mergePinned = async target => { h.state.merged = true; return { state: "merged", target, providerMergeId: null }; };
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { providerMergeId: null,
    landingLink: { state: "not-written", remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] } } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
});

it("reports an already-merged request with no host merge commit without writing a link", async () => {
  const h = await nativeLandingMerge();
  h.value.readMerged = async () => ({ merged: true, providerMergeId: null });
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { providerMergeId: null,
    landingLink: { state: "not-written", remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] } } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
});

it.each([false, true])("reports when a landing link is not applicable, already merged: %s", async merged => {
  const { value, state } = dependencies();
  state.merged = merged;
  const result = await mergeIntegration(request, value);
  expect(result).toMatchObject({ state: "merged", nextAction: "complete",
    payload: { landingLink: { state: "not-applicable" } } });
});

it.each(["missing", "project", "generation"] as const)("refuses unmerged %s ownership before settlement or host mutation, then continues after repair", async fault => {
  const h = await nativeLandingMerge();
  const original = h.value.readCheckpoint;
  h.value.readCheckpoint = async (...args) => {
    const record = await original(...args);
    if (record === null) throw new Error("Expected checkpoint");
    return { ...record, nativeOwnership: fault === "missing" ? undefined : {
      projectId: fault === "project" ? "123e4567-e89b-42d3-a456-426614174088" : h.projectId,
      workItemUid: fault === "generation" ? "123e4567-e89b-42d3-a456-426614174077" : h.uid,
    } };
  };
  h.value.validateCheckpointOwnership = h.production.validateCheckpointOwnership;
  let effects = 0;
  const settle = h.value.executeSettlement, hold = h.value.holdLock, release = h.value.releaseLock;
  h.value.executeSettlement = async record => { effects++; return settle(record); };
  h.value.holdLock = async target => { effects++; return hold(target); };
  h.value.releaseLock = async target => { effects++; return release(target); };
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "blocked", reason: "operation-failed" });
  expect(effects).toBe(0);
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(h.meta);
  h.value.readCheckpoint = original;
  expect(await mergeIntegration(request, h.value)).toMatchObject({ state: "merged", payload: { landingLink: { state: "written" } } });
});


it.each(["version", "list", "unreadable", "diagnostics"] as const)(
  "retains native default snapshot %s commands in the public merge refusal", async fault => {
    const t = await storedLifecycleMerge(), store = t.h.store;
    const version = store.version.bind(store), list = store.list.bind(store), before = await version();
    const repair = storeRepairCases[0]!, remedy = repair.remedy;
    const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "work-item",
      condition: "Lifecycle objects are unavailable.", remedy });
    if (fault === "version") store.version = async () => ({ status: "refused", refusal });
    else store.list = async () => fault === "list" ? { status: "refused", refusal } : { status: "ok", result:
      fault === "unreadable" ? { status: "unreadable", condition: refusal.condition, remedy } : {
        status: "complete", records: [], missed: true, diagnostics: storeRepairCases.map(({ remedy: item }, i) => ({
          kind: "unreadable", key: `entry-${i}`, condition: `Entry ${i} is unavailable.`, remedy: item })) } };
    const result = await mergeIntegration(t.request, t.value);
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "operation-failed" });
    if (result.state !== "blocked") throw new Error("Expected merge refusal");
    for (const { remedy: item, command } of fault === "diagnostics" ? storeRepairCases : [repair]) {
      expect(result.detail).toContain(item.text); expect(result.detail).toContain(command);
    }
    expect(t.state).toEqual({ held: true, merged: false });
    expect(await version()).toEqual(before);
    store.version = version; store.list = list;
    expect(await mergeIntegration(t.request, t.value)).toMatchObject({ state: "merged" });
  });
