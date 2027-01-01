/** Default status and delivery admission bind native authority selected by production vehicle lookup. */
import { seedHostedReviewLaunch } from "../helpers/store/review-launch.js";
import { expect, it } from "vitest";
import { createNativeDeliveryReviewRepository } from "../helpers/store/native-delivery-repository.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createProjectIdentityReader } from "../../src/lib/store/project-identity.js";
import { ReviewStatusCommandResultSchema } from "../../src/scripts/review-gate/status.js";
import { parseNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { handleReviewChangeRequestResolve, handleReviewStatus, handleReviewTerminusAccept, handleReviewLocalPrepare,
  handleReviewLocalResume, handleReviewLocalAttest, handleReviewResolve } from "../../src/handlers/review.js";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import type { OwnerIdentity } from "../../src/lib/store/identity.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { SlugSchema, canonicalDigest } from "../../src/lib/kernel/index.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createStandardReviewReservation, projectPublicationBoundary, projectCorrectiveDeliveryStatusBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { projectDeliveryPublicReviewContinuation } from "../../src/lib/delivery/public-review-continuation.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { hostedOutcome, localOutcome } from "../fixtures/review-outcome.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { createFixAuthorization, consumeFixAuthorization } from "../../src/scripts/review-gate/core/fix-authorization.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema, LocalResumeCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { ReviewResolvePrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-resolve-continuations.js";
import { ChangeRequestResolvePrintedResultSchema } from "../../src/scripts/review-gate/change-request-continuations.js";
import { createProductionSchemaRegistry } from "../../src/production-schema-registry.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryStateStore } from "../../src/lib/delivery/local-stores.js";

async function invokeLocal(h: Awaited<ReturnType<typeof fixture>>,
  handler: typeof handleReviewLocalPrepare | typeof handleReviewLocalResume | typeof handleReviewLocalAttest, request: unknown,
  expectedExitCodes: number[] = []) {
  let output = "";
  const exits: number[] = [];
  await handler("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
    write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined,
  { store: h.reference.store, projectId: createProjectIdentityReader(h.reference.store) });
  expect(exits, output).toEqual(expectedExitCodes);
  return JSON.parse(output) as unknown;
}

async function completeMember(h: Awaited<ReturnType<typeof fixture>>, runId: string, member = 0) {
  const status = await h.status(undefined, {}, member);
  if (status.nextAction !== "review-local-prepare") throw new Error(JSON.stringify(status));
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invokeLocal(h, handleReviewLocalPrepare, { schemaVersion: 1,
    evaluatorIdentity: "independent-delivery-reviewer", deliveryAdmission: status.action,
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" } }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const result = await invokeLocal(h, handleReviewLocalAttest,
    { ...localReviewResult(prepared.payload, runId, []), operationRef: prepared.payload.operationRef });
  expect(LocalAttestCommandEnvelopeSchema.parse(result).state).toBe("attested-current");
  return prepared.payload.operationId;
}

async function fixture(errand = false, targetMember = 0, source = "delegated-agent", maxPasses?: number, sources?: readonly [string, ...string[]]) {
  const h = await createNativeDeliveryReviewRepository(errand ? "chore/repair" : "member-1", source, maxPasses, { sources });
  if (errand) {
    const record = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "repair",
      claimId: "1".repeat(32), intent: "Repair one issue", owner: "andrew", origin: "description", originEntry: null,
      branch: "chore/repair", state: "open", savedHead: null, changeRequest: null,
      createdAt: "2026-10-20T18:00:00Z", updatedAt: "2026-10-20T18:00:00Z" });
    if (record.kind !== "errand") throw new Error("Expected Errand");
    await h.reference.seedErrand(record);
  }
  let output = "";
  const exits: number[] = [];
  await handleReviewChangeRequestResolve({ headRef: h.branches[targetMember]!, headSha: h.heads[targetMember]!, requireRemote: true }, undefined,
    { resolveRoot: () => h.cwd, write: text => { output += text; }, setExitCode: code => exits.push(code) });
  expect(exits, output).toEqual([]);
  const printed: unknown = JSON.parse(output);
  const resolved = ChangeRequestResolvePrintedResultSchema.parse(printed);
  if (resolved.state !== "open") throw new Error(JSON.stringify(resolved));
  expect(resolved).toHaveProperty("continuation");
  expect(createProductionSchemaRegistry().get("review-change-request-resolve-result")?.parse(printed)).toEqual(printed);
  const status = async (workItem?: OwnerIdentity, grants: { ceilingOverride?: string; additionalPass?: string; source?: string } = {}, member = targetMember) => {
    let output = "";
    await handleReviewStatus({ target: JSON.stringify({ ...resolved.targetRef, headRef: h.branches[member], headSha: h.heads[member] }),
      source, coverage: "complete", ...grants }, undefined,
      { resolveRoot: () => h.cwd, write: text => { output += text; }, setExitCode: () => {} },
      { store: h.reference.store, projectId: createProjectIdentityReader(h.reference.store), ...(workItem === undefined ? {} : { workItem }) });
    return ReviewStatusCommandResultSchema.parse(JSON.parse(output));
  };
  const workUnitStatus = async (grants: { ceilingOverride?: string; additionalPass?: string } = {}) => {
    let output = "";
    await handleReviewStatus({ workUnit: "example", source, coverage: "complete", ...grants }, undefined,
      { resolveRoot: () => h.cwd, write: text => { output += text; }, setExitCode: () => {} },
      { store: h.reference.store, projectId: createProjectIdentityReader(h.reference.store) });
    return ReviewStatusCommandResultSchema.parse(JSON.parse(output));
  };
  return { ...h, status, workUnitStatus, policyTarget: { repository: resolved.targetRef.repository,
    pullRequest: resolved.candidate.number, headSha: resolved.targetRef.headSha } };
}

