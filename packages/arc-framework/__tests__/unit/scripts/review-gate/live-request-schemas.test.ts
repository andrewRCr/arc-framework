import { expect, it } from "vitest";
import type { z } from "zod";

import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";
import { createDeliveryLocalReviewAdmission } from "../../../fixtures/local-review-preparation.js";
import { createHostedHandleFixture } from "../../../fixtures/hosted-review.js";
import { frontlineActiveStandardEvidence } from "../../../fixtures/stored-frontline/evidence.js";
import { DeliveryReviewMemberVehicleSchema } from "../../../../src/lib/delivery/review-vehicle.js";
import { createProductionSchemaRegistry } from "../../../../src/production-schema-registry.js";
import { ReviewChunkingResolveRequestSchema } from "../../../../src/scripts/review-gate/core/review-chunking-command-schema.js";
import { bindReviewSourceReference } from "../../../../src/scripts/review-gate/core/review-source-reference.js";
import { HostedAwaitEnvelopeSchema } from "../../../../src/scripts/review-gate/hosted/await.js";
import { HostedRequestEnvelopeSchema } from "../../../../src/scripts/review-gate/hosted/request.js";
import { PrePublicationLaneJudgmentsSchema } from "../../../../src/scripts/review-gate/policy/pre-publication-request.js";
import { StandardReviewPolicyCommandRequestSchema } from "../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { LocalPrepareRequestSchema } from "../../../../src/scripts/review-gate/runtime/local-prepare.js";
import { RespondRequestSchema } from "../../../../src/scripts/review-gate/runtime/respond-command.js";
import {
  ReviewStatusTargetInputSchema,
  ReviewStatusWorkUnitInputSchema,
} from "../../../../src/scripts/review-gate/status.js";

const evidence = frontlineActiveStandardEvidence.expected;
const policy = evidence.responsePolicyRequest;
const approval = {
  schemaVersion: 1,
  source: { kind: "attested-local", receiptRef: bindReviewSourceReference({
    kind: "attested-local", operationId: evidence.dispositionSet.producerId, durableRef: evidence.result.outcomeKey,
  }) },
  dispositions: {
    schemaVersion: 2, semanticsVersion: "review-gate/v2", state: "approved",
    dispositionSet: evidence.dispositionSet, approval: evidence.approval,
  },
  settledFixTarget: undefined,
};
const admission = createDeliveryLocalReviewAdmission(policy.target.headSha);
const hosted = { schemaVersion: 1, target: admission.target, provider: "coderabbit-pr", coverage: "complete" };
const hostedHandle = createHostedHandleFixture({
  vehicle: DeliveryReviewMemberVehicleSchema.parse(admission.vehicle), target: admission.target,
});
const local = {
  schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts: {
    contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary",
  },
};
const standardCeiling = { target: admission.target, lane: "standard", exhaustedPassCount: 1, nextPass: 2 };
const frontlineCeiling = { ...standardCeiling, lane: "frontline" };
const force = (sourceId: string) => ({ mode: "force", sourceId });
const resolveRequest = createProductionSchemaRegistry().get("review-resolve-request");
if (resolveRequest === undefined) throw new Error("Expected the resolve request schema to be registered.");

const policyParsers = [
  { name: "resolve", schema: StandardReviewPolicyCommandRequestSchema, request: (value: unknown) => value },
  { name: "registered resolve", schema: resolveRequest, request: (value: unknown) => value },
  { name: "respond approval", schema: RespondRequestSchema, request: (policyRequest: unknown) => ({
    ...approval, policyRequest, conditionalNextPassAuthorization: undefined,
  }) },
];

