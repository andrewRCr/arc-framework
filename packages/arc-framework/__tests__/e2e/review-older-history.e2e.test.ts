import { ReviewPolicyCommandRequestSchema } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { getFrameworkVersion } from "../../src/lib/version.js";
import { approveDispositionState, createDispositionSet, proposeDispositionSet } from "../../src/scripts/review-gate/core/dispositions.js";
import { bindReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { createLocalReviewAdmission } from "../../src/scripts/review-gate/core/local-operation.js";
import { createLocalReviewSource } from "../../src/scripts/review-gate/core/local-review-source.js";
import { publishLocalReviewPreparation } from "../../src/scripts/review-gate/core/local-prepare.js";
import { RepositoryLocalReviewSourceStore } from "../../src/scripts/review-gate/hosts/local/source-store.js";
import { recordHostedRequestConclusion, recordLocalPendingAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { projectLocalReviewGuidance } from "../../src/scripts/review-gate/policy/local-review-guidance.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { expect, it } from "vitest";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { acknowledgeHostedRequest, recordHostedRequestAdmission } from "../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { hostedAwaitAction } from "../../src/scripts/review-gate/hosted/request.js";
import { bindNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { branch, claimId, hostedCheckout, identity, repositoryId, seedConcludedLocalRead, slug, timestamp } from "../helpers/hosted-admission-e2e.js";
import { approveScenarioFinding, attestRead, olderCandidate, readResult } from "../helpers/review-closure-e2e.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { localPrepareRequest } from "../helpers/review-protocol.js";
import { timeLimit } from "../helpers/time-limit.js";

const historyTimeout = timeLimit("derived65685ms");
const launchedResponseTimeout = timeLimit("derived221684ms");
const routingFacts = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };


it("passes over the Errand's older additional-pass decision and refuses its exact reference", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const prior = await seedConcludedLocalRead(fixture, { unlaunched: true });
  const { target } = fixture.action;
  const decisions = createReviewDecisionPort(fixture.store, fixture.workItem);
  const stored = await decisions.create({ schemaVersion: 1, lane: "standard",
    subject: { lineage: prior.lineage, headSha: target.headSha, subjectDigest: prior.target.targetId },
    choice: { kind: "extra-pass", passCount: 1, precondition: { kind: "additional", precedingProducerId: prior.attemptId,
      targetBinding: { kind: "policy-target", repository: target.repository, pullRequest: target.pullRequest } } },
    decidedBy: identity, decidedAt: timestamp, basis: null });
  if (prior.requirement === undefined) throw new Error("Expected standard review");
  const { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } = prior.requirement;
  const request = { schemaVersion: 1, lane: "standard", target,
    standardReview: { obligation, reasons, count, retrigger, rubricVersion, rubricDigest },
    completedPasses: 1, attempts: [{ sourceId: "delegated-agent", outcome: "clean", reviewOperationId: prior.attemptId }] };
  const automatic = readResult(await fixture.resolve(request), 0);
  expect.soft(automatic).toMatchObject({ state: "approval-required", closure: { blockers: [] } });
  expect.soft(automatic.action ?? {}).not.toHaveProperty("additionalPassAuthorization");
  const explicit = await fixture.resolve({ ...request, additionalPassAuthorization: { target, lane: "standard",
    completedPasses: 1, nextPass: 2, precedingProducerId: prior.attemptId, decisionKey: stored.reference.key } });
  expect.soft(explicit.exitCode, explicit.stdout + explicit.stderr).toBe(1);
  expect.soft(readResult(explicit)).toMatchObject({ error: { message: expect.stringContaining("older review") }, remedy: { text: expect.stringContaining("fresh review") } });
  const stop = await fixture.stop({ schemaVersion: 1, action: "offer", terms: { fixes: [], withdrawals: [], heldPass: stored.reference.key } });
  expect.soft(stop.exitCode, stop.stdout + stop.stderr).toBe(1);
  expect.soft(readResult(stop)).toMatchObject({ error: { message: expect.stringContaining("current hold") } });
  expect(await decisions.read(String(stored.reference.key))).toEqual(stored);
}, historyTimeout);

type Fixture = Awaited<ReturnType<typeof hostedCheckout>>;

async function seedPendingHosted(fixture: Fixture, vehicle: "errand" | "singleton", failed = false) {
  const { action: request, readTarget: reviewTarget } = fixture;
  const progressVehicle = request.vehicle?.kind === "errand"
    ? { ...request.vehicle, key: slug, claimId, branch, sources: [request.provider] } : undefined;
  const { lineage } = await olderLocalSubject(fixture, vehicle);
  const template = createHostedHandleFixture({ repositoryId, reviewTarget, target: request.target, provider: request.provider, lineage,
    standardReview: progressVehicle?.standardReview, vehicle: progressVehicle });
  const { requirement, actorIdentity } = template.admission;
  const admitted = await recordHostedRequestAdmission(fixture.inFlight, {
    repositoryId, lineage, request, reviewTarget, requirement, actorIdentity, progressVehicle, authorizeCapacity: async () => undefined, now: timestamp,
  });
  if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
  const handle = { ...template, admission: admitted.admission };
  if (failed) {
    await recordHostedRequestConclusion(fixture.inFlight, { admission: admitted.admission, now: timestamp,
      result: { schemaVersion: 1, mode: "review-hosted-request", provider: request.provider, requestedCoverage: request.coverage,
        attemptedProviders: [request.provider], state: "terminal-failure", nextAction: "stop", reason: "old provider failure" } });
  } else await acknowledgeHostedRequest(fixture.inFlight, { admission: admitted.admission, handle, now: timestamp });
  const operationId = handle.admission.admissionId;
  const operationRef = bindNativeReviewOperationReference({ repositoryId, workItem: fixture.workItem, operationId });
  return { operationId, action: hostedAwaitAction(handle, operationRef) };
}

const hostedRecoveryCases = (["errand", "singleton"] as const).flatMap(vehicle =>
  ["answer", "moved head"].map(ending => ({ vehicle, ending })));

it.each(hostedRecoveryCases)("ends an older hosted look on the $vehicle after $ending", async ({ vehicle, ending }) => {
  const fixture = await hostedCheckout(undefined, 5, vehicle, "delegated-agent, codex-pr");
  const pending = await seedPendingHosted(fixture, vehicle);
  const launch = await fixture.launchInput();
  for (const blocked of [await fixture.prepareLocal({ launch, routingFacts }), await fixture.request({ launch })]) {
    expect.soft(blocked.exitCode, blocked.stdout + blocked.stderr).toBe(1);
    expect.soft(readResult(blocked)).toMatchObject({ error: { message: expect.stringMatching(
      new RegExp(pending.operationId + ".*arc review hosted await.*handle", "su")) } });
  }
  await fixture.deliverReceipt({ withoutClean: true });
  const waiting = await fixture.awaitReview(pending.action);
  expect.soft(readResult(waiting, 0)).toMatchObject({ state: "pending" });
  let head = fixture.headSha;
  if (ending === "moved head") {
    await fixture.git("commit", "--allow-empty", "-m", "Move beyond the older review");
    head = await fixture.git("rev-parse", "HEAD");
    await fixture.git("push", "origin", "HEAD");
    await fixture.reportHead(head);
  } else await fixture.deliverReceipt({});
  const awaited = await fixture.awaitReview(pending.action);
  expect(readResult(awaited, 0)).toMatchObject({ state: ending === "answer" ? "clean" : "stale-target" });
  const redoLaunch = await fixture.launchInput(head);
  const redo = ending === "answer" ? await fixture.request({ launch: redoLaunch })
    : await fixture.prepareLocal({ launch: redoLaunch, routingFacts });
  expect(readResult(redo, 0)).toMatchObject({ state: ending === "answer" ? "requested" : "ready" });
  expect(await fixture.launches()).toMatchObject([{ value: { codeRead: { logicalPass: 2, retryGeneration: 0 } } }]);
}, historyTimeout);

async function olderLocalSubject(fixture: Fixture, vehicle: "errand" | "singleton") {
  const { headSha } = fixture;
  if (vehicle === "errand") return {
    vehicle: { kind: "errand", identity: slug, claimId } as const,
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha } as const,
  };
  const { reference, content, candidateId } = olderCandidate(fixture.workItem, identity, fixture.mergeBase);
  await seedStore(fixture.cwd, identity, [{ reference, content }]);
  return { vehicle: { kind: "work-unit", identity: slug } as const,
    lineage: { kind: "candidate", candidateId } as const };
}

