import { access, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { ArchiveQuarterSchema, SlugSchema, type Slug } from "../../src/lib/kernel/index.js";
import { createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { bindNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { runArcWithStdin } from "./helpers.js";
import { createLocalReviewAdmission } from "../../src/scripts/review-gate/core/local-operation.js";
import { publishLocalReviewPreparation } from "../../src/scripts/review-gate/core/local-prepare.js";
import { nativeReviewInFlightRecordName } from "../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";
import { createLocalReviewSourceDescriptor, ensureLocalReviewSourceMaterialized } from "../../src/scripts/review-gate/hosts/local/review-materialization.js";
import { RepositoryLocalReviewSourceStore } from "../../src/scripts/review-gate/hosts/local/source-store.js";
import { recordPendingReviewRetirement } from "../../src/scripts/review-gate/runtime/review-closure-pending.js";
import { recordLocalPendingAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { projectLocalReviewGuidance } from "../../src/scripts/review-gate/policy/local-review-guidance.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { recordHostedRequestAdmission } from "../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { reviewLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { reviewOutcomeKey } from "../../src/lib/store/kinds/review/outcome/key.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { errandRepository, openErrand, primaryReference, resultJson, type ErrandRepository } from "../helpers/store-errand-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { hostedCheckout, branch as hostedBranch, identity as hostedIdentity, repositoryId as hostedProject } from "../helpers/hosted-admission-e2e.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { olderCandidate } from "../helpers/review-closure-e2e.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { timeLimit } from "../helpers/time-limit.js";

const flight = { root: "review-gate", namespace: "in-flight" } as const;
const sources = { root: "review-gate", namespace: "sources" } as const;
const time = "2026-10-19T12:00:00Z";
const timeout = timeLimit("derived65685ms");

async function prepareLocal(repo: ErrandRepository, owner: OwnerIdentity, slug: Slug, claimId?: string, logicalPass = 1, candidateId?: `sha256:${string}`) {
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact work item");
  const exec = makeGitExec(repo.root);
  const { family, projectId, publisher } = createReviewCompositionContext({ cwd: repo.root, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected the native review store");
  const { inFlight, outcomes } = family.ports;
  const repositoryId = await projectId();
  const tree = await repo.git(["rev-parse", "HEAD^{tree}"]);
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set", repositoryId, baseRef: "main", headSha: repo.base,
    diffBaseSha: repo.base, diffBaseTree: tree, headTree: tree });
  const lineage = candidateId === undefined
    ? { kind: "head-bound", vehicleKind: claimId === undefined ? "singleton" : "errand",
      vehicleIdentity: claimId ?? owner.uid, headSha: repo.base } as const
    : { kind: "candidate", candidateId } as const;
  const vehicle = claimId === undefined ? { kind: "work-unit", identity: slug } as const
    : { kind: "errand", identity: slug, claimId } as const;
  const { requirement, local } = localOutcome({ target, lineage, vehicle, logicalPass });
  const admission = createLocalReviewAdmission({ target, requirement, lineage, logicalPass, retryGeneration: 0,
    authority: { vehicle: local.vehicle, authorIdentity: local.request.authorIdentity, evaluatorIdentity: local.request.evaluatorIdentity,
      attestationRuntimeKind: local.attestationRuntimeKind, runtimeIdentity: local.attestation.runtimeIdentity,
      attestationMechanism: "local-attestation" },
    laneSourceId: "delegated-agent", policyBindingDigest: local.policyBindingDigest,
    requestMechanism: local.request.requestMechanism, coverageAdmission: { requestedCoverage: "complete" } });
  const source = await createLocalReviewSourceDescriptor({ exec, cwd: repo.root, operationId: admission.operationId, target });
  const prepared = await publishLocalReviewPreparation(admission, source, {
    operationStore: inFlight, sourceStore: new RepositoryLocalReviewSourceStore(publisher),
    materialize: value => ensureLocalReviewSourceMaterialized({ exec, source: value }),
    now: () => time, cleanupTtlMs: 60_000, guidance: projectLocalReviewGuidance(),
  });
  const execution = nativeReviewInFlightRecordName(owner.uid, admission.operationId);
  return { inFlight, outcomes, publisher, prepared, admission, execution, source, uid: owner.uid };
}

it("ends the full Errand's unlaunched local look when abandoning it", async () => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("abandon-pending-review");
  const opened = await openErrand(repo, slug, "--intent", "Abandon a pending review");
  const primary = await repo.read(primaryReference(slug));
  const owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined || opened.subject.claimId === null) throw new Error("Expected an exact Errand");
  const { inFlight, outcomes, publisher, prepared, admission, execution, source } =
    await prepareLocal(repo, owner, slug, opened.subject.claimId);
  const lane = await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });
  expect(await publisher.read(flight, execution)).not.toBeNull();

  expect(resultJson(await repo.arc(["errand", "abandon", slug, "--json"]))).toMatchObject({ outcome: "applied" });

  expect.soft(await outcomes.read(admission.operationId)).toMatchObject({ value: { outcome: "stale-target" } });
  expect.soft(await publisher.read(flight, execution) === null).toBe(true);
  expect.soft(await publisher.read(flight, nativeReviewInFlightRecordName(owner.uid, lane.operationId)) === null).toBe(true);
  expect.soft(await publisher.read(sources, prepared.sourceRef) === null).toBe(true);
  await expect.soft(access(prepared.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });
  expect.soft(await repo.git(["for-each-ref", source.reachabilityRef])).toBe("");
}, timeout);


it("clears a materialized preparation that was interrupted before admission", async () => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("abandon-unadmitted-review");
  const opened = await openErrand(repo, slug, "--intent", "Abandon an interrupted preparation");
  const { reference: { owner } } = await repo.read(primaryReference(slug));
  if (opened.subject.claimId === null) throw new Error("Expected an exact Errand claim");
  const { outcomes, publisher, prepared, admission, execution, source } = await prepareLocal(repo, owner, slug, opened.subject.claimId);

  expect(resultJson(await repo.arc(["errand", "abandon", slug, "--json"]))).toMatchObject({ outcome: "applied" });

  expect.soft(await outcomes.read(admission.operationId)).toBeNull();
  expect.soft(await publisher.read(flight, execution) === null).toBe(true);
  expect.soft(await publisher.read(sources, prepared.sourceRef) === null).toBe(true);
  await expect.soft(access(prepared.reviewRoot)).rejects.toMatchObject({ code: "ENOENT" });
  expect.soft(await repo.git(["for-each-ref", source.reachabilityRef])).toBe("");
}, timeout);