it("allows either sizing target to be omitted for a launch", () => {
  const target = { kind: "change-set", baseRef: "main", diffBaseSha: "a".repeat(40), headSha: "b".repeat(40) };
  const request = { schemaVersion: 1 };
  const scopeSelection = { mode: "whole-target" };
  assertSchemaAccepts(ReviewChunkingResolveRequestSchema, { ...request, forLaunch: true });
  assertSchemaAccepts(ReviewChunkingResolveRequestSchema, { ...request, forLaunch: true, scopeSelection });
  assertSchemaAccepts(ReviewChunkingResolveRequestSchema, { ...request, target, scopeSelection: { ...scopeSelection, target } });
  assertSchemaRefuses(ReviewChunkingResolveRequestSchema, request);
  assertSchemaRefuses(ReviewChunkingResolveRequestSchema, { ...request, target, scopeSelection });
  assertSchemaRefuses(ReviewChunkingResolveRequestSchema, { ...request, forLaunch: true, target, localSubject: "index" });
});

it.each(policyParsers)("$name refuses a frontline policy lane", ({ schema, request }) => {
  assertSchemaAccepts(schema, request(policy));
  assertSchemaRefuses(schema, request({ ...policy, lane: "frontline" }));
});

it.each(policyParsers)("$name refuses a forced CodeRabbit CLI policy source", ({ schema, request }) => {
  assertSchemaAccepts(schema, request({ ...policy, invocation: force("delegated-agent") }));
  assertSchemaRefuses(schema, request({ ...policy, invocation: force("coderabbit-cli") }));
});

it.each(policyParsers.flatMap(parser => [
  { ...parser, attemptKind: "terminal", attempt: policy.attempts[0] },
  { ...parser, attemptKind: "nonterminal", attempt: { outcome: "transient-unavailable", sourceId: "delegated-agent" } },
]))("$name refuses a CodeRabbit CLI source in a $attemptKind attempt", ({ schema, request, attempt }) => {
  assertSchemaAccepts(schema, request({ ...policy, attempts: [attempt] }));
  assertSchemaRefuses(schema, request({ ...policy, attempts: [{ ...attempt, sourceId: "coderabbit-cli" }] }));
});

it.each(policyParsers)("$name refuses a frontline policy ceiling override", ({ name, schema, request }) => {
  const withCeiling = (ceilingOverride: unknown) => {
    const value = { ...policy, target: admission.target, ceilingOverride };
    return name === "respond approval" ? {
      ...approval, policyRequest: value,
      conditionalNextPassAuthorization: { authorizedBy: "andrew", exhaustedPassCount: 1, nextPass: 2 },
    } : request(value);
  };
  assertSchemaAccepts(schema, withCeiling(standardCeiling));
  assertSchemaRefuses(schema, withCeiling(frontlineCeiling));
});

it.each([
  { name: "hosted request", schema: HostedRequestEnvelopeSchema, request: (ceilingOverride: unknown) => ({ ...hosted, ceilingOverride }) },
  { name: "local prepare", schema: LocalPrepareRequestSchema, request: (ceilingOverride: unknown) => ({
    ...local, deliveryAdmission: { ...admission, ceilingOverride },
  }) },
  { name: "target status", schema: ReviewStatusTargetInputSchema, request: (ceilingOverride: unknown) => ({
    target: admission.statusTarget, ceilingOverride,
  }) },
  { name: "work-unit status", schema: ReviewStatusWorkUnitInputSchema, request: (ceilingOverride: unknown) => ({
    workUnitId: admission.vehicle.workUnitId, ceilingOverride,
  }) },
])("$name refuses a frontline ceiling override", ({ schema, request }) => {
  assertSchemaAccepts(schema, request(standardCeiling));
  assertSchemaRefuses(schema, request(frontlineCeiling));
});

const judgments: { name: string; schema: z.ZodType; request: (invocation: unknown) => unknown }[] = [
  { name: "pre-publication --lanes", schema: PrePublicationLaneJudgmentsSchema,
    request: invocation => ({ standard: { invocation } }) },
  { name: "local prepare", schema: LocalPrepareRequestSchema,
    request: invocation => ({ ...local, policyJudgment: { invocation } }) },
  { name: "hosted request", schema: HostedRequestEnvelopeSchema,
    request: invocation => ({ ...hosted, invocation }) },
  { name: "hosted await", schema: HostedAwaitEnvelopeSchema,
    request: invocation => ({ schemaVersion: 1, handle: { ...hostedHandle, invocation } }) },
];

