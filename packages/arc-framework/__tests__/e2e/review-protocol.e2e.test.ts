import { installReviewScenarioHost } from "../helpers/review-closure-e2e.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { join } from "node:path";
import {
  access,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";

import { afterEach, describe, expect, it } from "vitest";

import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { useInRepoStore } from "../helpers/in-repo-store-override.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readStoreRecord, removeStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { boundaryV2Fixture } from "../fixtures/review-boundary.js";

import {
  cleanupTempDir,
  createTempRepo,
  git,
  runArc,
  runArcWithStdin,
} from "./helpers.js";

import {
  approvedRejection,
  continuation,
  invoke,
  localPrepareRequest,
  nameFixtureReviewInLaunch,
  prepareLocal,
  seedReviewWorkUnit,
  type LocalPreparePayload,
  type ReductionFindingsPayload,
} from "../helpers/review-protocol.js";
import { withResultJson } from "../helpers/review-result-reading.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (root) => cleanupTempDir(root)));
});

async function fixture(): Promise<string> {
  const root = await createTempRepo("arc-review-protocol-");
  roots.push(root);
  await seedReviewWorkUnit(root);
  return root;
}

function localResult(
  prepared: LocalPreparePayload,
  result: "clean" | "findings",
) {
  return {
    status: "complete",
    disclosure: evaluatorDisclosure(),
    result,
    targetId: prepared.target.targetId,
    headSha: prepared.target.headSha,
    headTree: prepared.target.headTree,
    rubricVersion: prepared.reviewerPayload.guidance.rubricVersion,
    rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
    sourceDigest: prepared.reviewerPayload.sourceDigest,
    guidanceDigest: prepared.reviewerPayload.guidanceDigest,
    evaluatorIdentity: prepared.request.evaluatorIdentity,
    reviewRunId: `run-${result}`,
    applicabilityId: null,
    findings: result === "findings"
      ? [{
          findingId: "finding-1",
          severity: "major",
          locus: "reviewed.txt:1",
          evidenceUrlOrId: "review:finding-1",
        }]
      : [],
  };
}

