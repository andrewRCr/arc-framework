import { expect, it } from "vitest";
import { checkpointIntegration, type IntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint.js";
import { checkpointDependencies, checkReading, checksReader } from "../../../helpers/integration-checkpoint.js";
import { spineRemedy } from "../../../../src/scripts/integration/spine-refusal.js";

it("routes a published singleton with an older publication boundary to pre-publication", async () => {
  const deps = checkpointDependencies();
  const readDrift = deps.readDrift;
  const singleton = {
    readBoundary: async () => null,
  };
  const input: IntegrationCheckpointDependencies = { ...deps, boundarySchemaVersion: 2 as const, readSingleton: async () => singleton,
    readDrift: async workUnit => {
      const drift = await readDrift(workUnit);
      if (drift.verdict !== "reconcile") throw new Error("Expected the fixture's drift observation");
      return { ...drift, verdict: "clean", movement: "disjoint" };
    },
    readCandidate: async () => null };
  await expect(checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, input)).resolves.toMatchObject({
    state: "publication-required", reason: "publication-boundary-stale", nextAction: "resume-pre-publication",
    remedy: { argv: ["arc", "review", "pre-publication", "example"] },
  });
});

it("reports a moved singleton readiness observation without issuing a handle", async () => {
  const deps = checkpointDependencies();
  const readDrift = deps.readDrift;
  deps.readDrift = async workUnit => {
    const drift = await readDrift(workUnit);
    if (drift.verdict !== "reconcile") throw new Error("Expected the fixture's drift observation");
    return { ...drift, verdict: "clean", movement: "disjoint" };
  };
  deps.readCandidate = async () => { throw new Error("The singleton tried to read Candidate authority"); };
  deps.readSingleton = async () => ({ readBoundary: async head => ({ composeReady: async (lifecycle, approvedBase) => ({
    readChecks: checksReader(checkReading("green")), approvedHead: head, approvedBase, requirementSummary: { conclusion: "satisfied", requirements: [] },
    statusSummary: { lifecycle, requiredChecks: "green", changeRequest: { repository: "owner/repo",
      pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: head, state: "open" } },
  }) }) });
  deps.createHandle = async () => ({ status: "recompose-required", expectedRecordVersion: "old", observedRecordVersion: "new" });
  const result = await checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, deps);
  expect(result).toMatchObject({ state: "recompose-required", reason: "publication-readiness-moved",
    remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
  expect(result).not.toHaveProperty("payload");
});

it("names the command its port gives for a reserved hosted review still owed", async () => {
  const deps = checkpointDependencies();
  const readDrift = deps.readDrift;
  deps.readDrift = async workUnit => {
    const drift = await readDrift(workUnit);
    if (drift.verdict !== "reconcile") throw new Error("Expected the fixture's drift observation");
    return { ...drift, verdict: "clean", movement: "disjoint" };
  };
  const changeRequest = { repository: "owner/repo", pullRequest: 42 };
  const remedy = spineRemedy("The reserved hosted review has not been requested.", "Request it",
    ["arc", "review", "hosted", "request", "-"], { schemaVersion: 1, target: { ...changeRequest, headSha: "c".repeat(40) },
      provider: "codex-pr", coverage: "complete" });
  deps.readSingleton = async () => ({ readBoundary: async head => ({ composeReady: async (lifecycle, approvedBase) => ({
    readChecks: checksReader(checkReading("green")), approvedHead: head, approvedBase, hostedRemedy: remedy,
    requirementSummary: { conclusion: "pending", requirements: [{ id: "hosted-review-reservation", state: "pending",
      detail: "The reserved hosted source `codex-pr` has produced no verdict-bearing review." }] },
    statusSummary: { lifecycle, requiredChecks: "green", changeRequest: { ...changeRequest, baseRef: "main",
      headRef: "feat/example", headSha: head, state: "open" } },
  }) }) });
  await expect(checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, deps)).resolves.toMatchObject({
    state: "blocked", reason: "hosted-reservation-pending", remedy,
    payload: { requirement: { id: "hosted-review-reservation", state: "pending" } },
  });
});