it.each([true, false])("records singleton status judgments before a reserved=%s return and validates relayed authority", async reserved => {
  const h = await fixture(false, 1);
  const previous = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  const boundary = projectPublicationBoundary({ workUnit: "example", branch: "member-2",
    candidateId: h.boundary.candidateId, candidateSubjectDigest: h.boundary.candidateSubjectDigest, reservation: reserved
    ? createStandardReviewReservation({ candidateId: h.boundary.candidateId, sourceId: "delegated-agent",
      repository: h.policyTarget.repository, headSha: h.policyTarget.headSha, obligation: h.obligation }) : null,
    changeRequest: null, readinessBinding: null }, 2);
  await writeSubmissionBoundary(h.cwd, boundary, previous.version, h.access);
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const grant = { target: h.policyTarget, lane: "standard", exhaustedPassCount: 0, nextPass: 1 };
  await h.status(undefined, { ceilingOverride: JSON.stringify(grant) });
  const listing = await decisions.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  expect(listing.records).toHaveLength(1);
  const decision = listing.records[0]!, decisionKey = reviewDecisionKey(decision.value);
  expect(decision.value).toMatchObject({ decidedBy: "andrew", subject: { lineage: {
    kind: "candidate", candidateId: h.boundary.candidateId }, subjectDigest: h.boundary.candidateSubjectDigest },
  choice: { kind: "extra-pass", precondition: { kind: "ceiling", targetBinding: {
    kind: "policy-target", repository: h.policyTarget.repository, pullRequest: 42 } } } });
  const version = lifecycleSuccess(await h.reference.store.version());
  const refused = await h.status(undefined, { ceilingOverride: JSON.stringify({ ...grant, decisionKey: `sha256:${"f".repeat(64)}` }) });
  expect(refused).toMatchObject({ state: "blocked", routedObligation: { detail: expect.stringContaining("decision") } });
  const repaired = await h.status(undefined, { ceilingOverride: JSON.stringify({ ...grant, decisionKey }) });
  expect(repaired.routedObligation?.detail).not.toContain("decision reference");
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(version);
}, 60_000);

it("records a delivery status judgment before pure admission and relays its exact native reference", async () => {
  const h = await fixture();
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const grant = { target: h.policyTarget, lane: "standard", exhaustedPassCount: 0, nextPass: 1 };
  await h.status(undefined, { ceilingOverride: JSON.stringify(grant) });
  const listing = await decisions.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  expect(listing.records).toHaveLength(1);
  const record = listing.records[0]!, key = reviewDecisionKey(record.value);
  expect(record.value).toMatchObject({ decidedBy: "andrew", lane: "standard", subject: {
    lineage: { kind: "delivery-member", planId: h.plan.planId, deliverableId: h.plan.members[0]!.deliverableId },
    headSha: h.policyTarget.headSha }, choice: { kind: "extra-pass", passCount: 0, precondition: {
      kind: "ceiling", targetBinding: { kind: "policy-target", repository: h.policyTarget.repository, pullRequest: 41 } } } });
  const version = lifecycleSuccess(await h.reference.store.version());
  await h.status(undefined, { ceilingOverride: JSON.stringify({ ...grant, decisionKey: key }) });
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(version);
}, 60_000);

