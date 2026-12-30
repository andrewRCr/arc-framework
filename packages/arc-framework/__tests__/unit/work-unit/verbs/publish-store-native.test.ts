/** Native publication commits its readiness claim and lifecycle move together. */
import { verificationTaskList } from "../../../fixtures/verification-task.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { expect, it, onTestFinished } from "vitest";
import { ReviewOwnerSelectionError } from "../../../../src/lib/store/kinds/review/errors.js";
import { storedWorkUnitMismatch } from "../../../../src/lib/store/kinds/review/access-shared.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { createReviewCheckout } from "../../../helpers/store/review-checkout.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { candidateFixture } from "../../../helpers/store/tracked-write-fixture.js";
import { boundaryV1Fixture, boundaryV2Fixture } from "../../../fixtures/review-boundary.js";
import { IntegrationBoundaryLocusV2Schema, type IntegrationBoundaryLocusV2 } from "../../../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { createReviewCompositionContext } from "../../../../src/scripts/review-gate/runtime/composition-context.js";
import { readReviewReadinessBinding } from "../../../../src/scripts/review-gate/runtime/readiness-binding.js";
import { prepareNativePublicationClaim } from "../../../../src/lib/store/kinds/review/integration-boundary/publication.js";
import { ReviewOutcomeSchema } from "../../../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../../../fixtures/review-outcome.js";
import { createReviewTarget } from "../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { createReviewOutcomePort } from "../../../../src/lib/store/kinds/review/outcome/access.js";
import { projectCandidateReviewBoundary, projectPublicationBoundary } from "../../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { writeSubmissionBoundary, readSubmissionBoundaryVersioned } from "../../../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createPublicationBoundaryAccess, openPublicationReviewContext } from "../../../../src/handlers/lifecycle-publication-boundary.js";
import { performedEvidenceFixture } from "../../../fixtures/review-evidence.js";
import { approvedFixDecision, terminusDecision } from "../../../fixtures/review-decision.js";
import { createReviewEvidencePort } from "../../../../src/lib/store/kinds/review/evidence/access.js";
import { createReviewDecisionPort } from "../../../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../../../src/lib/store/kinds/review/decision/key.js";
import { recordLaneAttempt } from "../../../../src/scripts/review-gate/lane-progress.js";
import { candidateRecordFixture } from "../../../fixtures/review-candidate.js";
import { CandidateManagedRecordV1Schema, createCandidateSubjectSnapshot, createCandidateVerificationResponseEvidence } from "../../../../src/lib/work-unit/candidate-attestation.js";
import { ArchiveQuarterSchema, canonicalDigest } from "../../../../src/lib/kernel/index.js";
import { readCandidateRecordVersioned, writeCandidateRecord } from "../../../../src/lib/store/kinds/review/candidate/access.js";
import { runPublish } from "../../../../src/lib/work-unit/verbs/publish.js";
import { buildStoreCurrentWuReconcile } from "../../../../src/lib/work-unit/store-current-wu-reconcile.js";
import type { ExecuteTransitionContext } from "../../../../src/lib/work-unit/lifecycle-executor.js";
import { StoreRefusalError } from "../../../../src/lib/store/refusal-error.js";
import { createMemoryRemote } from "../../../helpers/store/sync.js";
import { ReferenceBackend } from "../../../helpers/store/reference-backend.js";

