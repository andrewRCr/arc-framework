import { firstReviewNextPassContext } from "../../../../fixtures/review-next-pass.js";
import type { IncrementalReviewScope } from "../../../../../src/scripts/review-gate/core/incremental-review-scope.js";
import type { StandardReviewObligationProjection } from "../../../../../src/scripts/review-gate/policy/standard-review-projection-schema.js";
import { describe, expect, it, vi } from "vitest";
import { cleanHostedResult, findingsHostedResult, approvedRecord, performedFix } from "../../../../fixtures/review-response-proof.js";

import { responsePolicyRequestFixture } from "../../../../fixtures/review-response-policy.js";
import { nativeListingRefusal } from "../../../../fixtures/native-refusal.js";

import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { ApprovedDispositionRecordSchema } from
  "../../../../../src/scripts/review-gate/core/advisory-records.js";
import {
  approveDispositionState,
  createDispositionSet,
  proposeDispositionSet,
} from "../../../../../src/scripts/review-gate/core/dispositions.js";
import {
  createReviewRequest,
  createReviewRequirement,
  createReviewTarget,
} from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import type {
  ApprovedDispositionRecordStore,
  ReviewResultReader,
} from "../../../../../src/scripts/review-gate/core/ports.js";
import type { ReviewResult } from
  "../../../../../src/scripts/review-gate/core/review-result.js";
import { bindReviewSourceReference } from
  "../../../../../src/scripts/review-gate/core/review-source-reference.js";
import {
  readIncrementalPredecessorResponseEvidence,
  bindReviewPolicyContinuationEvidence,
  resolveEvidenceBoundReviewPolicy,
  resolveEvidenceBoundReviewPolicyContinuation,
  ReviewProducerPolicyMismatchError,
} from
  "../../../../../src/scripts/review-gate/policy/review-policy-evidence.js";
import { bindReviewMethodActivity, resolveReviewMethodActivity } from
  "../../../../../src/scripts/review-gate/policy/activity.js";
import { resolveReviewRouting } from "../../../../../src/scripts/review-gate/policy/routing.js";
import { projectStandardReviewObligation } from
  "../../../../../src/scripts/review-gate/policy/standard-review-projection.js";
import { DeliveryLocalReviewAdmissionSchema } from
  "../../../../../src/scripts/review-gate/policy/delivery-local-review-admission.js";

const objectId = (character: string): string => character.repeat(40);
const digest = (value: string) => canonicalDigest({ value });

const policyTarget = {
  repository: "arc-framework/example",
  pullRequest: 42,
  headSha: objectId("c"),
};

const standardReview = {
  obligation: "required" as const,
  reasons: ["sensitive-change-set"] as const,
  rubricVersion: "standard-review/v1",
  rubricDigest: digest("rubric"),
  retrigger: "full-final" as const,
  count: 1 as const,
};

function chunkedLocalAggregateResult(options: { projection?: StandardReviewObligationProjection;
  logicalPass?: number; correctionScope?: IncrementalReviewScope; clean?: boolean } = {}): Extract<ReviewResult, { kind: "attested-local" }> {
  const logicalPass = options.logicalPass ?? 1;
  const coverage = options.correctionScope === undefined ? "complete" : "incremental";
  const target = createReviewTarget({
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    kind: "delivery-member",
    repositoryId: "repo-1",
    baseRef: "main",
    diffBaseSha: objectId("a"),
    diffBaseTree: objectId("b"),
    headSha: policyTarget.headSha,
    headTree: objectId("d"),
  });
  const requirement = createReviewRequirement({
    target,
    projection: options.projection ?? standardReview,
    acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
    initialAdmission: "automatic",
  });
  if (requirement === null) throw new Error("expected requirement");
  const request = createReviewRequest(target, {
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    repositoryId: target.repositoryId,
    targetId: target.targetId,
    requirementId: requirement.requirementId,
    carrier: { kind: "local-change-set", adapterId: "delegated-agent", changeRequestId: null },
    authorIdentity: "andrew",
    evaluatorIdentity: "codex",
    lineageId: digest("lineage"),
    logicalPass,
    generation: 0,
    requestMechanism: "subagent",
  });
  const deliveryAdmission = DeliveryLocalReviewAdmissionSchema.parse({
    schemaVersion: 1,
    sourceId: "delegated-agent",
    statusTarget: {
      repository: policyTarget.repository,
      headRef: "feature/example",
      headSha: policyTarget.headSha,
    },
    target: policyTarget,
    vehicle: {
      kind: "delivery-member",
      planId: "123e4567-e89b-12d3-a456-426614174000",
      deliverableId: digest("deliverable"),
      workUnitId: "example",
      head: policyTarget.headSha,
    },
    pass: logicalPass,
    requestedCoverage: coverage,
    scopeSelection: { mode: "chunked", target: policyTarget },
    ...(options.correctionScope === undefined ? {} : { correctionScope: options.correctionScope }),
  });
  const findings = options.clean === true ? [] : ["major", "minor"].map((severity, index) => ({
    findingId: `aggregate-finding-${index + 1}`,
    severity: severity as "major" | "minor",
    locus: `src/chunk-${index + 1}.ts:1`,
    evidenceUrlOrId: `local:chunk-${index + 1}`,
    sourceOrdinal: index + 1,
  }));
  return {
    kind: "attested-local",
    vehicle: { kind: "delivery-member", identity: deliveryAdmission.vehicle.deliverableId },
    producerId: `local/aggregate-${logicalPass}`,
    repositoryId: target.repositoryId,
    target,
    sourceIdentity: "delegated-agent",
    originalOutcome: options.clean === true ? "clean" : "findings",
    findings,
    resultDigest: digest(`local-aggregate-result-${logicalPass}`),
    admission: {
      lineage: {
        kind: "delivery-member",
        planId: deliveryAdmission.vehicle.planId,
        deliverableId: deliveryAdmission.vehicle.deliverableId,
        workUnitId: deliveryAdmission.vehicle.workUnitId,
      },
      logicalPass,
      retryGeneration: 0,
      requestedCoverage: coverage,
      effectiveCoverage: coverage,
      scopeMode: "chunked",
      policyVersion: requirement.policyVersion,
      ...(options.correctionScope === undefined ? {} : { correctionScope: options.correctionScope }),
    },
    receiptRef: `receipts/local-aggregate-${logicalPass}.json`,
    localSourceRef: `sources/local-aggregate-${logicalPass}.json`,
    requirement,
    request,
    deliveryAdmission,
  };
}

