import { expect, it } from "vitest";
import { checkpointIntegration, type IntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";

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
    approvedHead: head, approvedBase, requirementSummary: { conclusion: "satisfied", requirements: [] },
    statusSummary: { lifecycle, requiredChecks: "green", changeRequest: { repository: "owner/repo",
      pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: head, state: "open" } },
  }) }) });
  deps.createHandle = async () => ({ status: "recompose-required", expectedRecordVersion: "old", observedRecordVersion: "new" });
  const result = await checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, deps);
  expect(result).toMatchObject({ state: "recompose-required", reason: "publication-readiness-moved",
    remedy: { argv: ["arc", "integrate", "checkpoint", "example"] } });
  expect(result).not.toHaveProperty("payload");
});
