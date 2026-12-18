import { setTimeout as waitForCompetingAdmission } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId, reviewLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { recordLocalResultConfirmation } from "../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { NativeReviewInFlightStateStore } from "../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";
import { admitConditionalLocal, completeConditionalLocal, createNativeConditionalLocalFixture, prepareConditionalLocal }
  from "../fixtures/native-conditional-local.js";
import { expect, it, onTestFinished } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { allocateFreshReviewPass } from "../../src/scripts/review-gate/core/review-pass-allocation.js";
import { LaneAttemptSchema } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { recordHostedRequestAdmission, recordHostedRequestConclusion, recordLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";

import { readReviewStatusPassFailure } from "../../src/scripts/review-gate/status-pass-failure.js";

import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";

const project = "123e4567-e89b-42d3-a456-426614174099";
const target = createHostedHandleFixture({ repositoryId: project }).admission.reviewTarget;

async function ownerWithReviews() {
  const harness = await createReviewRepositoryHarness();
  onTestFinished(harness.cleanup);
  await harness.reference.seedProject(project);
  const { reference: { owner } } = await harness.reference.seedMeta("example");
  const { cwd, exec } = harness.native;
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  return { harness, owner, publisher, ports: bindNativeReviewPorts({ store: harness.reference.store, owner, publisher }) };
}

it("allocates after pending attempts attached to an earlier Candidate of the owner", async () => {
  const { ports } = await ownerWithReviews();
  await ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({ target })));
  const older = ReviewOutcomeSchema.parse(localOutcome({ target, logicalPass: 6, lineage: {
    kind: "candidate", candidateId: `sha256:${"a".repeat(64)}`,
  } }));
  const local = LaneAttemptSchema.shape.local.unwrap().strip().parse(older.local);
  await recordLaneAttempt(ports.inFlight, { repositoryId: project, lane: "standard", lineage: older.lineage,
    attemptId: older.attemptId, logicalPass: older.logicalPass, retryGeneration: older.retryGeneration,
    headSha: target.headSha, changeRequestId: null, sourceId: older.source.sourceId, outcome: "pending",
    consumedPass: false, local: { ...local, effectiveCoverage: null }, now: older.endedAt });
  expect(allocateFreshReviewPass(await ports.inFlight.readReviewPassClaims()))
    .toEqual({ logicalPass: 7, retryGeneration: 0 });
}, 30_000);

it("allocates after a hosted reservation even before it publishes a pending attempt", async () => {
  const { owner, ports, publisher } = await ownerWithReviews();
  const index = new HostedRequestOwnerIndex(publisher);
  const { admission } = createHostedHandleFixture({ repositoryId: project });
  expect(await index.reserve({ repositoryId: project, workItem: owner,
    request: { schemaVersion: 1, target: admission.target, coverage: admission.requestedCoverage, provider: admission.sourceId },
    lineage: admission.lineage, logicalPass: 8, completedPassesAtAdmission: 0,
    oldAdmissionAbsent: async () => false, oldPassCompleted: async () => false })).toBe("reserved");
  expect(allocateFreshReviewPass(await ports.inFlight.readReviewPassClaims()))
    .toEqual({ logicalPass: 9, retryGeneration: 0 });
}, 30_000);

it("refuses fresh allocation until the owner's outcome listing is complete", async () => {
  const { owner, ports, publisher } = await ownerWithReviews();
  await ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({ target, logicalPass: 6 })));
  let readable = false;
  const inFlight = new NativeReviewInFlightStateStore({ publisher, workItem: owner,
    projectId: async () => project, evidence: ports.evidence, decisions: ports.decisions, responses: ports.responses,
    outcomes: { ...ports.outcomes, list: () => readable ? ports.outcomes.list()
      : Promise.resolve({ status: "incomplete", reason: "Restore the owner's outcome listing" }) } });
  await expect(inFlight.readReviewPassClaims()).rejects.toThrow("Restore the owner's outcome listing");
  readable = true;
  expect(allocateFreshReviewPass(await inFlight.readReviewPassClaims())).toEqual({ logicalPass: 7, retryGeneration: 0 });
}, 30_000);