it("ends the full Errand's own local look after close retires its identity", async () => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("close-pending-review");
  const opened = await openErrand(repo, slug, "--intent", "Close a pending review");
  const { reference: { owner } } = await repo.read(primaryReference(slug));
  if (opened.subject.claimId === null) throw new Error("Expected an exact Errand claim");
  const { inFlight, outcomes, publisher, prepared, admission, execution } = await prepareLocal(repo, owner, slug, opened.subject.claimId);
  await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });

  expect(resultJson(await repo.arc(["errand", "close", slug, "--json"]))).toMatchObject({ outcome: "applied" });

  expect.soft(await outcomes.read(admission.operationId)).toMatchObject({ value: { outcome: "stale-target" } });
  expect.soft(await publisher.read(flight, execution) === null).toBe(true);
}, timeout);

async function seedSingleton(repo: ErrandRepository, slug: Slug, boundary: 2 | 3, completed: boolean, branch = `feat/${slug}`) {
  await repo.git(["branch", branch, repo.base]);
  const placement = completed ? { kind: "completed" as const, quarter: ArchiveQuarterSchema.parse("2026-q4") }
    : { kind: "active" as const };
  const { meta } = await seedWorkUnit(repo.root, slug, { identity: "test-user", branch, placement,
    meta: { state: completed ? "Shipped" : "Active", owner: "test-user", branch, currentWorkflow: null,
      ...(completed ? { completed: "2026-10-19", prUrl: "https://example.test/pull/1" } : {}) } });
  const { owner } = meta.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the singleton UID");
  const old = olderCandidate(owner, "test-user", repo.base);
  const record = boundary === 2 ? { schemaVersion: 2, mode: "integration-boundary", workUnit: slug,
    candidateId: old.candidateId, candidateSubjectDigest: old.candidateSubjectDigest,
    locus: "candidate-review-pending", reservation: null, nextAction: { kind: "continue-pre-publication-review", command: `arc review pre-publication ${slug}`,
      interactionText: "Continue the review." } }
    : { schemaVersion: 3, mode: "integration-boundary", workUnit: slug, ownerUid: owner.uid, headSha: repo.base,
      locus: "review-pending", readinessBinding: null, reservation: null,
      nextAction: { kind: "continue-review", command: `arc review pre-publication ${slug}`, interactionText: "Continue the review." } };
  await repo.put(recordReferences["review/integration-boundary"](owner), JSON.stringify(record));
  return { owner, branch, uid: owner.uid };
}