async function olderLocalOutcome(fixture: Fixture, vehicle: "errand" | "singleton") {
  return localOutcome({ ...await olderLocalSubject(fixture, vehicle), target: fixture.readTarget,
    logicalPass: 3, outcome: "terminal-failure" });
}

async function seedPendingLocal(fixture: Fixture, old: Awaited<ReturnType<typeof olderLocalOutcome>>) {
  const { target, requirement, lineage, local } = old;
  const admission = createLocalReviewAdmission({ target, requirement, lineage,
    logicalPass: old.logicalPass, retryGeneration: 0, scopeMode: local.scopeMode,
    authority: { vehicle: local.vehicle, authorIdentity: local.request.authorIdentity,
      evaluatorIdentity: local.request.evaluatorIdentity, attestationRuntimeKind: local.attestationRuntimeKind,
      runtimeIdentity: local.attestation.runtimeIdentity, attestationMechanism: "local-attestation" },
    laneSourceId: old.source.sourceId, policyBindingDigest: local.policyBindingDigest,
    requestMechanism: local.request.requestMechanism, coverageAdmission: { requestedCoverage: "complete" } });
  const source = createLocalReviewSource({ schemaVersion: 1, semanticsVersion: "git-object-range/v1",
    repositoryId, targetId: target.targetId, objectFormat: "sha1", diffBaseSha: target.diffBaseSha,
    diffBaseTree: target.diffBaseTree, headSha: target.headSha, headTree: target.headTree,
    reachabilityRef: `refs/arc/review/local/${admission.operationId}`, materializationRef: fixture.cwd });
  const prepared = await publishLocalReviewPreparation(admission, source, {
    operationStore: fixture.inFlight, sourceStore: new RepositoryLocalReviewSourceStore(fixture.publisher),
    materialize: async () => ({ reviewRoot: fixture.cwd }), now: () => timestamp, cleanupTtlMs: 60_000,
    guidance: projectLocalReviewGuidance(),
  });
  await recordLocalPendingAttempt(fixture.inFlight, { state: prepared.state, ownerVersion: 0, now: timestamp });
  return prepared.state.operationId;
}