it("discharges an authorless retained member decision on status re-entry", async () => {
  const h = await fixture();
  const status = await h.status();
  if (status.nextAction !== "review-local-prepare") throw new Error(JSON.stringify(status));
  const vehicle = status.action.vehicle;
  if (vehicle.kind !== "delivery-member") throw new Error("Expected delivery member");
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const recorded = await decisions.create({ schemaVersion: 1, lane: "standard", subject: { lineage: {
    kind: "delivery-member", planId: vehicle.planId, deliverableId: vehicle.deliverableId, workUnitId: vehicle.workUnitId },
  headSha: vehicle.head, subjectDigest: null }, choice: { kind: "terminus" }, decidedBy: null, decidedAt: null,
  basis: { passCount: 0 } });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  await writeSubmissionBoundary(h.cwd, { ...projectPublicationBoundary({ workUnit: "example", branch: "member-2",
    candidateId: h.boundary.candidateId, candidateSubjectDigest: h.boundary.candidateSubjectDigest,
    reservation: h.boundary.reservation, readinessBinding: null,
    changeRequest: { repository: "owner/repo", pullRequest: 42 } }, 2), deliveryReviewTermini: [
    { vehicle, terminus: reviewDecisionKey(recorded.value) }] }, snapshot.version, h.access);
  const before = await h.reference.store.version();
  expect(await h.workUnitStatus()).toMatchObject({ nextAction: "review-local-prepare", action: { vehicle: {
    deliverableId: h.plan.members[1]!.deliverableId } } });
  expect(await h.reference.store.version()).toEqual(before);
}, 60_000);