it.each([2, 3] as const)("tears down a singleton's own pending look and replays exact teardown (boundary version %s)", async boundary => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("teardown-pending-review");
  const { owner, branch, uid } = await seedSingleton(repo, slug, boundary, true);
  const { inFlight, outcomes, publisher, prepared, admission, execution } = await prepareLocal(repo, owner, slug);
  const lane = await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });

  const teardown = await repo.arc(["teardown", uid]);
  expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(0);
  expect(await repo.git(["branch", "--list", branch])).toBe("");
  const next = await prepareLocal(repo, owner, slug, undefined, 2);
  const operation = await next.inFlight.readOperation(lane.operationId);
  await recordLocalPendingAttempt(next.inFlight, { state: next.prepared.state, ownerVersion: operation.version, now: time });
  const replay = await repo.arc(["teardown", uid]);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect.soft(await next.outcomes.read(next.admission.operationId)).toMatchObject({ value: { outcome: "stale-target" } });
  expect.soft(await next.publisher.read(flight, next.execution) === null).toBe(true);

  expect.soft(await outcomes.read(admission.operationId)).toMatchObject({ value: { outcome: "stale-target" } });
  expect.soft(await publisher.read(flight, execution) === null).toBe(true);
}, timeout);

it.each(["close", "abandon"] as const)("sweeps ended archived execution on both partial Errand %s exits", async action => {
  const repo = await errandRepository("partial");
  const slug = SlugSchema.parse("review-archive");
  const { owner, uid } = await seedSingleton(repo, slug, 3, true);
  const { inFlight, outcomes, publisher, prepared, admission, execution } = await prepareLocal(repo, owner, slug);
  const lane = await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });
  const attempt = lane.attempts[0];
  if (attempt === undefined) throw new Error("Expected pending local admission");
  await recordPendingReviewRetirement(outcomes, { state: lane, attempt }, prepared.state);
  const saved = await outcomes.read(admission.operationId);
  const actual = SlugSchema.parse("partial-retire-review");
  await openErrand(repo, actual, "--intent", "Settle a partial Errand");
  const args = ["errand", action, actual, "--json"];
  const laneName = nativeReviewInFlightRecordName(uid, lane.operationId);

  expect(resultJson(await repo.arc(args))).toMatchObject({ outcome: "applied" });
  expect.soft(await publisher.read(flight, execution) === null).toBe(true);
  expect.soft(await publisher.read(flight, laneName) === null).toBe(true);

  const second = await prepareLocal(repo, owner, slug, undefined, 2);
  const secondLane = await recordLocalPendingAttempt(second.inFlight, { state: second.prepared.state,
    ownerVersion: (await second.inFlight.readOperation(lane.operationId)).version, now: time });
  const secondAttempt = secondLane.attempts.find(value => value.attemptId === second.admission.operationId);
  if (secondAttempt === undefined) throw new Error("Expected the second local admission");
  await recordPendingReviewRetirement(second.outcomes, { state: secondLane, attempt: secondAttempt }, second.prepared.state);
  expect(resultJson(await repo.arc(args))).toMatchObject({ outcome: "idempotent" });
  expect.soft(await publisher.read(flight, second.execution) === null).toBe(true);
  expect.soft(await publisher.read(flight, laneName) === null).toBe(true);
  expect(await outcomes.read(admission.operationId)).toEqual(saved);
}, timeout);