async function cancelPendingLocal(fixture: Fixture, operationId: string, launch: unknown) {
  const refusals = [];
  for (const blocked of [await fixture.prepareLocal({ launch, routingFacts }), await fixture.request({ launch })]) {
    const refusal = readResult(blocked, 1);
    expect(refusal.error.message).toContain(operationId);
    expect(refusal.error.message).toContain("let it finish and run arc review local attest -");
    const input = /arc review local cancel - with (\{.*\}), then retry/u.exec(refusal.error.message)?.[1];
    if (input === undefined) throw new Error(JSON.stringify(refusal));
    refusals.push(JSON.parse(input));
  }
  expect(refusals[0]).toEqual(refusals[1]);
  const cancelled = await fixture.cancelLocal(refusals[0]);
  expect(readResult(cancelled, 0)).toMatchObject({ state: "cancelled", payload: { operationId } });
}

async function acceptFirstStop(fixture: Fixture) {
  const offered = readResult(await fixture.stop({ schemaVersion: 1, action: "offer" }), 0);
  expect(offered).toMatchObject({ state: "offered", payload: { offer: { passCount: 0 } } });
  const accepted = await fixture.stop({ schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The outstanding code read.", reason: "The Owner accepts the remaining risk." } });
  expect(readResult(accepted, 0)).toMatchObject({ state: "owner-accepted" });
  const routed = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
    completedPasses: 0, attempts: [] });
  expect(readResult(routed, 0)).toMatchObject({ state: "owner-accepted", closure: { blockers: [] } });
}

const localRecoveryCases = (["errand", "singleton"] as const).flatMap(vehicle =>
  ["cancelled", "pending"].flatMap(state => ["local", "hosted", "stop"].map(next => ({ vehicle, state, next }))));

it.each(localRecoveryCases)(
  "admits $next on the $vehicle after an older $state local look is ended", async ({ vehicle, state, next }) => {
    const fixture = await hostedCheckout(undefined, 1, vehicle, "delegated-agent, codex-pr");
    const prior = await olderLocalOutcome(fixture, vehicle);
    const launch = await fixture.launchInput();
    let operationId = prior.attemptId;
    if (state === "pending") {
      operationId = await seedPendingLocal(fixture, prior);
      await cancelPendingLocal(fixture, operationId, launch);
    } else await fixture.outcomes.create(ReviewOutcomeSchema.parse(prior));
    expect(await fixture.outcomes.read(operationId)).toMatchObject({ value: { outcome: "terminal-failure",
      logicalPass: 3, retryGeneration: 0 } });
    if (next === "stop") {
      await acceptFirstStop(fixture);
      expect(await fixture.launches()).toEqual([]);
      return;
    }
    const redo = next === "local" ? await fixture.prepareLocal({ launch, routingFacts }) : await fixture.request({ launch });
    expect(readResult(redo, 0)).toMatchObject({ state: next === "local" ? "ready" : "requested" });
    expect(await fixture.launches()).toMatchObject([{ value: { codeRead: { logicalPass: 4, retryGeneration: 0 } } }]);
  }, historyTimeout);