function approvedLocalRecord(
  result: Extract<ReviewResult, { kind: "attested-local" }>,
  disposition: "fix" | "defer" = "fix",
) {
  const set = createDispositionSet({
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    targetId: result.target.targetId,
    producerId: result.producerId,
    resultDigest: result.resultDigest,
    policyVersion: result.admission.policyVersion,
    rubricVersion: result.requirement.rubricVersion,
    rubricDigest: result.requirement.rubricDigest,
    proposedBy: "arc-cli/0.1.0",
    proposedVerification: "full",
    findings: result.findings.map((finding) => ({
      findingId: finding.findingId,
      sourceIdentity: result.sourceIdentity,
      locus: finding.locus,
      verificationRefs: [`source:${finding.locus}`],
      reportedSeverity: finding.severity,
      sourceVerification: "verified" as const,
      verifiedSeverity: finding.severity,
      rationale: "The complete aggregate established this disposition.",
      recommendation: "Record the approved response.",
      disposition,
      openQuestions: [],
    })),
  });
  const approvedDisposition = approveDispositionState({
    proposed: proposeDispositionSet(set),
    approvedBy: "andrew",
    approvedAt: "2026-09-09T20:00:00Z",
  });
  return ApprovedDispositionRecordSchema.parse({
    schemaVersion: 1,
    semanticsVersion: "review-advisory/v1",
    repositoryId: result.repositoryId,
    operationId: result.producerId,
    candidate: null,
    errand: null,
    deliveryMember: null,
    source: {
      kind: "attested-local",
      receiptRef: bindReviewSourceReference({
        kind: "attested-local",
        operationId: result.producerId,
        durableRef: result.receiptRef,
      }),
      localSourceRef: result.localSourceRef,
    },
    currentDispositionSetId: approvedDisposition.dispositionSet.dispositionSetId,
    approvedDispositionLineage: [{
      approvedDisposition,
      responsePolicyRequest: responsePolicyRequestFixture({
        headSha: result.target.headSha,
        sourceId: result.sourceIdentity,
        reviewOperationId: result.producerId,
      }),
      fixAuthorization: null,
      errandFixResponse: null,
      deliveryMemberFixResponse: null,
      predecessorDispositionSetId: null,
      successorDispositionSetId: null,
    }],
  });
}

function incrementalPolicy(result: ReviewResult): ReviewResult {
  if (result.kind === "frontline") throw new Error("expected standard producer");
  const { obligation, reasons, rubricVersion, rubricDigest, count } = result.requirement;
  const requirement = createReviewRequirement({ target: result.target,
    projection: { obligation, reasons, rubricVersion, rubricDigest, count, retrigger: "incremental" },
    acceptableSources: result.requirement.acceptableSources, initialAdmission: result.requirement.initialAdmission });
  if (requirement === null) throw new Error("expected requirement");
  return { ...result, requirement, admission: { ...result.admission, policyVersion: requirement.policyVersion } };
}

function dependencies(
  result: ReviewResult,
  disposition = null as ReturnType<typeof approvedRecord> | null,
  currentTarget: ReviewResult["target"] = result.target,
) {
  const resultReader: ReviewResultReader = {
    readResult: vi.fn(async () => result),
  };
  const dispositionStore: ApprovedDispositionRecordStore = {
    readDispositionRecord: vi.fn(async () => disposition),
    appendDispositionRecord: vi.fn(async () => {
      throw new Error("not used");
    }),
  };
  return {
    resultReader,
    ...(result.kind === "frontline" ? {} : { nextPassContext: { ...firstReviewNextPassContext, completePasses: result.admission.effectiveCoverage === "complete" ? 1 : 0 } }),
    dispositionStore,
    confirmTarget: vi.fn(async () => currentTarget),
  };
}