it.each(["reference", "raw"] as const)("reopens the queried converged member with one stored additional decision and an executable %s continuation", async relay => {
  const h = await fixture();
  const precedingProducerId = await completeMember(h, "member-one");
  await completeMember(h, "member-two", 1);
  const grant = { target: h.policyTarget, lane: "standard", precedingProducerId, completedPasses: 1, nextPass: 2 };
  const status = await h.status(undefined, { additionalPass: JSON.stringify(grant) });
  expect(status, JSON.stringify(status)).toMatchObject({ nextAction: "review-local-prepare", action: {
    pass: 2, vehicle: { deliverableId: h.plan.members[0]!.deliverableId }, additionalPassAuthorization: {
      ...grant, decisionKey: expect.any(String) } } });
  if (status.nextAction !== "review-local-prepare") throw new Error(JSON.stringify(status));
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const listing = await decisions.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  expect(listing.records).toHaveLength(1);
  if (status.action.additionalPassAuthorization === undefined) throw new Error("Expected an actual additional grant");
  const { decisionKey, ...rawAuthorization } = status.action.additionalPassAuthorization;
  expect(decisionKey).toBe(reviewDecisionKey(listing.records[0]!.value));
  const admission = { ...status.action, additionalPassAuthorization: relay === "raw"
    ? rawAuthorization : status.action.additionalPassAuthorization };
  const request = (deliveryAdmission: typeof admission) => ({ schemaVersion: 1,
    evaluatorIdentity: "independent-delivery-reviewer", deliveryAdmission,
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" } });
  if (relay === "raw") {
    const authorization = admission.additionalPassAuthorization;
    if (authorization === undefined) throw new Error("Expected an actual additional grant");
    expect(admission.scopeSelection).toBeUndefined();
    for (const invalid of [
      { ...admission, additionalPassAuthorization: { ...authorization, decisionKey: canonicalDigest({ missing: true }) } },
      { ...admission, pass: admission.pass + 1 },
      { ...admission, target: { ...admission.target, pullRequest: admission.target.pullRequest + 1 } },
      { ...admission, additionalPassAuthorization: { ...authorization, completedPasses: 2, nextPass: 3 } },
      { ...admission, scopeSelection: { mode: "chunked" as const, target: admission.target } },
      { ...admission, requestedCoverage: "incremental" as const },
    ]) {
      expect(await invokeLocal(h, handleReviewLocalPrepare, request(invalid), [1])).toHaveProperty("error");
    }
  }
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invokeLocal(h, handleReviewLocalPrepare, request(admission)));
  expect(prepared.state).toBe("ready");
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  expect(prepared.payload.target.headSha).toBe(h.policyTarget.headSha);
  const after = await decisions.list();
  if (after.status !== "complete") throw new Error(after.reason);
  expect(after.records).toEqual(listing.records);
}, 60_000);

it("records a native Errand judgment and relays its key through default status without occupancy", async () => {
  const h = await fixture(true);
  const selected = lifecycleSuccess(await h.reference.store.lookup({ kind: "slug", slug: SlugSchema.parse("repair") }));
  const decisions = createReviewDecisionPort(h.reference.store, selected.reference.owner);
  const grant = { target: h.policyTarget, lane: "standard", exhaustedPassCount: 0, nextPass: 1 };
  expect(await h.status(undefined, { ceilingOverride: JSON.stringify(grant) })).toMatchObject({ state: "review-required" });
  const listing = await decisions.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  expect(listing.records).toHaveLength(1);
  const record = listing.records[0]!, key = reviewDecisionKey(record.value);
  expect(record.value).toMatchObject({ decidedBy: "andrew", subject: { lineage: { vehicleKind: "errand",
    vehicleIdentity: "1".repeat(32) }, headSha: h.policyTarget.headSha } });
  const version = lifecycleSuccess(await h.reference.store.version());
  expect(await h.status(undefined, { ceilingOverride: JSON.stringify({ ...grant, decisionKey: key }) }))
    .toMatchObject({ state: "review-required" });
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(version);
}, 60_000);

it.each([false, true])("reuses an Errand ceiling override after a minor fix with a historical failed attempt %s", async launched => {
  const nextPass = launched ? 3 : 2;
  const h = await fixture(true, 0, "codex-pr", 1);
  const branch = h.branches[0]!, claimId = "1".repeat(32);
  await h.git("switch", branch);
  await writeWorktreeMarker(h.cwd, { spawnedByArc: false, spawningIdentity: "andrew",
    createdAt: "2026-10-20T18:00:00Z", provisioning: "ready", createdFor: { kind: "errand", slug: "repair", claimId } });
  const selected = lifecycleSuccess(await h.reference.store.lookup({ kind: "slug", slug: SlugSchema.parse("repair") }));
  const { family } = createReviewCompositionContext({ ...h.native, workItem: selected.reference.owner });
  if (family.mode !== "stored") throw new Error("Expected native review ports");
  const ports = family.ports;
  const oldTarget = await deriveLocalReviewTarget({ cwd: h.cwd, exec: h.realExec, repositoryId: h.projectId, baseRef: "main" });
  const standardReview = projectStandardReviewObligation(resolveReviewRouting({ schemaVersion: 1,
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "atomic",
    ownership: "self", surfaceAuthority: "ordinary", assurance: { workContext: "errand", workClass: "none" },
    activity: { selfReview: true } }).decision);
  const outcome = ReviewOutcomeSchema.parse(hostedOutcome({ repositoryId: h.projectId, provider: "codex-pr",
    target: h.policyTarget, reviewTarget: oldTarget, standardReview, logicalPass: launched ? 2 : 1,
    vehicle: { kind: "errand", key: "repair", claimId, branch, sources: ["codex-pr"], standardReview },
    outcome: "findings", findings: [{ findingId: "minor-one", severity: "minor", sourceOrdinal: 1,
      origin: "review-body", reviewId: "minor-review", fingerprint: "minor-one", settlement: "not-applicable",
      locus: "member-1.ts:1", url: "https://example.invalid/minor-review", body: "Correct the reviewed value." }] }));
  if (launched) {
    await ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({
      target: oldTarget, lineage: outcome.lineage, vehicle: { kind: "errand", identity: "repair", claimId },
      outcome: "terminal-failure",
    })));
  }
  if (outcome.hosted === undefined) throw new Error("Expected the launched hosted request");
  await seedHostedReviewLaunch(h.reference.store, selected.reference.owner, outcome.hosted.admission, outcome.endedAt);
  await ports.outcomes.create(outcome);
  const approval = reviewEvidenceFixture(outcome, "fix");
  const authorization = createFixAuthorization({ oldTarget, dispositionState: { schemaVersion: 2,
    semanticsVersion: "review-gate/v2", state: "approved", dispositionSet: approval.dispositionSet, approval: approval.approval } });
  await writeFile(join(h.cwd, "member-1.ts"), "export const member1 = false;\n");
  await h.git("commit", "-am", "Apply the minor correction");
  await h.git("push", "origin", branch);
  const newTarget = await deriveLocalReviewTarget({ cwd: h.cwd, exec: h.realExec, repositoryId: h.projectId, baseRef: "main" });
  h.heads[0] = newTarget.headSha;
  const target = { ...h.policyTarget, headSha: newTarget.headSha };
  await ports.evidence.create({ ...approval, binding: { kind: "errand", errand: { key: SlugSchema.parse("repair"), claimId, branch } },
    performance: { schemaVersion: 1, producerId: outcome.attemptId, dispositionSetId: approval.dispositionSet.dispositionSetId,
      originatingHeadSha: oldTarget.headSha, producedHeadSha: newTarget.headSha, performedAt: "2026-10-20T18:02:00Z",
      fixResponse: { oldTarget, newTarget, applicability: "full", hostedTarget: h.policyTarget,
        fixConsumption: consumeFixAuthorization({ authorization, oldTarget, newTarget, appliedBy: "andrew",
          consumedAt: "2026-10-20T18:01:00Z", verificationRefs: ["test://minor-fix"], priorConsumptions: [] }) } } });
  const resolve = async (ceilingOverride?: unknown) => {
    let output = "";
    const exits: number[] = [];
    await handleReviewResolve("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify({ schemaVersion: 1,
      target, lane: "standard", standardReview, completedPasses: 1, attempts: [],
      scopeSelection: { mode: "whole-target", target }, invocation: { mode: "force", sourceId: "codex-pr" },
      ...(ceilingOverride === undefined ? {} : { ceilingOverride }) }),
    write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined,
    { store: h.reference.store, projectId: createProjectIdentityReader(h.reference.store) });
    expect(exits, output).toEqual([]);
    return ReviewResolvePrintedEnvelopeSchema.parse(JSON.parse(output));
  };
  const refused = await resolve();
  expect(refused).toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override",
    payload: { consequence: { exhaustedPassCount: 1, nextPass } } });
  expect(await h.status()).toMatchObject({ state: "approval-required" });
  expect(await ports.decisions.list()).toMatchObject({ status: "complete", records: [] });
  if (refused.state !== "approval-required") throw new Error(JSON.stringify(refused));
  const recorded = await resolve(refused.payload.consequence);
  expect(recorded).toMatchObject({ state: "ready", nextAction: "hosted-request",
    payload: { pass: nextPass, coverage: "complete", ceilingOverrideApplied: true } });
  const listing = await ports.decisions.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  expect(listing.records).toHaveLength(1);
  const decision = listing.records[0]!;
  const key = reviewDecisionKey(decision.value), before = lifecycleSuccess(await h.reference.store.version());
  expect(decision.value).toMatchObject({ subject: { lineage: { vehicleKind: "errand", vehicleIdentity: claimId },
    headSha: newTarget.headSha }, choice: { kind: "extra-pass", passCount: 1, precondition: { kind: "ceiling" } } });
  const rerun = await resolve();
  expect(rerun).toMatchObject({ state: "ready", nextAction: "hosted-request",
    payload: { sourceId: "codex-pr", pass: nextPass, coverage: "complete", ceilingOverrideApplied: true } });
  expect(await h.status()).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { target, provider: "codex-pr", coverage: "complete", ceilingOverride: {
      target, lane: "standard", exhaustedPassCount: 1, nextPass, decisionKey: key } } });
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(before);
  expect(await ports.decisions.list()).toEqual(listing);
}, 60_000);

