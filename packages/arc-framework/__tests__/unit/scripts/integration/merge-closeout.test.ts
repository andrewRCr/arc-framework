/** a confirmed design-unit merge repairs its link, closes out, and names the archive that follows it */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { createIntegrationMergeDependencies } from "../../../../src/scripts/integration/merge-composition.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { IntegrationCheckpointCompositionRecordSchema, type IntegrationCheckpointCompositionRecord }
  from "../../../../src/scripts/integration/checkpoint-store.js";
import { mergeIntegration, type IntegrationMergeDependencies } from "../../../../src/scripts/integration/merge.js";
import { composeCanonicalSettlementPlan } from "../../../../src/scripts/integration/settlement-plan.js";
import { MergeLockTransitionRequestSchema } from "../../../../src/scripts/review-gate/merge-lock.js";
import { allowingHost } from "../../../helpers/integration-checkpoint.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const checkpointHandle = `checkpoint-v1:${oid("c")}:${digest("e")}`;
const request = { schemaVersion: 1 as const, workUnit: "example", checkpointHandle };
const target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: oid("c") };
const PR_URL = "https://github.com/owner/repo/pull/42";

/** an approved checkpoint on a host that merges once and remembers it */
function landing(overrides: Partial<IntegrationMergeDependencies> = {}) {
  const state = { merges: 0, closeouts: 0 };
  const value: IntegrationMergeDependencies = {
    readCheckpoint: async () => IntegrationCheckpointCompositionRecordSchema.parse({ schemaVersion: 1,
      semanticsVersion: "integration-checkpoint-composition/v1", checkpointId: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
      workUnit: "example", approvedHead: oid("c"), target, lifecycleVersion: "meta-example:v1",
      settlementPlan: composeCanonicalSettlementPlan([]),
      mergeMethod: { schemaVersion: 1, mode: "review-merge-method-resolve", repository: "owner/repo", stackPosition: "non-delivery",
        state: "validated", nextAction: "use-method", method: "merge", allowedMethods: ["merge"], policyFingerprint: digest("d") },
      compositionDigest: digest("e") }),
    executeSettlement: async () => ({ state: "settled", completedActions: 0 }),
    readStatus: async () => ({ actualHead: oid("c"), lifecycleComplete: true, lifecycleVersion: "meta-example:v1", target }),
    readMerged: async () => state.merges > 0 ? { merged: true, providerMergeId: oid("d") } : { merged: false, providerMergeId: null },
    writeLandingCommit: async () => undefined,
    readConfiguredBase: async () => "main",
    refreshTarget: async current => current,
    releaseLock: async () => ({ state: "released" }),
    holdLock: async () => ({ state: "held" }),
    createLockRequest: async () => MergeLockTransitionRequestSchema.parse({ schemaVersion: 1, treeRoot: "/candidate",
      target: { repository: "owner/repo", pullRequest: 42, headSha: oid("c") },
      vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } }),
    observeChecks: async () => ({ schemaVersion: 1, mode: "review-checks-observe", repository: "owner/repo", pullRequest: 42,
      headSha: oid("c"), state: "not-required", nextAction: "complete", checks: [] }),
    hostMerge: allowingHost,
    resolveMergeMethod: async (_repository, stackPosition) => ({ schemaVersion: 1, mode: "review-merge-method-resolve",
      repository: "owner/repo", stackPosition, state: "validated", nextAction: "use-method", method: "merge",
      allowedMethods: ["merge"], policyFingerprint: digest("d") }),
    readFinalPlan: async current => ({ status: "available", target: current, baseOid: oid("b"),
      observation: { movement: "disjoint", integrationEvidenceComplete: true,
        feasibility: { state: "clean", base: oid("b"), head: current.headSha },
        admission: { state: "mergeable", repository: current.repository, changeRequest: current.pullRequest,
          baseRef: current.baseRef, base: oid("b"), head: current.headSha } },
      plan: { state: "proceed" } }),
    mergePinned: async current => {
      if (++state.merges > 1) throw new Error("the host was asked to merge twice");
      return { state: "merged", target: current, providerMergeId: oid("d") };
    },
    closeoutDelivery: async () => {
      state.closeouts++;
      return { status: "closed-out", workUnitId: "example", planIds: [], recommendedActionText: "Delivery closeout is complete." };
    },
    readArchiveContinuation: async () => null,
    ...overrides,
  };
  return { value, state };
}