describe("evidence-bound review policy", () => {
  function cleanRequest(result: ReviewResult) {
    return {
      schemaVersion: 1 as const,
      target: policyTarget,
      lane: "standard" as const,
      standardReview,
      completedPasses: 1,
      attempts: [{
        sourceId: "codex-pr",
        outcome: "clean" as const,
        reviewOperationId: result.producerId,
      }],
    };
  }

  function findingsRequest(result: ReviewResult) {
    return {
      ...cleanRequest(result),
      attempts: [{
        sourceId: "codex-pr",
        outcome: "findings" as const,
        reviewOperationId: result.producerId,
      }],
    };
  }

  it("qualifies material re-examination instructions with immutable producer evidence", async () => {
    const result = findingsHostedResult(["major", "minor"]);
    const record = approvedRecord(result, [
      { sourceVerification: "verified", verifiedSeverity: "major", disposition: "reject" },
      { sourceVerification: "verified", verifiedSeverity: "minor", disposition: "reject" },
    ]);
    const store = dependencies(result, record).dispositionStore;

    await expect(readIncrementalPredecessorResponseEvidence(result, store)).resolves.toEqual({
      status: "performed",
      hasFix: false,
      requiredFindings: [{
        producerId: result.producerId,
        findingId: "finding-1",
        locus: "src/example.ts:1",
      }],
    });
  });

  it("raises a native refusal from the lane performance read whole, and reads the response once readable", async () => {
    const result = findingsHostedResult(["major"]);
    const record = approvedRecord(result, [
      { sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" },
    ]);
    const store = dependencies(result, record).dispositionStore, refusal = nativeListingRefusal();
    await expect(readIncrementalPredecessorResponseEvidence(result, store, () => Promise.reject(refusal))).rejects.toBe(refusal);
    await expect(readIncrementalPredecessorResponseEvidence(result, store, async () => ({
      schemaVersion: 1, producerId: result.producerId, dispositionSetId: record.currentDispositionSetId,
      originatingHeadSha: result.target.headSha, producedHeadSha: objectId("f"), performedAt: "2026-09-11T12:00:00Z",
    }))).resolves.toMatchObject({ status: "performed" });
  });

  it("recognizes exact durable lane performance for a Candidate-owned fix", async () => {
    const result = findingsHostedResult(["major"]);
    const record = approvedRecord(result, [
      { sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" },
    ]);
    const store = dependencies(result, record).dispositionStore;
    const dispositionSetId = record.currentDispositionSetId;

    await expect(readIncrementalPredecessorResponseEvidence(result, store)).resolves.toMatchObject({
      status: "incomplete",
    });
    await expect(readIncrementalPredecessorResponseEvidence(result, store, async () => ({
      schemaVersion: 1,
      producerId: result.producerId,
      dispositionSetId,
      originatingHeadSha: result.target.headSha,
      producedHeadSha: objectId("f"),
      performedAt: "2026-09-11T12:00:00Z",
    }))).resolves.toMatchObject({
      status: "performed",
    });
    await expect(readIncrementalPredecessorResponseEvidence(result, store, async () => ({
      schemaVersion: 1,
      producerId: result.producerId,
      dispositionSetId: digest("other-disposition"),
      originatingHeadSha: result.target.headSha,
      producedHeadSha: objectId("f"),
      performedAt: "2026-09-11T12:00:00Z",
    }))).resolves.toMatchObject({
      status: "incomplete",
    });
  });

  it("admits clean convergence only from the exact immutable producer", async () => {
    const result = cleanHostedResult();
    await expect(resolveEvidenceBoundReviewPolicy(cleanRequest(result), {
      ...dependencies(result),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).resolves.toMatchObject({
      state: "pass-complete",
      nextAction: "none",
      payload: {
        verifiedTerminalSignal: {
          reviewOperationId: result.producerId,
          confirmedFindingCount: 0,
          maxConfirmedSeverity: null,
          materialFix: false,
          coverageAdequate: true,
        },
      },
    });
  });

  it("admits a repeatable Owner-requested pass after clean convergence without a disposition", async () => {
    const result = cleanHostedResult();
    const request = {
      ...cleanRequest(result),
      additionalPassAuthorization: {
        target: policyTarget,
        lane: "standard" as const,
        precedingProducerId: result.producerId,
        completedPasses: 1,
        nextPass: 2,
      },
    };
    const evidence = { ...dependencies(result), sources: ["codex-pr"], maxPasses: 1 };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
    }, evidence)).resolves.toMatchObject({
      state: "ready", nextAction: "hosted-request", payload: { pass: 2, ceilingOverrideApplied: true },
    });
    await expect(resolveEvidenceBoundReviewPolicyContinuation({
      ...request,
      additionalPassAuthorization: { ...request.additionalPassAuthorization, precedingProducerId: "other" },
    }, { terminalResponsePerformed: false }, evidence)).resolves.toMatchObject({
      state: "invalid-override", payload: { reason: "preceding-producer-mismatch" },
    });
  });

  it.each([false, true])("retains a whole-target predecessor for a chunked additional pass (native=%s)", async native => {
    const result = cleanHostedResult();
    const request = { ...cleanRequest(result), scopeSelection: { mode: "chunked" as const, target: policyTarget },
      additionalPassAuthorization: { target: policyTarget, lane: "standard" as const,
        precedingProducerId: result.producerId, completedPasses: 1, nextPass: 2 } };
    const evidence = {
      ...dependencies(result), sources: ["codex-pr", "delegated-agent"], selectionSources: ["delegated-agent"], maxPasses: 1,
      ...(native ? { stateOffBranch: true as const } : {}),
    };
    for (const [authorization, reason] of [
      [{ ...request.additionalPassAuthorization, precedingProducerId: "foreign-producer" }, "preceding-producer-mismatch"],
      [{ ...request.additionalPassAuthorization, completedPasses: 0 }, "pass-count-mismatch"],
      [{ ...request.additionalPassAuthorization, target: { ...policyTarget, headSha: "f".repeat(40) } }, "target-mismatch"],
    ] as const) {
      await expect(resolveEvidenceBoundReviewPolicyContinuation({ ...request, additionalPassAuthorization: authorization },
        { terminalResponsePerformed: false }, evidence)).resolves.toMatchObject({ state: "invalid-override", payload: { reason } });
    }
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: false }, evidence))
      .resolves.toMatchObject({ state: "ready", nextAction: "local-prepare",
      payload: { pass: 2, scope: "chunked", sourceId: "delegated-agent", ceilingOverrideApplied: true } });
  });

  it.each([false, true])("retains an unmarked whole-target local predecessor for a chunked additional pass (native=%s)", async native => {
    const chunked = chunkedLocalAggregateResult({ clean: true });
    const { deliveryAdmission: ignored, ...producer } = chunked;
    void ignored;
    const result = { ...producer, admission: { ...chunked.admission, scopeMode: "whole-target" as const } };
    const request = { ...cleanRequest(result),
      attempts: [{ sourceId: "delegated-agent", outcome: "clean" as const, reviewOperationId: result.producerId }],
      scopeSelection: { mode: "chunked" as const, target: policyTarget },
      additionalPassAuthorization: { target: policyTarget, lane: "standard" as const,
        precedingProducerId: result.producerId, completedPasses: 1, nextPass: 2 } };
    const evidence = { ...dependencies(result), sources: ["delegated-agent"], maxPasses: 1,
      ...(native ? { stateOffBranch: true as const } : {}) };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: false }, evidence))
      .resolves.toMatchObject({ state: "ready", nextAction: "local-prepare", payload: { pass: 2, scope: "chunked" } });
  });

  it("waits for the approved minor response before an elective successor pass", async () => {
    const result = findingsHostedResult(["minor"]);
    const record = approvedRecord(result, [{
      sourceVerification: "verified", verifiedSeverity: "minor", disposition: "fix",
    }]);
    const request = {
      ...findingsRequest(result),
      additionalPassAuthorization: {
        target: policyTarget,
        lane: "standard" as const,
        precedingProducerId: result.producerId,
        completedPasses: 1,
        nextPass: 2,
      },
    };
    const evidence = {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 2,
      readResponsePerformance: vi.fn(async () => null as ReturnType<typeof performedFix> | null),
    };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({ state: "pass-complete", nextAction: "none" });
    evidence.readResponsePerformance.mockResolvedValue(performedFix(result, record));
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({
      state: "ready", nextAction: "hosted-request", payload: { pass: 2 },
    });
  });

  it("validates clean and material prior-head producers at their original target", async () => {
    const original = cleanHostedResult();
    const { targetId: _targetId, ...currentInput } = original.target;
    void _targetId;
    const currentTarget = createReviewTarget({
      ...currentInput, headSha: objectId("e"), headTree: objectId("f"),
    });
    for (const material of [false, true]) {
      const result = material ? findingsHostedResult(["major"]) : original;
      const record = material ? approvedRecord(result, [{
        sourceVerification: "verified", verifiedSeverity: "major", disposition: "reject",
      }]) : null;
      const request = {
        ...(material ? findingsRequest(result) : cleanRequest(result)),
        target: { ...policyTarget, headSha: currentTarget.headSha },
      };
      const evidence = {
        ...dependencies(result, record, currentTarget),
        sources: ["codex-pr"], maxPasses: 1,
      };
      await expect(resolveEvidenceBoundReviewPolicy(request, evidence))
        .rejects.toThrow("producer target does not match");
      await expect(resolveEvidenceBoundReviewPolicy(request, {
        ...evidence, historicalProducerId: result.producerId,
      })).resolves.toMatchObject({
        payload: {
          verifiedTerminalSignal: {
            reviewOperationId: result.producerId,
            confirmedFindingCount: material ? 1 : 0,
            coverageAdequate: true,
          },
        },
      });
      const foreignTarget = createReviewTarget({
        ...currentInput, repositoryId: "foreign-repo", headSha: currentTarget.headSha,
        headTree: currentTarget.headTree,
      });
      await expect(resolveEvidenceBoundReviewPolicy(request, {
        ...dependencies(result, record, foreignTarget),
        sources: ["codex-pr"], maxPasses: 1, historicalProducerId: result.producerId,
      })).rejects.toThrow("producer target does not match");
    }
  });

  it("requires an applicability-bound producer id for a changed base at the same head", async () => {
    const result = cleanHostedResult();
    const { targetId: _targetId, ...currentInput } = result.target;
    void _targetId;
    const currentTarget = createReviewTarget({
      ...currentInput,
      diffBaseSha: objectId("7"),
      diffBaseTree: objectId("8"),
    });
    const request = cleanRequest(result);
    const evidence = {
      ...dependencies(result, null, currentTarget),
      sources: ["codex-pr"], maxPasses: 1,
    };
    await expect(resolveEvidenceBoundReviewPolicy(request, evidence))
      .rejects.toThrow("producer target does not match");
    await expect(resolveEvidenceBoundReviewPolicy(request, {
      ...evidence,
      historicalProducerId: result.producerId,
    })).resolves.toMatchObject({
      payload: { verifiedTerminalSignal: { reviewOperationId: result.producerId } },
    });
  });

  it("starts a fresh logical pass only after a material response is durably performed", async () => {
    const result = findingsHostedResult(["major"]);
    const record = approvedRecord(result, [{
      sourceVerification: "verified",
      verifiedSeverity: "major",
      disposition: "fix",
    }]);
    const request = findingsRequest(result);
    const evidence = {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 2,
      readResponsePerformance: vi.fn(async () => null as ReturnType<typeof performedFix> | null),
    };

    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
    }, evidence)).resolves.toMatchObject({
      state: "findings",
      nextAction: "respond",
    });
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({
      state: "findings",
      nextAction: "respond",
    });
    evidence.readResponsePerformance.mockResolvedValue(performedFix(result, record));
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({
      state: "ready",
      nextAction: "hosted-request",
      payload: { pass: 2, sourceId: "codex-pr" },
    });
  });

  it("binds a repository-proven material-fix settlement without admitting a caller assertion", async () => {
    const result = findingsHostedResult(["major"]);
    const record = approvedRecord(result, [{
      sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix",
    }]);
    const request = findingsRequest(result);
    const evidence = {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 2,
      readResponsePerformance: async () => performedFix(result, record),
    };
    await expect(resolveEvidenceBoundReviewPolicy(request, evidence)).resolves.toMatchObject({
      state: "findings", nextAction: "respond",
    });
    await expect(resolveEvidenceBoundReviewPolicy(request, {
      ...evidence, terminalResponseSettled: true,
    })).resolves.toMatchObject({
      state: "ready", nextAction: "hosted-request", payload: { pass: 2 },
    });
    await expect(resolveEvidenceBoundReviewPolicy({
      ...request, terminalResponseSettled: true,
    }, evidence)).rejects.toThrow(/Unrecognized key/u);
  });

  it("binds a recorded frontline phase closure on both binding paths", async () => {
    const result = cleanHostedResult();
    const opening = {
      schemaVersion: 1 as const, target: { ...policyTarget, pullRequest: null }, lane: "frontline" as const,
      standardReview, completedPasses: 0, attempts: [], frontlineActive: true,
    };
    const evidence = { ...dependencies(result), nextPassContext: undefined, sources: ["coderabbit-cli"], maxPasses: 2 };
    await expect(resolveEvidenceBoundReviewPolicy(opening, evidence))
      .resolves.toMatchObject({ state: "ready", nextAction: "run-frontline" });
    await expect(resolveEvidenceBoundReviewPolicy(opening, { ...evidence, frontlinePhaseClosed: true }))
      .resolves.toMatchObject({ state: "skipped", nextAction: "none", payload: { reason: "phase-closed" } });
    await expect(resolveEvidenceBoundReviewPolicy(cleanRequest(result), {
      ...evidence, sources: ["codex-pr"], frontlinePhaseClosed: true,
    })).rejects.toThrow(/frontline phase closure can be applied only to the frontline lane/u);
  });

  it("binds a repository-proven Errand vehicle into the first pass's hosted request", async () => {
    const opening = {
      schemaVersion: 1 as const, target: policyTarget, lane: "standard" as const, standardReview,
      completedPasses: 0, attempts: [], invocation: { mode: "force" as const, sourceId: "codex-pr" },
    };
    const evidence = { ...dependencies(cleanHostedResult()), sources: ["codex-pr"], maxPasses: 2 };
    await expect(resolveEvidenceBoundReviewPolicy(opening, evidence)).resolves.not.toHaveProperty("action");
    await expect(resolveEvidenceBoundReviewPolicy(opening, { ...evidence, errandVehicle: true }))
      .resolves.toMatchObject({ state: "ready", nextAction: "hosted-request", action: {
        target: policyTarget, provider: "codex-pr", coverage: "complete", vehicle: { kind: "errand", standardReview },
      } });
  });

  it("does not spend a pass from a stale nonhosted record-only settlement after a successor fix", async () => {
    const result = chunkedLocalAggregateResult();
    if (result.kind !== "attested-local") throw new Error("expected local aggregate");
    const predecessor = approvedLocalRecord(result, "defer");
    const fix = approvedLocalRecord(result, "fix");
    const predecessorNode = predecessor.approvedDispositionLineage[0];
    const fixNode = fix.approvedDispositionLineage[0];
    if (predecessorNode === undefined || fixNode === undefined) {
      throw new Error("expected approved disposition nodes");
    }
    const successor = ApprovedDispositionRecordSchema.parse({
      ...predecessor,
      currentDispositionSetId: fix.currentDispositionSetId,
      approvedDispositionLineage: [
        { ...predecessorNode, successorDispositionSetId: fix.currentDispositionSetId },
        { ...fixNode, predecessorDispositionSetId: predecessor.currentDispositionSetId },
      ],
    });
    let current = predecessor;
    let performance = performedFix(result, predecessor);
    const base = dependencies(result, predecessor);
    const evidence = {
      ...base,
      dispositionStore: {
        ...base.dispositionStore,
        readDispositionRecord: async () => current,
      },
      readResponsePerformance: async () => performance,
      sources: ["delegated-agent"],
      maxPasses: 2,
    };
    const request = {
      schemaVersion: 1 as const,
      target: policyTarget,
      lane: "standard" as const,
      standardReview,
      completedPasses: 1,
      attempts: [{
        sourceId: "delegated-agent",
        outcome: "findings" as const,
        reviewOperationId: result.producerId,
        chunkSeriesComplete: true,
      }],
      scopeSelection: { mode: "chunked" as const, target: policyTarget },
    };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({ state: "pass-complete", nextAction: "none" });

    current = successor;
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({ state: "findings", nextAction: "respond" });

    performance = performedFix(result, successor);
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
    }, evidence)).resolves.toMatchObject({ state: "ready", payload: { pass: 2 } });
  });

  it.each([false, true])("drops a spent override before a post-fix check (native=%s)", async native => {
    const original = findingsHostedResult(["major"]);
    const result = { ...original, admission: { ...original.admission, logicalPass: 3 } };
    const record = approvedRecord(result, [{ sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" }]);
    const request = { ...findingsRequest(result), completedPasses: 3,
      ceilingOverride: { target: policyTarget, lane: "standard" as const, exhaustedPassCount: 2, nextPass: 3 } };
    const evidence = { ...dependencies(result, record), sources: ["codex-pr", "delegated-agent"],
      selectionSources: ["delegated-agent"], maxPasses: 2,
      ...(native ? { stateOffBranch: true as const } : {}),
      readResponsePerformance: async () => performedFix(result, record),
      nextPassContext: { completePasses: 3, convergence: "unconverged" as const, responseDue: false,
        incremental: { basis: "fix-check" as const, scope: { schemaVersion: 1 as const,
          predecessorProducerId: result.producerId, predecessorHeadSha: result.target.headSha,
          basisHeadSha: result.target.headSha, headSha: result.target.headSha,
          requiredFindings: [{ producerId: result.producerId, findingId: "finding-1", locus: "src/example.ts:7" }] } } } };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: true }, evidence))
      .resolves.toMatchObject({ state: "ready", nextAction: "local-prepare", payload: { pass: 4, ceilingOverrideApplied: false } });
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: true },
      { ...evidence, chosenCoverage: "complete" as const }))
      .resolves.toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override" });
  });

  it.each([false, true])("retains an unspent conditional authorization on the fresh fix-check route, native=%s", async (native) => {
    const original = findingsHostedResult(["major"]);
    const result = { ...original, admission: { ...original.admission, logicalPass: 3 } };
    const record = approvedRecord(result, [{ sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" }]);
    const request = { ...findingsRequest(result), completedPasses: 3,
      ceilingOverride: { target: policyTarget, lane: "standard" as const, exhaustedPassCount: 3, nextPass: 4, conditionalPassAuthorizationId: digest("unspent-conditional") } };
    const evidence = { ...dependencies(result, record), sources: ["codex-pr", "delegated-agent"],
      selectionSources: ["delegated-agent"], maxPasses: 2,
      ...(native ? { stateOffBranch: true as const } : {}),
      readResponsePerformance: async () => performedFix(result, record),
      nextPassContext: { completePasses: 3, convergence: "unconverged" as const, responseDue: false,
        incremental: { basis: "fix-check" as const, scope: { schemaVersion: 1 as const,
          predecessorProducerId: result.producerId, predecessorHeadSha: result.target.headSha,
          basisHeadSha: result.target.headSha, headSha: result.target.headSha,
          requiredFindings: [{ producerId: result.producerId, findingId: "finding-1", locus: "src/example.ts:7" }] } } } };
    const bound = await bindReviewPolicyContinuationEvidence(request, { terminalResponsePerformed: true }, evidence);
    expect(bound.ceilingOverride).toEqual(request.ceilingOverride);
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: true }, evidence))
      .resolves.toMatchObject({ state: "ready", nextAction: "local-prepare", payload: { pass: 4, ceilingOverrideApplied: false } });
  });

  it("applies a ceiling override only after the terminal response opens the fresh pass", async () => {
    const result = findingsHostedResult(["major"]);
    const record = approvedRecord(result, [{
      sourceVerification: "verified",
      verifiedSeverity: "major",
      disposition: "fix",
    }]);
    await expect(resolveEvidenceBoundReviewPolicyContinuation({
      ...findingsRequest(result),
      ceilingOverride: {
        target: policyTarget,
        lane: "standard",
        exhaustedPassCount: 1,
        nextPass: 2,
      },
    }, {
      terminalResponsePerformed: true,
    }, {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 1,
      readResponsePerformance: async () => performedFix(result, record),
    })).resolves.toMatchObject({
      state: "ready",
      nextAction: "hosted-request",
      payload: { pass: 2, sourceId: "codex-pr", ceilingOverrideApplied: true },
    });
  });

  it.each([
    {
      name: "current target",
      arrange: (result: ReviewResult) => {
        const { targetId: _targetId, ...targetInput } = result.target;
        void _targetId;
        return {
          request: cleanRequest(result),
          result,
          currentTarget: createReviewTarget({
            ...targetInput,
            headSha: objectId("e"),
            headTree: objectId("f"),
          }),
        };
      },
      message: /current exact target/u,
    },
    {
      name: "source",
      arrange: (result: ReviewResult) => ({
        request: cleanRequest(result),
        result: { ...result, sourceIdentity: "coderabbit-pr" },
        currentTarget: result.target,
      }),
      message: /producer source/u,
    },
    {
      name: "logical pass",
      arrange: (result: ReviewResult) => ({
        request: cleanRequest(result),
        result: { ...result, admission: { ...result.admission, logicalPass: 2 } },
        currentTarget: result.target,
      }),
      message: /logical pass/u,
    },
    {
      name: "original outcome",
      arrange: (result: ReviewResult) => ({
        request: {
          ...cleanRequest(result),
          attempts: [{
            sourceId: "codex-pr",
            outcome: "findings" as const,
            reviewOperationId: result.producerId,
          }],
        },
        result,
        currentTarget: result.target,
      }),
      message: /producer outcome/u,
    },
    {
      name: "policy",
      arrange: (result: ReviewResult) => ({
        request: cleanRequest(result),
        result: {
          ...result,
          admission: { ...result.admission, policyVersion: digest("other-policy") },
        },
        currentTarget: result.target,
      }),
      message: /policy or rubric/u,
    },
    {
      name: "rubric",
      arrange: (result: ReviewResult) => ({
        request: {
          ...cleanRequest(result),
          standardReview: { ...standardReview, rubricDigest: digest("other-rubric") },
        },
        result,
        currentTarget: result.target,
      }),
      message: /policy or rubric/u,
    },
    {
      name: "scope",
      arrange: (result: ReviewResult) => ({
        request: {
          ...cleanRequest(result),
          scopeSelection: { mode: "chunked" as const, target: policyTarget },
        },
        result,
        currentTarget: result.target,
      }),
      message: /producer scope/u,
    },
  ])("rejects a terminal producer with the wrong $name binding", async ({ arrange, message }) => {
    const records = arrange(cleanHostedResult());
    await expect(resolveEvidenceBoundReviewPolicy(records.request, {
      ...dependencies(records.result, null, records.currentTarget),
      sources: ["codex-pr", "coderabbit-pr"],
      maxPasses: 2,
    })).rejects.toThrow(message);
  });

  it.each(["fresh", "additional"] as const)("uses the caller's scope on a %s successor of a chunked fix check", async mode => {
    const projection: StandardReviewObligationProjection = { ...standardReview,
      retrigger: mode === "additional" ? "incremental" : "full-final" };
    const root = chunkedLocalAggregateResult({ projection, clean: true });
    const result = chunkedLocalAggregateResult({ projection, logicalPass: 2, clean: true,
      correctionScope: { schemaVersion: 1, predecessorProducerId: root.producerId,
        predecessorHeadSha: root.target.headSha, basisHeadSha: root.target.headSha,
        headSha: root.target.headSha, requiredFindings: [] } });
    const request = { ...cleanRequest(result), completedPasses: 2, standardReview: projection,
      attempts: [{ sourceId: "delegated-agent", outcome: "clean", reviewOperationId: result.producerId, chunkSeriesComplete: true }],
      scopeSelection: { mode: "whole-target", target: policyTarget },
      ...(mode === "additional" ? { additionalPassAuthorization: { target: policyTarget, lane: "standard",
        precedingProducerId: result.producerId, completedPasses: 2, nextPass: 3 } } : {}) };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: false }, {
      ...dependencies(result), sources: ["delegated-agent"], maxPasses: 4,
      nextPassContext: { completePasses: 1, convergence: "converged", responseDue: false, incremental: null },
      resultReader: { readResult: async producerId => producerId === root.producerId ? root : result },
    })).resolves.toMatchObject({ state: "ready", nextAction: "local-prepare", payload: { pass: 3, scope: "whole-target" } });
  });

  it.each(["fresh", "additional"] as const)("binds a removed local terminal and selects the configured hosted %s successor", async mode => {
    const projection: StandardReviewObligationProjection = { ...standardReview,
      retrigger: mode === "additional" ? "incremental" : "full-final" };
    const root = chunkedLocalAggregateResult({ projection, clean: true });
    const result = chunkedLocalAggregateResult({ projection, logicalPass: 2, clean: true,
      correctionScope: { schemaVersion: 1, predecessorProducerId: root.producerId,
        predecessorHeadSha: root.target.headSha, basisHeadSha: root.target.headSha,
        headSha: root.target.headSha, requiredFindings: [] } });
    const request = { ...cleanRequest(result), completedPasses: 2, standardReview: projection,
      attempts: [{ sourceId: "delegated-agent", outcome: "clean", reviewOperationId: result.producerId, chunkSeriesComplete: true }],
      scopeSelection: { mode: "whole-target", target: policyTarget },
      ...(mode === "additional" ? { additionalPassAuthorization: { target: policyTarget, lane: "standard",
        precedingProducerId: result.producerId, completedPasses: 2, nextPass: 3 } } : {}) };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: false }, {
      ...dependencies(result), sources: ["delegated-agent", "codex-pr"], selectionSources: ["codex-pr"], maxPasses: 4,
      nextPassContext: { completePasses: 1, convergence: "converged", responseDue: false, incremental: null },
      resultReader: { readResult: async producerId => producerId === root.producerId ? root : result },
    })).resolves.toMatchObject({ state: "ready", nextAction: "hosted-request", payload: { sourceId: "codex-pr", pass: 3 } });
  });

  it("exposes a validated terminal producer's exact scope mismatch", async () => {
    const wholeTarget = cleanHostedResult();
    const chunked: ReviewResult = {
      ...wholeTarget,
      admission: { ...wholeTarget.admission, scopeMode: "chunked" },
    };
    await expect(resolveEvidenceBoundReviewPolicy(cleanRequest(chunked), {
      ...dependencies(chunked), sources: ["codex-pr"], maxPasses: 2,
    })).rejects.toMatchObject({
      name: "ReviewProducerScopeMismatchError",
      lane: "standard",
      observedScope: "chunked",
      selectedScope: "whole-target",
      target: chunked.target,
    });
  });

  it("refuses fresh policy for a terminal producer bound to an inactive frontline reason", async () => {
    const original = cleanHostedResult();
    if (original.kind !== "hosted") throw new Error("expected hosted producer");
    const savedPolicy = { ...standardReview, reasons: ["frontline-inactive", "sensitive-change-set"] } as const;
    const requirement = createReviewRequirement({ target: original.target, projection: savedPolicy,
      acceptableSources: original.requirement.acceptableSources, initialAdmission: original.requirement.initialAdmission });
    if (requirement === null) throw new Error("expected requirement");
    const result = { ...original, requirement, admission: { ...original.admission, policyVersion: requirement.policyVersion } };
    const { activityPort } = bindReviewMethodActivity({ readMethodFile: () => undefined });
    const { decision } = resolveReviewRouting({ schemaVersion: 1, changeSetState: "known",
      contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary", assurance: { workContext: "errand", workClass: "none" },
      activity: resolveReviewMethodActivity(activityPort).activity });
    const freshPolicy = projectStandardReviewObligation(decision, { version: standardReview.rubricVersion,
      digest: standardReview.rubricDigest });
    const request = { ...cleanRequest(result), standardReview: freshPolicy };
    const deps = { ...dependencies(result), sources: ["codex-pr"], maxPasses: 2 };

    const refusal = await resolveEvidenceBoundReviewPolicy(request, deps).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(ReviewProducerPolicyMismatchError);
    expect(refusal).toMatchObject({ code: "invalid-input",
      correction: `Set standardReview to the producer's requirement: ${JSON.stringify(savedPolicy)}`,
      correctedRequest: { standardReview: savedPolicy },
    });
    await expect(resolveEvidenceBoundReviewPolicy({ ...request, standardReview: savedPolicy }, deps))
      .resolves.toMatchObject({ state: "pass-complete" });
  });

  it.each(["missing-result", "ambiguous-result"])(
    "refuses a %s producer read",
    async (reason) => {
      const result = cleanHostedResult();
      const deps = dependencies(result);
      deps.resultReader.readResult = vi.fn(async () => {
        throw new Error(reason);
      });
      await expect(resolveEvidenceBoundReviewPolicy(cleanRequest(result), {
        ...deps,
        sources: ["codex-pr"],
        maxPasses: 2,
      })).rejects.toThrow(reason);
    },
  );

  it.each([
    {
      name: "all findings refuted",
      severity: "critical" as const,
      judgment: {
        sourceVerification: "not-supported" as const,
        verifiedSeverity: null,
        disposition: "reject" as const,
      },
      count: 0,
      maximum: null,
    },
    {
      name: "only confirmed minors",
      severity: "major" as const,
      judgment: {
        sourceVerification: "verified" as const,
        verifiedSeverity: "minor" as const,
        disposition: "fix" as const,
      },
      count: 1,
      maximum: "minor" as const,
    },
  ])("converges after $name", async ({ severity, judgment, count, maximum }) => {
    const result = findingsHostedResult([severity]);
    const record = approvedRecord(result, [judgment]);
    await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).resolves.toMatchObject({
      state: "pass-complete",
      nextAction: "none",
      payload: {
        verifiedTerminalSignal: {
          confirmedFindingCount: count,
          maxConfirmedSeverity: maximum,
          materialFix: false,
        },
      },
    });
  });

  it("requires another pass after an approved material fix", async () => {
    const result = findingsHostedResult(["major"]);
    const record = approvedRecord(result, [{
      sourceVerification: "verified",
      verifiedSeverity: "major",
      disposition: "fix",
    }]);
    await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).resolves.toMatchObject({
      state: "findings",
      nextAction: "respond",
      payload: {
        postResponseAction: "resolve-next-pass",
        verifiedTerminalSignal: {
          confirmedFindingCount: 1,
          maxConfirmedSeverity: "major",
          materialFix: true,
        },
      },
    });
  });

  it.each(["defer", "reject"] as const)(
    "converges when a confirmed major is approved as %s, still reporting its grade",
    async (disposition) => {
      const result = findingsHostedResult(["major"]);
      const record = approvedRecord(result, [{
        sourceVerification: "verified",
        verifiedSeverity: "major",
        disposition,
      }]);
      await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
        ...dependencies(result, record),
        sources: ["codex-pr"],
        maxPasses: 2,
      })).resolves.toMatchObject({
        state: "pass-complete",
        nextAction: "none",
        payload: {
          verifiedTerminalSignal: {
            confirmedFindingCount: 1,
            maxConfirmedSeverity: "major",
            materialFix: false,
          },
        },
      });
    },
  );

  it("computes the maximum only across source-verified findings", async () => {
    const result = findingsHostedResult(["critical", "major", "minor"]);
    const record = approvedRecord(result, [
      {
        sourceVerification: "not-supported",
        verifiedSeverity: null,
        disposition: "reject",
      },
      {
        sourceVerification: "verified",
        verifiedSeverity: "major",
        disposition: "defer",
      },
      {
        sourceVerification: "verified",
        verifiedSeverity: "minor",
        disposition: "fix",
      },
    ]);
    await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
      ...dependencies(result, record),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).resolves.toMatchObject({
      state: "pass-complete",
      payload: {
        verifiedTerminalSignal: {
          confirmedFindingCount: 2,
          maxConfirmedSeverity: "major",
          materialFix: false,
        },
      },
    });
  });

  it("admits one complete manual chunk aggregate with its full approved finding set", async () => {
    const result = chunkedLocalAggregateResult();
    if (result.kind !== "attested-local") throw new Error("expected local result");
    const record = approvedLocalRecord(result);
    await expect(resolveEvidenceBoundReviewPolicy({
      schemaVersion: 1,
      target: policyTarget,
      lane: "standard",
      standardReview,
      completedPasses: 1,
      attempts: [{
        sourceId: "delegated-agent",
        outcome: "findings",
        reviewOperationId: result.producerId,
        chunkSeriesComplete: true,
      }],
      scopeSelection: { mode: "chunked", target: policyTarget },
    }, {
      ...dependencies(result, record),
      sources: ["delegated-agent"],
      maxPasses: 2,
    })).resolves.toMatchObject({
      state: "findings",
      nextAction: "respond",
      payload: {
        verifiedTerminalSignal: {
          reviewOperationId: result.producerId,
          confirmedFindingCount: 2,
          maxConfirmedSeverity: "major",
          materialFix: true,
          coverageAdequate: true,
        },
      },
    });
  });

  it("selects coverage while preserving a findings response plan for unbased incremental evidence", async () => {
    const original = findingsHostedResult(["critical"]);
    if (original.kind !== "hosted") throw new Error("expected hosted result");
    const requirement = createReviewRequirement({
      target: original.target,
      projection: { ...standardReview, retrigger: "incremental" },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("expected requirement");
    const result: ReviewResult = {
      ...original,
      requirement,
      admission: {
        ...original.admission,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        policyVersion: requirement.policyVersion,
      },
    };
    const record = approvedRecord(result, [{
      sourceVerification: "verified",
      verifiedSeverity: "critical",
      disposition: "fix",
    }]);
    await expect(resolveEvidenceBoundReviewPolicy({
      ...findingsRequest(result),
      standardReview: { ...standardReview, retrigger: "incremental" },
    }, {
      ...dependencies(result, record),
      nextPassContext: { completePasses: 0, convergence: "unconverged" as const, responseDue: true, incremental: null },
      sources: ["codex-pr", "delegated-agent"],
      maxPasses: 2,
    })).resolves.toMatchObject({
      state: "coverage-required",
      nextAction: "select-coverage",
      payload: {
        consumedPass: true,
        responseRequired: true,
        verifiedTerminalSignal: {
          maxConfirmedSeverity: "critical",
          materialFix: true,
          coverageAdequate: false,
        },
      },
    });

    const request = {
      ...findingsRequest(result),
      standardReview: { ...standardReview, retrigger: "incremental" as const },
    };
    const evidence = {
      ...dependencies(result, record),
      nextPassContext: { completePasses: 0, convergence: "unconverged" as const, responseDue: true, incremental: null },
      sources: ["codex-pr", "delegated-agent"],
      maxPasses: 2,
      readResponsePerformance: async () => performedFix(result, record),
    };
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
      coverageSelected: true,
    }, evidence)).resolves.toMatchObject({
      state: "coverage-required",
      nextAction: "select-coverage",
      payload: { responseRequired: true },
    });
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: true,
      coverageSelected: true,
    }, evidence)).resolves.toMatchObject({
      state: "ready",
      nextAction: "local-prepare",
      payload: { pass: 2, sourceId: "delegated-agent" },
    });
  });

  it("opens a fresh pass after an inadequate clean producer receives a coverage choice", async () => {
    const original = cleanHostedResult();
    if (original.kind !== "hosted") throw new Error("expected hosted result");
    const requirement = createReviewRequirement({
      target: original.target,
      projection: { ...standardReview, retrigger: "incremental" },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("expected requirement");
    const result: ReviewResult = {
      ...original,
      requirement,
      admission: {
        ...original.admission,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        policyVersion: requirement.policyVersion,
      },
    };
    const request = {
      ...cleanRequest(result),
      standardReview: { ...standardReview, retrigger: "incremental" as const },
    };
    const evidence = {
      ...dependencies(result),
      sources: ["codex-pr"],
      maxPasses: 2,
    };

    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
      coverageSelected: false,
    }, evidence)).resolves.toMatchObject({
      state: "coverage-required",
      nextAction: "select-coverage",
    });
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
      coverageSelected: true,
    }, evidence)).resolves.toMatchObject({
      state: "ready",
      nextAction: "hosted-request",
      payload: { pass: 2, sourceId: "codex-pr" },
    });
  });

  it("admits a complete successor below the ceiling after inadequate clean coverage is selected", async () => {
    const original = cleanHostedResult();
    if (original.kind !== "hosted") throw new Error("expected hosted result");
    const requirement = createReviewRequirement({
      target: original.target,
      projection: { ...standardReview, retrigger: "incremental" },
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("expected requirement");
    const result: ReviewResult = {
      ...original,
      requirement,
      admission: {
        ...original.admission,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        policyVersion: requirement.policyVersion,
      },
    };
    const request = {
      ...cleanRequest(result),
      standardReview: { ...standardReview, retrigger: "incremental" as const },

    };
    const evidence = {
      ...dependencies(result),
      sources: ["codex-pr"],
      maxPasses: 1,
    };

    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
      coverageSelected: false,
    }, evidence)).resolves.toMatchObject({
      state: "coverage-required",
      nextAction: "select-coverage",
    });
    await expect(resolveEvidenceBoundReviewPolicyContinuation(request, {
      terminalResponsePerformed: false,
      coverageSelected: true,
    }, evidence)).resolves.toMatchObject({
      state: "ready",
      payload: { pass: 2, sourceId: "codex-pr", ceilingOverrideApplied: false },
    });
  });

  it("derives adequate incremental coverage from an explicit applicable complete predecessor", async () => {
    const incrementalReview = { ...standardReview, retrigger: "incremental" as const };
    const predecessor = incrementalPolicy(cleanHostedResult());
    const current = incrementalPolicy(cleanHostedResult());
    if (current.kind !== "hosted") throw new Error("expected hosted result");
    const incrementalTarget = createReviewTarget({
      schemaVersion: current.target.schemaVersion,
      semanticsVersion: current.target.semanticsVersion,
      kind: current.target.kind,
      repositoryId: current.target.repositoryId,
      baseRef: current.target.baseRef,
      diffBaseSha: current.target.diffBaseSha,
      diffBaseTree: current.target.diffBaseTree,
      headSha: objectId("e"),
      headTree: objectId("f"),
    });
    const incrementalRequirement = createReviewRequirement({
      target: incrementalTarget,
      projection: incrementalReview,
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }],
      initialAdmission: "automatic",
    });
    if (incrementalRequirement === null) throw new Error("expected requirement");
    const incremental: ReviewResult = {
      ...current,
      producerId: "hosted/attempt-2",
      target: incrementalTarget,
      hostedTarget: { ...current.hostedTarget, headSha: objectId("e") },
      requirement: incrementalRequirement,
      admission: {
        ...current.admission,
        logicalPass: 2,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        correctionScope: {
          schemaVersion: 1,
          predecessorProducerId: predecessor.producerId,
          basisHeadSha: predecessor.target.headSha,
          predecessorHeadSha: predecessor.target.headSha,
          headSha: incrementalTarget.headSha,
          requiredFindings: [],
        },
      },
    };
    const evidence = dependencies(incremental);
    evidence.resultReader.readResult = vi.fn(async (producerId: string) => (
      producerId === predecessor.producerId ? predecessor : incremental
    ));

    await expect(resolveEvidenceBoundReviewPolicy({
      ...cleanRequest(incremental),
      standardReview: incrementalReview,
      target: { ...policyTarget, headSha: incremental.target.headSha },
      completedPasses: 2,
    }, {
      ...evidence,
      confirmTarget: vi.fn(async () => incremental.target),
      confirmIncrementalApplicability: vi.fn(async () => "applicable" as const),
      sources: ["codex-pr"],
      maxPasses: 3,
    })).resolves.toMatchObject({
      state: "pass-complete",
      payload: { verifiedTerminalSignal: { coverageAdequate: true } },
    });
  });

  it("recognizes an exact same-head predecessor without external applicability evidence", async () => {
    const incrementalReview = { ...standardReview, retrigger: "incremental" as const };
    const predecessor = incrementalPolicy(cleanHostedResult());
    const incremental: ReviewResult = {
      ...predecessor,
      producerId: "hosted/attempt-same-head",
      admission: {
        ...predecessor.admission,
        logicalPass: 2,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        correctionScope: {
          schemaVersion: 1,
          predecessorProducerId: predecessor.producerId,
          predecessorHeadSha: predecessor.target.headSha,
          basisHeadSha: predecessor.target.headSha,
          headSha: predecessor.target.headSha,
          requiredFindings: [],
        },
      },
    };
    const evidence = dependencies(incremental);
    evidence.resultReader.readResult = vi.fn(async (producerId: string) => (
      producerId === predecessor.producerId ? predecessor : incremental
    ));

    await expect(resolveEvidenceBoundReviewPolicy({
      ...cleanRequest(incremental),
      standardReview: incrementalReview,
      completedPasses: 2,
    }, {
      ...evidence,
      sources: ["codex-pr"],
      maxPasses: 3,
    })).resolves.toMatchObject({
      state: "pass-complete",
      payload: { verifiedTerminalSignal: { coverageAdequate: true } },
    });
  });

  it("refuses missing, unbound, or incomplete approved finding sets", async () => {
    const result = findingsHostedResult(["major", "minor"]);
    await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
      ...dependencies(result),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).rejects.toThrow(/no approved disposition record/u);

    const incomplete = approvedRecord(result, [{
      sourceVerification: "verified",
      verifiedSeverity: "major",
      disposition: "fix",
    }]);
    await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
      ...dependencies(result, incomplete),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).rejects.toThrow(/do not match the immutable producer result/u);

    const unrelatedResult = findingsHostedResult(["major"]);
    const unrelated = approvedRecord(unrelatedResult, [{
      sourceVerification: "verified",
      verifiedSeverity: "major",
      disposition: "fix",
    }]);
    await expect(resolveEvidenceBoundReviewPolicy(findingsRequest(result), {
      ...dependencies(result, unrelated),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).rejects.toThrow();
  });

  it("rejects caller-authored summaries and multi-producer terminal assertions", async () => {
    const result = findingsHostedResult(["major"]);
    const request = findingsRequest(result);
    await expect(resolveEvidenceBoundReviewPolicy({
      ...request,
      confirmedFindingCount: 0,
      maxConfirmedSeverity: null,
      materialFix: false,
    }, {
      ...dependencies(result),
      sources: ["codex-pr"],
      maxPasses: 2,
    })).rejects.toThrow(/unrecognized key/iu);
    await expect(resolveEvidenceBoundReviewPolicy({
      ...request,
      attempts: [
        {
          sourceId: "coderabbit-pr",
          outcome: "findings",
          reviewOperationId: "hosted/attempt-other",
        },
        ...request.attempts,
      ],
    }, {
      ...dependencies(result, approvedRecord(result, [{
        sourceVerification: "verified",
        verifiedSeverity: "major",
        disposition: "fix",
      }])),
      sources: ["coderabbit-pr", "codex-pr"],
      maxPasses: 2,
    })).rejects.toThrow(/no source may be attempted after a non-fall-through outcome/u);
  });
});

