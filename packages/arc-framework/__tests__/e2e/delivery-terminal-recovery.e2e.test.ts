/** Built-CLI coverage for terminal deletion authority and interruption recovery. */

import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  attachDeliveryOperationEffectIdentity,
  beginNativeDeliverySubmission,
  reserveDeliveryOperation,
} from "../../src/lib/delivery/operation.js";
import { DeliveryStateV1Schema, type DeliveryStateV1 } from "../../src/lib/delivery/schema.js";
import {
  createCandidateAttestation,
  createCandidateSubjectSnapshot,
  serializeCandidateManagedRecord,
} from "../../src/lib/work-unit/candidate-attestation.js";
import { resolveCandidateRecordRelativePath } from "../../src/lib/work-unit/candidate-record-store.js";
import { resolveSubmissionBoundaryPath } from "../../src/lib/work-unit/submission-boundary-store.js";
import { parseIntegrationBoundaryLocus } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { deliveryStackPlanFixture } from "../fixtures/delivery-plan.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { expectPinnedObservation } from "../helpers/pinned-observation.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { seedWorkUnit, type SeedWorkUnitOptions } from "../helpers/store/seed-work-unit.js";
import { canonicalize, SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { IntegrationBoundaryLocusV2Schema } from
  "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";

const execFileAsync = promisify(execFile);

let repository: string;
let remote: string;

/** Initialize a repository with a bare `origin` around every test in the enclosing block. */
function useTerminalRepository(): void {
  const roots: string[] = [];
  beforeEach(async () => {
    repository = await createTempRepo("arc-delivery-terminal-");
    roots.push(repository);
    const init = await runArc(["init", "--yes", "--name", "delivery-terminal"], repository);
    expect(init.exitCode, init.stderr).toBe(0);
    await git(repository, ["add", "-A"]);
    await git(repository, ["commit", "-m", "init"]);
    remote = await mkdtemp(join(tmpdir(), "arc-delivery-terminal-remote-"));
    roots.push(remote);
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
    await git(repository, ["remote", "add", "origin", remote]);
  });

  afterEach(async () => {
    await removeGitBackedDirs(roots.splice(0));
  });
}

describe("delivery terminal recovery", () => {
  useTerminalRepository();

  it("applies the top remedy while its exact triggering member ref is present", async () => {
    const fixture = await installFixture({ triggerPresent: true, teardownReserved: false });
    const result = await runArcWithStdin(
      ["delivery", "top-remedy", "-"],
      repository,
      `${JSON.stringify({
        planId: fixture.planId,
        action: "retarget",
        repository: "owner/repo",
        protectedBaseRef: "main",
        remote: "origin",
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery top-remedy",
      status: "remedied",
      nextAction: "teardown-member",
    });
  });

  it("returns exact restoration coordinates instead of mutating after trigger deletion", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    const result = await runArcWithStdin(
      ["delivery", "top-remedy", "-"],
      repository,
      `${JSON.stringify({
        planId: fixture.planId,
        action: "retarget",
        repository: "owner/repo",
        protectedBaseRef: "main",
        remote: "origin",
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery top-remedy",
      status: "blocked",
      reason: "trigger-ref-restore-required",
      recovery: {
        ref: "refs/heads/delivery/member-1",
        head: fixture.triggerHead,
      },
    });
    await expect(stat(fixture.mutationMarker)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("settles a reopened top whose host view refreshes without adopting the new head", async () => {
    const fixture = await installFixture({ triggerPresent: true, teardownReserved: false });
    const rawBefore = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const before = { ...rawBefore, value: DeliveryStateV1Schema.parse(rawBefore.value) };
    const retainedHead = before.value.members.at(-1)!.coordinates!.head;
    await git(repository, ["commit", "--allow-empty", "-m", "advance terminal authoring"]);
    const advancedHead = await git(repository, ["rev-parse", "HEAD"]);
    await git(repository, ["push", "origin", `${advancedHead}:refs/heads/member-2`]);
    const refreshedHead = "f".repeat(40);
    const result = await runArcWithStdin(
      ["delivery", "top-remedy", "-"],
      repository,
      `${JSON.stringify({
        planId: fixture.planId,
        action: "reopen-and-retarget",
        repository: "owner/repo",
        protectedBaseRef: "main",
        remote: "origin",
      })}\n`,
      { env: { ...fixture.env, ARC_FAKE_TOP_CLOSED: "1", ARC_FAKE_REFRESHED_TOP: "1" } },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery top-remedy",
      status: "remedied",
      nextAction: "terminal-checkpoint",
      terminalHeadAction: "rebind-required",
      state: { value: { activeOperation: null } },
    });
    expect(JSON.parse(result.stdout)).not.toHaveProperty("top");
    const rawAfter = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const after = { ...rawAfter, value: DeliveryStateV1Schema.parse(rawAfter.value) };
    expect(after.value.members.at(-1)!.coordinates!.head).toBe(retainedHead);
    expect(after.value.members.at(-1)!.coordinates!.head).not.toBe(refreshedHead);
  });

  it("continues an applied highest teardown through the freshly observed top remedy", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: true });
    const request = `${JSON.stringify({
      planId: fixture.planId,
      repository: "owner/repo",
      remote: "origin",
    })}\n`;
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "applied",
      nextAction: "retarget",
      top: {
        status: "refused",
        reason: "top-target-mismatch",
        remedy: {
          nextAction: "retarget",
          repository: "owner/repo",
          changeRequestId: "402",
          protectedBaseRef: "main",
        },
      },
      state: { value: { activeOperation: null } },
    });

    const rawRestored = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const restored = { ...rawRestored, value: DeliveryStateV1Schema.parse(rawRestored.value) };
    expect(restored.value.members[0]).toMatchObject({
      ref: "refs/heads/delivery/member-1",
      coordinates: { head: fixture.triggerHead },
      changeRequest: { providerId: "github", changeRequestId: "401" },
    });

    const remedy = await runArcWithStdin(
      ["delivery", "top-remedy", "-"],
      repository,
      `${JSON.stringify({
        planId: fixture.planId,
        action: "retarget",
        repository: "owner/repo",
        protectedBaseRef: "main",
        remote: "origin",
      })}\n`,
      { env: fixture.env },
    );
    expect(remedy.exitCode, remedy.stderr).toBe(1);
    expect(JSON.parse(remedy.stdout)).toMatchObject({
      command: "delivery top-remedy",
      status: "blocked",
      reason: "trigger-ref-restore-required",
      recovery: {
        ref: "refs/heads/delivery/member-1",
        head: fixture.triggerHead,
      },
    });
  });

  it("preserves an exact unperformed teardown for its ordinary rerun", async () => {
    const fixture = await installFixture({ triggerPresent: true, teardownReserved: true });
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    const recovery = JSON.parse(result.stdout) as Record<string, unknown>;
    const plan = deliveryStackPlanFixture();
    expect(recovery).toMatchObject({
      command: "delivery reconcile",
      status: "retryable",
      transition: "preserved",
      action: "delivery-teardown",
      selector: {
        planId: fixture.planId,
        operationId: "teardown-recovery",
        operationKind: "teardown",
        affectedDeliverableIds: [plan.members[0]!.deliverableId],
      },
      recommendedActionText:
        "Rerun `arc delivery teardown` for the exact teardown reservation subject.",
    });
    const rawRestored = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const restored = { ...rawRestored, value: DeliveryStateV1Schema.parse(rawRestored.value) };
    expect(restored.value.activeOperation).toMatchObject({
      operationId: "teardown-recovery",
      kind: "teardown",
      affectedDeliverableIds: [plan.members[0]!.deliverableId],
    });
    await expect(git(repository, ["ls-remote", "--exit-code", "origin", "refs/heads/delivery/member-1"]))
      .resolves.toContain(fixture.triggerHead);

    const teardown = await runArcWithStdin(
      ["delivery", "teardown", "-"],
      repository,
      `${JSON.stringify({
        planId: fixture.planId,
        deliverableId: plan.members[0]!.deliverableId,
        repository: "owner/repo",
        protectedTargetRef: "refs/heads/main",
        remote: "origin",
      })}\n`,
      { env: fixture.env },
    );
    expect(teardown.exitCode, `${teardown.stderr}\n${teardown.stdout}`).toBe(0);
    expect(JSON.parse(teardown.stdout)).toMatchObject({
      command: "delivery teardown",
      status: "torn-down",
      nextAction: "terminal-checkpoint",
      top: { status: "ready", request: { baseRef: "main", state: "open" } },
    });
    await expect(stat(fixture.mutationMarker)).resolves.toBeDefined();
  });

  it("rebinds stale terminal coordinates to the independently settled current Candidate", async () => {
    const {
      fixture,
      envelope,
      terminal,
      currentBase,
      currentHead,
      currentTree,
      request,
    } = await installTerminalRebindFixture();
    const identity = SlugSchema.parse("test-user");
    const owner = OwnerIdentitySchema.parse({ type: "work-item", name: deliveryStackPlanFixture().workUnitId });
    const boundary = await readStoreRecord(repository, identity, recordReferences["review/integration-boundary"](owner));
    const meta = await readStoreRecord(repository, identity, recordReferences["work-item/meta"](owner));
    expect(boundary.fields).toMatchObject({ locus: "publication-pending" });
    expect(meta.fields).toMatchObject({ state: "Integrating", currentWorkflow: "integrate-work-unit" });

    const readPositionRequest = `${JSON.stringify({
      ...(JSON.parse(request) as Record<string, unknown>),
      continuation: "read-position",
    })}\n`;

    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, readPositionRequest, { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "rebound",
      nextAction: "read-position",
      state: {
        value: {
          members: [
            expect.anything(),
            {
              ...terminal,
              coordinates: { base: currentBase, head: currentHead, tree: currentTree },
            },
          ],
        },
      },
    });

    const replay = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );
    expect(replay.exitCode, replay.stderr).toBe(0);
    expect(JSON.parse(replay.stdout)).toMatchObject({
      status: "rebound",
      state: { revision: envelope.revision + 1 },
      nextAction: "rerun-checkpoint",
    });
  });

  it("rebinds a current terminal Candidate while the request targets its immediate predecessor", async () => {
    const {
      fixture,
      terminal,
      currentBase,
      currentHead,
      currentTree,
      request,
    } = await installTerminalRebindFixture({ requestBase: "predecessor" });

    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "rebound",
      nextAction: "rerun-checkpoint",
      state: {
        value: {
          members: [
            expect.anything(),
            {
              ...terminal,
              coordinates: { base: currentBase, head: currentHead, tree: currentTree },
            },
          ],
        },
      },
    });
  });

  it("uses the fresh protected request after a provider deletes the retained target ref", async () => {
    const {
      fixture,
      currentBase,
      currentHead,
      currentTree,
      request,
    } = await installTerminalRebindFixture({ settledRecord: true, staleTargetRef: true });

    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "rebound",
      nextAction: "rerun-checkpoint",
      state: {
        value: {
          members: [expect.anything(), { coordinates: { base: currentBase, head: currentHead, tree: currentTree } }],
        },
      },
    });
  });

  it("preserves the typed Git cause when the fresh protected base is unavailable", async () => {
    const { fixture, request } = await installTerminalRebindFixture({ settledRecord: true });
    const configPath = join(repository, ".arc", "system", "arc-config.yml");
    await writeFile(
      configPath,
      (await readFile(configPath, "utf8")).replace("branch.base: main", "branch.base: missing-base"),
    );
    await fixture.replaceHostText('"ref":"main","repo"', '"ref":"missing-base","repo"');

    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "refused",
      reason: "terminal-rebind-unavailable",
      cause: "git.nonzero-exit",
      detail: expect.stringContaining("missing-base"),
    });
  });

  it("recovers provider-deleted delivery refs through position, teardown, and terminal rebind", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    const plan = deliveryStackPlanFixture();
    await git(repository, ["reset", "--hard", fixture.targetHead]);
    for (const ref of ["member-2", "native-merge-result", "external-target"]) {
      await git(repository, ["update-ref", "-d", `refs/remotes/origin/${ref}`]);
    }
    await git(repository, ["reflog", "expire", "--expire=now", "--all"]);
    await git(repository, ["gc", "--prune=now"]);
    await expect(git(repository, [
      "show-ref", "--verify", "refs/heads/delivery/member-1",
    ])).rejects.toBeDefined();
    await expect(git(repository, ["cat-file", "-e", `${fixture.triggerHead}^{commit}`])).rejects.toBeDefined();

    const positionInput = {
      planId: fixture.planId,
      repository: "owner/repo",
      remote: "origin",
    };
    const positioned = await runArcWithStdin(
      ["delivery", "position", "-"],
      repository,
      `${JSON.stringify(positionInput)}\n`,
      { env: fixture.env },
    );
    expect(positioned.exitCode, `${positioned.stderr}\n${positioned.stdout}`).toBe(0);
    expect(JSON.parse(positioned.stdout)).toMatchObject({
      command: "delivery position",
      status: "position",
      nextAction: "teardown-member",
      selectedDeliverableId: plan.members[0]!.deliverableId,
    });

    const tornDown = await runArcWithStdin(
      ["delivery", "teardown", "-"],
      repository,
      `${JSON.stringify({
        ...positionInput,
        deliverableId: plan.members[0]!.deliverableId,
        protectedTargetRef: "refs/heads/main",
      })}\n`,
      { env: fixture.env },
    );
    expect(tornDown.exitCode, `${tornDown.stderr}\n${tornDown.stdout}`).toBe(0);
    expect(JSON.parse(tornDown.stdout)).toMatchObject({
      command: "delivery teardown",
      status: "torn-down",
      nextAction: "terminal-checkpoint",
      top: { status: "ready", request: { baseRef: "main", state: "open" } },
    });
    await expect(git(repository, [
      "ls-remote", "--exit-code", "origin", "refs/heads/delivery/member-1",
    ])).rejects.toBeDefined();

    await git(repository, ["fetch", "origin", "refs/heads/member-2"]);
    await git(repository, ["checkout", "-B", "member-2", "FETCH_HEAD"]);
    // The store holds the Candidate and its boundary off the branch, so recording them moves no head.
    await holdTerminalCandidate({
      baseRevision: fixture.terminalHead,
      attestedAt: "2026-09-10T12:00:00.000Z",
      verificationEvidenceRef: "verification://provider-deleted-recovery",
    });
    const recordHead = await git(repository, ["rev-parse", "HEAD"]);
    const recordTree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
    await git(repository, ["push", "origin", `${recordHead}:refs/heads/member-2`]);
    await fixture.replaceHostText(fixture.terminalHead, recordHead);
    const rawStateEnvelope = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      revision: number;
      value: unknown;
    };
    const stateEnvelope = { ...rawStateEnvelope, value: DeliveryStateV1Schema.parse(rawStateEnvelope.value) };
    await writeFile(fixture.statePath, `${JSON.stringify({
      ...stateEnvelope,
      value: {
        ...stateEnvelope.value,
        target: { ...stateEnvelope.value.target!, ref: "refs/heads/delivery/member-1" },
      },
    })}\n`);

    const rebound = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify(positionInput)}\n`,
      { env: fixture.env },
    );
    expect(rebound.exitCode, `${rebound.stderr}\n${rebound.stdout}`).toBe(0);
    expect(JSON.parse(rebound.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "rebound",
      nextAction: "rerun-checkpoint",
      state: {
        value: {
          members: [expect.anything(), {
            coordinates: { base: fixture.targetHead, head: recordHead, tree: recordTree },
          }],
        },
      },
    });
  });

  it("settles a terminal correction into the same recoverable scoped-verification continuation", async () => {
    const {
      fixture,
      envelope,
      currentHead,
      request,
    } = await installTerminalRebindFixture({ reviewFix: true });
    const selectedDeliverableId = deliveryStackPlanFixture().members.at(-1)!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({
        ...(JSON.parse(request) as Record<string, unknown>),
        continuation: "read-position",
        reviewFixSelectedDeliverableId: selectedDeliverableId,
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "rebound",
      selectedDeliverableId,
      nextAction: "verify-review-fix",
      verification: { memberDeliverableIds: [selectedDeliverableId], commitGateRequired: true },
      acknowledgementInput: {
        planId: fixture.planId,
        selectedDeliverableId,
        memberDeliverableIds: [selectedDeliverableId],
        expectedStateRevision: envelope.revision + 1,
        continuationDigest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
      },
      state: {
        value: {
          members: [expect.anything(), { coordinates: { head: currentHead } }],
          pendingReviewFixVerification: {
            selectedDeliverableId,
            memberDeliverableIds: [selectedDeliverableId],
          },
        },
      },
    });
  });

  // Windows does not deny writes to a directory with this POSIX mode
  it.skipIf(process.platform === "win32")("surfaces repository-state access denial while persisting a terminal rebind", async () => {
    const { fixture, request } = await installTerminalRebindFixture();
    const stateDirectory = dirname(fixture.statePath);
    await chmod(stateDirectory, 0o555);
    let result: Awaited<ReturnType<typeof runArcWithStdin>>;
    try {
      result = await runArcWithStdin(
        ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
      );
    } finally {
      await chmod(stateDirectory, 0o755);
    }

    expect(result.exitCode, result.stderr).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "refused",
      reason: "operational-state-not-writable",
      storage: "repository-git-common",
      cause: "permission-denied",
      recommendedActionText: expect.stringContaining("shared Git directory"),
    });
  });

  it("clears an unperformed top remedy before returning its fresh ordinary action", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    await holdPlanWorkUnit([]);
    await reserveInterruptedTopRemedy(fixture);
    const request = `${JSON.stringify({
      planId: fixture.planId,
      repository: "owner/repo",
      remote: "origin",
    })}\n`;
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    const recovery = JSON.parse(result.stdout) as Record<string, unknown>;
    const plan = deliveryStackPlanFixture();
    expect(recovery).toMatchObject({
      command: "delivery reconcile",
      status: "retryable",
      transition: "cleared",
      action: "delivery-top-remedy",
      selector: {
        planId: fixture.planId,
        operationId: "top-remedy-recovery",
        operationKind: "top-remedy",
        affectedDeliverableIds: [plan.members.at(-1)!.deliverableId],
      },
      recommendedActionText:
        "Rerun `arc delivery top-remedy` for the exact top-remedy reservation subject.",
    });
    const rawCleared = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      revision: number;
      value: unknown;
    };
    const cleared = { ...rawCleared, value: DeliveryStateV1Schema.parse(rawCleared.value) };
    expect(cleared.value.activeOperation).toBeNull();

    const replay = await runArcWithStdin(
      ["delivery", "reconcile", "-"], repository, request, { env: fixture.env },
    );
    expect(replay.exitCode, replay.stderr).toBe(1);
    const replayResult = JSON.parse(replay.stdout) as Record<string, unknown>;
    expect(replayResult).toMatchObject({
      command: "delivery reconcile",
      status: "blocked",
      reason: "observation-unavailable",
    });
    expect(replayResult).not.toHaveProperty("action");
    expect(replayResult).not.toHaveProperty("selector");
    const rawReplayedState = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      revision: number;
      value: unknown;
    };
    const replayedState = { ...rawReplayedState, value: DeliveryStateV1Schema.parse(rawReplayedState.value) };
    expect(replayedState).toEqual(cleared);

    const remedy = await runArcWithStdin(
      ["delivery", "top-remedy", "-"],
      repository,
      `${JSON.stringify({
        planId: fixture.planId,
        action: "retarget",
        repository: "owner/repo",
        protectedBaseRef: "main",
        remote: "origin",
      })}\n`,
      { env: fixture.env },
    );
    expect(remedy.exitCode, remedy.stderr).toBe(1);
    expect(JSON.parse(remedy.stdout)).toMatchObject({
      command: "delivery top-remedy",
      status: "blocked",
      reason: "trigger-ref-restore-required",
    });
  });

  it("retains a native landing reservation whose provider identity was not persisted", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    await reserveInterruptedNativeLanding(fixture, "submitting");
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_NATIVE_NONE: "1" } },
    );

    expect(result.exitCode, result.stderr).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "blocked",
      reason: "submission-before-persist-unresolved",
    });
    const rawRetained = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const retained = { ...rawRetained, value: DeliveryStateV1Schema.parse(rawRetained.value) };
    expect(retained.value.activeOperation).toMatchObject({
      operationId: "native-landing-recovery",
      kind: "land",
      mode: "native",
      effectIdentity: null,
    });
  });

  it("clears a persisted failed native effect only after exact none-landed observation", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    await reserveInterruptedNativeLanding(fixture, "identified");
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_NATIVE_NONE: "1" } },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "retryable",
      transition: "cleared",
      action: "delivery-native-land-select",
      selector: {
        planId: fixture.planId,
        operationId: "native-landing-recovery",
        operationKind: "land",
        mode: "native",
      },
    });
    const rawCleared = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const cleared = { ...rawCleared, value: DeliveryStateV1Schema.parse(rawCleared.value) };
    expect(cleared.value.activeOperation).toBeNull();
  });

  it("retains a provider-reported merged effect when the selected request identity mismatches", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    await reserveInterruptedNativeLanding(fixture, "identified");
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_NATIVE_MERGED: "1", ARC_FAKE_WRONG_HEAD: "1" } },
    );

    expect(result.exitCode, result.stderr).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "blocked",
      reason: "ambiguous-result",
    });
    const rawRetained = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const retained = { ...rawRetained, value: DeliveryStateV1Schema.parse(rawRetained.value) };
    expect(retained.value.activeOperation).toMatchObject({
      operationId: "native-landing-recovery",
      effectIdentity: { providerId: "github", effectId: "native-effect-1" },
    });
  });

  it("settles a native landing at its merge result when the protected target advances afterward", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    await reserveInterruptedNativeLanding(fixture, "identified");
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: {
        ...fixture.env,
        ARC_FAKE_NATIVE_MERGED: "1",
        ARC_FAKE_TARGET_ADVANCED: "1",
      } },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    const rawSettled = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const settled = { ...rawSettled, value: DeliveryStateV1Schema.parse(rawSettled.value) };
    expect(settled.value.target?.coordinates?.head).toBe(fixture.nativeMergeHead);
    expect(settled.value.target?.coordinates?.head).not.toBe(fixture.externalTargetHead);
  });

  it("retains an interrupted teardown reservation when the request head moved", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: true });
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: { ...fixture.env, ARC_FAKE_WRONG_HEAD: "1" } },
    );

    expect(result.exitCode, result.stderr).toBe(1);
    const recovery = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(recovery).toMatchObject({
      command: "delivery reconcile",
      status: "blocked",
    });
    expect(recovery).not.toHaveProperty("action");
    expect(recovery).not.toHaveProperty("selector");
    expect(recovery).toHaveProperty("recommendedActionText");
    const rawRetained = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const retained = { ...rawRetained, value: DeliveryStateV1Schema.parse(rawRetained.value) };
    expect(retained.value.activeOperation).toMatchObject({ kind: "teardown" });
  });

  it("clears an unperformed top remedy when its exact trigger ref remains present", async () => {
    const fixture = await installFixture({ triggerPresent: true, teardownReserved: false });
    await reserveInterruptedTopRemedy(fixture);
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "origin" })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "retryable",
      transition: "cleared",
      action: "delivery-top-remedy",
    });
    const rawCleared = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
      value: unknown;
    };
    const cleared = { ...rawCleared, value: DeliveryStateV1Schema.parse(rawCleared.value) };
    expect(cleared.value.activeOperation).toBeNull();
  });

  it("retains an interrupted top-remedy reservation when its trigger ref is unavailable", async () => {
    const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
    await reserveInterruptedTopRemedy(fixture);
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({ planId: fixture.planId, repository: "owner/repo", remote: "missing" })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, result.stderr).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "blocked",
    });
    const rawRetained = JSON.parse(await readFile(fixture.statePath, "utf8")) as { value: unknown };
    const retained = { ...rawRetained, value: DeliveryStateV1Schema.parse(rawRetained.value) };
    expect(retained.value.activeOperation).toMatchObject({ kind: "top-remedy" });
  });
});

describe("delivery terminal recovery over committed records", () => {
  // These cases settle the Candidate and its boundary in a commit, so that an advance made only of record writes moves
  // the head the terminal binds. The store keeps those records off the branch, where no record write moves a head.
  useInRepoStoreForEach();
  useTerminalRepository();

  it("renews verification for substantive movement past a settled record-only terminal", async () => {
    const { fixture, envelope, currentHead, request } = await installTerminalRebindFixture({
      reviewFix: true,
      settledRecord: true,
    });
    const selectedDeliverableId = deliveryStackPlanFixture().members.at(-1)!.deliverableId;
    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({
        ...(JSON.parse(request) as Record<string, unknown>),
        continuation: "read-position",
        reviewFixSelectedDeliverableId: selectedDeliverableId,
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      command: "delivery reconcile",
      status: "rebound",
      selectedDeliverableId,
      nextAction: "verify-review-fix",
      verification: { memberDeliverableIds: [selectedDeliverableId], target: { head: currentHead } },
      state: {
        revision: envelope.revision + 1,
        value: {
          members: [expect.anything(), { coordinates: { head: currentHead } }],
          pendingReviewFixVerification: {
            selectedDeliverableId,
            memberDeliverableIds: [selectedDeliverableId],
          },
        },
      },
    });
  });

  it("routes a record-only advance past the head the terminal binds", async () => {
    const { fixture, request } = await installTerminalRebindFixture({
      settledRecord: true,
      recordOnlyMovement: true,
    });
    const selectedDeliverableId = deliveryStackPlanFixture().members.at(-1)!.deliverableId;

    const result = await runArcWithStdin(
      ["delivery", "reconcile", "-"],
      repository,
      `${JSON.stringify({
        ...(JSON.parse(request) as Record<string, unknown>),
        continuation: "read-position",
        reviewFixSelectedDeliverableId: selectedDeliverableId,
      })}\n`,
      { env: fixture.env },
    );

    expect(result.exitCode, `${result.stderr}\n${result.stdout}`).toBe(0);
    expectPinnedObservation(JSON.parse(result.stdout), {
      behavior: "An advance made only of the ceremony's own record writes adds no authored change to review, "
        + "so resuming over it should return the caller to position rather than raise a verification task "
        + "against a fix nobody wrote.",
      observed: { status: "rebound", nextAction: "verify-review-fix" },
      target: { nextAction: "read-position" },
    });
    // Part of the held result rather than a property worth keeping: the task is not merely signalled, it is
    // persisted against a member, so whatever retires the hold above has to clear this record as well.
    expect(JSON.parse(result.stdout)).toMatchObject({
      state: {
        value: {
          pendingReviewFixVerification: {
            selectedDeliverableId,
            memberDeliverableIds: [selectedDeliverableId],
          },
        },
      },
    });
  });
});

async function installFixture(input: {
  readonly triggerPresent: boolean;
  readonly teardownReserved: boolean;
}): Promise<{
  readonly planId: string;
  readonly targetHead: string;
  readonly triggerHead: string;
  readonly terminalHead: string;
  readonly nativeMergeHead: string;
  readonly externalTargetHead: string;
  readonly tree: string;
  readonly statePath: string;
  readonly mutationMarker: string;
  readonly replaceHostText: (before: string, after: string) => Promise<void>;
  readonly env: Record<string, string>;
}> {
  const plan = deliveryStackPlanFixture();
  const targetHead = await git(repository, ["rev-parse", "HEAD"]);
  const tree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
  await git(repository, ["commit", "--allow-empty", "-m", "member 1"]);
  const triggerHead = await git(repository, ["rev-parse", "HEAD"]);
  await git(repository, ["commit", "--allow-empty", "-m", "member 2"]);
  const terminalHead = await git(repository, ["rev-parse", "HEAD"]);
  const nativeMergeHead = await git(repository, [
    "commit-tree", tree, "-p", targetHead, "-p", triggerHead, "-m", "native merge",
  ]);
  const externalTargetHead = await git(repository, [
    "commit-tree", tree, "-p", nativeMergeHead, "-m", "external landing",
  ]);
  const branchPushes = [
    `${targetHead}:refs/heads/main`,
    `${terminalHead}:refs/heads/member-2`,
    `${nativeMergeHead}:refs/heads/native-merge-result`,
    `${externalTargetHead}:refs/heads/external-target`,
  ];
  if (input.triggerPresent) branchPushes.push(`${triggerHead}:refs/heads/delivery/member-1`);
  await git(repository, ["push", "origin", ...branchPushes]);

  const state = DeliveryStateV1Schema.parse({
    schemaVersion: 1,
    semanticsVersion: "delivery-state/v1",
    planId: plan.planId,
    workUnitId: plan.workUnitId,
    boundPlan: { planRevision: plan.planRevision, planDigest: plan.planDigest },
    target: { ref: "refs/heads/main", coordinates: { head: targetHead, tree } },
    members: plan.members.map((member, index) => ({
      deliverableId: member.deliverableId,
      ref: index === 0 ? "refs/heads/delivery/member-1" : "refs/heads/member-2",
      changeRequest: { providerId: "github", changeRequestId: String(401 + index) },
      coordinates: index === 0
        ? { base: targetHead, head: triggerHead, tree }
        : { base: triggerHead, head: terminalHead, tree },
    })),
    activeOperation: null,
    pendingReviewFixVerification: null,
  });
  let storedState: DeliveryStateV1 = state;
  let revision = 1;
  if (input.teardownReserved) {
    const trigger = state.members[0]!;
    const snapshot = { target: state.target, members: [trigger] };
    const reserved = reserveDeliveryOperation({ revision, value: state }, plan, {
      operationId: "teardown-recovery",
      kind: "teardown",
      mode: "member",
      candidateHeads: [],
      affectedDeliverableIds: [trigger.deliverableId],
      expectedStateRevision: revision,
      before: snapshot,
      requested: snapshot,
    });
    expect(reserved.status).toBe("reserved");
    if (reserved.status !== "reserved") throw new Error("fixture reservation refused");
    storedState = reserved.state;
    revision += 1;
  }

  const deliveryRoot = join(repository, ".git", "arc", "delivery");
  const planDirectory = join(deliveryRoot, "plans");
  const stateDirectory = join(deliveryRoot, "state");
  await Promise.all([
    mkdir(planDirectory, { recursive: true }),
    mkdir(stateDirectory, { recursive: true }),
  ]);
  await writeFile(join(planDirectory, `${plan.planId}.json`), `${JSON.stringify(plan)}\n`);
  const statePath = join(stateDirectory, `${plan.planId}.json`);
  await writeFile(statePath, `${JSON.stringify({
    schemaVersion: 1,
    semanticsVersion: "delivery-state-store/v1",
    planId: plan.planId,
    revision,
    value: storedState,
  })}\n`);

  const fakeBin = join(repository, "fake-bin");
  const mutationMarker = join(repository, "top-remedy-mutated");
  const reopenMarker = join(repository, "top-remedy-reopened");
  const request = (
    number: number,
    member: number,
    requestHead: string,
    stateValue: "open" | "closed",
    base: string,
    mergeCommitSha?: string,
    merged = stateValue === "closed",
  ) => JSON.stringify({
    number,
    state: stateValue,
    merged,
    draft: stateValue === "open",
    head: {
      ref: member === 1 ? "delivery/member-1" : "member-2",
      sha: requestHead,
      repo: { full_name: "owner/repo" },
    },
    base: { ref: base, repo: { full_name: "owner/repo" } },
    merge_commit_sha: merged ? mergeCommitSha ?? nativeMergeHead : null,
  });
  await mkdir(fakeBin);
  let body = [
    "case \"$2\" in",
    "  view)",
    "    case \"$*\" in",
    "      *\" 402 \"*) printf '%s\\n' '{\"id\":\"PR_terminal\"}' ;;",
    "      *) exit 1 ;;",
    "    esac",
    "    ;;",
    "  graphql)",
    "    case \"$*\" in",
    "      *updatePullRequest*state:OPEN*baseRefName:*) exit 1 ;;",
    "      *updatePullRequest*state:OPEN*id=PR_terminal*)",
    "        : > \"$ARC_FAKE_GH_REOPEN_MARKER\"",
    "        printf '%s\\n' '{\"data\":{\"updatePullRequest\":{\"pullRequest\":{\"id\":\"PR_terminal\"}}}}'",
    "        ;;",
    "      *) exit 1 ;;",
    "    esac",
    "    ;;",
    "  repos/owner/repo/pulls/401)",
    `    if [ "\${ARC_FAKE_NATIVE_NONE:-0}" = "1" ]; then printf '%s\\n' '${request(401, 1, triggerHead, "open", "main")}'; elif [ "\${ARC_FAKE_WRONG_HEAD:-0}" = "1" ]; then printf '%s\\n' '${request(401, 1, "f".repeat(40), "closed", "main")}'; else printf '%s\\n' '${request(401, 1, triggerHead, "closed", "main")}'; fi`,
    "    ;;",
    "  repos/owner/repo/pulls/401/merge-async/native-effect-1)",
    "    if [ \"${ARC_FAKE_NATIVE_MERGED:-0}\" = \"1\" ]; then printf '%s\\n' '{\"status\":\"merged\"}'; else printf '%s\\n' '{\"status\":\"failed\"}'; fi",
    "    ;;",
    "  repos/owner/repo/pulls/402)",
    "    case \"$*\" in",
    "      *--method*PATCH*) : > \"$ARC_FAKE_GH_MARKER\"; printf '{}\\n' ;;",
    `      *) if [ -f "$ARC_FAKE_GH_MARKER" ]; then if [ "\${ARC_FAKE_REFRESHED_TOP:-0}" = "1" ]; then printf '%s\\n' '${request(402, 2, "f".repeat(40), "open", "main")}'; else printf '%s\\n' '${request(402, 2, terminalHead, "open", "main")}'; fi; elif [ -f "$ARC_FAKE_GH_REOPEN_MARKER" ]; then printf '%s\\n' '${request(402, 2, terminalHead, "open", "delivery/member-1", undefined, false)}'; elif [ "\${ARC_FAKE_TOP_CLOSED:-0}" = "1" ]; then printf '%s\\n' '${request(402, 2, terminalHead, "closed", "delivery/member-1", undefined, false)}'; else printf '%s\\n' '${request(402, 2, terminalHead, "open", "delivery/member-1")}'; fi ;;`,
    "    esac",
    "    ;;",
    "  repos/owner/repo/git/ref/heads/main)",
    `    if [ "\${ARC_FAKE_TARGET_ADVANCED:-0}" = "1" ]; then printf '%s\\n' '${JSON.stringify({ object: { sha: externalTargetHead } })}'; else printf '%s\\n' '${JSON.stringify({ object: { sha: targetHead } })}'; fi`,
    "    ;;",
    `  repos/owner/repo/git/commits/${targetHead})`,
    `    printf '%s\\n' '${JSON.stringify({ tree: { sha: tree } })}'`,
    "    ;;",
    `  repos/owner/repo/git/commits/${externalTargetHead})`,
    `    printf '%s\\n' '${JSON.stringify({ tree: { sha: tree } })}'`,
    "    ;;",
    "  *) echo \"unexpected gh invocation: $*\" >&2; exit 1 ;;",
    "esac",
    "",
  ].join("\n");
  const basePath = process.env.PATH ?? "";
  const writeHost = () => writeFakeProgram(fakeBin, "gh", { runtime: "shell", basePath, body });
  const PATH = await writeHost();
  const replaceHostText = async (before: string, after: string): Promise<void> => {
    body = body.replaceAll(before, after);
    await writeHost();
  };
  return {
    planId: plan.planId,
    targetHead,
    triggerHead,
    terminalHead,
    nativeMergeHead,
    externalTargetHead,
    tree,
    statePath,
    mutationMarker,
    replaceHostText,
    env: {
      PATH,
      ARC_FAKE_GH_MARKER: mutationMarker,
      ARC_FAKE_GH_REOPEN_MARKER: reopenMarker,
    },
  };
}

async function reserveInterruptedTopRemedy(fixture: {
  readonly statePath: string;
}): Promise<void> {
  const rawEnvelope = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
    planId: string;
    revision: number;
    value: unknown;
  };
  const envelope = { ...rawEnvelope, value: DeliveryStateV1Schema.parse(rawEnvelope.value) };
  const trigger = envelope.value.members.at(-2)!;
  const terminal = envelope.value.members.at(-1)!;
  const before = { target: envelope.value.target, members: [terminal] };
  const value = DeliveryStateV1Schema.parse({
    ...envelope.value,
    activeOperation: {
      operationId: "top-remedy-recovery",
      kind: "top-remedy",
      affectedDeliverableIds: [terminal.deliverableId],
      stateRevision: envelope.revision,
      boundPlanDigest: envelope.value.boundPlan.planDigest,
      before,
      requested: before,
      effect: {
        providerId: terminal.changeRequest!.providerId,
        repository: "owner/repo",
        changeRequestId: terminal.changeRequest!.changeRequestId,
        headRef: terminal.ref!.replace(/^refs\/heads\//u, ""),
        headSha: terminal.coordinates!.head,
        triggerRef: trigger.ref!,
        triggerHeadSha: trigger.coordinates!.head,
        fromBaseRef: "delivery/member-1",
        protectedBaseRef: "main",
        action: "retarget",
      },
    },
  });
  await writeFile(fixture.statePath, `${JSON.stringify({
    schemaVersion: 1,
    semanticsVersion: "delivery-state-store/v1",
    planId: envelope.planId,
    revision: envelope.revision + 1,
    value,
  })}\n`);
}

async function reserveInterruptedNativeLanding(
  fixture: { readonly statePath: string },
  phase: "prepared" | "submitting" | "identified",
): Promise<void> {
  const rawEnvelope = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
    planId: string;
    revision: number;
    value: unknown;
  };
  const envelope = { ...rawEnvelope, value: DeliveryStateV1Schema.parse(rawEnvelope.value) };
  const plan = deliveryStackPlanFixture();
  const members = envelope.value.members.slice(0, -1);
  const top = members.at(-1);
  if (top?.changeRequest === null || top?.changeRequest === undefined || top.coordinates === null) {
    throw new Error("fixture native member must be fully bound");
  }
  const snapshot = { target: envelope.value.target, members };
  const operationId = "native-landing-recovery";
  const reserved = reserveDeliveryOperation({ revision: envelope.revision, value: envelope.value }, plan, {
    operationId,
    kind: "land",
    mode: "native",
    nativeArm: "linked-atomic",
    affectedDeliverableIds: members.map((member) => member.deliverableId),
    expectedStateRevision: envelope.revision,
    before: snapshot,
    requested: snapshot,
    effect: {
      providerId: "github",
      repository: "owner/repo",
      changeRequestId: top.changeRequest.changeRequestId,
      headSha: top.coordinates.head,
      baseRef: "main",
      targetRef: "refs/heads/main",
      strategy: "merge",
      mergePolicy: {
        repository: "owner/repo",
        stackPosition: "intermediate",
        method: "merge",
        allowedMethods: ["merge"],
        policyFingerprint: `sha256:${"a".repeat(64)}`,
      },
    },
  });
  if (reserved.status !== "reserved") throw new Error("fixture native reservation refused");
  const submitting = phase === "prepared"
    ? null
    : beginNativeDeliverySubmission(
        { revision: envelope.revision + 1, value: reserved.state },
        operationId,
      );
  if (submitting?.status === "refused") throw new Error("fixture native submission transition refused");
  const attached = phase === "identified" && submitting?.status === "begun"
    ? attachDeliveryOperationEffectIdentity(
        { revision: envelope.revision + 2, value: submitting.state },
        operationId,
        { providerId: "github", effectId: "native-effect-1" },
      )
    : null;
  if (attached?.status === "refused") throw new Error("fixture native identity attachment refused");
  await writeFile(fixture.statePath, `${JSON.stringify({
    ...envelope,
    revision: envelope.revision + (phase === "prepared" ? 1 : phase === "submitting" ? 2 : 3),
    value: phase === "prepared"
      ? reserved.state
      : phase === "submitting" && submitting?.status === "begun"
        ? submitting.state
        : attached?.status === "attached"
          ? attached.state
          : reserved.state,
  })}\n`);
}

async function installTerminalRebindFixture(input: {
  readonly requestBase?: "target" | "predecessor";
  readonly reviewFix?: boolean;
  readonly staleTargetRef?: boolean;
  /**
   * Settle the Candidate and boundary before the terminal binds them. The in-repo store settles them in a commit; the
   * store holds them off the branch, so there settling moves no head.
   */
  readonly settledRecord?: boolean;
  /**
   * Bind the terminal to the head the record write advanced past, rather than to the record itself.
   *
   * Without this the terminal always binds the post-record head, so an advance made only of record
   * writes cannot arise — the one arrangement this file otherwise cannot express.
   */
  readonly recordOnlyMovement?: boolean;
} = {}): Promise<{
  readonly fixture: Awaited<ReturnType<typeof installFixture>>;
  readonly envelope: { readonly revision: number };
  readonly terminal: DeliveryStateV1["members"][number];
  readonly currentBase: string;
  readonly currentHead: string;
  readonly currentTree: string;
  readonly request: string;
}> {
  const fixture = await installFixture({ triggerPresent: false, teardownReserved: false });
  const rawEnvelope = JSON.parse(await readFile(fixture.statePath, "utf8")) as {
    planId: string;
    revision: number;
    value: unknown;
  };
  const envelope = { ...rawEnvelope, value: DeliveryStateV1Schema.parse(rawEnvelope.value) };
  const terminal = envelope.value.members.at(-1)!;
  const candidateHead = await git(repository, ["rev-parse", "HEAD"]);
  const recordPaths = await holdTerminalCandidate({
    baseRevision: candidateHead,
    attestedAt: "2026-08-22T12:00:00.000Z",
    verificationEvidenceRef: "verification://delivery-terminal",
  });
  if (input.requestBase !== "predecessor") await writeFile(fixture.mutationMarker, "");
  let recordHead: string | null = null;
  if (input.settledRecord === true) {
    if (recordPaths.length > 0) {
      await git(repository, ["add", "--", ...recordPaths]);
      await git(repository, ["commit", "--no-verify", "-m", "chore(delivery): carry correction review boundary"]);
    }
    recordHead = await git(repository, ["rev-parse", "HEAD"]);
  }
  if (input.reviewFix === true) {
    await writeFile(join(repository, "terminal-correction.ts"), "export const correction = true;\n");
    await git(repository, ["add", "terminal-correction.ts"]);
    await git(repository, ["commit", "-m", "fix terminal member"]);
  }
  const currentHead = await git(repository, ["rev-parse", "HEAD"]);
  const currentTree = await git(repository, ["rev-parse", "HEAD^{tree}"]);
  if (input.reviewFix === true || input.settledRecord === true) {
    await git(repository, ["push", "origin", `${currentHead}:refs/heads/member-2`]);
    await fixture.replaceHostText(candidateHead, currentHead);
  }
  const localBase = await git(repository, ["rev-parse", "refs/heads/main"]);
  const authoritativeBase = await git(repository, ["rev-parse", "refs/remotes/origin/main"]);
  expect(localBase).not.toBe(authoritativeBase);
  const currentBase = await git(repository, [
    "merge-base",
    currentHead,
    input.requestBase === "predecessor" ? fixture.triggerHead : authoritativeBase,
  ]);
  const stale = DeliveryStateV1Schema.parse({
    ...envelope.value,
    target: input.staleTargetRef === true
      ? { ...envelope.value.target!, ref: "refs/heads/delivery/member-1" }
      : envelope.value.target,
    members: envelope.value.members.map((member, index, members) => index === members.length - 1
      ? {
          ...member,
          coordinates: {
            ...member.coordinates!,
            base: fixture.triggerHead,
            head: input.recordOnlyMovement === true
              ? candidateHead
              : recordHead ?? (input.reviewFix === true ? candidateHead : fixture.triggerHead),
          },
        }
      : member),
  });
  await writeFile(fixture.statePath, `${JSON.stringify({ ...envelope, value: stale })}\n`);
  return {
    fixture,
    envelope,
    terminal,
    currentBase,
    currentHead,
    currentTree,
    request: `${JSON.stringify({
      planId: fixture.planId,
      repository: "owner/repo",
      remote: "origin",
    })}\n`,
  };
}

/** Whether the running case composes the ref store, as every case does but those over committed records. */
function onStore(): boolean {
  return process.env[IN_REPO_STORE_OVERRIDE] !== "1";
}

/** Hold the delivery plan's work unit in the store with the given records, bound to the checkout in place. */
async function holdPlanWorkUnit(
  records: NonNullable<SeedWorkUnitOptions["records"]>, meta?: SeedWorkUnitOptions["meta"],
): Promise<void> {
  const branch = await git(repository, ["branch", "--show-current"]);
  await seedWorkUnit(repository, deliveryStackPlanFixture().workUnitId, {
    identity: "test-user", branch, bind: repository, records, meta,
  });
}

/**
 * Hold the plan's work unit's attested Candidate and its publication-pending boundary where the running store keeps
 * them: as the work unit's records in the store, or as files in the checkout for the in-repo store to read.
 * @returns The files written, which the in-repo store settles by committing; none on the store.
 */
async function holdTerminalCandidate(input: {
  readonly baseRevision: string;
  readonly attestedAt: string;
  readonly verificationEvidenceRef: string;
}): Promise<readonly string[]> {
  const workUnit = deliveryStackPlanFixture().workUnitId;
  const subject = createCandidateSubjectSnapshot([]);
  const attestation = createCandidateAttestation({ workUnit, subject, attestedBy: "owner", ...input });
  const candidate = serializeCandidateManagedRecord({
    schemaVersion: 1,
    semanticsVersion: "candidate-attestation/v1",
    attestation,
    subject,
    transitions: [],
    lineageAttestations: [],
  });
  const boundary = {
    mode: "integration-boundary",
    workUnit,
    candidateId: attestation.candidateId,
    candidateSubjectDigest: subject.subjectDigest,
    locus: "publication-pending",
    nextAction: {
      kind: "continue-publication",
      command: `arc publish ${workUnit}`,
      interactionText: "Continue publication.",
    },
    reservation: null,
    terminus: null,
  } as const;
  if (onStore()) {
    await holdPlanWorkUnit([
      { kind: "review/candidate", content: candidate },
      { kind: "review/integration-boundary", content: canonicalize(IntegrationBoundaryLocusV2Schema.parse({
        ...boundary, schemaVersion: 2, deliveryReviewTermini: [], readinessBinding: null,
      })) },
    ], { state: "Integrating", currentWorkflow: "integrate-work-unit" });
    return [];
  }
  const candidatePath = join(repository, resolveCandidateRecordRelativePath(workUnit));
  const boundaryPath = join(repository, resolveSubmissionBoundaryPath(workUnit));
  await mkdir(dirname(candidatePath), { recursive: true });
  await Promise.all([
    writeFile(candidatePath, candidate),
    writeFile(boundaryPath, `${JSON.stringify(parseIntegrationBoundaryLocus({
      ...boundary, schemaVersion: 1, policy: null,
    }))}\n`),
  ]);
  return [candidatePath, boundaryPath];
}