it.each(judgments)("$name refuses a forced CodeRabbit CLI source", ({ name, schema, request }) => {
  assertSchemaAccepts(schema, request(force(name.startsWith("hosted") ? "coderabbit-pr" : "delegated-agent")));
  const result = schema.safeParse(request(force("coderabbit-cli")));
  expect(result.success).toBe(false);
  expect(result.error?.issues ?? []).toContainEqual(expect.objectContaining({
    message: "coderabbit-cli is no longer a review source",
  }));
});

it("refuses a CodeRabbit CLI source in the hosted await Errand handle", () => {
  const request = (sourceId: string) => ({
    schemaVersion: 1,
    handle: createHostedHandleFixture({
      standardReview: policy.standardReview,
      vehicle: {
        kind: "errand", key: "example", claimId: "claim-1", branch: "fix/example",
        standardReview: policy.standardReview, sources: ["coderabbit-pr", sourceId],
      },
    }),
  });
  assertSchemaAccepts(HostedAwaitEnvelopeSchema, request("delegated-agent"));
  const result = HostedAwaitEnvelopeSchema.safeParse(request("coderabbit-cli"));
  expect(result.success).toBe(false);
  expect(result.error?.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ path: ["handle", "vehicle", "sources", 1] }),
    expect.objectContaining({ path: ["handle", "admission", "vehicle", "sources", 1] }),
  ]));
});

it("refuses a frontline lane judgment in fresh --lanes", () => {
  const request = { standard: { invocation: force("delegated-agent") } };
  assertSchemaAccepts(PrePublicationLaneJudgmentsSchema, request);
  assertSchemaRefuses(PrePublicationLaneJudgmentsSchema, { ...request, frontline: { invocation: { mode: "skip" } } });
});

it("refuses a CodeRabbit CLI delivery admission source", () => {
  const request = { ...local, deliveryAdmission: admission };
  assertSchemaAccepts(LocalPrepareRequestSchema, request);
  assertSchemaRefuses(LocalPrepareRequestSchema, {
    ...request, deliveryAdmission: { ...admission, sourceId: "coderabbit-cli" },
  }, ["deliveryAdmission", "sourceId"]);
});

it.each([
  { schema: ReviewStatusTargetInputSchema, target: { target: admission.statusTarget } },
  { schema: ReviewStatusWorkUnitInputSchema, target: { workUnitId: admission.vehicle.workUnitId } },
])("refuses CodeRabbit CLI in the status source option", ({ schema, target }) => {
  assertSchemaAccepts(schema, { ...target, sourceId: "delegated-agent" });
  assertSchemaRefuses(schema, { ...target, sourceId: "coderabbit-cli" }, ["sourceId"]);
});

it.each(policyParsers.flatMap(parser => [true, false].map(frontlineActive => ({ ...parser, frontlineActive }))))(
  "$name accepts frontlineActive=$frontlineActive", ({ schema, request, frontlineActive }) => {
    expect(assertSchemaAccepts(schema, request({ ...policy, frontlineActive }))).toEqual(
      request({ ...policy, frontlineActive }));
  },
);

it.each([
  { name: "resolve", schema: StandardReviewPolicyCommandRequestSchema, request: { ...policy, invocation: { mode: "skip" } } },
  ...judgments.map(({ name, schema, request }) => ({
    name, schema, request: request({ mode: "skip" }),
  })),
])("$name explains why a standard-lane skip is refused", ({ schema, request }) => {
  const result = schema.safeParse(request);
  expect(result.success).toBe(false);
  expect(result.error?.issues ?? []).toContainEqual(expect.objectContaining({
    message: "skip invocation cannot be applied to the standard lane",
  }));
});
