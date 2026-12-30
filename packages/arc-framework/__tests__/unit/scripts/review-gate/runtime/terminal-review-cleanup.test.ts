import { unlink } from "node:fs/promises";
import { basename } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { RepositoryGitCommonStatePublisher, type GitCommonStateLocation } from "../../../../../src/lib/git-common-state.js";
import { ReviewOutcomeSchema } from "../../../../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewOutcomePort } from "../../../../../src/lib/store/kinds/review/outcome/access.js";
import { withRepositoryLocalReviewLock, withRepositoryReviewOperationLock } from "../../../../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { ReviewInFlightRecordSchema } from "../../../../../src/scripts/review-gate/core/in-flight-state-schema.js";
import { nativeReviewInFlightRecordName } from "../../../../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";
import { HostedRequestOwnerIndex } from "../../../../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { cleanTerminalReview } from "../../../../../src/scripts/review-gate/runtime/terminal-review-cleanup.js";
import { terminalFlightLocation, exactOwner } from "../../../../../src/scripts/review-gate/runtime/terminal-review-records.js";
import { retirementHostedRequest } from "../../../../../src/scripts/review-gate/runtime/review-closure-pending.js";
import { recordHostedRequestAdmission } from "../../../../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { attestLocalReviewCommand } from "../../../../../src/scripts/review-gate/runtime/local-attest-command.js";
import { LocalForwardReviewReceiptStore } from "../../../../../src/scripts/review-gate/hosts/local/receipt-store.js";
import { nativeLocalReview } from "../../../../fixtures/native-local-review.js";
import { createHostedHandleFixture } from "../../../../fixtures/hosted-review.js";
import { hostedOutcome } from "../../../../fixtures/review-outcome.js";
import { createReviewCheckout } from "../../../../helpers/store/review-checkout.js";
import { createReviewHarness } from "../../../../helpers/store/review-harness.js";
import { bindNativeReviewPorts } from "../../../../helpers/store/native-review-ports.js";

import { ArchiveQuarterSchema } from "../../../../../src/lib/kernel/index.js";
import { sameOwner } from "../../../../../src/lib/store/identity.js";
import { overStore } from "../../../../helpers/store/fence-harness.js";
import { timeLimit } from "../../../../helpers/time-limit.js";

const repositoryId = "123e4567-e89b-42d3-a456-426614174099";
const time = "2026-10-19T12:00:00Z";
const timeout = timeLimit("derived19462ms");

async function hostedFixture() {
  const harness = createReviewHarness();
  await harness.seedProject(repositoryId);
  const fixture = await createReviewCheckout(harness);
  onTestFinished(fixture.cleanup);
  const primary = await fixture.seedMeta("terminal-owner");
  const other = await fixture.seedMeta("replacement-owner");
  const owner = primary.reference.owner;
  if (!exactOwner(owner)) throw new Error("Expected the store's exact owner");
  const publisher = new RepositoryGitCommonStatePublisher(fixture.exec, fixture.cwd);
  const { inFlight, outcomes } = bindNativeReviewPorts({ store: fixture.store, owner, publisher, projectId: fixture.projectId });
  const handle = createHostedHandleFixture({ repositoryId });
  const { admission, target, provider } = handle;
  const request = retirementHostedRequest(admission);
  const index = new HostedRequestOwnerIndex(publisher);
  const coordinates = { repositoryId, request, lineage: admission.lineage, logicalPass: 1, completedPassesAtAdmission: 0,
    oldAdmissionAbsent: async () => false, oldPassCompleted: async () => true };
  await index.reserve({ ...coordinates, workItem: owner });
  const admitted = await recordHostedRequestAdmission(inFlight, { repositoryId, lineage: admission.lineage,
    request, reviewTarget: admission.reviewTarget, requirement: admission.requirement, actorIdentity: admission.actorIdentity,
    authorizeCapacity: async () => undefined, now: time });
  if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
  await index.markAdmitted({ repositoryId, request, lineage: admission.lineage, logicalPass: 1 });
  const reserved = await index.read(repositoryId, request);
  if (reserved === null) throw new Error("Expected the hosted reservation");
  const lane = nativeReviewInFlightRecordName(owner.uid, reserved.operationId);
  const seedEnding = () => outcomes.create(ReviewOutcomeSchema.parse(hostedOutcome({ repositoryId, target, provider,
    reviewTarget: admission.reviewTarget, actorIdentity: admission.actorIdentity, lineage: admission.lineage })));
  return { fixture, primary, owner, other, publisher, index, lane, request, coordinates, seedEnding, inFlight, admission,
    cleanup: (cleanupPublisher?: RepositoryGitCommonStatePublisher) =>
      cleanTerminalReview({ ...fixture, owner }, cleanupPublisher) };
}