async function fixture(lifecycle: "Active" | "Shipped" = "Active") {
  const h = createReviewHarness(), repositoryId = "123e4567-e89b-42d3-a456-426614174099", candidate = candidateFixture();
  await h.seedProject(repositoryId);
  const shipped = lifecycle === "Shipped";
  const primary = await h.seedMeta("example", shipped ? { candidateId: null, state: "Shipped", currentWorkflow: null }
    : { candidateId: null }, shipped ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" }, {
    branches: [{ repository: repositoryId, ref: "feat/example", linkedAs: "created", excluded: [] }],
  });
  await h.seedCandidate(primary.reference.owner, candidate);
  const checkout = await createReviewCheckout(h, { script: [{ match: ["rev-parse", "HEAD"], responses: [{ stdout: "a".repeat(40) }] }] });
  onTestFinished(checkout.cleanup);
  await checkout.occupy("feat/example", { kind: "work-unit", name: "example" });
  const { family } = createReviewCompositionContext({ ...checkout, workItem: primary.reference.owner });
  const candidateId = candidate.attestation.candidateId, candidateSubjectDigest = candidate.subject.subjectDigest;
  const readReadinessBinding = () => readReviewReadinessBinding({ store: h.store, workItem: primary.reference.owner,
    inFlight: family.ports.inFlight, repositoryId, candidateId, headSha: "a".repeat(40) });
  const binding = await readReadinessBinding();
  if (binding.status !== "complete") throw new Error(binding.condition);
  const boundary = IntegrationBoundaryLocusV2Schema.parse({ ...boundaryV2Fixture("candidate-publish-ready"), candidateId,
    candidateSubjectDigest, reservation: null, readinessBinding: binding.digest });
  if (boundary.locus !== "candidate-publish-ready") throw new Error("expected ready publication");
  await h.seedBoundary(primary.reference.owner, boundary);
  const snapshot = await readSubmissionBoundaryVersioned(checkout.cwd, "example", { store: h.store, owner: primary.reference.owner });
  const forbidden = (): Promise<never> => Promise.reject(new Error("tracked publication write"));
  const ctx: ExecuteTransitionContext = { ...checkout, indexFs: { readdir: forbidden, readFile: forbidden },
    setPhase: forbidden, relocateArtifacts: forbidden, reconcileBranch: forbidden, reconcileWorkUnitWorktree: forbidden,
    writeSoftFields: forbidden, writeBranchField: forbidden, writeDesignField: forbidden, writeCurrentWorkflowField: forbidden };
  const params = { name: "example", candidateId, candidateSubjectDigest, candidateCurrent: true, boundary,
    refreshCandidateAuthorization: async () => ({ candidateId, candidateSubjectDigest, candidateCurrent: true,
      candidateVersion: (await readCandidateRecordVersioned(checkout.cwd, "example", { store: h.store, owner: primary.reference.owner })).version }),
    readReadinessBinding, readStandardLaneOwnerVersion: forbidden, claimPublicationBoundary: forbidden,
    preparePublicationClaim: (claim: IntegrationBoundaryLocusV2) => prepareNativePublicationClaim({ store: h.store,
      cwd: checkout.cwd, owner: primary.reference.owner, boundary: claim, expectedVersion: snapshot.version, readReadinessBinding }) };
  return { ...h, ...checkout, primary, params, ctx: { ...ctx, currentWuReconcile: buildStoreCurrentWuReconcile("/project", h.store) } };
}

it("publishes without a metadata Candidate bullet and commits the native claim in the lifecycle batch", async () => {
  const h = await fixture(), before = lifecycleSuccess(await h.store.version());
  expect(h.primary.fields).toMatchObject({ candidateId: null, state: "Active" });
  const result = await runPublish(h.ctx, h.params);
  expect(result).toMatchObject({ status: "published", boundary: { schemaVersion: 2, locus: "publication-pending",
    readinessBinding: h.params.boundary.readinessBinding } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields)
    .toMatchObject({ state: "Integrating", candidateId: null });
  expect((await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner })).boundary)
    .toMatchObject({ schemaVersion: 2, locus: "publication-pending", readinessBinding: h.params.boundary.readinessBinding });
  const changes = lifecycleSuccess(await h.store.changes({ from: before, to: lifecycleSuccess(await h.store.version()) }));
  expect(changes.map(change => change.reference.kind).sort()).toEqual(["review/integration-boundary", "work-item/meta"]);
  const batchIds = changes.map(change => "batchId" in change.provenance ? change.provenance.batchId : undefined);
  expect(batchIds).toEqual([expect.any(String), expect.any(String)]);
  expect(new Set(batchIds).size).toBe(1);
});

