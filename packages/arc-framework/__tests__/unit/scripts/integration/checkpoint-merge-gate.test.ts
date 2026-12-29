/** Merge-gate evidence in the singleton checkpoint. */
import { expect, it } from "vitest";
import { checkpointIntegration } from "../../../../src/scripts/integration/checkpoint.js";
import type { RunDeclaredChecksResult } from "../../../../src/handlers/check/run.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";

const tree = "d".repeat(40);

function checkpoint(run: () => Promise<RunDeclaredChecksResult>) {
  const dependencies = checkpointDependencies();
  const readDrift = dependencies.readDrift;
  dependencies.readDrift = async workUnit => {
    const drift = await readDrift(workUnit);
    if (drift.verdict !== "reconcile") throw new Error("expected healthy drift");
    return { ...drift, movement: "disjoint", overlap: { status: "available", substantivePaths: [], regenerablePaths: [] } };
  };
  return checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, {
    ...dependencies,
    mergeGate: { run, readHeadTree: async () => tree },
  });
}

function checked(checkedTree: string, outcome: "passed" | "reused" = "passed"): RunDeclaredChecksResult {
  return { kind: "result", exitCode: 0, result: {
    tree: checkedTree, status: "completed", checks: [{ id: "verify", kind: "enforcement", outcome }],
  } };
}

it.each(["passed", "reused"] as const)("reports a %s merge-gate check for the approved head", async outcome => {
  await expect(checkpoint(async () => checked(tree, outcome))).resolves.toMatchObject({
    state: "ready", payload: { mergeGate: { state: "passed", tree, checks: [{ id: "verify", outcome }] } },
  });
});

it("refuses a merge-gate pass for a dirty tree and continues after cleanup", async () => {
  await expect(checkpoint(async () => checked("e".repeat(40)))).resolves.toMatchObject({
    state: "blocked", detail: expect.stringContaining("approved head's tree"),
    remedy: { text: expect.stringContaining("clean the checkout") },
  });
  await expect(checkpoint(async () => checked(tree))).resolves.toMatchObject({ state: "ready" });
});


it("reports a gate with no declared checks", async () => {
  await expect(checkpoint(async () => ({ kind: "result", exitCode: 0,
    result: { tree, status: "none declared", checks: [] } }))).resolves.toMatchObject({
    state: "ready", payload: { mergeGate: { state: "none-declared", tree, checks: [] } },
  });
});

it.each([
  ["failed", 1], ["no evidence", 1], ["couldn't run", 2], ["would run", 0],
] as const)("refuses a %s gate even with a matching tree", async (outcome, exitCode) => {
  await expect(checkpoint(async () => ({ kind: "result", exitCode, result: {
    tree, status: "completed", checks: [{ id: "verify", kind: "enforcement", outcome }],
  } }))).resolves.toMatchObject({
    state: "blocked", detail: expect.stringContaining(`verify: ${outcome}`),
  });
});
