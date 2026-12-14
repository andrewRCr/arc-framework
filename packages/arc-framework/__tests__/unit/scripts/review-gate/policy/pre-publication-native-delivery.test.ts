/**
 * Natively, a delivery plan's re-entries keep the Owner judgments an earlier call carried: a terminus recorded on the
 * Candidate applies to the selected member, and retained grants bind to the selected member's exact target.
 */
import { expect, it } from "vitest";

import { canonicalDigest, type CanonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { createReviewDecisionPort } from "../../../../../src/lib/store/kinds/review/decision/access.js";
import { composePrePublicationReviewRequest } from "../../../../../src/scripts/review-gate/policy/pre-publication-request.js";
import { deliveryMember, nativeDeliveryCompositionDependencies } from "../../../../helpers/store/native-delivery-composition.js";
import { createReviewHarness } from "../../../../helpers/store/review-harness.js";
import { createReviewRequirement } from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { ReviewResult } from "../../../../../src/scripts/review-gate/core/review-result.js";
import { resolveReviewPolicy } from "../../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { createLocalReviewAdmission } from "../../../../../src/scripts/review-gate/core/local-operation.js";

const HEAD = "a".repeat(40);
const REPOSITORY = "arc-framework/example";
const CANDIDATE_ID: CanonicalDigest = `sha256:${"c".repeat(64)}`;
const SUBJECT_DIGEST: CanonicalDigest = `sha256:${"d".repeat(64)}`;

const first = deliveryMember(REPOSITORY, "1", "2", "3"), second = deliveryMember(REPOSITORY, "4", "3", "5");

async function deliveryFixture() {
  const h = createReviewHarness(), owner = (await h.seedMeta("example")).reference.owner;
  const dependencies = nativeDeliveryCompositionDependencies({ store: h.store, owner, repository: REPOSITORY,
    actor: "andrew", now: "2026-11-01T12:00:00Z", candidate: { candidateId: CANDIDATE_ID, subjectDigest: SUBJECT_DIGEST,
      headSha: HEAD }, members: () => [first, second] });
  const decisions = createReviewDecisionPort(h.store, owner);
  const listDecisions = async () => {
    const listing = await decisions.list();
    if (listing.status !== "complete") throw new Error(listing.reason);
    return listing.records.map(({ value }) => value);
  };
  return { h, owner, dependencies, listDecisions };
}

it("examines every private delivery member in plan order and selects the last when no frontline pass is owed", async () => {
  const { dependencies } = await deliveryFixture();
  const last = deliveryMember(REPOSITORY, "6", "5", "7");
  const composed = await composePrePublicationReviewRequest({ workUnit: "example", selfReview: "settled" }, {
    ...dependencies,
    readAssurance: async () => ({ status: "resolved", assurance: { workContext: "work-unit", workClass: "Heavy" },
      activity: { selfReview: true, frontlineReview: false } }),
    readDeliveryReviewTargets: async () => ({ status: "composed", planId: first.vehicle.planId, targets: [first, second, last] }),
  });
  expect(composed, JSON.stringify(composed)).toMatchObject({ status: "composed",
    examinedTargets: [first.target, second.target, last.target], request: { target: last.target,
      standard: { target: { headSha: last.target.headSha } }, responseBinding: { deliveryMember: last.vehicle } } });
});

it("applies a terminus recorded before self-review settled to the member its re-entry selects", async () => {
  const { h, dependencies } = await deliveryFixture();
  const pending = await composePrePublicationReviewRequest({ workUnit: "example", lanes: {
    standard: { terminus: { mode: "owner-accepted" } } } }, dependencies);
  expect(pending, JSON.stringify(pending)).toMatchObject({ status: "composed", request: { selfReview: "pending" },
    terminusDecision: { key: expect.stringMatching(/^sha256:/u), put: { action: "put" } } });
  if (pending.status !== "composed" || pending.terminusDecision?.put === undefined) return;
  await h.store.write({ ...pending.terminusDecision.put, provenance: { verb: "review", lifecycleAction: "edit" } });

  const resumed = await composePrePublicationReviewRequest({ workUnit: "example", selfReview: "settled" }, dependencies);
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ status: "composed", request: {
    target: { headSha: second.target.headSha },
    standard: { terminus: { kind: "owner-accepted", decisionKey: pending.terminusDecision.key } },
  } });
});

const grants = [
  { name: "standard ceiling override", lane: "standard", field: "ceilingOverride", nextPass: 3,
    lanes: { standard: { ceilingOverride: { exhaustedPassCount: 2, nextPass: 3 } } } },
  { name: "standard additional pass", lane: "standard", field: "additionalPassAuthorization", nextPass: 3,
    lanes: { standard: { additionalPassAuthorization: { headSha: second.target.headSha,
      precedingProducerId: "producer-2", completedPasses: 2, nextPass: 3 } } } },
] as const;

