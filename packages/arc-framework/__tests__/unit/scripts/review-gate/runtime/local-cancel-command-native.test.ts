import { localCancellationDecision } from "../../../../../src/lib/store/kinds/review/decision/local-cancellation.js";
import { createReviewDecisionPort } from "../../../../../src/lib/store/kinds/review/decision/access.js";
/** Native cancellation stores its ended attempt and replays from that outcome after execution is pruned. */
import { evaluatorDisclosure } from "../../../../fixtures/evaluator-disclosure.js";
import { expect, it, onTestFinished } from "vitest";
import { nativeLocalReview } from "../../../../fixtures/native-local-review.js";
import { cancelLocalReviewCommand, type LocalCancelDependencies } from "../../../../../src/scripts/review-gate/runtime/local-cancel-command.js";
import { LocalForwardReviewReceiptStore } from "../../../../../src/scripts/review-gate/hosts/local/receipt-store.js";
import { attestLocalReviewCommand, type LocalAttestDependencies } from "../../../../../src/scripts/review-gate/runtime/local-attest-command.js";
import { bindReviewSourceReference } from "../../../../../src/scripts/review-gate/core/review-source-reference.js";

type NativeReview = Awaited<ReturnType<typeof nativeLocalReview>>;

function dependencies(h: NativeReview, release: (operationId: string) => Promise<void> = async () => {}) {
  const released: string[] = [];
  const ports: LocalCancelDependencies = { outcomes: h.outcomes, operationStore: h.operations,
    receiptStore: new LocalForwardReviewReceiptStore(h.publisher, h.state.repositoryId),
    withLocalReviewLock: action => action(), now: () => h.prepared.dependencies.now(),
    releaseMaterialization: async operationId => { await release(operationId); released.push(operationId); } };
  return { ports, released };
}

function attestDependencies(h: NativeReview): LocalAttestDependencies {
  return { outcomes: h.outcomes, operationStore: h.operations, sourceStore: h.prepared.dependencies.sourceStore,
    receiptStore: new LocalForwardReviewReceiptStore(h.publisher, h.state.repositoryId),
    bindSourceReference: source => bindReviewSourceReference({ ...source, repositoryId: h.state.repositoryId,
      workItem: h.primary.reference.owner }), withLocalReviewLock: action => action(),
    resolveAuthority: async (evaluator, member, admission) =>
      (await h.prepared.dependencies.resolveAuthority(evaluator, member, admission)).authority,
    resolveGuidanceDigest: async () => h.state.guidanceDigest, confirmTarget: h.prepared.dependencies.confirmTarget,
    inspectMaterialization: async () => "materialized", releaseMaterialization: async () => {},
    now: () => h.prepared.dependencies.now() };
}

function request(h: NativeReview) {
  return { schemaVersion: 1, operationId: h.state.operationId };
}

it("records the cancel decision before writing the ended outcome", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const { ports } = dependencies(h);
  const decisions = createReviewDecisionPort(h.store, h.primary.reference.owner);
  const bound = { ...ports, decisions: {
    ...decisions,
    async create(value: Parameters<typeof decisions.create>[0]) {
      expect(await h.outcomes.read(h.state.operationId)).toBeNull();
      return decisions.create(value);
    },
  } };
  const cancelled = await cancelLocalReviewCommand(request(h), bound);
  expect(cancelled.state).toBe("cancelled");
  expect(await decisions.list()).toMatchObject({ status: "complete", records: [
    { value: { choice: { kind: "local-dispatch-cancelled", operationId: h.state.operationId } } },
  ] });
});

it("stores a cancelled native dispatch's outcome with no receipt and no consumed pass", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const { ports, released } = dependencies(h);
  expect(await cancelLocalReviewCommand(request(h), ports)).toMatchObject({ state: "cancelled", nextAction: "rerun-review",
    payload: { operationId: h.state.operationId } });
  expect(released).toEqual([h.state.operationId]);
  const stored = await h.outcomes.read(h.state.operationId);
  expect(stored?.value).toMatchObject({ attemptId: h.state.operationId, outcome: "terminal-failure", effectiveCoverage: null,
    local: { operationId: h.state.operationId, requestId: h.state.requestId } });
  expect(stored?.value.local?.receipt).toBeUndefined();
  const snapshot = await h.operations.readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error("Expected a complete in-flight snapshot");
  expect(snapshot.records.map(record => record.state)).toMatchObject([{ kind: "lane-progress", completedPasses: 0,
    attempts: [{ attemptId: h.state.operationId, outcome: "terminal-failure", logicalPass: 1, retryGeneration: 0 }] }]);
});