it("uses the owner allocator to admit a prepared fresh hosted look after an older failure", async () => {
  const { ports } = await ownerWithReviews();
  const { admission } = createHostedHandleFixture({ repositoryId: project });
  await ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({
    target, lineage: admission.lineage, outcome: "terminal-failure",
  })));
  const request = {
    schemaVersion: 1 as const, target: admission.target, coverage: admission.requestedCoverage, provider: admission.sourceId,
  };
  const prepared = { repositoryId: project, lineage: admission.lineage, request, reviewTarget: target,
    requirement: admission.requirement, actorIdentity: admission.actorIdentity,
    readPassClaims: () => ports.inFlight.readReviewPassClaims(),
    authorizeCapacity: async () => {}, now: "2026-12-16T18:00:00Z" };
  expect(await recordHostedRequestAdmission(ports.inFlight, prepared))
    .toMatchObject({ state: "admitted", admission: { logicalPass: 2 } });
}, 30_000);

it("consumes a count-relative approved-fix decision at the owner's allocated logical pass", async () => {
  const fixture = await createNativeConditionalLocalFixture();
  onTestFinished(fixture.cleanup);
  const { f, publisher } = fixture;
  const { store } = f.h;
  const { owner } = f.primary.reference;
  const producer = f.outcome;
  const requestId = reviewOutcomeLaunchRequestId(producer);
  if (requestId === null || owner.type !== "work-item" || owner.uid === undefined) {
    throw new Error("Expected the producer's local admission and owner");
  }
  await createReviewLaunch(store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId: producer.target.repositoryId,
    recordedAt: producer.endedAt, binding: { kind: "singleton", singleton: {
      workUnit: owner.name, uid: owner.uid, headSha: producer.target.headSha } }, artifacts: {
      design: [{ part: "spec", version: f.primary.version }], taskList: f.primary.version,
    }, criteria: [], codeRead: { kind: "local", orderedRead: null, requestId, baseTipSha: producer.target.diffBaseSha,
      logicalPass: producer.logicalPass, retryGeneration: producer.retryGeneration } }, []);
  await recordLocalResultConfirmation(store, owner, producer, producer.endedAt);
  await f.input.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({ target: producer.target, logicalPass: 6,
    lineage: { kind: "candidate", candidateId: canonicalDigest({ earlier: true }) }, outcome: "terminal-failure" })));
  const operations = new NativeReviewInFlightStateStore({ publisher, workItem: owner, outcomes: f.input.outcomes,
    evidence: f.input.evidence, decisions: f.input.decisions, projectId: f.input.readProjectId, responses: f.input.responses,
    readLaunches: async () => (await listReviewLaunches(store, owner)).map(record => record.value) });
  const h = { ...fixture, operations, f: { ...f, input: { ...f.input, capture: { ...f.input.capture, nextPass: 7 } } } };
  const prepared = await prepareConditionalLocal(h);
  const pending = await admitConditionalLocal(h, prepared);
  expect(pending.attempts).toEqual(expect.arrayContaining([expect.objectContaining({
    attemptId: prepared.state.operationId, logicalPass: 7, admittedBy: h.authorizationId,
  })]));
  await completeConditionalLocal(h, prepared.state, "clean");
  expect((await f.input.outcomes.read(prepared.state.operationId))?.value)
    .toMatchObject({ logicalPass: 7, admittedBy: reviewDecisionKey(h.decision.value), outcome: "clean" });
}, 30_000);

it("reports the launched hosted failure on logical pass two while zero passes have completed", async () => {
  const { harness, owner, ports } = await ownerWithReviews();
  const { admission: terms } = createHostedHandleFixture({ repositoryId: project });
  await ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({
    target, lineage: terms.lineage, outcome: "terminal-failure",
  })));
  const request = { schemaVersion: 1 as const, provider: terms.sourceId, target: terms.target, coverage: terms.requestedCoverage };
  const decision = await recordHostedRequestAdmission(ports.inFlight, { request, repositoryId: project, lineage: terms.lineage,
    reviewTarget: target, requirement: terms.requirement, actorIdentity: terms.actorIdentity,
    readPassClaims: () => ports.inFlight.readReviewPassClaims(), authorizeCapacity: async () => {}, now: "2026-12-16T18:00:00Z" });
  if (decision.state !== "admitted") throw new Error("Expected a fresh hosted admission");
  const { admission } = decision;
  const requestId = reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
    logicalPass: admission.logicalPass, retryGeneration: 0 });
  await createReviewLaunch(harness.reference.store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId: project,
    binding: { kind: "errand", headSha: target.headSha }, recordedAt: "2026-12-16T18:00:00Z",
    codeRead: { kind: "hosted", requestId, admission: { headSha: target.headSha, admittedBase: target.baseRef, earlierStartingPoint: null,
          observation: { baseTipSha: target.diffBaseSha, mergeBaseSha: target.diffBaseSha, pullRequestBase: target.baseRef } }, logicalPass: admission.logicalPass, retryGeneration: 0 } }, []);
  await recordHostedRequestConclusion(ports.inFlight, { admission, now: "2026-12-16T18:00:01Z",
    result: { schemaVersion: 1, mode: "review-hosted-request", state: "terminal-failure", nextAction: "stop",
      provider: admission.sourceId, requestedCoverage: admission.requestedCoverage,
      attemptedProviders: [admission.sourceId], reason: "request-failed" } });
  expect(await readReviewStatusPassFailure({ ...harness.native, workItem: owner, operationStore: ports.inFlight,
    repositoryId: project, lineage: admission.lineage, headSha: target.headSha, route: { kind: "work-unit", workUnitId: owner.name } }))
    .toMatchObject({ state: "blocked", reason: "source-attempt-terminal", detail: expect.stringContaining("logical pass 2") });
}, 30_000);

