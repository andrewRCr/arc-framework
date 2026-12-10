/** Local delta admission adopts resolved coverage before publishing and replaying it. */
import { expect, it } from "vitest";
import { createLocalDeltaFixture } from "../../../../fixtures/local-review-delta.js";
import { prepareLocalReview } from "../../../../../src/scripts/review-gate/runtime/local-prepare.js";
import { cancelLocalReviewCommand } from "../../../../../src/scripts/review-gate/runtime/local-cancel-command.js";

it.each([false, true])("publishes the admitted delta scope or explicit complete=%s", async explicitComplete => {
  const fixture = await createLocalDeltaFixture();
  const state = await fixture.moveHead("e", explicitComplete ? { requestedCoverage: "complete" } : undefined);
  expect(state.coverageAdmission).toEqual(explicitComplete ? { requestedCoverage: "complete" } : {
    requestedCoverage: "incremental", correctionScope: { schemaVersion: 1, predecessorProducerId: fixture.original.operationId,
      predecessorHeadSha: fixture.original.target.headSha, basisHeadSha: fixture.original.target.headSha,
      headSha: state.target.headSha, requiredFindings: [] },
  });
  if (!explicitComplete) {
    expect(state.reviewerInstructions).not.toMatch(/\bclosure\b/iu);
    const replayed = await fixture.prepare();
    expect(replayed.operationId).toBe(state.operationId);
    expect(replayed.coverageAdmission).toEqual(state.coverageAdmission);
  }
});

it("replays a completed delta with its admitted coverage when no new coverage is supplied", async () => {
  const fixture = await createLocalDeltaFixture();
  const delta = await fixture.moveHead();
  await fixture.conclude(delta, "clean");
  expect(await prepareLocalReview(fixture.input, fixture.dependencies)).toMatchObject({ state: "review-complete",
    payload: { operationId: delta.operationId, target: delta.target } });
  expect(fixture.laneProgress()?.attempts).toHaveLength(2);
});

it("lets an incremental check cancelled at an earlier head stop binding its pass's coverage", async () => {
  const fixture = await createLocalDeltaFixture();
  const delta = await fixture.moveHead("e");
  expect(delta).toMatchObject({ logicalPass: 2, coverageAdmission: { requestedCoverage: "incremental" } });
  expect(await cancelLocalReviewCommand({ schemaVersion: 1, operationId: delta.operationId }, {
    withLocalReviewLock: fixture.dependencies.withLocalReviewLock, operationStore: fixture.dependencies.operationStore,
    receiptStore: { readReceipts: async () => ({ ledgerVersion: 0, receipts: [] }) },
    releaseMaterialization: async () => undefined, now: fixture.dependencies.now,
  })).toMatchObject({ state: "cancelled" });
  const complete = await fixture.moveHead("f", { requestedCoverage: "complete" });
  expect(complete).toMatchObject({ logicalPass: 2, coverageAdmission: { requestedCoverage: "complete" } });
  expect(complete.operationId).not.toBe(delta.operationId);
  expect(fixture.laneProgress()?.attempts.map(attempt => attempt.outcome)).toEqual(["clean", "terminal-failure", "pending"]);
  const replayed = await prepareLocalReview({ ...fixture.input, coverageAdmission: { requestedCoverage: "complete" } },
    fixture.dependencies);
  expect(replayed).toMatchObject({ state: "ready", payload: { operationId: complete.operationId } });
  const stored = [...fixture.operations.values()].map(({ state }) => state)
    .find(state => state.kind === "local-review" && state.operationId === complete.operationId);
  expect(stored).toMatchObject({ coverageAdmission: { requestedCoverage: "complete" } });
  expect(fixture.laneProgress()?.attempts).toHaveLength(3);
});
