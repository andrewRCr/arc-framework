/** Native pending execution persists separately from legacy operation snapshots. */
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewHarness } from "../../../../../helpers/store/review-harness.js";
import { createReviewCheckout } from "../../../../../helpers/store/review-checkout.js";
import { createLocalReviewPreparationFixture } from "../../../../../fixtures/local-review-preparation.js";
import { prepareLocalReview } from "../../../../../../src/scripts/review-gate/runtime/local-prepare.js";
import { RepositoryGitCommonStatePublisher } from "../../../../../../src/lib/git-common-state.js";
import type { ReviewOutcome } from "../../../../../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewOutcomePort } from "../../../../../../src/lib/store/kinds/review/outcome/access.js";
import { createReviewReceipt, createReviewTarget } from "../../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { canonicalDigest } from "../../../../../../src/lib/kernel/index.js";
import { recordLocalReceiptConclusion, recordHostedRequestAdmission, acknowledgeHostedRequest,
} from "../../../../../../src/scripts/review-gate/lane-progress.js";
import { createHostedHandleFixture, createHostedTerminalAttemptFixture } from "../../../../../fixtures/hosted-review.js";
import { inFlightFrontlineLane, pendingFrontlineRun } from "../../../../../fixtures/stored-frontline/operations.js";
import { ReviewInFlightRecordSchema } from "../../../../../../src/scripts/review-gate/core/in-flight-state-schema.js";
import { lifecycleSuccess } from "../../../../../helpers/store/lifecycle-harness.js";
import { bindNativeReviewPorts } from "../../../../../helpers/store/native-review-ports.js";
import { createProjectIdentityReader, ProjectIdentityError } from "../../../../../../src/lib/store/project-identity.js";
import type { Store } from "../../../../../../src/lib/store/contract.js";
import { nativeReviewInFlightRecordName } from "../../../../../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";