it("preserves a different reservation installed after the terminal scan", async () => {
  const h = await hostedFixture();
  await h.seedEnding();
  class ReplacingPublisher extends RepositoryGitCommonStatePublisher {
    override async snapshot(location: GitCommonStateLocation, prefix?: string) {
      const entries = await super.snapshot(location, prefix);
      if (location.namespace === "identity") {
        expect(await h.index.reserve({ ...h.coordinates, workItem: h.other.reference.owner, logicalPass: 2 })).toBe("reserved");
      }
      return entries;
    }
  }
  await h.cleanup(new ReplacingPublisher(h.fixture.exec, h.fixture.cwd));

  expect(await h.index.read(repositoryId, h.request)).toMatchObject({ workItem: h.other.reference.owner, logicalPass: 2 });
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBeNull();
}, timeout);

it("retries the remaining lane after a durable ending and an interrupted removal", async () => {
  const h = await hostedFixture();
  const ending = await h.seedEnding();
  const publisher = new RepositoryGitCommonStatePublisher(h.fixture.exec, h.fixture.cwd, {
    removeFile: path => basename(path) === h.lane ? Promise.reject(Object.assign(new Error("held open"), { code: "EBUSY" })) : unlink(path),
  });

  expect(await h.cleanup(publisher)).toContain("Review cleanup left 1 clone-local review record");
  expect(await h.index.read(repositoryId, h.request)).toBeNull();
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).not.toBeNull();

  expect(await h.cleanup()).toBeUndefined();
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBeNull();
  expect(await createReviewOutcomePort(h.fixture.store, h.owner).read(String(ending.reference.key))).toEqual(ending);
}, timeout);

it("keeps an owner-only hosted reservation when the original terms cannot be proved", async () => {
  const h = await hostedFixture();
  await h.seedEnding();
  const launchKey = `sha256:${"a".repeat(64)}` as const;
  await h.index.reserve({ ...h.coordinates, workItem: h.owner, requestId: launchKey, logicalPass: 2 });

  expect(await h.cleanup()).toContain("Review cleanup left 1 clone-local review record");

  expect(await h.index.read(repositoryId, h.request, launchKey)).toMatchObject({ workItem: h.owner, phase: "reserved" });
  expect(await h.index.read(repositoryId, h.request)).toBeNull();
}, timeout);

it("retains a hosted result that wins while cleanup waits for its request lock", async () => {
  const h = await hostedFixture();
  let captured!: () => void;
  const snapshot = new Promise<void>(resolve => { captured = resolve; });
  class ObservedPublisher extends RepositoryGitCommonStatePublisher {
    override async snapshot(location: GitCommonStateLocation, prefix?: string) {
      const entries = await super.snapshot(location, prefix);
      if (location.namespace === "in-flight") captured();
      return entries;
    }
  }
  const { exec, cwd } = h.fixture;
  const lock = <T>(operationId: string, action: () => Promise<T>) => withRepositoryReviewOperationLock(exec, cwd, operationId, timeLimit("derived5767ms"), action);
  let cleanup: ReturnType<typeof h.cleanup> | undefined;
  const result = await lock(h.index.lockId(repositoryId, h.request), async () => {
    cleanup = h.cleanup(new ObservedPublisher(exec, cwd));
    await snapshot;
    return lock(`review-admission/${h.owner.uid}`, h.seedEnding);
  });
  expect(await cleanup).toBeUndefined();
  expect(await h.index.read(repositoryId, h.request)).toBeNull();
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBeNull();
  expect(await createReviewOutcomePort(h.fixture.store, h.owner).read(String(result.reference.key))).toEqual(result);
}, timeout);

