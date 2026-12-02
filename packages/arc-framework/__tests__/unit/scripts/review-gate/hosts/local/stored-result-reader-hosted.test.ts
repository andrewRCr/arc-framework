/** Hosted result reads retain sealed producer facts and derive current settlement from evidence. */
import { expect, it, onTestFinished } from "vitest";
import { createHostedHandleFixture, createHostedTerminalAttemptFixture, publishHostedTerminalProgressFixture } from "../../../../../fixtures/hosted-review.js";
import { createReviewCheckout } from "../../../../../helpers/store/review-checkout.js";
import { bindNativeReviewPorts } from "../../../../../helpers/store/native-review-ports.js";
import { RepositoryGitCommonStatePublisher } from "../../../../../../src/lib/git-common-state.js";
import { DeliveryReviewMemberVehicleSchema } from "../../../../../../src/lib/delivery/review-vehicle.js";
import { LocalReviewOperationStateStore } from "../../../../../../src/scripts/review-gate/hosts/local/operation-state-store.js";
import { createReadOnlyRepositoryReviewResultReader } from "../../../../../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { laneProgressOperationId, recordLaneAttempt } from "../../../../../../src/scripts/review-gate/lane-progress.js";
import { createReviewHarness } from "../../../../../helpers/store/review-harness.js";
import { lifecycleSuccess } from "../../../../../helpers/store/lifecycle-harness.js";
import { createReviewEvidencePort } from "../../../../../../src/lib/store/kinds/review/evidence/access.js";
import { StoredReviewResultReader } from "../../../../../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { reviewEvidenceFixture } from "../../../../../fixtures/review-evidence.js";
import { HostedSettlementEvidenceSchema } from "../../../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { canonicalDigest } from "../../../../../../src/lib/kernel/index.js";
import { validateApprovedDispositionRecordForResult } from "../../../../../../src/scripts/review-gate/core/review-result-disposition.js";
import { reviewOutcomeKey } from "../../../../../../src/lib/store/kinds/review/outcome/key.js";
import { createMemoryRemote } from "../../../../../helpers/store/sync.js";
import { ReferenceBackend } from "../../../../../helpers/store/reference-backend.js";
import { hostedOutcome } from "../../../../../fixtures/review-outcome.js";
import { ReviewOutcomeSchema } from "../../../../../../src/lib/store/kinds/review/outcome/schema.js";

async function portableHosted() {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example");
  const checkout = await createReviewCheckout(h);
  onTestFinished(checkout.cleanup);
  const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
  const ports = bindNativeReviewPorts({ store: h.store, owner: primary.reference.owner, publisher, projectId: h.projectId });
  const vehicle = DeliveryReviewMemberVehicleSchema.parse({ kind: "delivery-member", workUnitId: "example",
    planId: "123e4567-e89b-42d3-a456-426614174002", deliverableId: canonicalDigest({ member: "example" }), head: "c".repeat(40) });
  const handle = createHostedHandleFixture({ vehicle, repositoryId: projectId });
  const ended = createHostedTerminalAttemptFixture({ admission: handle.admission, outcome: "findings", findings: [{
    findingId: "hosted-finding", origin: "review-thread", commentId: "comment-1", threadId: "thread-1", settlement: "reply-and-resolve",
    severity: "major", locus: "src/example.ts:3", url: "https://example.invalid/finding-1", sourceOrdinal: 1,
  }] });
  const attempt = { lane: "standard" as const, repositoryId: projectId, changeRequestId: `pull/${handle.target.pullRequest}`,
    headSha: handle.target.headSha, lineage: handle.admission.lineage, logicalPass: handle.admission.logicalPass, retryGeneration: 0,
    attemptId: ended.attemptId, sourceId: handle.provider, outcome: "findings" as const, consumedPass: true,
    hosted: ended.hosted, now: "2026-10-19T13:00:00Z" };
  await recordLaneAttempt(ports.inFlight, attempt);
  await publishHostedTerminalProgressFixture(new LocalReviewOperationStateStore(publisher), {
    ...attempt, operationId: laneProgressOperationId(attempt), terminal: ended });
  return { h, primary, ended, resultReader: createReadOnlyRepositoryReviewResultReader(publisher, projectId), ...ports };
}

it("reproduces the original hosted result from its portable admission and sealed outcome", async () => {
  const { h, primary, ended, resultReader, responses } = await portableHosted();
  const original = await resultReader.readResult(ended.attemptId);
  const reader = new StoredReviewResultReader({ responses, readProjectId: h.projectId });
  expect(await reader.readResult(original.producerId)).toEqual({ ...original, workItem: primary.reference.owner });
});