it.each([false, true])("ends and clears a hosted reservation on full Errand abandon (launch key=%s)", async launched => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("abandon-hosted-review");
  const opened = await openErrand(repo, slug, "--intent", "Abandon an admitted hosted review");
  const { reference: { owner } } = await repo.read(primaryReference(slug));
  const claimId = opened.subject.claimId;
  if (owner.type !== "work-item" || owner.uid === undefined || claimId === null) throw new Error("Expected an exact Errand");
  const { family, projectId, publisher } = createReviewCompositionContext({ cwd: repo.root, exec: makeGitExec(repo.root), workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected the native review store");
  const repositoryId = await projectId();
  const target = { repository: "owner/repo", pullRequest: 42, headSha: repo.base };
  const lineage = { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: repo.base } as const;
  const { provider, admission: { reviewTarget, requirement, actorIdentity } } = createHostedHandleFixture({ repositoryId, target, lineage });
  const request = { schemaVersion: 1, target, provider, coverage: "complete" } as const;
  const admitted = await recordHostedRequestAdmission(family.ports.inFlight, {
    repositoryId, lineage, request, reviewTarget, requirement, actorIdentity, authorizeCapacity: async () => undefined, now: time,
  });
  if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
  const requestId = launched ? reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admitted.admission.admissionId,
    logicalPass: admitted.admission.logicalPass, retryGeneration: 0 }) : undefined;
  const index = new HostedRequestOwnerIndex(publisher);
  expect(await index.reserve({ repositoryId, request, requestId, workItem: owner, lineage,
    logicalPass: admitted.admission.logicalPass, completedPassesAtAdmission: 0,
    oldAdmissionAbsent: async () => true, oldPassCompleted: async () => false })).toBe("reserved");
  await index.markAdmitted({ repositoryId, request, requestId, lineage, logicalPass: admitted.admission.logicalPass });
  const reserved = await index.read(repositoryId, request, requestId);
  if (reserved === null) throw new Error("Expected a reserved hosted request");

  expect(resultJson(await repo.arc(["errand", "abandon", slug, "--json"]))).toMatchObject({ outcome: "applied" });

  expect.soft(await index.read(repositoryId, request, requestId)).toBeNull();
  expect.soft(await publisher.read(flight, nativeReviewInFlightRecordName(owner.uid, reserved.operationId)) === null).toBe(true);
  const listing = await family.ports.outcomes.list();
  expect(listing).toMatchObject({ status: "complete", records: [{ value: { outcome: "stale-target" } }] });
  if (listing.status === "complete" && listing.records[0] !== undefined) {
    expect(await family.ports.outcomes.read(reviewOutcomeKey(listing.records[0].value))).toEqual(listing.records[0]);
  }
}, timeout);