it("resolves native delivery through default status, repairs identity, and retains an explicitly selected generation", async () => {
  const h = await fixture();
  const ready = await h.status();
  expect(ready, JSON.stringify(ready)).toMatchObject({ nextAction: "review-local-prepare",
    action: { vehicle: { workUnitId: "example", planId: h.plan.planId, deliverableId: h.plan.members[0]!.deliverableId } } });
  lifecycleSuccess(await h.reference.store.write({ action: "remove", reference: h.project.reference, expected: h.project.version,
    provenance: { verb: "remove-project-identity", lifecycleAction: "edit" } }));
  expect(await h.status()).toMatchObject({ state: "blocked", nextAction: "stop", reason: "status-unavailable",
    remedy: { text: expect.stringContaining("project") } });
  await h.reference.seedProject(h.projectId);
  expect(await h.status()).toEqual(ready);
  lifecycleSuccess(await h.reference.store.write({ action: "remove", reference: h.primary.reference, expected: h.primary.version,
    provenance: { verb: "remove", lifecycleAction: "remove" } }));
  const replacement = await h.reference.seedMeta("example", { owner: "andrew", branch: null });
  expect(replacement.reference.owner).not.toEqual(h.primary.reference.owner);
  expect(await h.status()).toMatchObject({ state: "blocked", nextAction: "stop" });
  expect(await h.status(h.primary.reference.owner)).toEqual(ready);
}, 60_000);