describe("built review protocol", () => {
  it("distinguishes the singleton status route from an unreadable boundary", async () => {
    // The in-repo store keeps the boundary as a file, which the case corrupts; the store refuses a malformed record.
    useInRepoStore();
    const root = await fixture();
    const boundaryDir = join(root, ".arc", "system", ".internal", "candidates");
    const boundaryPath = join(boundaryDir, "review-protocol.boundary.json");
    expect(JSON.parse(await readFile(boundaryPath, "utf8"))).toMatchObject({
      locus: "candidate-review-pending",
    });

    const result = await runArc(["review", "status", "--work-unit", "review-protocol", "--json"], root);

    expect(result.exitCode).toBe(64);
    const refusal = JSON.parse(result.stdout) as { remedy: { text: string } };
    expect(refusal).toMatchObject({
      mode: "review-status",
      state: "blocked",
      nextAction: "stop",
      reason: "wrong-route",
      detail: expect.stringContaining("Use --target"),
      remedy: {
        argv: ["arc", "review", "status", "--help"],
        text: expect.stringContaining("use --target"),
      },
    });
    expect(refusal.remedy.text).not.toContain("Resolve the operational failure");

    await writeFile(boundaryPath, "not JSON", "utf8");
    const unreadable = await runArc(["review", "status", "--work-unit", "review-protocol", "--json"], root);
    expect(unreadable.exitCode).toBe(1);
    expect(JSON.parse(unreadable.stdout)).toMatchObject({
      state: "blocked",
      reason: "status-unavailable",
      remedy: {
        argv: ["arc", "review", "status", "--work-unit", "review-protocol"],
        text: expect.stringContaining("Resolve the operational failure"),
      },
    });

    await rm(boundaryPath);
    const missing = await runArc(["review", "status", "--work-unit", "review-protocol", "--json"], root);
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({
      state: "blocked",
      reason: "status-unavailable",
      remedy: {
        argv: ["arc", "review", "status", "--work-unit", "review-protocol"],
        text: expect.stringContaining("Resolve the operational failure"),
      },
    });
  });

  it("distinguishes the singleton status route from a missing boundary record", async () => {
    const root = await fixture();
    const command = ["review", "status", "--work-unit", "review-protocol", "--json"];
    const identity = SlugSchema.parse("test-user");
    const primary = await readStoreRecord(root, identity, recordReferences["work-item/meta"](
      OwnerIdentitySchema.parse({ type: "work-item", name: "review-protocol" })));
    const reference = recordReferences["review/integration-boundary"](primary.reference.owner);
    await seedStore(root, identity, [{ reference, content: JSON.stringify({ ...boundaryV2Fixture(), workUnit: "review-protocol" }) }]);
    const older = await runArc(command, root);
    expect(older.exitCode).toBe(1);
    const refusal = JSON.parse(older.stdout) as { remedy: { argv: string[] } };
    const remedy = ["arc", "review", "pre-publication", "review-protocol"];
    expect(refusal).toMatchObject({ detail: expect.stringContaining("has an older publication boundary"),
      remedy: { argv: remedy } });
    const origin = join(root, ".git", "review-base.git"), repository = "owner/repo";
    const url = `https://github.com/${repository}.git`;
    const host = await installReviewScenarioHost({ directory: join(root, ".git", "scenario-host"),
      origin, repository, branch: "feat/review-protocol", pull: 42 });
    await git(root, ["remote", "add", "origin", url]);
    await git(root, ["config", `url.${origin}.insteadOf`, url]);
    await git(root, ["fetch", "origin", "main"]);
    const prepared = await runArc(withResultJson(refusal.remedy.argv.slice(1)), root, { env: host.env });
    expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
    expect(JSON.parse(prepared.stdout)).toMatchObject({ schemaVersion: 3, locus: "review-pending" });

    const result = await runArc(command, root);

    expect(result.exitCode).toBe(64);
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-status",
      state: "blocked",
      nextAction: "stop",
      reason: "wrong-route",
      remedy: { argv: ["arc", "review", "status", "--help"] },
    });

    await removeStoreRecord(root, identity, reference);
    const missing = await runArc(command, root);
    expect(missing.exitCode).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({
      state: "blocked",
      reason: "status-unavailable",
      remedy: {
        argv: ["arc", "review", "status", "--work-unit", "review-protocol"],
        text: expect.stringContaining("Resolve the operational failure"),
      },
    });
  });

  it("returns a typed refusal when exact-target status runs outside an ARC project", async () => {
    const root = await createTempRepo("arc-review-status-outside-");
    roots.push(root);
    const target = {
      repository: "owner/repo",
      headRef: "feat/review-status",
      headSha: "d".repeat(40),
    };

    const result = await runArc([
      "review",
      "status",
      "--target",
      JSON.stringify(target), "--json",
    ], root);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-status",
      target,
      state: "blocked",
      nextAction: "stop",
      reason: "status-unavailable",
      remedy: { argv: ["arc", "review", "status", "--target", JSON.stringify(target)] },
    });
  });

  it("completes and re-enters a clean local review through the public verbs", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);

    await expect(access(prepared.reviewerPayload.reviewRoot)).resolves.toBeUndefined();
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "suspended", nextAction: "wait" });

    const attested = await invoke(root, ["review", "local", "attest", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
      result: localResult(prepared, "clean"),
    });
    expect(attested).toMatchObject({ state: "attested-current", nextAction: "reduce" });
    await expect(access(prepared.reviewerPayload.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });

    await expect(invoke(
      root,
      ["review", "local", "prepare", "-", "--json"],
      localPrepareRequest(),
    )).resolves.toMatchObject({
      state: "review-complete",
      nextAction: "reduce",
      payload: { operationId: prepared.operationId },
    });
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "review-complete", nextAction: "reduce" });
    await expect(invoke(root, ["review", "reduce", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "advisory-complete", nextAction: "none" });
  });

  it("cancels a pending dispatch and accepts a fresh evaluator without settling the old review", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);
    const request = { schemaVersion: 1, ...continuation(prepared) };
    const cancelled = await invoke(root, ["review", "local", "cancel", "-", "--json"], request);
    expect(cancelled).toMatchObject({ state: "cancelled", nextAction: "rerun-review" });
    expect(cancelled.payload).not.toHaveProperty("result");
    expect(cancelled.payload).not.toHaveProperty("receiptRef");
    await expect(access(prepared.reviewerPayload.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });
    const late = await runArcWithStdin(["review", "local", "attest", "-", "--json"], root, JSON.stringify({
      ...request, result: localResult(prepared, "clean"),
    }));
    expect(late.exitCode, late.stdout + late.stderr).toBe(1);
    expect(JSON.parse(late.stdout)).toMatchObject({ error: { message: expect.stringContaining("arc review local cancel") } });
    await expect(invoke(root, ["review", "local", "cancel", "-", "--json"], request)).resolves.toMatchObject({
      state: "cancelled", nextAction: "rerun-review", payload: { outcome: "already-ended" },
    });
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], request)).resolves.toMatchObject({
      state: "terminal-operation", nextAction: "rerun-review",
    });

    const fresh = await invoke(root, ["review", "local", "prepare", "-", "--json"], {
      ...localPrepareRequest(), evaluatorIdentity: "reviewer-2",
    });
    expect(fresh).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const replacement = fresh.payload as LocalPreparePayload;
    expect(replacement.operationId).not.toBe(prepared.operationId);
    expect(replacement.target).toEqual(prepared.target);
    expect(replacement.request.evaluatorIdentity).toBe("reviewer-2");
    await expect(invoke(root, ["review", "local", "attest", "-", "--json"], {
      schemaVersion: 1, ...continuation(replacement), result: localResult(replacement, "clean"),
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });
    await expect(invoke(root, ["review", "local", "cancel", "-", "--json"], {
      schemaVersion: 1, ...continuation(replacement),
    })).resolves.toMatchObject({ state: "terminal-operation", nextAction: "resume-review" });
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], {
      schemaVersion: 1, ...continuation(replacement),
    })).resolves.toMatchObject({ state: "review-complete", nextAction: "reduce" });
    expect(await git(root, ["status", "--porcelain"])).toBe("");
  }, 180_000);

  it("settles local findings and replays the approved disposition through public verbs", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);
    await expect(invoke(root, ["review", "local", "attest", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
      result: localResult(prepared, "findings"),
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });

    await expect(invoke(
      root,
      ["review", "local", "prepare", "-", "--json"],
      localPrepareRequest(),
    )).resolves.toMatchObject({
      state: "review-complete",
      nextAction: "reduce",
      payload: { operationId: prepared.operationId },
    });
    const reduced = await invoke(root, ["review", "reduce", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
    });
    expect(reduced).toMatchObject({ state: "findings", nextAction: "respond" });
    const responseSource = (reduced.payload as ReductionFindingsPayload).responseSource;
    await nameFixtureReviewInLaunch(root, prepared.operationId);
    const request = {
      schemaVersion: 1,
      source: responseSource,
      policyRequest: await responsePolicyRequest(root, responseSource),
      dispositions: await approvedRejection(root, responseSource),
    };
    await expect(invoke(root, ["review", "respond", "-", "--json"], withReviewReport(request)))
      .resolves.toMatchObject({ state: "settled", nextAction: "reduce" });
    await expect(invoke(root, ["review", "respond", "-", "--json"], withReviewReport(request)))
      .resolves.toMatchObject({ state: "already-settled", nextAction: "reduce" });
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "review-complete", nextAction: "reduce" });
    await expect(invoke(root, ["review", "reduce", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(prepared),
    })).resolves.toMatchObject({ state: "settled", nextAction: "none" });
  }, 60_000);

  it("serializes concurrent expiry sweeps and physically releases the source", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const request = { schemaVersion: 1, ...continuation(prepared) };

    const resumed = await Promise.all([
      invoke(root, ["review", "local", "resume", "-", "--json"], request),
      invoke(root, ["review", "local", "resume", "-", "--json"], request),
    ]);

    expect(resumed).toEqual([
      expect.objectContaining({ state: "expired", nextAction: "rerun-review" }),
      expect.objectContaining({ state: "expired", nextAction: "rerun-review" }),
    ]);
    await expect(access(prepared.reviewerPayload.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(git(root, [
      "show-ref",
      "--verify",
      `refs/arc/review/local/${prepared.operationId}`,
    ])).rejects.toThrow();
  });

  it("renews an expired receipt-less operation when review reruns at the unchanged head", async () => {
    const root = await fixture();
    const expired = await prepareLocal(root, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));

    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(expired),
    })).resolves.toMatchObject({ state: "expired", nextAction: "rerun-review" });

    const renewed = await prepareLocal(root, 60_000);
    expect(renewed.operationId).toBe(expired.operationId);
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(renewed),
    })).resolves.toMatchObject({ state: "suspended", nextAction: "wait" });
    await expect(invoke(root, ["review", "local", "attest", "-", "--json"], {
      schemaVersion: 1,
      ...continuation(renewed),
      result: localResult(renewed, "clean"),
    })).resolves.toMatchObject({ state: "attested-current", nextAction: "reduce" });
  });

  it("keeps a renewed source live while an expiry sweep runs concurrently", async () => {
    const root = await fixture();
    const expired = await prepareLocal(root, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const request = {
      schemaVersion: 1,
      ...continuation(expired),
    };

    const [renewed, resumed] = await Promise.all([
      prepareLocal(root, 60_000),
      invoke(root, ["review", "local", "resume", "-", "--json"], request),
    ]);

    expect(renewed.operationId).toBe(expired.operationId);
    expect(resumed).toMatchObject({
      state: expect.stringMatching(/^(expired|suspended)$/),
    });
    await expect(access(renewed.reviewerPayload.reviewRoot)).resolves.toBeUndefined();
    await expect(git(root, [
      "show-ref",
      "--verify",
      `refs/arc/review/local/${renewed.operationId}`,
    ])).resolves.toContain(renewed.operationId);
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], request))
      .resolves.toMatchObject({ state: "suspended", nextAction: "wait" });
  });

  it("accepts only one of two conflicting terminal results for one local operation", async () => {
    const root = await fixture();
    const prepared = await prepareLocal(root);
    const request = (result: "clean" | "findings") => ({
      schemaVersion: 1,
      ...continuation(prepared),
      result: localResult(prepared, result),
    });

    const results = await Promise.all([
      runArcWithStdin(["review", "local", "attest", "-", "--json"], root, `${JSON.stringify(request("clean"))}\n`),
      runArcWithStdin(["review", "local", "attest", "-", "--json"], root, `${JSON.stringify(request("findings"))}\n`),
    ]);

    expect(results.map((result) => result.exitCode).sort()).toEqual([0, 1]);
    const rejected = results.find((result) => result.exitCode === 1);
    expect(JSON.parse(rejected?.stdout.trim() ?? "{}")).toMatchObject({
      error: { code: "corrupt-state" },
    });
  });

});