it("keeps both a live namesake's shared source and an archived owner's separate pending look", async () => {
  const repo = await errandRepository("partial");
  const slug = SlugSchema.parse("reused-review-name");
  const archived = await seedSingleton(repo, slug, 2, true);
  const { candidateId } = olderCandidate(archived.owner, "test-user", repo.base);
  const ended = await prepareLocal(repo, archived.owner, slug, undefined, 1, candidateId);
  const lane = await recordLocalPendingAttempt(ended.inFlight, { state: ended.prepared.state, ownerVersion: 0, now: time });
  const attempt = lane.attempts[0];
  if (attempt === undefined) throw new Error("Expected the pending local admission");
  await recordPendingReviewRetirement(ended.outcomes, { state: lane, attempt }, ended.prepared.state);
  const other = await prepareLocal(repo, archived.owner, slug, undefined, 2);
  await recordLocalPendingAttempt(other.inFlight, { state: other.prepared.state, ownerVersion: 0, now: time });

  const live = await seedSingleton(repo, slug, 2, false, "feat/replacement-review");
  expect(live.uid).not.toBe(archived.uid);
  const shared = await prepareLocal(repo, live.owner, slug, undefined, 1, candidateId);
  expect(shared.admission.operationId).toBe(ended.admission.operationId);
  expect(shared.prepared.sourceRef).toBe(ended.prepared.sourceRef);
  await recordLocalPendingAttempt(shared.inFlight, { state: shared.prepared.state, ownerVersion: 0, now: time });
  const single = await prepareLocal(repo, live.owner, slug, undefined, 3);
  await recordLocalPendingAttempt(single.inFlight, { state: single.prepared.state, ownerVersion: 0, now: time });

  const mine = await prepareLocal(repo, archived.owner, slug, undefined, 4, candidateId);
  const held = await prepareLocal(repo, live.owner, slug, undefined, 4, candidateId);
  expect(held.prepared.sourceRef).toBe(mine.prepared.sourceRef);
  const scope = await held.inFlight.readOperation(lane.operationId);
  await recordLocalPendingAttempt(held.inFlight, { state: held.prepared.state, ownerVersion: scope.version, now: time });

  const orphanDescriptor = await createLocalReviewSourceDescriptor({ exec: makeGitExec(repo.root), cwd: repo.root,
    operationId: "descriptor-before-execution", target: other.prepared.state.target });
  const orphan = await new RepositoryLocalReviewSourceStore(other.publisher).appendSource(orphanDescriptor);

  expect(resultJson(await repo.arc(["errand", "close", "no-partial-occupancy", "--json"]))).toMatchObject({ outcome: "idempotent" });

  expect.soft(await ended.publisher.read(flight, ended.execution) === null).toBe(true);
  expect.soft(await mine.publisher.read(flight, mine.execution) === null).toBe(true);
  expect.soft(await mine.outcomes.read(mine.admission.operationId)).toBeNull();
  expect.soft(await other.publisher.read(sources, orphan.sourceRef) !== null).toBe(true);
  for (const pending of [shared, other, single, held]) {
    expect.soft(await pending.publisher.read(flight, pending.execution) !== null).toBe(true);
    expect.soft(await pending.outcomes.read(pending.admission.operationId)).toBeNull();
    expect.soft(await pending.publisher.read(sources, pending.prepared.sourceRef) !== null).toBe(true);
    await expect.soft(access(pending.prepared.reviewRoot)).resolves.toBeUndefined();
    expect.soft(await repo.git(["for-each-ref", pending.source.reachabilityRef])).not.toBe("");
  }
}, timeout);

it.each([2, 3] as const)("reports pending review state when the store has retired a singleton into lineage history (boundary version %s)", async boundary => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("abandon-singleton-look");
  const { owner, uid, branch } = await seedSingleton(repo, slug, boundary, false);
  const { inFlight, outcomes, publisher, prepared, execution } = await prepareLocal(repo, owner, slug);
  const lane = await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });
  const attempt = lane.attempts[0];
  if (attempt === undefined) throw new Error("Expected the pending local admission");

  const { candidateId } = olderCandidate(owner, "test-user", repo.base);
  const ended = await prepareLocal(repo, owner, slug, undefined, 1, candidateId);
  const endedLane = await recordLocalPendingAttempt(ended.inFlight, { state: ended.prepared.state, ownerVersion: 0, now: time });
  const endedAttempt = endedLane.attempts[0];
  if (endedAttempt === undefined) throw new Error("Expected an admitted review");
  await recordPendingReviewRetirement(ended.outcomes, { state: endedLane, attempt: endedAttempt }, ended.prepared.state);

  const interrupted = await prepareLocal(repo, owner, slug, undefined, 3, candidateId);
  const result = await repo.arc(["abandon", slug, "--yes"]);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(result.stdout + result.stderr).toContain("They block nothing and need no action.");
  expect(await repo.git(["branch", "--list", branch])).toBe("");
  await expect(recordPendingReviewRetirement(outcomes, { state: lane, attempt }, prepared.state))
    .rejects.toThrow(/no live ref|already held|unavailable|not found/iu);
  expect.soft(await publisher.read(flight, execution) !== null).toBe(true);
  expect.soft(await publisher.read(flight, ended.execution) === null).toBe(true);
  expect.soft(await publisher.read(flight, interrupted.execution) === null).toBe(true);

  const replay = await repo.arc(["teardown", uid]);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(replay.stdout + replay.stderr).toContain("They block nothing and need no action.");
  expect(await publisher.read(flight, execution) !== null).toBe(true);
}, timeout);