async function refuseOldFixGrant(fixture: Fixture, prior: ReturnType<typeof ReviewOutcomeSchema.parse>,
  dispositionSetId: `sha256:${string}`) {
  const headSha = prior.target.headSha;
  const decisions = createReviewDecisionPort(fixture.store, fixture.workItem);
  const saved = await decisions.create({ schemaVersion: 1, lane: "standard", subject: { lineage: prior.lineage, headSha, subjectDigest: null },
    choice: { kind: "extra-pass", passCount: prior.logicalPass, precondition: { kind: "approved-fix",
      repositoryId, producerId: prior.attemptId, dispositionSetId, originatingHeadSha: headSha,
      exhaustedPassCount: prior.logicalPass } }, decidedBy: identity, decidedAt: timestamp, basis: null });
  const result = await fixture.prepareLocal({ routingFacts, policyJudgment: {
    ceilingOverride: { exhaustedPassCount: prior.logicalPass, nextPass: prior.logicalPass + 1,
      conditionalPassAuthorizationId: reviewDecisionKey(saved.value) },
  } });
  expect(readResult(result, 1)).toMatchObject({ error: { message: expect.stringContaining("older review") },
    remedy: { text: expect.stringContaining("fresh review"), argv: ["arc", "review", "changeset", "resolve", "--schema"] } });
}

it.each(["errand", "null", "candidate"] as const)("keeps older approved fix evidence readable with %s binding", async binding => {
  const fixture = await hostedCheckout(undefined, 1, binding === "candidate" ? "singleton" : "errand", "delegated-agent");
  const subject = await olderLocalSubject(fixture, binding === "candidate" ? "singleton" : "errand");
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target: fixture.readTarget, outcome: "findings",
    rubricDigest: fixture.action.vehicle?.kind === "errand" ? fixture.action.vehicle.standardReview.rubricDigest : undefined,
    ...subject, authority: { authorIdentity: identity },
    findings: [{ findingId: "older-fix", severity: "major", locus: "change.ts:1", evidenceUrlOrId: "source:change.ts", sourceOrdinal: 1 }] }));
  await fixture.outcomes.create(prior);
  const older = reviewEvidenceFixture(prior, "fix");
  const { dispositionSetId, ...fields } = older.dispositionSet;
  void dispositionSetId;
  const set = createDispositionSet({ ...fields, proposedBy: `arc-cli/${getFrameworkVersion()}` });
  const dispositions = approveDispositionState({ proposed: proposeDispositionSet(set),
    approvedBy: identity, approvedAt: timestamp });
  const evidence = createReviewEvidencePort(fixture.store, fixture.workItem);
  const vehicle = subject.lineage.kind === "candidate"
    ? { kind: "candidate" as const, candidate: { workUnit: slug, candidateId: subject.lineage.candidateId } }
    : { kind: "errand" as const, errand: { key: slug, claimId, branch } };
  const saved = await evidence.create({ ...older, dispositionSet: set, approval: dispositions.approval,
    binding: binding === "null" ? null : vehicle });
  const { responsePolicyRequest: policyRequest } = older;
  if (policyRequest === undefined) throw new Error("Expected the original request");
  const automatic = readResult(await fixture.resolve(policyRequest), 0);
  expect.soft(automatic).toMatchObject({ closure: { blockers: [] }, state: expect.stringMatching(/ready|approval-required/u) });
  const source = { kind: "attested-local" as const, receiptRef: bindReviewSourceReference({
    kind: "attested-local", operationId: prior.attemptId, durableRef: older.result.outcomeKey,
    repositoryId, workItem: fixture.workItem,
  }) };
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }));
  expect.soft(response.exitCode, response.stdout + response.stderr).toBe(1);
  expect.soft(readResult(response)).toMatchObject({ error: { message: expect.stringContaining("older review") }, remedy: { text: expect.stringContaining("fresh review") } });
  expect(await evidence.read(String(saved.reference.key))).toEqual(saved);
  if (binding === "errand") await refuseOldFixGrant(fixture, prior, set.dispositionSetId);
  const redo = await fixture.prepareLocal({ launch: await fixture.launchInput(), routingFacts });
  expect(readResult(redo, 0)).toMatchObject({ state: "ready" });
  expect(await fixture.launches()).toMatchObject([{ value: { codeRead: { logicalPass: 2, retryGeneration: 0 } } }]);
}, historyTimeout);