it("replays a pruned native cancellation and finishes its interrupted cleanup", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const interrupted = dependencies(h, async () => { throw new Error("cleanup interrupted"); });
  const decisions = createReviewDecisionPort(h.store, h.primary.reference.owner);
  await expect(cancelLocalReviewCommand(request(h), { ...interrupted.ports, decisions })).resolves.toMatchObject({
    state: "cancelled", nextAction: "finish-cancel", payload: { outcome: "recorded", sourceRelease: "retry-cancel",
      releaseRemedy: expect.stringMatching(/arc review local cancel.*cleanup interrupted/) },
  });
  expect(await h.operations.readOperation(h.state.operationId)).toMatchObject({ state: null });
  const stored = await h.outcomes.read(h.state.operationId);
  const { ports, released } = dependencies(h);
  expect(await cancelLocalReviewCommand(request(h), { ...ports, decisions })).toMatchObject({ state: "cancelled",
    nextAction: "rerun-review", payload: { operationId: h.state.operationId, outcome: "already-ended", sourceRelease: "released" } });
  expect(released).toEqual([h.state.operationId]);
  expect(await h.outcomes.read(h.state.operationId)).toEqual(stored);
});

it("replays an attested native operation as terminal without releasing its materialization", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  expect(await attestLocalReviewCommand({ schemaVersion: 1, operationId: h.state.operationId, result: { status: "complete", disclosure: evaluatorDisclosure(),
    result: "clean", evaluatorIdentity: h.state.request.evaluatorIdentity, reviewRunId: "native-review", targetId: h.state.targetId, applicabilityId: null,
    findings: [] } }, attestDependencies(h))).toMatchObject({ state: "attested-current" });
  const stored = await h.outcomes.read(h.state.operationId);
  const { ports, released } = dependencies(h);
  expect(await cancelLocalReviewCommand(request(h), ports)).toMatchObject({ state: "terminal-operation",
    nextAction: "resume-review" });
  expect(released).toEqual([]);
  expect(await h.outcomes.read(h.state.operationId)).toEqual(stored);
});

it("refuses a failed attestation after the mark and finishes the interrupted cancellation on retry", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const { ports } = dependencies(h);
  const decisions = createReviewDecisionPort(h.store, h.primary.reference.owner);
  const interrupt = { ...ports, decisions: {
    ...decisions,
    async create(value: Parameters<typeof decisions.create>[0]) {
      await decisions.create(value);
      throw new Error("interrupted after marking");
    },
  } };
  await expect(cancelLocalReviewCommand(request(h), interrupt)).rejects.toThrow("interrupted after marking");
  expect(await h.outcomes.read(h.state.operationId)).toBeNull();
  const attest = { ...attestDependencies(h), decisions };
  await expect(attestLocalReviewCommand({ ...request(h), result: { status: "failed", result: null,
    evaluatorIdentity: h.state.request.evaluatorIdentity, reviewRunId: "native-review", applicabilityId: null, findings: [] } }, attest))
    .rejects.toThrow(/marked cancelled.*arc review local cancel/);
  const recovery = { ...ports, decisions };
  await expect(cancelLocalReviewCommand(request(h), recovery)).resolves.toMatchObject({ state: "cancelled",
    payload: { outcome: "recorded", sourceRelease: "released" } });
  await expect(cancelLocalReviewCommand(request(h), recovery)).resolves.toMatchObject({ state: "cancelled",
    payload: { outcome: "already-ended", sourceRelease: "released" } });
});

it("keeps a receipt recorded by a mark-blind attester after cancellation was interrupted", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const decisions = createReviewDecisionPort(h.store, h.primary.reference.owner);
  await decisions.create(localCancellationDecision(h.state, h.prepared.dependencies.now()));
  const attestation = { ...request(h), result: { status: "complete", disclosure: evaluatorDisclosure(),
    result: "clean", evaluatorIdentity: h.state.request.evaluatorIdentity, reviewRunId: "older-writer", targetId: h.state.targetId,
    applicabilityId: null, findings: [] } };
  await expect(attestLocalReviewCommand(attestation, attestDependencies(h))).resolves.toMatchObject({ state: "attested-current" });
  await expect(attestLocalReviewCommand(attestation, { ...attestDependencies(h), decisions }))
    .rejects.toThrow(/marked cancelled.*arc review local cancel/);
  const ended = await h.outcomes.read(h.state.operationId);
  expect(ended?.value.local?.receipt).toMatchObject({ result: "clean", reviewRunId: "older-writer" });
  const { ports, released } = dependencies(h);
  const recovery = { ...ports, decisions };
  await expect(cancelLocalReviewCommand(request(h), recovery)).resolves.toMatchObject({ state: "terminal-operation",
    nextAction: "resume-review" });
  expect(await h.outcomes.read(h.state.operationId)).toEqual(ended);
  expect(released).toEqual([]);
});

it("can retry after the mark write itself fails", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const { ports } = dependencies(h);
  const decisions = createReviewDecisionPort(h.store, h.primary.reference.owner);
  const interrupted = { ...ports, decisions: { ...decisions, create: async () => { throw new Error("mark write interrupted"); } } };
  await expect(cancelLocalReviewCommand(request(h), interrupted)).rejects.toThrow(/mark write interrupted.*arc review local cancel/);
  expect(await h.outcomes.read(h.state.operationId)).toBeNull();
  expect(await decisions.list()).toMatchObject({ records: [] });
  await expect(cancelLocalReviewCommand(request(h), { ...ports, decisions })).resolves.toMatchObject({
    state: "cancelled", payload: { outcome: "recorded", sourceRelease: "released" },
  });
});