async function fixture() {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example");
  const checkout = await createReviewCheckout(h);
  onTestFinished(checkout.cleanup);
  const prepared = createLocalReviewPreparationFixture({ repositoryId: projectId });
  const result = await prepareLocalReview({ schemaVersion: 1, evaluatorIdentity: "evaluator-1",
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" }, policyJudgment: { scopeMode: "whole-target" } }, prepared.dependencies);
  if (result.state !== "ready") throw new Error(JSON.stringify(result));
  const lane = prepared.laneProgress(), local = prepared.published();
  if (lane?.kind !== "lane-progress" || local?.kind !== "local-review") throw new Error("Expected pending local admission");
  const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
  const outcomes = createReviewOutcomePort(h.store, primary.reference.owner);
  return { ...checkout, primary, prepared, lane, local, publisher, outcomes,
    operations: bindNativeReviewPorts({ store: h.store, owner: primary.reference.owner,
      publisher, projectId: h.projectId }).inFlight };
}

it.each(["work-item-mismatch", "project-identity-mismatch"] as const)("refuses %s before writing and accepts a repaired admission", async code => {
  const h = await fixture(), before = await h.operations.readOperationSnapshot();
  const foreign = "123e4567-e89b-42d3-a456-426614174777";
  const state = code === "work-item-mismatch" ? { ...h.lane, workItem: { ...h.primary.reference.owner, uid: foreign } }
    : { ...h.lane, repositoryId: foreign };
  await expect(h.operations.publishOperation(state, 0)).rejects.toMatchObject({ code });
  expect(await h.operations.readOperationSnapshot()).toEqual(before);
  expect(await h.operations.publishOperation(h.lane, 0)).toEqual({ version: 1 });
});

it("refuses to publish execution for an operation that already ended", async () => {
  const h = await fixture();
  await finishLocal(h);
  const before = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
  await expect(h.operations.publishOperation(h.local, 0)).rejects.toMatchObject({ code: "operation-already-ended" });
  expect(await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" })).toEqual(before);
});

it.each(["unexpected-in-flight-entry", "operation-record-name-mismatch", "damaged-record"] as const)(
  "reports %s in the native inventory and reads a complete snapshot after repair", async fault => {
    const h = await fixture();
    await h.operations.publishOperation(h.lane, 0);
    const directory = join(h.commonDir, "arc/review-gate/in-flight");
    const [name] = await readdir(directory);
    if (name === undefined || h.primary.reference.owner.type !== "work-item" || h.primary.reference.owner.uid === undefined) throw new Error("Expected native record");
    const path = join(directory, name), original = await readFile(path, "utf8");
    const other = join(directory, nativeReviewInFlightRecordName(h.primary.reference.owner.uid, "other-operation"));
    if (fault === "unexpected-in-flight-entry") await mkdir(other);
    else if (fault === "operation-record-name-mismatch") await rename(path, other);
    else await writeFile(path, "{");
    expect(await h.operations.readOperationSnapshot()).toMatchObject(fault === "unexpected-in-flight-entry"
      ? { status: "incomplete", reason: expect.stringContaining(nativeReviewInFlightRecordName(h.primary.reference.owner.uid, "other-operation")) }
      : { status: "unavailable", reason: expect.stringContaining(`Native execution record '${fault === "damaged-record"
        ? name : nativeReviewInFlightRecordName(h.primary.reference.owner.uid, "other-operation")}' is malformed:`) });
    if (fault === "unexpected-in-flight-entry") {
      expect(await h.operations.readOperationSnapshot()).toMatchObject({ reason: expect.stringMatching(/repair.*retry/iu) });
    }
    if (fault === "unexpected-in-flight-entry") await rm(other, { recursive: true });
    else if (fault === "operation-record-name-mismatch") await rename(other, path);
    else await writeFile(path, original);
    expect(await h.operations.readOperationSnapshot()).toMatchObject({ status: "complete", records: [{ state: {
      operationId: h.lane.operationId } }] });
  });

it("round-trips pending local execution in its own namespace without legacy lane facts", async () => {
  const h = await fixture();
  expect(await h.operations.publishOperation(h.lane, 0)).toEqual({ version: 1 });
  expect(await h.operations.publishOperation(h.local, 0)).toEqual({ version: 1 });
  const directory = join(h.commonDir, "arc/review-gate/in-flight");
  const files = await readdir(directory);
  expect(files).toHaveLength(2);
  const raw = await Promise.all(files.map(async file => JSON.parse(await readFile(join(directory, file), "utf8")) as unknown));
  expect(raw).toContainEqual(expect.objectContaining({ state: expect.objectContaining({ kind: "lane-progress" }) }));
  for (const record of raw) expect(record).not.toHaveProperty("state.completedPasses");
  expect(await h.operations.readOperation(h.lane.operationId)).toEqual({ version: 1,
    state: { ...h.lane, workItem: h.primary.reference.owner } });
  expect(await h.operations.readOperation(h.local.operationId)).toEqual({ version: 1,
    state: { ...h.local, workItem: h.primary.reference.owner } });
  expect(await h.publisher.list({ root: "review-gate", namespace: "operations" })).toEqual([]);
});

it("retains the admitting decision while composing a pending attempt", async () => {
  const h = await fixture(), admittedBy = canonicalDigest({ decision: "extra-pass" });
  const lane = { ...h.lane, attempts: h.lane.attempts.map(attempt => ({ ...attempt, admittedBy })) };
  await h.operations.publishOperation(lane, 0);
  expect(await h.operations.readOperation(lane.operationId)).toMatchObject({ state: { attempts: [{ admittedBy }] } });
});

async function finishLocal(h: Awaited<ReturnType<typeof fixture>>) {
  const receipt = createReviewReceipt({ target: h.local.target, requirement: h.local.requirement, request: h.local.request,
    applicabilityId: null, reviewRunId: "run-1", evaluatorIdentity: h.local.request.evaluatorIdentity,
    attestingRuntimeIdentity: h.local.attestation.runtimeIdentity, attestationMechanism: h.local.attestation.mechanism,
    providerEventIdentity: null, result: "clean", findings: [] });
  const attempt = h.lane.attempts[0];
  if (attempt?.local === undefined) throw new Error("Expected pending local admission");
  await recordLocalReceiptConclusion(h.prepared.dependencies.operationStore,
    { state: h.local, receipt, now: h.local.updatedAt });
  const outcome: ReviewOutcome = {
    schemaVersion: 1, attemptId: attempt.attemptId, lane: "standard", lineage: h.local.lineage,
    logicalPass: attempt.logicalPass, retryGeneration: attempt.retryGeneration,
    source: { sourceId: attempt.sourceId, kind: "local" }, target: h.local.target,
    requestedCoverage: attempt.local.requestedCoverage, effectiveCoverage: attempt.local.requestedCoverage, chunkSeriesComplete: true,
    outcome: "clean", findings: [], requirement: h.local.requirement, endedAt: h.lane.updatedAt,
    local: { ...attempt.local, effectiveCoverage: attempt.local.requestedCoverage, request: h.local.request, attestation: h.local.attestation,
      policyVersion: h.local.policyVersion, policyBindingDigest: h.local.policyBindingDigest,
      attestationRuntimeKind: h.local.attestationRuntimeKind, sourceDigest: h.local.sourceDigest,
      guidanceDigest: h.local.guidanceDigest, receipt },
  };
  await h.outcomes.create(outcome);
  return outcome;
}

it("treats an outcome as ended before pruning and retains an emptied lane's version", async () => {
  const h = await fixture();
  await h.operations.publishOperation(h.lane, 0);
  await finishLocal(h);
  const ended = await h.operations.readOperation(h.lane.operationId);
  expect(ended).toMatchObject({ version: 1, state: { completedPasses: 1, attempts: [{ outcome: "clean" }] } });
  if (ended.state === null) throw new Error("Expected retained lane envelope");
  expect(await h.operations.publishOperation(ended.state, ended.version)).toEqual({ version: 2 });
  expect(await h.operations.readOperation(h.lane.operationId)).toMatchObject({ version: 2, state: { completedPasses: 1, attempts: [{ outcome: "clean" }] } });
  const entries = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ kind: "file", content: expect.stringContaining('"attempts":[]') });
});

it("refuses a new local attempt at a finished pass and admits its next pass", async () => {
  const h = await fixture();
  const outcome = await finishLocal(h), receipt = outcome.local?.receipt;
  if (receipt === undefined) throw new Error("Expected completed local receipt");
  h.prepared.dependencies.readReceipts = async targetId => ({ ledgerVersion: 1,
    receipts: receipt.targetId === targetId ? [receipt] : [] });
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: h.local.repositoryId, baseRef: "main", diffBaseSha: h.local.target.diffBaseSha,
    diffBaseTree: h.local.target.diffBaseTree, headSha: "e".repeat(40), headTree: "f".repeat(40) });
  h.prepared.deriveTarget.mockResolvedValue(target);
  h.prepared.dependencies.readCurrentHeadSha = async () => target.headSha;
  h.prepared.validatePolicyAdmission.mockResolvedValue({ state: "ready", pass: 2, coverageAdmission: { requestedCoverage: "complete" } });
  const result = await prepareLocalReview({ schemaVersion: 1, evaluatorIdentity: "evaluator-1",
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" }, policyJudgment: { scopeMode: "whole-target" } }, h.prepared.dependencies);
  const next = h.prepared.laneProgress();
  if (result.state !== "ready" || next?.kind !== "lane-progress") throw new Error(JSON.stringify(result));
  const pending = next.attempts.find(attempt => attempt.outcome === "pending");
  if (pending === undefined) throw new Error("Expected actual next-pass admission");
  await expect(h.operations.publishOperation({ ...next, completedPasses: 0,
    attempts: [{ ...pending, logicalPass: 1 }] }, 0)).rejects.toMatchObject({ code: "logical-pass-already-finished" });
  expect(await h.operations.publishOperation(next, 0)).toEqual({ version: 1 });
});

it("ignores a persisted frontline owner while keeping its pending execution readable", async () => {
  const h = await fixture(), { owner } = h.primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact owner");
  const location = { root: "review-gate", namespace: "in-flight" } as const;
  const keep = async (saved: typeof inFlightFrontlineLane | typeof pendingFrontlineRun) => {
    const record = ReviewInFlightRecordSchema.parse(JSON.parse(saved.bytes));
    const name = nativeReviewInFlightRecordName(owner.uid!, record.operationId);
    const content = JSON.stringify({ ...record, state: { ...record.state, workItem: owner } });
    await h.publisher.update(location, name, () => ({ kind: "write", content, result: undefined }));
    return { ...record, name, content };
  };
  const lane = await keep(inFlightFrontlineLane);
  const run = await keep(pendingFrontlineRun);
  expect(await h.operations.readOperation(lane.operationId)).toEqual({ version: lane.version, state: null });
  expect(await h.operations.readOperation(run.operationId)).toMatchObject({ version: run.version, state: { outcome: "pending" } });
  expect(await h.publisher.read(location, lane.name)).toBe(lane.content);
  expect(await h.publisher.read(location, run.name)).toBe(run.content);
});

it("round-trips hosted acknowledgment and prunes it by its admission identity", async () => {
  const h = await fixture();
  const handle = createHostedHandleFixture({ repositoryId: h.local.repositoryId, lineage: h.local.lineage });
  const admitted = await recordHostedRequestAdmission(h.operations, { repositoryId: h.local.repositoryId,
    lineage: handle.admission.lineage, request: { schemaVersion: 1, target: handle.target,
      provider: handle.provider, coverage: handle.requestedCoverage },
    reviewTarget: handle.admission.reviewTarget, requirement: handle.admission.requirement,
    actorIdentity: handle.admission.actorIdentity, authorizeCapacity: async () => {}, now: handle.artifact.createdAt });
  if (admitted.state !== "admitted") throw new Error("Expected admitted hosted request");
  const progress = await acknowledgeHostedRequest(h.operations, { admission: admitted.admission, handle, now: handle.artifact.createdAt });
  expect(progress.attempts[0]?.attemptId).not.toBe(admitted.admission.admissionId);
  expect(await h.operations.readOperation(progress.operationId)).toMatchObject({ state: { attempts: [{ hosted: { handle } }] } });
  const terminal = createHostedTerminalAttemptFixture({ admission: admitted.admission, artifact: handle.artifact, outcome: "clean" });
  const pending = progress.attempts[0];
  if (pending === undefined) throw new Error("Expected acknowledged attempt");
  const { admission, target, requestedCoverage, effectiveCoverage, reviewTarget, requirement, actorIdentity, sealedResult } = terminal.hosted;
  const outcome: ReviewOutcome = {
    schemaVersion: 1, attemptId: terminal.attemptId, lane: "standard", lineage: admission.lineage,
    logicalPass: pending.logicalPass, retryGeneration: pending.retryGeneration,
    source: { sourceId: pending.sourceId, kind: "hosted" }, target: reviewTarget,
    requestedCoverage, effectiveCoverage, outcome: "clean", findings: [], requirement, endedAt: progress.updatedAt,
    hosted: { admission, target, requestedCoverage, effectiveCoverage, reviewTarget, requirement, actorIdentity,
      handle, requestFailureReason: null, sealedResult },
  };
  await h.outcomes.create(outcome);
  const ended = await h.operations.readOperation(progress.operationId);
  expect(ended).toMatchObject({ state: { completedPasses: 1, attempts: [{ outcome: "clean", hosted: { admission: admitted.admission } }] } });
  if (ended.state === null) throw new Error("Expected ended hosted lane");
  await h.operations.publishOperation(ended.state, ended.version);
  const records = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
  expect(records[0]).toMatchObject({ kind: "file", content: expect.stringContaining('"attempts":[]') });
  expect(await h.publisher.list({ root: "review-gate", namespace: "operations" })).toEqual([]);
});

it("ignores legacy operation shapes when reading the native snapshot", async () => {
  const h = await fixture();
  await h.publisher.update({ root: "review-gate", namespace: "operations" }, "leftover.json",
    () => ({ kind: "write", content: "older operation bytes", result: undefined }));
  await h.operations.publishOperation(h.lane, 0);
  expect(await h.operations.readOperationSnapshot()).toEqual({ status: "complete", records: [{ version: 1,
    state: { ...h.lane, workItem: h.primary.reference.owner } }] });
});

it("isolates a reused slug's pending records by exact UID", async () => {
  const h = await fixture();
  await h.operations.publishOperation(h.lane, 0);
  lifecycleSuccess(await h.store.write({ action: "remove", reference: h.primary.reference, expected: h.primary.version,
    provenance: { verb: "remove", lifecycleAction: "remove" } }));
  const replacement = await h.seedMeta("example");
  const operations = bindNativeReviewPorts({ store: h.store, owner: replacement.reference.owner,
    publisher: h.publisher, projectId: h.projectId }).inFlight;
  expect(await operations.readOperation(h.lane.operationId)).toEqual({ version: 0, state: null });
  await operations.publishOperation(h.lane, 0);
  expect(await h.operations.readOperationSnapshot()).toMatchObject({ status: "complete", records: [{ state: {
    workItem: h.primary.reference.owner } }] });
  expect(await operations.readOperationSnapshot()).toMatchObject({ status: "complete", records: [{ state: {
    workItem: replacement.reference.owner } }] });
});

it("refuses a stale write and accepts the same update after refreshing its version", async () => {
  const h = await fixture();
  await h.operations.publishOperation(h.lane, 0);
  const next = { ...h.lane, updatedAt: "2026-10-20T12:00:00Z" };
  await expect(h.operations.publishOperation(next, 0)).rejects.toMatchObject({ code: "version-conflict" });
  const current = await h.operations.readOperation(h.lane.operationId);
  expect(await h.operations.publishOperation(next, current.version)).toEqual({ version: 2 });
  expect(await h.operations.publishOperation(next, 0)).toEqual({ version: 2 });
});

it("raises an unreadable project ID reading the execution snapshot whole, and reads it once the project is readable", async () => {
  const h = await fixture();
  await h.operations.publishOperation(h.lane, 0);
  let unreadable = true;
  const store = Object.create(h.store) as Store;
  store.list = async input => unreadable && input.kind === "project-registry/identity"
    ? { status: "ok", result: { status: "unreadable", condition: "Project identity cannot be read.",
      remedy: { text: "Restore the project identity record, then retry." } } }
    : h.store.list(input);
  const snapshot = () => bindNativeReviewPorts({ store: h.store, owner: h.primary.reference.owner, publisher: h.publisher,
    projectId: createProjectIdentityReader(store) }).inFlight.readOperationSnapshot();
  const refused = snapshot();
  await expect(refused).rejects.toBeInstanceOf(ProjectIdentityError);
  await expect(refused).rejects.toMatchObject({ failure: { reason: "Project identity cannot be read.",
    remedy: { text: "Restore the project identity record, then retry." } } });
  unreadable = false;
  expect(await snapshot()).toEqual({ status: "complete", records: [{ version: 1,
    state: { ...h.lane, workItem: h.primary.reference.owner } }] });
});

it.each([
  ["unparseable", () => "{"],
  ["schema-invalid", () => JSON.stringify({ schemaVersion: 1 })],
  ["envelope operation mismatch", (record: { operationId: string }) => JSON.stringify({ ...record, operationId: "other-operation" })],
  ["filename operation mismatch", (record: { operationId: string; state: { operationId: string } }) => JSON.stringify({ ...record,
    operationId: "other-operation", state: { ...record.state, operationId: "other-operation" } })],
  ["foreign work item", (record: { state: { workItem: { uid: string } } }) => JSON.stringify({ ...record,
    state: { ...record.state, workItem: { ...record.state.workItem, uid: "123e4567-e89b-42d3-a456-426614174777" } } })],
  ["foreign project", (record: { state: { repositoryId: string } }) => JSON.stringify({ ...record,
    state: { ...record.state, repositoryId: "123e4567-e89b-42d3-a456-426614174888" } })],
] as const)("refuses a %s native execution record as malformed, naming it, and continues once it is repaired", async (_case, damage) => {
  const h = await fixture();
  await h.operations.publishOperation(h.lane, 0);
  const directory = join(h.commonDir, "arc/review-gate/in-flight");
  const [name] = await readdir(directory);
  if (name === undefined) throw new Error("Expected the published execution record");
  const path = join(directory, name), original = await readFile(path, "utf8");
  await writeFile(path, damage(JSON.parse(original)));
  const refusal = { name: "LocalOperationStateStoreError", code: "malformed-operation-state",
    message: expect.stringMatching(new RegExp(`^Native execution record '${name}' is malformed: .+\\. Repair or remove it, then retry\\.$`, "su")) };
  await expect(h.operations.readOperation(h.lane.operationId)).rejects.toMatchObject(refusal);
  await expect(h.operations.publishOperation(h.lane, 1)).rejects.toMatchObject(refusal);
  expect(await h.operations.readOperationSnapshot()).toMatchObject({ status: "unavailable", reason: refusal.message });
  await writeFile(path, original);
  expect(await h.operations.readOperation(h.lane.operationId)).toMatchObject({ version: 1, state: { operationId: h.lane.operationId } });
  expect(await h.operations.publishOperation(h.lane, 1)).toEqual({ version: 1 });
});