it.each(["close", "abandon"] as const)("ends review state on exact Errand %s replay after its branch is gone", async action => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("replay-errand-review");
  const opened = await openErrand(repo, slug, "--intent", "Retire this Errand");
  const primary = await repo.read(primaryReference(slug));
  const { owner } = primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined || opened.subject.claimId === null) throw new Error("Expected an exact Errand");
  expect(resultJson(await repo.arc(["errand", action, slug, "--json"]))).toMatchObject({ outcome: "applied" });
  expect(await repo.git(["branch", "--list", opened.identity?.branch ?? "_missing_"])).toBe("");

  const { inFlight, outcomes, publisher, prepared, admission, execution } = await prepareLocal(repo, owner, slug, opened.subject.claimId);
  await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });
  expect(resultJson(await repo.arc(["errand", action, slug, "--json"]))).toMatchObject({ outcome: "idempotent" });
  expect(await outcomes.read(admission.operationId)).toBeNull();
  expect(await publisher.read(flight, execution) !== null).toBe(true);

  expect(resultJson(await repo.arc(["errand", action, owner.uid, "--json"]))).toMatchObject({ outcome: "idempotent" });
  expect.soft(await outcomes.read(admission.operationId)).toMatchObject({ value: { outcome: "stale-target" } });
  expect.soft(await publisher.read(flight, execution) === null).toBe(true);
}, timeout);

it("preserves review state through preview, refused teardown, and unconfirmed abandonment", async () => {
  const repo = await errandRepository();
  const slug = SlugSchema.parse("live-terminal-refusal");
  const { owner, uid } = await seedSingleton(repo, slug, 3, false);
  const { inFlight, outcomes, publisher, prepared, admission } = await prepareLocal(repo, owner, slug);
  await recordLocalPendingAttempt(inFlight, { state: prepared.state, ownerVersion: 0, now: time });
  const before = await publisher.snapshot(flight);

  const preview = await repo.arc(["teardown"]);
  expect(preview.exitCode, preview.stdout + preview.stderr).toBe(0);
  const teardown = await repo.arc(["teardown", uid]);
  expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(1);
  const abandon = await repo.arc(["abandon", slug]);
  expect(abandon.exitCode, abandon.stdout + abandon.stderr).toBe(1);

  expect((await publisher.snapshot(flight)).map(entry => entry.name)).toEqual(before.map(entry => entry.name));
  expect(await outcomes.read(admission.operationId)).toBeNull();
  await expect(access(prepared.reviewRoot)).resolves.toBeUndefined();
}, timeout);