it("prepares and resumes the explicit delivery vehicle emitted by default native status without owner injection", async () => {
  const h = await fixture();
  const status = await h.status();
  if (status.nextAction !== "review-local-prepare") throw new Error(JSON.stringify(status));
  const invoke = async (handler: typeof handleReviewLocalPrepare | typeof handleReviewLocalResume, request: unknown) => {
    let output = "";
    const exits: number[] = [];
    await handler("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: code => exits.push(code) }, undefined,
    { store: h.reference.store, projectId: createProjectIdentityReader(h.reference.store) });
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as unknown;
  };
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invoke(handleReviewLocalPrepare, { schemaVersion: 1,
    evaluatorIdentity: "independent-delivery-reviewer", deliveryAdmission: status.action,
    routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" } }));
  expect(prepared.state).toBe("ready");
  expect(prepared.payload).toMatchObject({ target: { kind: "delivery-member", headSha: status.action.vehicle.head } });
  if (prepared.state !== "ready" || prepared.payload.operationRef === undefined) throw new Error(JSON.stringify(prepared));
  expect(parseNativeReviewOperationReference(prepared.payload.operationRef).workItem).toEqual(h.primary.reference.owner);
  expect(LocalResumeCommandEnvelopeSchema.parse(await invoke(handleReviewLocalResume, { schemaVersion: 1,
    operationId: prepared.payload.operationId, operationRef: prepared.payload.operationRef }))).toMatchObject({
    state: "suspended", payload: { operationId: prepared.payload.operationId } });
}, 60_000);

it("reads the native Errand claim through default status without its occupancy or an injected owner", async () => {
  const h = await fixture(true);
  const version = lifecycleSuccess(await h.reference.store.version());
  expect(await h.status()).toMatchObject({ state: "review-required", nextAction: "run-review",
    routedObligation: { state: "review-required", detail: "No standard review is recorded for this Errand head." } });
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(version);
}, 60_000);

it("resolves the branch-linked native work unit through default status without an injected owner", async () => {
  const h = await fixture(false, 1);
  expect(await h.status()).toMatchObject({ nextAction: "review-local-prepare",
    target: { headRef: "member-2", headSha: h.heads[1] } });
}, 60_000);

it("states the level the delivery reservation's terms set on a stack member's owed status", async () => {
  const h = await fixture(false, 1);
  expect(h.obligation.obligation).not.toBe("exempt");
  expect(await h.status()).toMatchObject({ nextAction: "review-local-prepare", obligationLevel: h.obligation.obligation });
}, 60_000);

async function prepareCorrectiveDeliveryStatus(h: Awaited<ReturnType<typeof fixture>>) {
  const continuation = projectDeliveryPublicReviewContinuation({ plan: h.plan, state: h.state, stateRevision: h.stateRevision });
  if (continuation.status !== "projected") throw new Error(continuation.reason);
  const { candidateId, candidateSubjectDigest } = h.boundary;
  if (candidateSubjectDigest === null) throw new Error("Missing published Candidate subject");
  const { version } = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  await writeSubmissionBoundary(h.cwd, projectCorrectiveDeliveryStatusBoundary({ workUnit: "example",
    candidateId, candidateSubjectDigest, supersedesCandidateId: null, sourceBoundary: h.boundary,
    deliveryContinuation: continuation.continuation }), version, h.access);
}

it("withholds Candidate steps for a corrective delivery with a staged edit at the published head", async () => {
  const h = await fixture(false, 1);
  await prepareCorrectiveDeliveryStatus(h);
  const reviewedHead = await h.git("rev-parse", "origin/member-2");
  expect(await h.git("rev-parse", "HEAD")).toBe(reviewedHead);
  const ready = await h.status();
  expect(ready).toMatchObject({ nextAction: "review-local-prepare", target: { headSha: reviewedHead } });

  await writeFile(join(h.cwd, "member-2.ts"), "export const member2 = false;\n");
  await h.git("add", "member-2.ts");
  expect(await h.git("diff", "--cached", "--name-only")).toBe("member-2.ts");
  const blocked = await h.status();

  await h.git("restore", "--staged", "member-2.ts");
  expect(await h.git("diff", "--name-only")).toBe("member-2.ts");
  expect(await h.status()).toEqual(ready);

  expect(blocked).toMatchObject({ state: "blocked", nextAction: "stop", reason: "status-unavailable",
    target: { headSha: reviewedHead },
    remedy: { argv: ["arc", "review", "status", "--target", expect.any(String)] },
    detail: expect.stringMatching(/commit and push the staged changes.*re-run.*status.*new exact target/iu) });
  if (blocked.state !== "blocked") throw new Error("expected blocked review status");
  expect(blocked.detail).toMatch(/unstage.*re-run.*status/iu);
  expect(blocked).not.toHaveProperty("applicability");
  expect(blocked.routedObligation).not.toHaveProperty("applicability");
  expect(blocked.routedObligation).not.toHaveProperty("remedy");
}, 60_000);

it.each([false, true])("withholds Candidate steps for a corrective delivery with an unpushed head (staged change: %s)", async staged => {
  const h = await fixture(false, 1);
  await prepareCorrectiveDeliveryStatus(h);
  const reviewedHead = await h.git("rev-parse", "origin/member-2");
  await writeFile(join(h.cwd, "member-2.ts"), "export const member2 = false;\n");
  await h.git("commit", "-am", "change the terminal member after publication");
  const checkoutHead = await h.git("rev-parse", "HEAD");
  if (staged) {
    await writeFile(join(h.cwd, "member-2.ts"), "export const member2 = null;\n");
    await h.git("add", "member-2.ts");
  }

  const blocked = await h.status();
  expect(blocked).toMatchObject({ state: "blocked", reason: "status-unavailable",
    target: { headSha: reviewedHead },
    remedy: { argv: ["arc", "review", "status", "--target", expect.any(String)] },
    detail: expect.stringMatching(/push.*re-run.*status.*new exact target.*design unit.s checkout.*reviewed head/iu) });
  if (blocked.state !== "blocked") throw new Error("expected blocked review status");
  expect(blocked.detail).toContain(checkoutHead);
  expect(blocked.detail).toContain(reviewedHead);
  expect(blocked).not.toHaveProperty("applicability");
  expect(blocked.routedObligation).not.toHaveProperty("remedy");
}, 60_000);


it("records and replays a native member terminus and discharges it through default status", async () => {
  const h = await fixture(false, 1);
  const initial = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  await writeSubmissionBoundary(h.cwd, projectPublicationBoundary({ workUnit: "example", branch: h.branches[1],
    candidateId: h.boundary.candidateId, candidateSubjectDigest: h.boundary.candidateSubjectDigest,
    reservation: h.boundary.reservation, readinessBinding: null,
    changeRequest: { repository: h.policyTarget.repository, pullRequest: h.policyTarget.pullRequest } }, 2), initial.version, h.access);
  await completeMember(h, "terminus-member-one");
  const precedingProducerId = await completeMember(h, "terminus-member-two", 1);
  const offered = await h.workUnitStatus({ additionalPass: JSON.stringify({ target: h.policyTarget, lane: "standard",
    precedingProducerId, completedPasses: 1, nextPass: 2 }) });
  if (!("terminusAction" in offered) || offered.terminusAction === undefined) throw new Error(JSON.stringify(offered));
  const request = { ...offered.terminusAction, judgment: { mode: "owner-accepted" } };
  const accept = async (input = request) => {
    let output = "";
    const exits: number[] = [];
    await handleReviewTerminusAccept("-", undefined, { resolveRoot: () => h.cwd,
      readText: async () => JSON.stringify(input), write: text => { output += text; }, setExitCode: code => exits.push(code) },
    { store: h.reference.store, projectId: createProjectIdentityReader(h.reference.store) });
    return { value: JSON.parse(output) as unknown, exits };
  };
  expect(await accept({ ...request, offer: { ...request.offer, completedPasses: 2 } }))
    .toMatchObject({ value: { state: "refused", reason: "stale-offer" } });
  const accepted = await accept();
  expect(accepted, JSON.stringify(accepted)).toMatchObject({ exits: [], value: { state: "recorded", nextAction: "continue",
    record: { vehicle: offered.terminusAction.offer.vehicle, terminus: { acceptedBy: "andrew", completedPasses: 1 } } } });
  expect(accepted.value).not.toHaveProperty("boundaryPath");
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner), listing = await decisions.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  const termini = listing.records.filter(({ value }) => value.choice.kind === "terminus");
  expect(termini).toHaveLength(1);
  if (termini[0] === undefined) throw new Error("expected native member terminus");
  const recorded = termini[0], key = reviewDecisionKey(recorded.value), vehicle = offered.terminusAction.offer.vehicle;
  expect(recorded.value).toMatchObject({ decidedBy: "andrew", lane: "standard", basis: { passCount: 1 },
    subject: { lineage: { kind: "delivery-member", planId: vehicle.planId, deliverableId: vehicle.deliverableId,
      workUnitId: vehicle.workUnitId }, headSha: vehicle.head, subjectDigest: null } });
  expect((await readSubmissionBoundaryVersioned(h.cwd, "example", h.access)).boundary)
    .toMatchObject({ schemaVersion: 2, deliveryReviewTermini: [{ vehicle, terminus: key }] });
  const version = lifecycleSuccess(await h.reference.store.version());
  expect(await accept()).toMatchObject({ exits: [], value: { state: "exact-replay", nextAction: "continue" } });
  expect(await accept({ ...request, offer: { ...request.offer, completedPasses: 2 } }))
    .toMatchObject({ value: { state: "refused", reason: "record-conflict" } });
  expect(await h.workUnitStatus()).toMatchObject({ state: "settled" });
  expect(await decisions.read(key)).toEqual(recorded);
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(version);
  await h.updatePull(0, { merged: true });
  await h.updatePull(1, { baseRef: "main" });
  await h.git("update-ref", "refs/heads/main", h.heads[0]!);
  await h.git("push", "origin", "main");
  const baseRevision = h.heads[0];
  if (baseRevision === undefined) throw new Error("Missing delivery base");
  const collected = await collectGitCandidateSubject({ cwd: h.cwd, name: "example", baseBranch: "main", baseRevision, exec: h.realExec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const carried = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  if (carried.boundary === null) throw new Error("Missing accepted member boundary");
  const continuation = projectDeliveryPublicReviewContinuation({ plan: h.plan, state: h.state, stateRevision: h.stateRevision });
  if (continuation.status !== "projected") throw new Error(continuation.reason);
  await writeSubmissionBoundary(h.cwd, projectCorrectiveDeliveryStatusBoundary({ workUnit: "example",
    candidateId: h.boundary.candidateId, candidateSubjectDigest: collected.target.subject.subjectDigest,
    supersedesCandidateId: null, sourceBoundary: carried.boundary, deliveryContinuation: continuation.continuation }), carried.version, h.access);
  const dependencies = createIntegrationCheckpointDependencies({ cwd: h.cwd, exec: h.realExec,
    store: h.reference.store, workItem: h.primary.reference.owner, projectId: createProjectIdentityReader(h.reference.store) });
  const candidate = await dependencies.readCandidate("example", baseRevision);
  if (candidate === null || !("status" in candidate) || candidate.status !== "current") throw new Error(JSON.stringify(candidate));
  const checkpoint = await dependencies.composeDelivery({ workUnit: "example", candidate, baseRevision });
  expect(checkpoint, JSON.stringify(checkpoint)).toMatchObject({ status: "ready" });
}, 60_000);

// the same content under new commits, as a rebase onto an unchanged base leaves it
async function rewordStack(h: Awaited<ReturnType<typeof fixture>>, state: typeof h.state, revision: number) {
  const target = state.target?.coordinates;
  if (!target) throw new Error("Missing delivery base");
  let base = target.head;
  const members = [];
  for (const [index, member] of state.members.entries()) {
    const tree = await h.git("rev-parse", `${h.heads[index]}^{tree}`);
    const head = await h.git("commit-tree", tree, "-p", base, "-m", `Reword member ${index + 1}`);
    await h.git("update-ref", `refs/heads/${h.branches[index]}`, head);
    await h.git("push", "--force", "origin", h.branches[index]!);
    members.push({ ...member, coordinates: { base, head, tree } });
    h.heads[index] = head;
    base = head;
  }
  const published = await new RepositoryDeliveryStateStore(new RepositoryGitCommonStatePublisher(h.realExec, h.cwd))
    .publish(h.plan.planId, { ...state, members }, revision);
  if (published.status !== "ok") throw new Error(published.reason);
}

it("keeps a stack's settled reviews settled whichever source is named, and sends the named one to the review owed", async () => {
  const h = await fixture(false, 0, "delegated-agent", undefined, ["codex-pr", "delegated-agent"]);
  await completeMember(h, "named-member-one");
  await rewordStack(h, h.state, h.stateRevision);
  const second = { ...h.policyTarget, pullRequest: 42, headSha: h.heads[1] };
  expect(await h.status(undefined, { source: "codex-pr" }, 1)).toMatchObject({ nextAction: "review-hosted-request",
    action: { provider: "codex-pr", target: second } });
  const first = await h.status(undefined, { source: "codex-pr" });
  expect(first, JSON.stringify(first)).toMatchObject({ state: "member-discharged", selectedMember: {
    detail: expect.stringContaining("`delegated-agent` did this review, and naming `codex-pr` does not reopen it.") } });

  await completeMember(h, "named-member-two", 1);
  for (const member of [0, 1]) {
    expect(await h.status(undefined, { source: "codex-pr" }, member)).toMatchObject({ state: "settled",
      routedObligation: { detail: expect.stringContaining("`delegated-agent` settled the review of #41, #42. Naming `codex-pr` does not reopen a settled review.") } });
    expect(await h.status(undefined, {}, member)).toMatchObject({ state: "settled",
      routedObligation: { detail: "Every retained delivery-member review is discharged." } });
  }
}, 60_000);
