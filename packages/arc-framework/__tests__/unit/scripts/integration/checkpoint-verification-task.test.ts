/** The checkpoint reads the selected work unit's verification task. */
import { expect, it } from "vitest";
import { checkpointIntegration } from "../../../../src/scripts/integration/checkpoint.js";
import { SlugSchema, ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { verificationTaskList } from "../../../fixtures/verification-task.js";

async function checkpoint(marker: " " | "x" | "~" | null, archived = false) {
  const store = createReviewHarness(), repository = "123e4567-e89b-42d3-a456-426614174099";
  await store.seedProject(repository);
  const meta = await store.seedMeta("example", { state: archived ? "Shipped" : "Integrating", currentWorkflow: null },
    archived ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" }, {
      branches: [{ repository, ref: "feat/example", linkedAs: "created", excluded: [] }],
    });
  if (marker !== null) await store.seed(recordReferences["work-item/task-list"](meta.reference.owner), verificationTaskList(marker));
  const deps = checkpointDependencies(), readDrift = deps.readDrift;
  deps.readDrift = async workUnit => {
    const drift = await readDrift(workUnit);
    if (drift.verdict !== "reconcile") throw new Error("expected healthy drift");
    return { ...drift, movement: "disjoint", overlap: { status: "available", substantivePaths: [], regenerablePaths: [] } };
  };
  if (archived) deps.readLifecycle = async () => ({
    workUnit: SlugSchema.parse("example"), state: "shipped", storageVersion: "archive", archiveCadence: "with-integration",
    position: { phase: "Shipped", location: "completed" }, artifactFacts: [], complete: true,
  });
  return checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, Object.assign(deps, {
    verification: { cwd: "/checkout", store: store.store, projectId: store.projectId },
  }));
}

it.each([" " as const, "~" as const, null])("refuses unclosed verification with marker %s", async marker => {
  await expect(checkpoint(marker)).resolves.toMatchObject({
    state: "blocked", detail: expect.stringMatching(marker === null ? /task-list record.+missing/u : /verification task.+(?:open|deferred)/iu),
  });
});

it.each([false, true])("reads the closed verification task from the selected unit, archived=%s", async archived => {
  await expect(checkpoint("x", archived)).resolves.toMatchObject({ state: "ready", payload: {
    verificationTask: { id: "1.1", title: "Verify the result", state: "closed" },
  } });
});