it("leaves parser-rejected execution and ownerless requests untouched", async () => {
  const h = await hostedFixture();
  await h.seedEnding();
  const unproved = nativeReviewInFlightRecordName(h.owner.uid, "pre-current-record");
  const content = JSON.stringify({ schemaVersion: 0, operationId: "pre-current-record", state: { workItem: h.owner } });
  await h.publisher.update(terminalFlightLocation, unproved, () => ({ kind: "write", content, result: undefined }));
  const request = { ...h.request, target: { ...h.request.target, pullRequest: h.request.target.pullRequest + 1 } };
  await h.index.reserve({ ...h.coordinates, request });

  expect(await h.cleanup()).toContain("Review cleanup left 1 clone-local review record");
  expect(await h.publisher.read(terminalFlightLocation, unproved)).toBe(content);
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBeNull();
  expect(await h.index.read(repositoryId, request)).toMatchObject({ phase: "reserved" });
}, timeout);

it("makes a late local attestation replay the retirement without changing it", async () => {
  const h = await nativeLocalReview();
  onTestFinished(h.cleanup);
  const owner = h.primary.reference.owner;
  let markCaptured!: () => void;
  let continueCleanup!: () => void;
  const captured = new Promise<void>(resolve => { markCaptured = resolve; });
  const ready = new Promise<void>(resolve => { continueCleanup = resolve; });
  class HoldingPublisher extends RepositoryGitCommonStatePublisher {
    override async snapshot(location: GitCommonStateLocation, prefix?: string) {
      const entries = await super.snapshot(location, prefix);
      if (location.namespace === "in-flight") {
        markCaptured();
        await ready;
      }
      return entries;
    }
  }
  const cleanup = cleanTerminalReview({ ...h, owner }, new HoldingPublisher(h.exec, h.cwd));
  await captured;
  const state = h.state;
  const late = attestLocalReviewCommand({ schemaVersion: 1, operationId: state.operationId,
    result: { status: "failed", result: null, evaluatorIdentity: state.request.evaluatorIdentity,
      reviewRunId: "late-local-result", applicabilityId: null, findings: [] } }, {
    operationStore: h.operations, outcomes: h.outcomes, sourceStore: h.prepared.dependencies.sourceStore,
    receiptStore: new LocalForwardReviewReceiptStore(h.publisher, state.repositoryId),
    withLocalReviewLock: action => withRepositoryLocalReviewLock(h.exec, h.cwd, action, h.commonDir),
    resolveAuthority: async (evaluator, member, admission) =>
      (await h.prepared.dependencies.resolveAuthority(evaluator, member, admission)).authority,
    resolveGuidanceDigest: async () => state.guidanceDigest, confirmTarget: h.prepared.dependencies.confirmTarget,
    inspectMaterialization: async () => "materialized", releaseMaterialization: async () => {},
    now: () => time,
  });
  continueCleanup();
  await cleanup;
  const ended = await h.outcomes.read(state.operationId);
  expect(ended?.value.outcome).toBe("stale-target");
  expect(await late).toMatchObject({ state: "terminal-operation" });
  expect(await h.outcomes.read(state.operationId)).toEqual(ended);
}, timeout);

it("only cleans the invoking clone's copy of a retained lane", async () => {
  const h = await hostedFixture();
  await h.seedEnding();
  const peer = await createReviewCheckout(h.fixture);
  onTestFinished(peer.cleanup);
  const peerPublisher = new RepositoryGitCommonStatePublisher(peer.exec, peer.cwd);
  const original = await h.publisher.read(terminalFlightLocation, h.lane);
  if (original === null) throw new Error("Expected the retained lane");
  await peerPublisher.update(terminalFlightLocation, h.lane, () => ({ kind: "write", content: original, result: undefined }));

  expect(await h.cleanup()).toBeUndefined();
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBeNull();
  expect(await peerPublisher.read(terminalFlightLocation, h.lane)).toBe(original);
}, timeout);