describe("the design unit's merge closeout", () => {
  it("closes out the landed unit after its link, and names nothing more under the manual cadence", async () => {
    const { value, state } = landing();
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", nextAction: "complete",
      payload: { landingLink: { state: "written" }, closeout: { state: "closed-out", planIds: [] } } });
    expect(state.closeouts).toBe(1);
  });

  it("names the archive as the continuation of a confirmed merge under the default cadence", async () => {
    const { value } = landing({ readArchiveContinuation: async () => ({ prUrl: PR_URL }) });
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", nextAction: "archive",
      payload: { closeout: { state: "closed-out" } },
      continuation: { argv: ["arc", "archive", "example", "--pr-url", PR_URL] } });
  });

  it("repairs an unwritten link first, closing out only once it is written, and never merges twice", async () => {
    let failing = true;
    const { value, state } = landing({ writeLandingCommit: async () => {
      if (failing) throw new Error("Metadata changed before its landing link was saved.");
    } });
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", payload: {
      landingLink: { state: "not-written" }, closeout: { state: "not-run", detail: expect.stringContaining("landing link") } } });
    expect(state.closeouts).toBe(0);
    failing = false;
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", payload: {
      landingLink: { state: "written" }, closeout: { state: "closed-out" } } });
    expect(state).toEqual({ merges: 1, closeouts: 1 });
  });

  it("closes out on the retry after an unknown host outcome, without closing out before it or merging twice", async () => {
    const { value, state } = landing({ readArchiveContinuation: async () => ({ prUrl: PR_URL }) });
    value.mergePinned = async current => {
      state.merges++;
      return { state: "merge-outcome-unknown", target: current, mutationDetail: "The request timed out.",
        confirmationDetail: "The confirmation timed out." };
    };
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "blocked", reason: "merge-outcome-unknown",
      remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] } });
    expect(state).toEqual({ merges: 1, closeouts: 0 });
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", nextAction: "archive",
      payload: { closeout: { state: "closed-out" } } });
    expect(state).toEqual({ merges: 1, closeouts: 1 });
  });

  it("keeps a merge whose closeout stopped, naming the retry, and closes out when the retry finds it merged", async () => {
    let blocked = true;
    const { value, state } = landing({ closeoutDelivery: async () => blocked
      ? { status: "blocked", reason: "plan-unreadable", recommendedActionText: "Delivery closeout stopped: plan-unreadable." }
      : { status: "closed-out", workUnitId: "example", planIds: ["plan-1"], recommendedActionText: "Delivery closeout is complete." } });
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged", payload: { closeout: {
      state: "blocked", reason: "plan-unreadable", detail: "Delivery closeout stopped: plan-unreadable.",
      remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpointHandle] } } } });
    blocked = false;
    await expect(mergeIntegration(request, value)).resolves.toMatchObject({ state: "merged",
      payload: { closeout: { state: "closed-out", planIds: ["plan-1"] } } });
    expect(state.merges).toBe(1);
  });
});

describe("the archive a landed merge names", () => {
  async function composed(cadence: string, placement: "active" | "completed") {
    const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
    await h.seedProject(projectId);
    const meta = await h.seedMeta("example", { state: placement === "active" ? "Integrating" : "Shipped",
      currentWorkflow: placement === "active" ? "integrate-work-unit" : null },
    placement === "active" ? { kind: "active" } : { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
    const owner = meta.reference.owner;
    if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a work-item generation");
    const cwd = await mkdtemp(join(tmpdir(), "arc-merge-archive-"));
    onTestFinished(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, ".arc", "system"), { recursive: true });
    await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), `branch.base: main\narchive.cadence: ${cadence}\n`);
    let listings = 0;
    const production = createIntegrationMergeDependencies({ cwd, exec: scriptGitExec([]).exec, workUnit: "example", store: h.store,
      projectId: h.projectId, workItem: owner, changeRequestPort: {
        resolveRepository: async () => "owner/repo",
        readHeadRef: async () => ({ local: oid("c"), remote: oid("c") }),
        listByHead: async () => {
          listings++;
          return [{ number: 42, url: PR_URL, state: "OPEN", baseRefName: "main", headRefName: "feat/example", headRefOid: oid("c") }];
        },
        searchByHeadSha: async () => [],
        isAncestor: async () => false,
      } });
    const checkpoint = { ...await landing().value.readCheckpoint("example", checkpointHandle),
      nativeOwnership: { projectId, workItemUid: owner.uid } } as IntegrationCheckpointCompositionRecord;
    await production.refreshTarget(target);
    return { production, checkpoint, listings: () => listings };
  }

  it("names the request the host reported while the unit is not archived, asking the host nothing more", async () => {
    const { production, checkpoint, listings } = await composed("with-integration", "active");
    await expect(production.readArchiveContinuation?.(target, checkpoint)).resolves.toEqual({ prUrl: PR_URL });
    expect(listings()).toBe(1);
  });

  it.each([["the manual cadence", "manual", "active"], ["an archived unit", "with-integration", "completed"]] as const)(
    "names no archive under %s", async (_case, cadence, placement) => {
      const { production, checkpoint } = await composed(cadence, placement);
      await expect(production.readArchiveContinuation?.(target, checkpoint)).resolves.toBeNull();
    });
});