it("keeps an older hosted terminal failure out of the full Errand's status", async () => {
  const fixture = await hostedCheckout();
  await seedPendingHosted(fixture, "errand", true);
  expect(readResult(await fixture.status(), 0)).toMatchObject({ routedObligation: { state: "review-required" } });
  expect(readResult(await fixture.request({ launch: await fixture.launchInput() }), 0))
    .toMatchObject({ state: "requested", handle: { admission: { logicalPass: 2 } } });
}, historyTimeout);

it.each([false, true])("passes over an older Errand stop with withdrawn=%s", async withdrawn => {
  const fixture = await hostedCheckout(undefined, 1);
  const { target } = fixture.action;
  const review = fixture.action.vehicle?.kind === "errand" ? fixture.action.vehicle.standardReview : undefined;
  if (review === undefined) throw new Error("Expected the Errand review obligation");
  const decisions = createReviewDecisionPort(fixture.store, fixture.workItem);
  const stored = await decisions.create({ schemaVersion: 1, lane: "standard",
    subject: { lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: target.headSha },
      headSha: target.headSha, subjectDigest: null },
    choice: { kind: "terminus" }, decidedBy: identity, decidedAt: timestamp, basis: { passCount: 0 } });
  const key = reviewDecisionKey(stored.value);
  if (withdrawn) {
    await decisions.create({ ...stored.value, choice: { kind: "withdrawal", decisionKey: key }, basis: null });
  }
  const resolve = { schemaVersion: 1, lane: "standard", target, standardReview: review, completedPasses: 0, attempts: [] };
  expect(readResult(await fixture.resolve(resolve), 0)).toMatchObject({ state: "ready", closure: { blockers: [] } });
  const relayed = await fixture.resolve({ ...resolve, terminus: { schemaVersion: 1, semanticsVersion: "review-terminus/v1",
    kind: "owner-accepted", lane: "standard", acceptedBy: identity, completedPasses: 0 } });
  expect(readResult(relayed, 1)).toMatchObject({ remedy: { argv: ["arc", "review", "stop", "--schema"] } });
  await acceptFirstStop(fixture);
  expect(await decisions.read(key)).toEqual(stored);
}, historyTimeout);

it("refuses an older additional-pass reference even on a launched response at the same count", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const prior = await seedConcludedLocalRead(fixture, { unlaunched: true });
  const decisions = createReviewDecisionPort(fixture.store, fixture.workItem);
  const saved = await decisions.create({ schemaVersion: 1, lane: "standard",
    subject: { lineage: prior.lineage, headSha: fixture.headSha, subjectDigest: prior.target.targetId },
    choice: { kind: "extra-pass", passCount: 1, precondition: { kind: "additional", precedingProducerId: prior.attemptId,
      targetBinding: { kind: "call-target" } } }, decidedBy: identity, decidedAt: timestamp, basis: null });
  const { payload } = readResult(await fixture.prepareLocal({ launch: await fixture.launchInput(), routingFacts }), 0);
  await attestRead((_args, request) => fixture.attestLocal(request), payload, "current-look", "change.ts");
  const run = async (args: string[], request: unknown) => {
    if (args[0] === "reduce") return fixture.reduceLocal(request);
    if (typeof request !== "object" || request === null || !("policyRequest" in request)) return fixture.respond(request);
    const policy = ReviewPolicyCommandRequestSchema.parse(request.policyRequest);
    return fixture.respond({ ...request, policyRequest: { ...policy, completedPasses: 1 } });
  };
  const { request } = await approveScenarioFinding({ cwd: fixture.cwd, review: run }, payload, "change.ts", identity, "defer");
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses: 1, terminal: 2, next: 3 });
  const result = await fixture.respond(withReviewReport({ ...request,
    policyRequest: { ...request.policyRequest, completedPasses: 1, additionalPassAuthorization: { target: request.policyRequest.target,
      lane: "standard", completedPasses: 1, nextPass: 3, precedingProducerId: prior.attemptId, decisionKey: reviewDecisionKey(saved.value) } } }));
  expect(readResult(result, 1)).toMatchObject({ error: { message: expect.stringContaining("older review") },
    remedy: { text: expect.stringContaining("fresh review") } });
}, launchedResponseTimeout);