it("retains an unreadable archived owner's execution despite its durable outcome", async () => {
  const h = await hostedFixture();
  const ending = await h.seedEnding();
  const primary = await h.fixture.store.read({ reference: h.other.reference });
  if (primary.status !== "ok") throw new Error(primary.refusal.condition);
  const placement = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;
  const archived = await h.fixture.store.write({ action: "put", reference: primary.result.reference, content: primary.result.content,
    expected: primary.result.version, placement, provenance: { verb: "fixture", lifecycleAction: "archive" } });
  if (archived.status !== "ok") throw new Error(archived.refusal.condition);
  const owner = archived.result.reference.owner;
  if (!exactOwner(owner)) throw new Error("Expected the archived UID");
  await createReviewOutcomePort(h.fixture.store, owner).create(ending.value);
  const source = await h.publisher.read(terminalFlightLocation, h.lane);
  if (source === null) throw new Error("Expected the physical lane");
  const record = ReviewInFlightRecordSchema.parse(JSON.parse(source));
  const oldLane = nativeReviewInFlightRecordName(owner.uid, record.operationId);
  const archivedBytes = JSON.stringify({ ...record, state: { ...record.state, workItem: owner } });
  await h.publisher.update(terminalFlightLocation, oldLane, () => ({ kind: "write", content: archivedBytes, result: undefined }));
  const store = overStore(h.fixture.store, { read: input => sameOwner(owner, input.reference.owner)
    ? Promise.reject(new Error("owner primary temporarily unavailable")) : h.fixture.store.read(input) });

  expect(await cleanTerminalReview({ ...h.fixture, store, owner: h.owner })).toBeUndefined();
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBeNull();
  expect(await h.publisher.read(terminalFlightLocation, oldLane)).toBe(archivedBytes);
}, timeout);

it("keeps the exact archived lane bytes when an attempt in the lane is still pending", async () => {
  const h = await hostedFixture();
  const previous = ReviewInFlightRecordSchema.parse(JSON.parse(await h.publisher.read(terminalFlightLocation, h.lane) ?? ""));
  if (previous.state.kind !== "lane-progress") throw new Error("Expected the previous lane");
  await h.seedEnding();
  const next = await recordHostedRequestAdmission(h.inFlight, { repositoryId, lineage: h.admission.lineage,
    request: h.request, reviewTarget: h.admission.reviewTarget, requirement: h.admission.requirement,
    actorIdentity: h.admission.actorIdentity, authorizeCapacity: async () => undefined, now: time });
  if (next.state !== "admitted" || next.admission.logicalPass !== 2) throw new Error(JSON.stringify(next));
  const current = ReviewInFlightRecordSchema.parse(JSON.parse(await h.publisher.read(terminalFlightLocation, h.lane) ?? ""));
  if (current.state.kind !== "lane-progress") throw new Error("Expected the next lane");
  const mixed = JSON.stringify(ReviewInFlightRecordSchema.parse({ ...current,
    state: { ...current.state, attempts: [...previous.state.attempts, ...current.state.attempts] } }));
  await h.publisher.update(terminalFlightLocation, h.lane, () => ({ kind: "write", content: mixed, result: undefined }));
  const archived = await h.fixture.store.write({ action: "put", reference: h.primary.reference, content: h.primary.content,
    expected: h.primary.version, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "fixture", lifecycleAction: "archive" } });
  if (archived.status !== "ok") throw new Error(archived.refusal.condition);

  expect(await cleanTerminalReview(h.fixture)).toBeUndefined();
  expect(await h.publisher.read(terminalFlightLocation, h.lane)).toBe(mixed);
  expect(await h.index.read(repositoryId, h.request)).toBeNull();
}, timeout);
