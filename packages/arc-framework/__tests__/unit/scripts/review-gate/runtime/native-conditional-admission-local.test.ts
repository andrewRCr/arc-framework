import { cancelLocalReviewCommand } from "../../../../../src/scripts/review-gate/runtime/local-cancel-command.js";
/** Local conditional retries recover actors and policy from ended facts after execution is pruned. */
import { expect, it, onTestFinished } from "vitest";
import { createNativeConditionalLocalFixture, prepareConditionalLocal, admitConditionalLocal, completeConditionalLocal } from "../../../../fixtures/native-conditional-local.js";

it.each(["author", "policy", "source"] as const)("refuses a local retry with a changed %s and admits its recorded contract after repair", async changed => {
  const h = await createNativeConditionalLocalFixture();
  onTestFinished(h.cleanup);
  const prepared = await prepareConditionalLocal(h, 0), { state } = prepared;
  await admitConditionalLocal(h, prepared);
  await completeConditionalLocal(h, state, "failed");
  expect((await h.f.input.outcomes.read(state.operationId))?.value.admittedBy).toBe(h.authorizationId);
  expect((await h.operations.readOperation(state.operationId)).state).toBeNull();
  const altered = await prepareConditionalLocal(h, 1, changed);
  await expect(admitConditionalLocal(h, altered)).rejects.toThrow(changed === "source" ? "local attempt source must be delegated-agent" : "actors and policy");
  const repaired = await prepareConditionalLocal(h, 1);
  const retried = await admitConditionalLocal(h, repaired);
  expect(retried.attempts.find(value => value.attemptId === repaired.state.operationId)).toMatchObject({
    retryGeneration: 1, admittedBy: h.authorizationId, outcome: "pending" });
  await completeConditionalLocal(h, repaired.state, "clean");
  expect((await h.f.input.outcomes.read(repaired.state.operationId))?.value).toMatchObject({
    retryGeneration: 1, outcome: "clean", admittedBy: h.authorizationId });
});

it("refuses to admit a third dispatch under the same approved fix after both cancellations", async () => {
  const h = await createNativeConditionalLocalFixture();
  onTestFinished(h.cleanup);
  async function cancelGeneration(generation: number) {
    const prepared = await prepareConditionalLocal(h, generation);
    await admitConditionalLocal(h, prepared);
    await cancelLocalReviewCommand({ schemaVersion: 1, operationId: prepared.state.operationId }, {
      ...h.f.input, operationStore: h.operations, withLocalReviewLock: action => action(),
      receiptStore: { readReceipts: async () => ({ ledgerVersion: 0, receipts: [] }) },
      releaseMaterialization: async () => {}, now: () => "2026-10-20T14:01:00Z",
    });
  }
  await cancelGeneration(0);
  await cancelGeneration(1);
  const third = await prepareConditionalLocal(h, 2);
  await expect(admitConditionalLocal(h, third)).rejects.toThrow(/approval's one replacement was also cancelled.*Owner-accepted stop at this head.*arc review stop.*new head.*arc review respond.*launch a fresh review/i);
});