it("derives hosted settlement from the current stored evidence without changing its sealed result", async () => {
  const { h, ended, outcomes, evidence, responses } = await portableHosted();
  const listed = await outcomes.list();
  if (listed.status !== "complete" || listed.records[0] === undefined) throw new Error("Expected portable outcome");
  const stored = listed.records[0], outcome = stored.value, hosted = outcome.hosted;
  const finding = hosted?.sealedResult?.findings[0];
  if (hosted === undefined || finding?.origin !== "review-thread") throw new Error("Expected sealed thread finding");
  const value = reviewEvidenceFixture(outcome), approval = await evidence.create(value);
  const reader = new StoredReviewResultReader({ responses, readProjectId: h.projectId });
  expect(await reader.readResult(ended.attemptId)).toMatchObject({ settled: false });
  const entry = HostedSettlementEvidenceSchema.parse({ findingId: finding.findingId, disposition: "defer",
    channelAction: "reply-and-resolve", dispositionSetId: value.dispositionSet.dispositionSetId,
    performedAt: "2026-10-20T00:00:00Z", carriedFromDispositionSetId: null, actorIdentity: hosted.actorIdentity,
    target: hosted.target, fixTarget: null, commentId: finding.commentId, threadId: finding.threadId,
    replyDigest: canonicalDigest({ reply: "Accepted as residual risk." }), replyId: "reply-1" });
  await evidence.advance({ ...value, settlement: { findingActions: value.settlement?.findingActions ?? [], evidence: [entry] } }, approval.version);
  const result = await reader.readResult(ended.attemptId);
  expect(result).toMatchObject({ settled: true, resultDigest: hosted.sealedResult?.hostedResultId });
  const composed = await evidence.readDispositionRecord(result.producerId);
  if (composed === null) throw new Error("Expected composed hosted approval");
  expect(() => validateApprovedDispositionRecordForResult(composed, result)).not.toThrow();
  expect(await outcomes.read(reviewOutcomeKey(outcome))).toEqual(stored);
});

it("refuses conflicted hosted evidence and returns the result after resolution", async () => {
  const { h, primary, ended, outcomes, evidence, responses } = await portableHosted();
  const listed = await outcomes.list();
  if (listed.status !== "complete" || listed.records[0] === undefined) throw new Error("Expected hosted outcome");
  const value = reviewEvidenceFixture(listed.records[0].value), remote = createMemoryRemote();
  h.store.context.publication.remote = remote;
  lifecycleSuccess(await h.store.push());
  const writer = new ReferenceBackend({ state: remote.state, registry: h.store.context.registry });
  const stored = await evidence.create(value);
  await createReviewEvidencePort(writer, primary.reference.owner).create({ ...value,
    approval: { ...value.approval, approvedAt: "2026-10-19T14:00:00Z" } });
  lifecycleSuccess(await h.store.push());
  const record = lifecycleSuccess(await h.store.read({ reference: stored.reference }));
  expect(record.conflicts.length).toBeGreaterThan(0);
  const reader = new StoredReviewResultReader({ responses, readProjectId: h.projectId });
  await expect(reader.readResult(ended.attemptId)).rejects.toMatchObject({
    refusal: { code: "record-malformed", class: "recoverable", rule: "review.record-conflict" },
    message: expect.stringContaining("Resolve the named conflict records") });
  for (const reference of record.conflicts) {
    const conflict = lifecycleSuccess(await h.store.read({ reference }));
    lifecycleSuccess(await h.store.write({ action: "remove", reference, expected: conflict.version,
      resolves: [reference], provenance: { verb: "resolve", lifecycleAction: "edit" } }));
  }
  expect(await reader.readResult(ended.attemptId)).toMatchObject({ producerId: ended.attemptId, settled: false });
});

it("retains unestablished hosted coverage without claiming its incremental correction scope", async () => {
  const { h, outcomes, responses } = await portableHosted();
  const outcome = ReviewOutcomeSchema.parse(hostedOutcome({ repositoryId: await h.projectId(), requestedCoverage: "incremental",
    coverageEvidence: { schemaVersion: 1, kind: "provider-native-incremental", sourceId: "coderabbit-pr",
      requestArtifactId: "comment-1", status: "unestablished", reason: "provider-incremental-range-missing" } }));
  expect(outcome.hosted?.admission.correctionScope).toBeDefined();
  await outcomes.create(outcome);
  const result = await new StoredReviewResultReader({ responses, readProjectId: h.projectId }).readResult(outcome.attemptId);
  expect(result).toMatchObject({ kind: "hosted", producerId: outcome.attemptId,
    admission: { requestedCoverage: "incremental", effectiveCoverage: null },
    coverageEvidence: { status: "unestablished", reason: "provider-incremental-range-missing" } });
  expect(result.admission).not.toHaveProperty("correctionScope");
});

it("retains established hosted incremental coverage and its admitted correction scope", async () => {
  const { h, outcomes, responses } = await portableHosted();
  const outcome = ReviewOutcomeSchema.parse(hostedOutcome({ repositoryId: await h.projectId(), requestedCoverage: "incremental" }));
  await outcomes.create(outcome);
  expect(await new StoredReviewResultReader({ responses, readProjectId: h.projectId }).readResult(outcome.attemptId))
    .toMatchObject({ kind: "hosted", admission: { requestedCoverage: "incremental", effectiveCoverage: "incremental",
      correctionScope: outcome.hosted?.admission.correctionScope }, coverageEvidence: { status: "established" } });
});