it("refuses a prepared hosted admission while an earlier Candidate's local request holds the lane", async () => {
  const { ports } = await ownerWithReviews();
  const { admission } = createHostedHandleFixture({ repositoryId: project });
  const running = ReviewOutcomeSchema.parse(localOutcome({ target, logicalPass: 6, lineage: {
    kind: "candidate", candidateId: canonicalDigest({ older: "candidate" }),
  } }));
  const local = LaneAttemptSchema.shape.local.unwrap().strip().parse(running.local);
  const coordinates = { repositoryId: project, lane: "standard" as const, lineage: running.lineage,
    attemptId: running.attemptId, logicalPass: running.logicalPass, retryGeneration: running.retryGeneration,
    headSha: target.headSha, changeRequestId: null, sourceId: running.source.sourceId };
  await recordLaneAttempt(ports.inFlight, { ...coordinates, outcome: "pending",
    consumedPass: false, local: { ...local, effectiveCoverage: null }, now: running.endedAt });
  const request = { schemaVersion: 1 as const, target: admission.target, coverage: admission.requestedCoverage,
    provider: admission.sourceId };
  const prepared = { repositoryId: project, lineage: admission.lineage, request, reviewTarget: target,
    requirement: admission.requirement, actorIdentity: admission.actorIdentity,
    readPassClaims: () => ports.inFlight.readReviewPassClaims(), authorizeCapacity: async () => {}, now: "2026-12-16T18:00:00Z" };
  await expect(recordHostedRequestAdmission(ports.inFlight, prepared)).rejects.toThrow(running.attemptId);
  await ports.outcomes.create(running);
  expect(await recordHostedRequestAdmission(ports.inFlight, prepared))
    .toMatchObject({ state: "admitted", admission: { logicalPass: 7 } });
}, 30_000);

it("serializes two prepared hosted admissions across Candidate lineages of one owner", async () => {
  const { harness, owner } = await ownerWithReviews();
  const { family } = createReviewCompositionContext({ ...harness.native, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected the native owner");
  const { inFlight } = family.ports;
  const { admission } = createHostedHandleFixture({ repositoryId: project });
  const request = { schemaVersion: 1 as const, target: admission.target, coverage: admission.requestedCoverage,
    provider: admission.sourceId };
  const prepared = { repositoryId: project, request, reviewTarget: target,
    requirement: admission.requirement, actorIdentity: admission.actorIdentity,
    readPassClaims: () => inFlight.readReviewPassClaims(), authorizeCapacity: async () => {}, now: "2026-12-16T18:00:00Z" };
  let markEntered: () => void = () => {};
  let releaseFirst: () => void = () => {};
  const entered = new Promise<void>(resolve => { markEntered = resolve; });
  const release = new Promise<void>(resolve => { releaseFirst = resolve; });
  const first = recordHostedRequestAdmission(inFlight, { ...prepared,
    lineage: { kind: "candidate", candidateId: canonicalDigest({ candidate: "one" }) },
    authorizeCapacity: async () => { markEntered(); await release; } });
  await entered;
  const second = recordHostedRequestAdmission(inFlight, { ...prepared,
    lineage: { kind: "candidate", candidateId: canonicalDigest({ candidate: "two" }) } });
  const results = Promise.allSettled([first, second]);
  await Promise.race([second.then(() => undefined, () => undefined), waitForCompetingAdmission(300)]);
  releaseFirst();
  expect((await results).map(result => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  const claims = await inFlight.readReviewPassClaims();
  expect(claims).toEqual([expect.objectContaining({ logicalPass: 1, pendingOperationId: expect.any(String) })]);
}, 30_000);