it("treats an ordinary hosted request as fresh after teardown and retains exact launch replay", async () => {
  const fixture = await hostedCheckout(undefined, 5, "singleton");
  const owner = fixture.workItem;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the exact singleton owner");
  const requested = await fixture.request({ launch: await fixture.launchInput() });
  expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
  const launch = (await fixture.launches()).find(item => item.value.codeRead?.kind === "hosted")?.value;
  if (launch?.codeRead?.kind !== "hosted") throw new Error("Expected a hosted launch");
  const index = new HostedRequestOwnerIndex(fixture.publisher);
  const indexed = await index.read(hostedProject, fixture.action, launch.codeRead.requestId);
  if (indexed === null) throw new Error("Expected a hosted reservation");
  expect(await index.reserve({ repositoryId: hostedProject, request: fixture.action, workItem: owner,
    lineage: indexed.lineage, logicalPass: indexed.logicalPass, completedPassesAtAdmission: indexed.completedPassesAtAdmission,
    oldAdmissionAbsent: async () => false, oldPassCompleted: async () => false })).toBe("reserved");
  await index.markAdmitted({ repositoryId: hostedProject, request: fixture.action, lineage: indexed.lineage,
    logicalPass: indexed.logicalPass });
  const lane = (await fixture.inFlight.readOperation(indexed.operationId)).state;
  const attempt = lane?.kind === "lane-progress" ? lane.attempts[0] : undefined;
  if (lane?.kind !== "lane-progress" || attempt === undefined) throw new Error("Expected pending hosted lane");
  await recordPendingReviewRetirement(fixture.outcomes, { state: lane, attempt });
  const cached = await fixture.request();
  expect(cached.stdout + cached.stderr).toContain("ambiguous-delivery");

  const reference = recordReferences["work-item/meta"](owner);
  const primary = await fixture.store.read({ reference });
  if (primary.status !== "ok") throw new Error(primary.refusal.condition);
  const archived = await fixture.store.write({ action: "put", reference, expected: primary.result.version,
    content: makeMetaFixture(owner.name, { state: "Shipped", owner: hostedIdentity, completed: "2026-10-19",
      prUrl: "https://github.com/owner/repo/pull/42" }), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "fixture", lifecycleAction: "archive" }, links: primary.result.links });
  if (archived.status !== "ok") throw new Error(archived.refusal.condition);

  const teardown = await fixture.run(["teardown", owner.uid]);
  expect(teardown.exitCode, teardown.stdout + teardown.stderr).toBe(0);
  expect(await index.read(hostedProject, fixture.action, launch.codeRead.requestId)).toBeNull();
  expect(await index.read(hostedProject, fixture.action)).toBeNull();
  const current = await fixture.git("branch", "--show-current");
  if (current !== hostedBranch) await fixture.git("switch", hostedBranch);

  const replay = await fixture.request({ launchId: launch.id });
  expect(replay.exitCode).toBe(1);
  expect(replay.stdout + replay.stderr).toContain("stale-target");
  const ordinary = await fixture.request();
  expect(ordinary.stdout + ordinary.stderr).not.toContain("ambiguous-delivery");
  expect(ordinary.stdout + ordinary.stderr).not.toContain("The hosted review has already ended as stale-target");
}, timeout);

it("retries a cancelled source release without dropping a namesake owner's shared pin", async () => {
  const repo = await errandRepository("partial");
  const slug = SlugSchema.parse("shared-cancelled-review");
  const archived = await seedSingleton(repo, slug, 2, true);
  const { candidateId } = olderCandidate(archived.owner, "test-user", repo.base);
  const first = await prepareLocal(repo, archived.owner, slug, undefined, 1, candidateId);
  await recordLocalPendingAttempt(first.inFlight, { state: first.prepared.state, ownerVersion: 0, now: time });
  const operationId = first.admission.operationId;
  const cancel = () => runArcWithStdin(["review", "local", "cancel", "-", "--json"], repo.root, JSON.stringify({ schemaVersion: 1, operationId,
    operationRef: bindNativeReviewOperationReference({ operationId, repositoryId: first.admission.target.repositoryId,
      workItem: archived.owner }) }));
  const lock = join(await first.publisher.resolveCommonDir(), ...first.source.reachabilityRef.split("/")) + ".lock";
  await writeFile(lock, "");
  const incomplete = await cancel();
  expect(JSON.parse(incomplete.stdout), incomplete.stdout + incomplete.stderr).toMatchObject({ state: "cancelled",
    nextAction: "finish-cancel", payload: { outcome: "recorded", sourceRelease: "retry-cancel" } });
  await unlink(lock);
  const saved = await first.outcomes.read(operationId);
  const live = await seedSingleton(repo, slug, 2, false, "feat/replacement-cancel");
  const shared = await prepareLocal(repo, live.owner, slug, undefined, 1, candidateId);
  expect(shared.admission.operationId).toBe(operationId);
  await recordLocalPendingAttempt(shared.inFlight, { state: shared.prepared.state, ownerVersion: 0, now: time });
  const resumed = await cancel();
  expect(JSON.parse(resumed.stdout), resumed.stdout + resumed.stderr).toMatchObject({ state: "cancelled",
    nextAction: "rerun-review", payload: { outcome: "already-ended", sourceRelease: "retained" } });
  expect(await first.outcomes.read(operationId)).toEqual(saved);
  expect(await shared.outcomes.read(operationId)).toBeNull();
  await expect(access(shared.prepared.reviewRoot)).resolves.toBeUndefined();
  expect(await repo.git(["for-each-ref", shared.source.reachabilityRef])).not.toBe("");
}, timeLimit("derived332526ms"));