it.each(grants)("binds a retained $name to the selected delivery member when an earlier member holds the scope", async ({ lane, field, nextPass, lanes }) => {
  const { dependencies, listDecisions } = await deliveryFixture();
  const input = { workUnit: "example", selfReview: "settled" as const,
    lanes, scopeJudgmentTarget: first.target };
  const result = await composePrePublicationReviewRequest(input, dependencies);
  expect(result, JSON.stringify(result)).toMatchObject({ status: "composed", examinedTargets: [first.target, second.target],
    request: { target: second.target, [lane]: { [field]: { nextPass, decisionKey: expect.stringMatching(/^sha256:/u) } } } });
  expect(await listDecisions()).toMatchObject([{ lane, subject: { lineage: { kind: "delivery-member",
    deliverableId: second.vehicle.deliverableId }, headSha: second.target.headSha } }]);
});

it.each(grants)("verifies a saved $name on the selected member before recording any grant", async ({ lanes }) => {
  const { dependencies, listDecisions } = await deliveryFixture();
  const composed = await composePrePublicationReviewRequest({ workUnit: "example", selfReview: "settled",
    lanes, scopeJudgmentTarget: first.target, savedGrantChecks: {
      candidateId: CANDIDATE_ID, subjectDigest: SUBJECT_DIGEST, rootHeadSha: HEAD,
      checks: [{ lane: "standard", judgment: lanes.standard }],
    } }, dependencies);
  expect(composed, JSON.stringify(composed)).toMatchObject({ status: "refused", savedJudgmentMismatch: true,
    examinedTargets: [first.target, second.target] });
  expect(await listDecisions()).toEqual([]);
});

async function completedGrantFixture(logicalPass: number) {
  const fixture = await deliveryFixture(), { dependencies } = fixture;
  const baseline = await composePrePublicationReviewRequest({ workUnit: "example", selfReview: "settled" }, dependencies);
  if (baseline.status !== "composed") throw new Error(JSON.stringify(baseline));
  const lineage = { kind: "delivery-member" as const, planId: second.vehicle.planId,
    deliverableId: second.vehicle.deliverableId, workUnitId: second.vehicle.workUnitId };
  const requirement = createReviewRequirement({ target: second.target, projection: baseline.request.standard.standardReview,
    acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }], initialAdmission: "automatic" });
  if (requirement === null) throw new Error("Expected a standard obligation");
  const vehicle = { kind: "delivery-member" as const, identity: second.vehicle.deliverableId };
  const admission = createLocalReviewAdmission({ target: second.target, requirement, lineage, logicalPass, retryGeneration: 0,
    authority: { vehicle, authorIdentity: "andrew", evaluatorIdentity: "reviewer", attestationRuntimeKind: "arc-cli",
      runtimeIdentity: "arc-cli/1.0.0", attestationMechanism: "local-attestation" }, laneSourceId: "delegated-agent",
    policyBindingDigest: canonicalDigest({ policy: "terminal" }), requestMechanism: "local-attestation",
    coverageAdmission: { requestedCoverage: "complete" } });
  const result: ReviewResult = { kind: "attested-local", producerId: admission.operationId, repositoryId: REPOSITORY, target: second.target,
      sourceIdentity: admission.carrier.request.evaluatorIdentity, originalOutcome: "clean", findings: [], resultDigest: canonicalDigest({ terminal: logicalPass }),
      admission: { lineage, logicalPass, retryGeneration: 0, requestedCoverage: "complete", effectiveCoverage: "complete",
        scopeMode: "whole-target", policyVersion: requirement.policyVersion }, vehicle,
      receiptRef: "receipt:completed-standard", localSourceRef: canonicalDigest({ source: "terminal" }),
      requirement, request: admission.carrier.request };
  return { ...fixture, dependencies: { ...dependencies,
    readLanePolicy: async () => ({ sources: ["delegated-agent"], maxPasses: 2 }),
    readLaneProgress: async (...args: Parameters<typeof dependencies.readLaneProgress>) => args[1] === second.target.headSha
      ? { status: "recorded" as const, completedPasses: logicalPass, completePasses: logicalPass, attempts: [{ attemptId: result.producerId,
        logicalPass, sourceId: "delegated-agent", outcome: "clean" as const }] } : dependencies.readLaneProgress(...args),
    resultReader: { readResult: (producerId: string) => producerId === result.producerId
      ? Promise.resolve(result) : dependencies.resultReader.readResult(producerId) },
  } };
}

it.each(grants)("continues a completed $name without authorizing another pass", async ({ lane, field, nextPass, lanes }) => {
  const { h, dependencies, listDecisions } = await completedGrantFixture(nextPass);
  const input = { workUnit: "example", selfReview: "settled" as const, lanes };
  const resumed = await composePrePublicationReviewRequest(input, dependencies);
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ status: "composed" });
  if (resumed.status !== "composed") return;
  const request = resumed.request[lane];
  expect(resolveReviewPolicy(request), JSON.stringify(request)).toMatchObject({ state: "pass-complete", nextAction: "none" });
  if (field === "additionalPassAuthorization") {
    expect(request.additionalPassAuthorization).toBeUndefined();
    expect(await listDecisions()).toEqual([]);
  } else expect(await listDecisions()).toMatchObject([{ lane, choice: { kind: "extra-pass", passCount: nextPass - 1 } }]);
  const next = resolveReviewPolicy({ ...request, attempts: [], verifiedTerminalSignal: undefined });
  expect(next.state).not.toBe("ready");
  const before = await h.store.version();
  const retry = await composePrePublicationReviewRequest(input, dependencies);
  expect(retry).toMatchObject({ status: "composed" });
  expect(await h.store.version()).toEqual(before);
});
