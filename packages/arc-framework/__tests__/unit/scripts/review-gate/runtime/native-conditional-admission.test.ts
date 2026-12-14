/** Conditional authority is consumed by actual pending admissions and retained by portable ended producers. */
import { expect, it, onTestFinished } from "vitest";
import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { admitConditionalLocal, completeConditionalLocal, conditionalLocalAuthority,
  createNativeConditionalLocalFixture, prepareConditionalLocal } from "../../../../fixtures/native-conditional-local.js";
import { approveNextNativeConditionalFix } from "../../../../fixtures/native-conditional-pass.js";
import { createReviewCheckout } from "../../../../helpers/store/review-checkout.js";
import { lifecycleSuccess } from "../../../../helpers/store/lifecycle-harness.js";
import { RepositoryGitCommonStatePublisher } from "../../../../../src/lib/git-common-state.js";
import { reviewDecisionKey } from "../../../../../src/lib/store/kinds/review/decision/key.js";
import { publishNativeReviewPerformance } from "../../../../../src/scripts/review-gate/runtime/native-review-performance.js";
import { NativeReviewInFlightStateStore } from "../../../../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";

async function conditionalAdmission(perform = true) {
  const h = await createNativeConditionalLocalFixture(perform);
  onTestFinished(h.cleanup);
  return { h, prepared: await prepareConditionalLocal(h) };
}

it("cites an approved-fix decision on admission and keeps that citation after local execution ends", async () => {
  const { h, prepared } = await conditionalAdmission();
  const { f, decision, authorizationId } = h;
  const { state } = prepared;
  const pending = await admitConditionalLocal(h, prepared);
  expect(pending.attempts.find(attempt => attempt.attemptId === state.operationId)?.admittedBy).toBe(authorizationId);
  await completeConditionalLocal(h, state, "clean");
  expect((await f.input.outcomes.read(state.operationId))?.value.admittedBy).toBe(authorizationId);
  expect(lifecycleSuccess(await f.h.store.history({ reference: decision.reference }))).toHaveLength(1);
  expect(await f.input.decisions.read(authorizationId)).toEqual(decision);
  const second = await createReviewCheckout(f.h);
  onTestFinished(second.cleanup);
  const secondPublisher = new RepositoryGitCommonStatePublisher(second.exec, second.cwd);
  const secondOperations = new NativeReviewInFlightStateStore({ publisher: secondPublisher, workItem: f.primary.reference.owner,
    outcomes: f.input.outcomes, evidence: f.input.evidence, decisions: f.input.decisions, projectId: f.input.readProjectId, responses: f.input.responses });
  const snapshot = await secondOperations.readOperationSnapshot();
  expect(snapshot.status === "complete" && snapshot.records.some(record => record.state.kind === "lane-progress"
    && record.state.attempts.some(attempt => attempt.attemptId === state.operationId && attempt.admittedBy === authorizationId))).toBe(true);
  expect(await secondPublisher.list({ root: "review-gate", namespace: "in-flight" })).toEqual([]);
});

it("refuses an unperformed approved fix and admits after its performance is recorded", async () => {
  const { h, prepared } = await conditionalAdmission(false);
  const before = await h.operations.readOperationSnapshot();
  await expect(admitConditionalLocal(h, prepared)).rejects.toThrow("not performed");
  expect(await h.operations.readOperationSnapshot()).toEqual(before);
  await publishNativeReviewPerformance(h.performanceInput);
  const pending = await admitConditionalLocal(h, prepared);
  expect(pending.attempts.find(attempt => attempt.attemptId === prepared.state.operationId)?.admittedBy).toBe(h.authorizationId);
  expect((await h.f.input.outcomes.list()).status).toBe("complete");
});

it.each(["lane", "lineage", "pass"] as const)("refuses a conditional admission with a different %s and continues after correction", async field => {
  const { h, prepared } = await conditionalAdmission();
  const authority = conditionalLocalAuthority(h, prepared.state);
  const conditional = { ...authority,
    ...(field === "lane" ? { lane: "frontline" as const } : field === "lineage"
      ? { lineage: { kind: "candidate" as const, candidateId: canonicalDigest({ candidate: "another" }) } }
      : { nextPass: authority.nextPass + 1 }) };
  const before = await h.operations.readOperationSnapshot();
  await expect(admitConditionalLocal(h, prepared, conditional)).rejects.toThrow("does not match the named admission");
  expect(await h.operations.readOperationSnapshot()).toEqual(before);
  const pending = await admitConditionalLocal(h, prepared);
  expect(pending.attempts.find(attempt => attempt.attemptId === prepared.state.operationId)?.admittedBy).toBe(h.authorizationId);
});

it("replays a cited pending admission without changing its working-state version", async () => {
  const { h, prepared } = await conditionalAdmission();
  const pending = await admitConditionalLocal(h, prepared);
  const before = await h.operations.readOperation(pending.operationId);
  expect(await admitConditionalLocal(h, prepared)).toEqual(before.state);
  expect(await h.operations.readOperation(pending.operationId)).toEqual(before);
  expect(await h.f.input.decisions.read(reviewDecisionKey(h.decision.value))).toEqual(h.decision);
});

it("refuses a different produced head and admits after restoring the verified fix head", async () => {
  const { h, prepared } = await conditionalAdmission();
  const before = await h.operations.readOperationSnapshot();
  await expect(admitConditionalLocal(h, prepared, { ...conditionalLocalAuthority(h, prepared.state),
    producedHeadSha: "a".repeat(40) })).rejects.toThrow("produced head");
  expect(await h.operations.readOperationSnapshot()).toEqual(before);
  expect((await admitConditionalLocal(h, prepared)).attempts
    .find(attempt => attempt.attemptId === prepared.state.operationId)?.admittedBy).toBe(h.authorizationId);
});

it("refuses a superseded grant and admits a new approved fix's decision after correction", async () => {
  const { h, prepared } = await conditionalAdmission(false);
  const authorizationId = await approveNextNativeConditionalFix(h);
  await expect(admitConditionalLocal(h, prepared)).rejects.toThrow("superseded");
  const admitted = await admitConditionalLocal({ ...h, authorizationId }, prepared);
  expect(admitted.attempts.find(attempt => attempt.attemptId === prepared.state.operationId)?.admittedBy)
    .toBe(authorizationId);
  expect(await h.f.input.decisions.read(h.authorizationId)).toEqual(h.decision);
});

it("refuses a stored withdrawal and admits a fresh approved-fix decision after the old response is superseded", async () => {
  const { h, prepared } = await conditionalAdmission(false);
  await h.f.input.decisions.create({ ...h.decision.value, choice: { kind: "withdrawal", decisionKey: h.authorizationId },
    decidedAt: "2026-10-20T13:00:01Z" });
  await expect(admitConditionalLocal(h, prepared)).rejects.toThrow("withdrawn");
  const authorizationId = await approveNextNativeConditionalFix(h);
  expect((await admitConditionalLocal({ ...h, authorizationId }, prepared)).attempts
    .find(attempt => attempt.attemptId === prepared.state.operationId)?.admittedBy).toBe(authorizationId);
});