it("refuses an incomplete claim-time listing without publishing and prepares successfully after repair", async () => {
  const h = await fixture(), before = await h.store.version();
  const claim = projectPublicationBoundary({ workUnit: "example", branch: "feat/example", candidateId: h.params.candidateId,
    candidateSubjectDigest: h.params.candidateSubjectDigest, reservation: h.params.boundary.reservation,
    terminus: h.params.boundary.terminus, readinessBinding: h.params.boundary.readinessBinding, changeRequest: null }, 2);
  h.store.state.unreadable.add("review");
  await expect(h.params.preparePublicationClaim(claim)).rejects.toMatchObject({
    refusal: { code: "record-malformed", class: "recoverable", rule: "review.listing-unreadable" } });
  expect(await h.store.version()).toEqual(before);
  h.store.state.unreadable.clear();
  expect(await h.params.preparePublicationClaim(claim)).toMatchObject({ action: "put", reference: { kind: "review/integration-boundary" } });
  expect(await h.store.version()).toEqual(before);
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

it("reports an unreadable readiness listing through publish as the store's refusal, and publishes once readable", async () => {
  const h = await fixture(), before = await h.store.version();
  h.store.state.unreadable.add("review");
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "rejected",
    refusal: { code: "record-malformed", class: "recoverable", rule: "review.listing-unreadable" } });
  expect(await h.store.version()).toEqual(before);
  h.store.state.unreadable.clear();
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

it("sends a version-one readiness boundary back to pre-publication review, and publishes from version two", async () => {
  const h = await fixture(), before = await h.store.version();
  const legacy = { ...boundaryV1Fixture("candidate-publish-ready"), candidateId: h.params.candidateId,
    candidateSubjectDigest: h.params.candidateSubjectDigest };
  expect(await runPublish(h.ctx, { ...h.params, boundary: legacy })).toMatchObject({ status: "rejected",
    reason: expect.stringMatching(/version-two readiness boundary/u),
    remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  expect(await h.store.version()).toEqual(before);
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

function claimFor(h: Awaited<ReturnType<typeof fixture>>) {
  return projectPublicationBoundary({ workUnit: "example", branch: "feat/example", candidateId: h.params.candidateId,
    candidateSubjectDigest: h.params.candidateSubjectDigest, reservation: h.params.boundary.reservation,
    terminus: h.params.boundary.terminus, readinessBinding: h.params.boundary.readinessBinding, changeRequest: null }, 2);
}
async function refreshedParameters(h: Awaited<ReturnType<typeof fixture>>, ready: IntegrationBoundaryLocusV2) {
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  return { ...h.params, boundary: ready, preparePublicationClaim: (claim: IntegrationBoundaryLocusV2) => prepareNativePublicationClaim({
    store: h.store, cwd: h.cwd, owner: h.primary.reference.owner, boundary: claim,
    expectedVersion: snapshot.version, readReadinessBinding: h.params.readReadinessBinding }) };
}
it("refuses a moved boundary at claim preparation and publishes against renewed readiness", async () => {
  const h = await fixture();
  let snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  await writeSubmissionBoundary(h.cwd, projectCandidateReviewBoundary({ workUnit: "example", candidateId: h.params.candidateId,
    candidateSubjectDigest: h.params.candidateSubjectDigest }, 2), snapshot.version, { store: h.store, owner: h.primary.reference.owner });
  const before = await h.store.version();
  await expect(h.params.preparePublicationClaim(claimFor(h))).rejects.toThrow(/changed|moved/iu);
  expect(await h.store.version()).toEqual(before);
  snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  await writeSubmissionBoundary(h.cwd, h.params.boundary, snapshot.version, { store: h.store, owner: h.primary.reference.owner });
  expect(await runPublish(h.ctx, await refreshedParameters(h, h.params.boundary))).toMatchObject({ status: "published" });
});
it("refuses new standard outcomes at claim time and publishes after readiness is recorded again", async () => {
  const h = await fixture();
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: await h.projectId(), baseRef: "main", diffBaseSha: "b".repeat(40), diffBaseTree: "c".repeat(40),
    headSha: "a".repeat(40), headTree: "d".repeat(40) });
  await createReviewOutcomePort(h.store, h.primary.reference.owner).create(ReviewOutcomeSchema.parse(localOutcome({ target,
    lineage: { kind: "candidate", candidateId: h.params.candidateId } })));
  const before = await h.store.version();
  await expect(h.params.preparePublicationClaim(claimFor(h))).rejects.toThrow(/review|readiness/iu);
  expect(await h.store.version()).toEqual(before);
  const binding = await h.params.readReadinessBinding();
  if (binding.status !== "complete") throw new Error(binding.condition);
  const ready = IntegrationBoundaryLocusV2Schema.parse({ ...h.params.boundary, readinessBinding: binding.digest });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  await writeSubmissionBoundary(h.cwd, ready, snapshot.version, { store: h.store, owner: h.primary.reference.owner });
  expect(await runPublish(h.ctx, await refreshedParameters(h, ready))).toMatchObject({ status: "published" });
});

it("refuses a claim-time progress change through publish naming pre-publication review, and publishes once readiness is recorded again", async () => {
  const h = await fixture();
  const recorded = await h.params.readReadinessBinding();
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: await h.projectId(), baseRef: "main", diffBaseSha: "b".repeat(40), diffBaseTree: "c".repeat(40),
    headSha: "a".repeat(40), headTree: "d".repeat(40) });
  await createReviewOutcomePort(h.store, h.primary.reference.owner).create(ReviewOutcomeSchema.parse(localOutcome({ target,
    lineage: { kind: "candidate", candidateId: h.params.candidateId } })));
  const before = await h.store.version();
  expect(await runPublish(h.ctx, { ...h.params, readReadinessBinding: () => Promise.resolve(recorded) })).toMatchObject({
    status: "rejected", reason: "Standard review progress changed after publication readiness.",
    remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  expect(await h.store.version()).toEqual(before);
  const binding = await h.params.readReadinessBinding();
  if (binding.status !== "complete") throw new Error(binding.condition);
  const ready = IntegrationBoundaryLocusV2Schema.parse({ ...h.params.boundary, readinessBinding: binding.digest });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  await writeSubmissionBoundary(h.cwd, ready, snapshot.version, { store: h.store, owner: h.primary.reference.owner });
  expect(await runPublish(h.ctx, await refreshedParameters(h, ready))).toMatchObject({ status: "published" });
});
it("reports a store refusal from claim preparation with its own remedy, and publishes once the claim prepares", async () => {
  const h = await fixture();
  const refusal = { code: "lock-held" as const, class: "recoverable" as const, lock: "review",
    condition: "The review lock is held.", remedy: { text: "Wait for the holder to finish, then retry.", argv: ["arc", "store", "pull"] } };
  expect(await runPublish(h.ctx, { ...h.params, preparePublicationClaim: () => Promise.reject(new StoreRefusalError(refusal, true)) }))
    .toMatchObject({ status: "rejected", reason: refusal.condition, refusal, remedy: { argv: ["arc", "store", "pull"] } });
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

it("reports a work-item selection refusal from claim preparation with its own remedy, and publishes once it prepares", async () => {
  const h = await fixture();
  const refusal = storedWorkUnitMismatch(h.store, "submission boundary", "example", "other", "Submission boundary design unit does not match its path");
  if (!(refusal instanceof ReviewOwnerSelectionError)) throw new Error("Expected the native owner refusal");
  expect(await runPublish(h.ctx, { ...h.params, preparePublicationClaim: () => Promise.reject(refusal) })).toMatchObject({
    status: "rejected", reason: "The bound work item's submission boundary belongs to design unit `other`, not `example`.",
    remedy: { text: expect.stringContaining("Name design unit `other`, or run the command from `example`'s checkout."),
      argv: ["arc", "publish", "example"] } });
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

async function defaultAccess(h: Awaited<ReturnType<typeof fixture>>, readReadinessBinding?: typeof h.params.readReadinessBinding) {
  const invocation = { store: h.store, projectId: h.projectId, workItem: h.primary.reference.owner };
  const review = await openPublicationReviewContext({ ...h, exec: h.exec, invocation, candidateId: h.params.candidateId });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  if (snapshot.boundary === null) throw new Error("Missing publication boundary");
  const checked = await h.params.refreshCandidateAuthorization();
  return { review, access: createPublicationBoundaryAccess({ ...h, exec: h.exec, invocation,
    snapshot: { ...snapshot, boundary: snapshot.boundary }, ...review, candidateVersion: checked.candidateVersion,
    ...(readReadinessBinding === undefined ? {} : { readReadinessBinding }) }) };
}
it("publishes through the lifecycle's default native progress and claim ports", async () => {
  const h = await fixture(), { review, access } = await defaultAccess(h);
  const { preparePublicationClaim: _claim, readReadinessBinding: _binding, ...params } = h.params;
  void _claim; void _binding;
  expect(await runPublish(h.ctx, { ...params, ...review, ...access.ports })).toMatchObject({ status: "published",
    boundary: { schemaVersion: 2, readinessBinding: h.params.boundary.readinessBinding } });
});
it("persists renewed Integrating publication through the native continuation without staging", async () => {
  const h = await fixture(), { access } = await defaultAccess(h), claim = claimFor(h);
  await access.persistUnchanged(claim);
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  expect(snapshot.boundary).toEqual(claim);
  const before = await h.store.version();
  const refreshed = await defaultAccess(h);
  await refreshed.access.persistUnchanged(claim);
  expect(await h.store.version()).toEqual(before);
});

async function recordReady(h: Awaited<ReturnType<typeof fixture>>) {
  const binding = await h.params.readReadinessBinding();
  if (binding.status !== "complete") throw new Error(binding.condition);
  const ready = IntegrationBoundaryLocusV2Schema.parse({ ...h.params.boundary, readinessBinding: binding.digest });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  await writeSubmissionBoundary(h.cwd, ready, snapshot.version, { store: h.store, owner: h.primary.reference.owner });
  return refreshedParameters(h, ready);
}
it.each(["outcome-add", "evidence-advance", "approved-fix", "withdrawal"] as const)(
  "refuses %s synchronized after claim preparation without partial publication, then accepts renewed readiness", async kind => {
    const h = await fixture(), owner = h.primary.reference.owner;
    const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
      repositoryId: await h.projectId(), baseRef: "main", diffBaseSha: "b".repeat(40), diffBaseTree: "c".repeat(40),
      headSha: "a".repeat(40), headTree: "d".repeat(40) });
    const outcome = ReviewOutcomeSchema.parse(localOutcome({ target, lineage: { kind: "candidate", candidateId: h.params.candidateId },
      outcome: "findings", findings: [{ findingId: "finding-1", severity: "major", locus: "src/main.ts:1",
        evidenceUrlOrId: "finding:1", sourceOrdinal: 1 }] }));
    if (kind !== "outcome-add") await createReviewOutcomePort(h.store, owner).create(outcome);
    const performed = performedEvidenceFixture("candidate", outcome).value;
    const { performance: ignored, ...unperformed } = performed;
    void ignored;
    if (kind === "evidence-advance") await createReviewEvidencePort(h.store, owner).create(unperformed);
    const grant = approvedFixDecision(outcome);
    if (kind === "withdrawal") await createReviewDecisionPort(h.store, owner).create(grant);
    const params = await recordReady(h);
    const remote = createMemoryRemote();
    h.store.context.publication.remote = remote;
    lifecycleSuccess(await h.store.push());
    const writer = new ReferenceBackend({ state: remote.state, registry: h.store.context.registry });
    if (kind === "outcome-add") await createReviewOutcomePort(writer, owner).create(outcome);
    else if (kind === "evidence-advance") {
      const evidence = createReviewEvidencePort(writer, owner), prior = await evidence.read(performed.dispositionSet.dispositionSetId);
      if (prior === null) throw new Error("Expected remote approval");
      await evidence.advance(performed, prior.version);
    } else await createReviewDecisionPort(writer, owner).create(kind === "approved-fix" ? grant
      : { ...grant, choice: { kind: "withdrawal", decisionKey: reviewDecisionKey(grant) } });
    let synchronized: Awaited<ReturnType<typeof h.store.version>> | undefined;
    const raced = { ...params, preparePublicationClaim: async (claim: IntegrationBoundaryLocusV2) => {
      const prepared = await params.preparePublicationClaim(claim);
      lifecycleSuccess(await h.store.pull());
      synchronized = await h.store.version();
      return prepared;
    } };
    expect(await runPublish(h.ctx, raced)).toMatchObject({ status: "rejected",
      remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
    expect(await h.store.version()).toEqual(synchronized);
    expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Active" });
    expect((await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner })).boundary)
      .toMatchObject({ locus: "candidate-publish-ready" });
    expect(await runPublish(h.ctx, await recordReady(h))).toMatchObject({ status: "published" });
  },
);
it("refuses a Candidate replacement after final inspection without partial publication and accepts renewed authorization", async () => {
  const h = await fixture(), owner = h.primary.reference.owner;
  let afterReplacement: Awaited<ReturnType<typeof h.store.version>> | undefined;
  const params = { ...h.params, preparePublicationClaim: async (claim: IntegrationBoundaryLocusV2) => {
    const prepared = await h.params.preparePublicationClaim(claim);
    const current = await readCandidateRecordVersioned(h.cwd, "example", { store: h.store, owner });
    if (current.record === null) throw new Error("Expected current Candidate");
    const selection = { ...candidateRecordFixture().reviewSelection, candidateId: h.params.candidateId };
    const changed = CandidateManagedRecordV1Schema.parse({ ...current.record, transitions: [...current.record.transitions, selection] });
    await writeCandidateRecord(h.cwd, "example", changed, current.version, { store: h.store, owner });
    afterReplacement = await h.store.version();
    return prepared;
  } };
  expect(await runPublish(h.ctx, params)).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
  expect(await h.store.version()).toEqual(afterReplacement);
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Active" });
  expect((await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner })).boundary)
    .toMatchObject({ locus: "candidate-publish-ready" });
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});
it.each(["evidence-advance", "approved-fix", "withdrawal", "in-flight"])("refuses publication after %s changes and admits renewed readiness", async kind => {
  const h = await fixture(), owner = h.primary.reference.owner;
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: await h.projectId(), baseRef: "main", diffBaseSha: "b".repeat(40), diffBaseTree: "c".repeat(40),
    headSha: "a".repeat(40), headTree: "d".repeat(40) });
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target, lineage: { kind: "candidate", candidateId: h.params.candidateId },
    outcome: "findings", findings: [{ findingId: "finding-1", severity: "major", locus: "src/main.ts:1",
      evidenceUrlOrId: "finding:1", sourceOrdinal: 1 }] }));
  await createReviewOutcomePort(h.store, owner).create(outcome);
  const evidence = createReviewEvidencePort(h.store, owner), decisions = createReviewDecisionPort(h.store, owner);
  const performed = performedEvidenceFixture("candidate", outcome).value;
  const { performance, ...unperformed } = performed;
  void performance;
  const approved = kind === "evidence-advance" ? await evidence.create(unperformed) : null;
  const grant = approvedFixDecision(outcome);
  if (kind === "withdrawal") await decisions.create(grant);
  const params = await recordReady(h);
  const pending = ReviewOutcomeSchema.parse(localOutcome({ target, lineage: outcome.lineage, logicalPass: 2, outcome: "terminal-failure" }));
  if (approved !== null) await evidence.advance(performed, approved.version);
  else if (kind === "approved-fix") await decisions.create(grant);
  else if (kind === "withdrawal") await decisions.create({ ...grant, choice: { kind: "withdrawal", decisionKey: reviewDecisionKey(grant) } });
  else {
    const { family } = createReviewCompositionContext({ ...h, workItem: owner });
    if (pending.local === undefined) throw new Error("Expected local admission");
    const { operationId, requestId, vehicle, target: reviewTarget, requestedCoverage, effectiveCoverage, scopeMode } = pending.local;
    await recordLaneAttempt(family.ports.inFlight, { lane: "standard", repositoryId: target.repositoryId,
      headSha: target.headSha, changeRequestId: null, lineage: outcome.lineage, attemptId: pending.attemptId,
      sourceId: outcome.source.sourceId, outcome: "pending", consumedPass: false, logicalPass: 2,
      local: { operationId, requestId, vehicle, target: reviewTarget, requestedCoverage, effectiveCoverage, scopeMode },
      now: "2026-10-20T13:00:00Z" });
  }
  const before = await h.store.version();
  expect(await runPublish(h.ctx, params)).toMatchObject({ status: "rejected", reason: expect.stringMatching(/review progress changed/iu),
    remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  expect(await h.store.version()).toEqual(before);
  if (kind === "in-flight") await createReviewOutcomePort(h.store, owner).create(pending);
  expect(await runPublish(h.ctx, await recordReady(h))).toMatchObject({ status: "published" });
});
it("resumes the Integrating publication left by an interruption after the atomic batch", async () => {
  const h = await fixture();
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
  const stored = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  if (stored.boundary?.schemaVersion !== 2) throw new Error("Expected the durable publication claim");
  const before = await h.store.version();
  const params = await refreshedParameters(h, stored.boundary);
  expect(await runPublish(h.ctx, params)).toEqual({ status: "unchanged", boundary: stored.boundary });
  expect(await h.store.version()).toEqual(before);
});

async function interruptedPublication() {
  const h = await fixture();
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
  const stored = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  if (stored.boundary?.schemaVersion !== 2) throw new Error("Expected the durable publication claim");
  return { h, boundary: stored.boundary, params: await refreshedParameters(h, stored.boundary) };
}

it.each([["readiness", "persistUnchanged"], ["readiness", "claimPublicationBoundary"],
  ["prepared", "persistUnchanged"], ["prepared", "claimPublicationBoundary"]] as const)(
  "refuses a Candidate change during %s through %s, then retries", async (phase, writer) => {
    const { h } = await interruptedPublication(), params = await recordReady(h), owner = h.primary.reference.owner;
    const checked = await readCandidateRecordVersioned(h.cwd, "example", { store: h.store, owner });
    if (checked.record === null) throw new Error("Expected Candidate");
    const subject = createCandidateSubjectSnapshot([{ ...checked.record.subject.entries[0]!, digest: canonicalDigest({ changed: true }) }]);
    const response = createCandidateVerificationResponseEvidence({ candidateId: h.params.candidateId,
      oldTarget: { revision: checked.record.attestation.baseRevision, subject: checked.record.subject },
      newTarget: { revision: "b".repeat(40), subject }, authorityRef: canonicalDigest({ authorization: "renewal" }),
      verifiedBy: "andrew", verifiedAt: "2026-10-20T13:00:00Z", applicability: "full",
      verificationEvidenceRefs: ["verification://renewal"], implementationChanged: true });
    const advanced = CandidateManagedRecordV1Schema.parse({ ...checked.record, transitions: [response] });
    let moved = false, afterMove: Awaited<ReturnType<typeof h.store.version>> | undefined;
    const move = async () => {
      if (moved) return;
      moved = true;
      await writeCandidateRecord(h.cwd, "example", advanced, checked.version, { store: h.store, owner });
      afterMove = await h.store.version();
    };
    const readReadinessBinding = async () => {
      if (phase === "readiness") await move();
      return h.params.readReadinessBinding();
    };
    const { access } = await defaultAccess(h, readReadinessBinding);
    const resumed = await runPublish(h.ctx, { ...params, candidateVersion: checked.version, readReadinessBinding });
    if (resumed.status !== "unchanged") throw new Error(JSON.stringify(resumed));
    const write = h.store.write.bind(h.store), batch = h.store.batch.bind(h.store);
    if (phase === "prepared") {
      h.store.write = async input => {
        if (input.reference.kind === "review/integration-boundary") await move();
        return write(input);
      };
      h.store.batch = async input => { await move(); return batch(input); };
    }
    const persist = () => writer === "persistUnchanged" ? access.persistUnchanged(resumed.boundary)
      : access.ports.claimPublicationBoundary(resumed.boundary);
    await expect(persist()).rejects.toMatchObject({ refusal: { code: "version-conflict" } });
    expect(await h.store.version()).toEqual(afterMove);
    expect((await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner })).boundary)
      .toEqual(params.boundary);
    h.store.write = write; h.store.batch = batch;
    const ready = IntegrationBoundaryLocusV2Schema.parse({ ...params.boundary, candidateSubjectDigest: subject.subjectDigest });
    const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner });
    await writeSubmissionBoundary(h.cwd, ready, snapshot.version, { store: h.store, owner });
    const fresh = await readCandidateRecordVersioned(h.cwd, "example", { store: h.store, owner });
    const retry = await runPublish(h.ctx, { ...params, boundary: ready, candidateVersion: fresh.version,
      candidateSubjectDigest: subject.subjectDigest });
    if (retry.status !== "unchanged") throw new Error(JSON.stringify(retry));
    const renewed = await defaultAccess(h);
    await renewed.access.persistUnchanged(retry.boundary);
    expect((await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner })).boundary)
      .toMatchObject({ locus: "publication-pending", candidateSubjectDigest: subject.subjectDigest });
});
it("resumes a Shipped unit's publication from its readiness boundary without moving its lifecycle", async () => {
  const h = await fixture("Shipped");
  const foreign = IntegrationBoundaryLocusV2Schema.parse({ ...h.params.boundary, candidateId: `sha256:${"c".repeat(64)}` });
  expect(await runPublish(h.ctx, { ...h.params, boundary: foreign })).toMatchObject({ status: "rejected",
    reason: "Publication boundary belongs to a different Candidate." });
  const legacy = { ...boundaryV1Fixture("candidate-publish-ready"), candidateId: h.params.candidateId,
    candidateSubjectDigest: h.params.candidateSubjectDigest };
  expect(await runPublish(h.ctx, { ...h.params, boundary: legacy })).toMatchObject({ status: "rejected",
    reason: expect.stringMatching(/version-two readiness boundary/u),
    remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "unchanged", boundary: { locus: "publication-pending",
    candidateId: h.params.candidateId, candidateSubjectDigest: h.params.candidateSubjectDigest } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Shipped" });
});
it("reports an unreadable readiness listing resuming an Integrating publication as the store's refusal, and resumes once readable",
  async () => {
    const { h, boundary, params } = await interruptedPublication(), before = await h.store.version();
    h.store.state.unreadable.add("review");
    expect(await runPublish(h.ctx, params)).toMatchObject({ status: "rejected",
      refusal: { code: "record-malformed", class: "recoverable", rule: "review.listing-unreadable" },
      remedy: { argv: ["arc", "publish", "example"] } });
    expect(await h.store.version()).toEqual(before);
    h.store.state.unreadable.clear();
    expect(await runPublish(h.ctx, params)).toEqual({ status: "unchanged", boundary });
  });
it("sends a version-one boundary resuming an Integrating publication back to pre-publication review, and resumes from version two",
  async () => {
    const { h, boundary, params } = await interruptedPublication();
    const legacy = { ...boundaryV1Fixture("publication-pending"), candidateId: h.params.candidateId,
      candidateSubjectDigest: h.params.candidateSubjectDigest };
    expect(await runPublish(h.ctx, { ...params, boundary: legacy })).toMatchObject({ status: "rejected",
      reason: expect.stringMatching(/version-two readiness boundary/u),
      remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
    expect(await runPublish(h.ctx, params)).toEqual({ status: "unchanged", boundary });
  });

it.each(["terminus", "selection", "lane-skip"] as const)("publishes after a %s is recorded outside standard progress", async kind => {
  const h = await fixture(), owner = h.primary.reference.owner;
  if (kind === "selection") {
    const current = await readCandidateRecordVersioned(h.cwd, "example", { store: h.store, owner });
    if (current.record === null) throw new Error("Expected the selected Candidate");
    const selection = { ...candidateRecordFixture().reviewSelection, candidateId: h.params.candidateId };
    const record = CandidateManagedRecordV1Schema.parse({ ...current.record, transitions: [...current.record.transitions, selection] });
    await writeCandidateRecord(h.cwd, "example", record, current.version, { store: h.store, owner });
  } else {
    const decision = { ...terminusDecision(), subject: { lineage: { kind: "candidate" as const, candidateId: h.params.candidateId },
      headSha: null, subjectDigest: h.params.candidateSubjectDigest } };
    await createReviewDecisionPort(h.store, owner).create(kind === "terminus" ? decision
      : { ...decision, lane: "frontline", basis: null, choice: { kind: "lane-skip" } });
  }
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

it("refuses a Candidate write during asynchronous authorization projection and publishes with a fresh checked version", async () => {
  const h = await fixture();
  const current = await readCandidateRecordVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner });
  if (current.record === null || current.version === null) throw new Error("Expected Candidate");
  const record = current.record;
  const result = await runPublish(h.ctx, { ...h.params, refreshCandidateAuthorization: async () => {
    const checked = await h.params.refreshCandidateAuthorization();
    const selection = { ...candidateRecordFixture().reviewSelection, candidateId: h.params.candidateId };
    const changed = CandidateManagedRecordV1Schema.parse({ ...record, transitions: [...record.transitions, selection] });
    await writeCandidateRecord(h.cwd, "example", changed, current.version, { store: h.store, owner: h.primary.reference.owner });
    return checked;
  } });
  expect(result).toMatchObject({ status: "rejected", reason: expect.stringMatching(/Candidate.*(changed|version)/iu) });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Active" });
  expect((await readSubmissionBoundaryVersioned(h.cwd, "example", { store: h.store, owner: h.primary.reference.owner })).boundary)
    .toMatchObject({ locus: "candidate-publish-ready" });
  expect(await runPublish(h.ctx, h.params)).toMatchObject({ status: "published" });
});

it.each(["passed", "reused"] as const)("reports the merge gate's %s result when publishing", async outcome => {
  const h = await fixture();
  const tree = "d".repeat(40);
  const params = { ...h.params, mergeGate: {
    run: async () => ({ kind: "result" as const, exitCode: 0 as const, result: {
      tree, status: "completed" as const, checks: [{ id: "verify", kind: "enforcement" as const, outcome }],
    } }),
    readHeadTree: async () => tree,
    approvedHead: "a".repeat(40),
  } };
  expect(await runPublish(h.ctx, params)).toMatchObject({
    status: "published", mergeGate: { state: "passed", tree, checks: [{ id: "verify", outcome }] },
  });
});


it("refuses a merge-gate pass for a dirty tree and publishes after cleanup", async () => {
  const h = await fixture();
  const tree = "d".repeat(40);
  let checkedTree = "e".repeat(40);
  const params = { ...h.params, mergeGate: {
    run: async () => ({ kind: "result" as const, exitCode: 0 as const, result: {
      tree: checkedTree, status: "completed" as const, checks: [{ id: "verify", kind: "enforcement" as const, outcome: "passed" as const }],
    } }),
    readHeadTree: async () => tree, approvedHead: "a".repeat(40),
  } };
  expect(await runPublish(h.ctx, params)).toMatchObject({
    status: "rejected", reason: expect.stringContaining("approved head's tree"),
    remedy: { text: expect.stringContaining("clean the checkout") },
  });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Active" });
  checkedTree = tree;
  expect(await runPublish(h.ctx, params)).toMatchObject({ status: "published" });
});


it("reports a gate with no checks declared when publishing", async () => {
  const h = await fixture();
  const tree = "d".repeat(40);
  const params = { ...h.params, mergeGate: {
    run: async () => ({ kind: "result" as const, exitCode: 0 as const, result: {
      tree, status: "none declared" as const, checks: [],
    } }),
    readHeadTree: async () => tree, approvedHead: "a".repeat(40),
  } };
  expect(await runPublish(h.ctx, params)).toMatchObject({
    status: "published", mergeGate: { state: "none-declared", tree, checks: [] },
  });
});


it.each([" " as const, "~" as const, null])("refuses publication unless the verification task is complete, marker=%s", async marker => {
  const h = await fixture(), params = { ...h.params, requireClosedVerificationTask: true as const };
  if (marker !== null) await h.seed(recordReferences["work-item/task-list"](h.primary.reference.owner), verificationTaskList(marker));
  expect(await runPublish(h.ctx, params)).toMatchObject({
    status: "rejected", reason: expect.stringMatching(marker === null ? /task-list record.+missing/u : /verification task.+(?:open|deferred)/iu),
  });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Active" });
});

it("publishes with the closed task's selected record version", async () => {
  const h = await fixture(), params = { ...h.params, requireClosedVerificationTask: true as const };
  const tasks = await h.seed(recordReferences["work-item/task-list"](h.primary.reference.owner), verificationTaskList("x"));
  expect(await runPublish(h.ctx, params)).toMatchObject({
    status: "published", verificationTask: { id: "1.1", state: "closed", version: tasks.version },
  });
});

it.each(["candidate-publish-ready", "publication-pending"] as const)(
  "requires current verification before resuming %s publication", async locus => {
    const h = await fixture();
    const first = await runPublish(h.ctx, h.params);
    if (first.status !== "published") throw new Error("expected the interrupted publication to have moved the lifecycle");
    const params = { ...h.params, boundary: locus === "candidate-publish-ready" ? h.params.boundary : first.boundary,
      requireClosedVerificationTask: true as const };
    expect(await runPublish(h.ctx, params)).toMatchObject({
      status: "rejected", reason: expect.stringMatching(/task-list record.+missing/u),
    });
    const tasks = await h.seed(recordReferences["work-item/task-list"](h.primary.reference.owner), verificationTaskList("x"));
    expect(await runPublish(h.ctx, params)).toMatchObject({ status: "unchanged",
      verificationTask: { state: "closed", version: tasks.version } });
  },
);


it("refuses a changed task version during the publication claim and retries against the current close", async () => {
  const h = await fixture(), params = { ...h.params, requireClosedVerificationTask: true as const };
  const task = await h.seed(recordReferences["work-item/task-list"](h.primary.reference.owner), verificationTaskList("x"));
  const moved = await runPublish(h.ctx, { ...params, preparePublicationClaim: async boundary => {
    const claim = await params.preparePublicationClaim(boundary);
    lifecycleSuccess(await h.store.write({ ...recordPut(task, { content: `${task.content}\nVerification notes were updated.\n` }),
      provenance: { verb: "test", lifecycleAction: "edit" } }));
    return claim;
  } });
  expect(moved).toMatchObject({ status: "rejected" });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).fields).toMatchObject({ state: "Active" });
  const current = lifecycleSuccess(await h.store.read({ reference: task.reference }));
  expect(await runPublish(h.ctx, params)).toMatchObject({
    status: "published", verificationTask: { state: "closed", version: current.version },
  });
});
