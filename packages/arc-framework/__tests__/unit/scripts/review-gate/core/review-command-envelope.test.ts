import { describe, expect, it } from "vitest";

import {
  ReviewChunkingResolveEnvelopeSchema,
  LocalAttestEnvelopeSchema,
  LocalPrepareEnvelopeSchema,
  LocalResumeEnvelopeSchema,
  ReduceEnvelopeSchema,
  RespondEnvelopeSchema,
  ReviewCommandErrorEnvelopeSchema,
  type ReviewCommandMode,
} from "../../../../../src/scripts/review-gate/core/review-command-envelope.js";
import {
  createDispositionSet,
  proposeDispositionSet,
} from "../../../../../src/scripts/review-gate/core/dispositions.js";
import {
  projectLocalReviewGuidance,
} from "../../../../../src/scripts/review-gate/policy/local-review-guidance.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../../helpers/schema-assertion.js";

const digest: `sha256:${string}` = `sha256:${"a".repeat(64)}`;
const target = {
  schemaVersion: 2,
  semanticsVersion: "review-gate/v2",
  kind: "change-set",
  repositoryId: "repo-1",
  baseRef: "main",
  diffBaseSha: "a".repeat(40),
  diffBaseTree: "b".repeat(40),
  headSha: "c".repeat(40),
  headTree: "d".repeat(40),
  targetId: digest,
} as const;
const header = (mode: ReviewCommandMode) => ({ schemaVersion: 1 as const, mode, diagnostics: [] });
const guidance = projectLocalReviewGuidance();
const request = {
  schemaVersion: 2,
  semanticsVersion: "review-gate/v2",
  repositoryId: target.repositoryId,
  targetId: target.targetId,
  requirementId: digest,
  lineageId: digest,
  logicalPass: 1,
  carrier: {
    kind: "local-change-set",
    adapterId: "git-local",
    changeRequestId: null,
  },
  authorIdentity: "author-1",
  evaluatorIdentity: "evaluator-1",
  generation: 0,
  requestMechanism: "local-attestation",
  requestId: digest,
} as const;
const reviewerPayload = {
  schemaVersion: 1,
  reviewRoot: "/tmp/review-root",
  diffBaseSha: target.diffBaseSha,
  headSha: target.headSha,
  sourceRef: "source/1",
  sourceDigest: digest,
  guidance: guidance.projection,
  guidanceDigest: guidance.guidanceDigest,
  reviewerInstructions: guidance.reviewerInstructions,
} as const;
const localResult = {
  status: "partial" as const,
  result: "clean" as const,
  repositoryId: target.repositoryId,
  targetId: digest,
  headSha: target.headSha,
  headTree: target.headTree,
  rubricVersion: "standard-review/v1",
  rubricDigest: digest,
  sourceDigest: digest,
  guidanceDigest: digest,
  evaluatorIdentity: "evaluator-1",
  reviewRunId: "run-1",
  applicabilityId: null,
  findings: [],
};
const dispositionProposal = proposeDispositionSet(createDispositionSet({
  schemaVersion: 2,
  semanticsVersion: "review-gate/v2",
  targetId: target.targetId,
  producerId: "review-operation",
  resultDigest: digest,
  policyVersion: digest,
  rubricVersion: "standard-review/v1",
  rubricDigest: digest,
  proposedBy: "arc-cli/0.1.0",
  proposedVerification: "full",
  findings: [{
    findingId: "finding-1",
    sourceIdentity: "evaluator-1",
    locus: "src/index.ts:1",
    sourceVerification: "verified",
    verificationRefs: ["source:src/index.ts:1"],
    reportedSeverity: "major",
    verifiedSeverity: "major",
    disposition: "fix",
    gating: "blocking",
    rationale: "The source supports this finding.",
    recommendation: "Apply the fix.",
    openQuestions: [],
  }],
}));
const dispositionReportText = "Verification: full\n\nFinding F1: The source supports this finding.";
const dispositionEvidenceText = "Evidence\n- F1 · src/index.ts:7 · verified at source:src/index.ts:7";
const approvalPolicyBinding = {
  lane: "standard",
  headSha: target.headSha,
  pullRequest: null,
  scopeMode: "whole-target",
  completedPasses: 1,
  finalAttempt: { outcome: "findings", reviewOperationId: "local-1" },
} as const;
const provisionalPassAssessment = {
  status: "provisional",
  lane: "standard",
  admittedLogicalPass: 2, ceilingPassCount: 2,
  configuredMaxPasses: 2,
  proposedSignal: { confirmedFindingCount: 1, maxConfirmedSeverity: "major", materialFix: true },
  capPosition: "at-ceiling",
  fixConsequence: { kind: "ceiling-decision" },
  potentialStopReason: "cap-exhausted",
  nextPassAuthority: "none",
  summaryText: "Provisional pass 2 of 2; approval and response are pending; no next-pass authority.",
  positionText: "Standard code review — pass 2 (limit reached), Codex (hosted)",
  nextActivityText: "another complete pass, which needs a ceiling decision",
} as const;

function responseWithFixConsequence(kind: "review-off" | "lane-closes") {
  return {
    ...header("review-respond"),
    state: "awaiting-approval", nextAction: "obtain-approval",
    payload: {
      operationId: "local-1", proposal: dispositionProposal, showReportWhole: "Show it whole.",
      dispositionReportText, dispositionEvidenceText, approvalPolicyBinding,
      provisionalPassAssessment: {
        ...provisionalPassAssessment, fixConsequence: { kind }, potentialStopReason: null,
        summaryText: "Approving a FIX moves the head. No further review runs at the fixed head.",
        nextActivityText: "no further review",
      },
    },
  };
}

describe("review command envelopes", () => {
  it.each([
    [ReviewChunkingResolveEnvelopeSchema, {
      ...header("review-chunking-resolve"),
      state: "disabled", nextAction: "none", payload: { target },
    }],
    [ReviewChunkingResolveEnvelopeSchema, {
      ...header("review-chunking-resolve"),
      state: "below-threshold", nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 2, files: 1 },
        thresholds: { lines: 10, files: 5 },
      },
    }],
    [ReviewChunkingResolveEnvelopeSchema, {
      ...header("review-chunking-resolve"),
      state: "consider-chunks", nextAction: "select-review-scope",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
        remedy: "review-chunks",
        recommendedActionText: "Consider cohesive review chunks.",
      },
    }],
    [ReviewChunkingResolveEnvelopeSchema, {
      ...header("review-chunking-resolve"),
      state: "scope-selected", nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
      },
    }],
    [ReviewChunkingResolveEnvelopeSchema, {
      ...header("review-chunking-resolve"),
      state: "evidence-unavailable", nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
      },
    }],
    [ReviewChunkingResolveEnvelopeSchema, {
      ...header("review-chunking-resolve"),
      state: "delivery-bound", nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
        planId: "plan-1",
        remedy: "continue-bound-delivery",
        recommendedActionText: "Continue through the bound delivery plan.",
      },
    }],
    [LocalPrepareEnvelopeSchema, {
      ...header("review-local-prepare"),
      state: "exempt", nextAction: "none", payload: {},
    }],
    [LocalPrepareEnvelopeSchema, {
      ...header("review-local-prepare"),
      state: "review-complete", nextAction: "reduce",
      payload: { operationId: "local-1", persistedVersion: 1, target },
    }],
    [LocalPrepareEnvelopeSchema, {
      ...header("review-local-prepare"),
      state: "ready", nextAction: "launch-review",
      payload: {
        operationId: "local-1", persistedVersion: 1, target, request,
        reviewerPayload, sourceRef: "source/1", sourceDigest: digest,
      },
    }],
    [LocalPrepareEnvelopeSchema, {
      ...header("review-local-prepare"),
      state: "unavailable", nextAction: "operator-repair", payload: {},
    }],
    [LocalPrepareEnvelopeSchema, {
      ...header("review-local-prepare"),
      state: "stale-target", nextAction: "prepare-current-target",
      payload: { attemptedTarget: target, currentTarget: target },
    }],
    [RespondEnvelopeSchema, {
      ...header("review-respond"),
      state: "awaiting-approval", nextAction: "obtain-approval",
      payload: {
        operationId: "local-1", proposal: dispositionProposal, showReportWhole: "Show it whole.",
        dispositionReportText, dispositionEvidenceText,
        provisionalPassAssessment, approvalPolicyBinding,
      },
    }],
    [RespondEnvelopeSchema, {
      ...header("review-respond"),
      state: "settled", nextAction: "reduce",
      payload: { operationId: "local-1", dispositionRecordRef: "disposition/1", dispositionReportText },
    }],
    [RespondEnvelopeSchema, {
      ...header("review-respond"),
      state: "settled", nextAction: "continue-review",
      payload: { operationId: "hosted/1", dispositionRecordRef: "disposition/1", dispositionReportText },
    }],
    [RespondEnvelopeSchema, {
      ...header("review-respond"),
      state: "stale-target", nextAction: "prepare-current-target",
      payload: { operationId: "local-1", attemptedTarget: target, currentTarget: target },
    }],
    [ReduceEnvelopeSchema, {
      ...header("review-reduce"),
      state: "retryable", nextAction: "retry",
      payload: {
        operationId: "local-1", persistedVersion: 1, currentTarget: target,
        retryCommand: "local-attest", requestRef: "request/1",
      },
    }],
    [LocalResumeEnvelopeSchema, {
      ...header("review-local-resume"),
      state: "suspended", nextAction: "wait",
      payload: { operationId: "local-1", persistedVersion: 1, currentTarget: target },
    }],
  ] as const)("accepts legal state/action pairs", (schema, envelope) => {
    expect(schema.parse(envelope)).toEqual(envelope);
  });

  it.each([
    ["disabled thresholds below threshold", {
      state: "below-threshold",
      nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 0, files: 0 },
        thresholds: { lines: 0, files: 0 },
      },
    }],
    ["tripped metrics below threshold", {
      state: "below-threshold",
      nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 10, files: 1 },
        thresholds: { lines: 10, files: 5 },
      },
    }],
    ["disabled thresholds requesting chunks", {
      state: "consider-chunks",
      nextAction: "select-review-scope",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 0, files: 0 },
        tripped: ["lines"],
        remedy: "review-chunks",
        recommendedActionText: "Invalid.",
      },
    }],
    ["duplicate tripped dimensions", {
      state: "consider-chunks",
      nextAction: "select-review-scope",
      payload: {
        target,
        metrics: { lines: 10, files: 1 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "lines"],
        remedy: "review-chunks",
        recommendedActionText: "Invalid.",
      },
    }],
    ["incomplete tripped dimensions", {
      state: "consider-chunks",
      nextAction: "select-review-scope",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines"],
        remedy: "review-chunks",
        recommendedActionText: "Invalid.",
      },
    }],
    ["remedy on a silent arm", {
      state: "scope-selected",
      nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
        remedy: "review-chunks",
      },
    }],
    ["delivery remedy on the chunking arm", {
      state: "consider-chunks",
      nextAction: "select-review-scope",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
        remedy: "continue-bound-delivery",
        recommendedActionText: "Invalid.",
      },
    }],
    ["delivery remedy without precomposed text", {
      state: "delivery-bound",
      nextAction: "continue-review",
      payload: {
        target,
        metrics: { lines: 10, files: 5 },
        thresholds: { lines: 10, files: 5 },
        tripped: ["lines", "files"],
        planId: "plan-1",
        remedy: "continue-bound-delivery",
      },
    }],
  ] as const)("rejects impossible review chunking envelope: %s", (_name, variant) => {
    expect(() => ReviewChunkingResolveEnvelopeSchema.parse({
      ...header("review-chunking-resolve"),
      ...variant,
    })).toThrow();
  });

  it.each([
    ["a material fix of a minor maximum", {
      proposedSignal: { confirmedFindingCount: 1, maxConfirmedSeverity: "minor", materialFix: true },
    }],
    ["a ceiling stop without a ceiling decision", {
      proposedSignal: { confirmedFindingCount: 1, maxConfirmedSeverity: "major", materialFix: false },
      fixConsequence: { kind: "lane-closes" },
    }],
    ["a material fix at the ceiling without a stop", { potentialStopReason: null }],
    ["a next pass at the ceiling", {
      fixConsequence: { kind: "next-pass", coverage: "complete" },
      potentialStopReason: null,
    }],
    ["a ceiling decision below the ceiling", { admittedLogicalPass: 1, ceilingPassCount: 1, capPosition: "below-ceiling" }],
  ] as const)("rejects a provisional pass assessment carrying %s", (_name, change) => {
    expect(() => RespondEnvelopeSchema.parse({
      ...header("review-respond"),
      state: "awaiting-approval", nextAction: "obtain-approval",
      payload: {
        operationId: "local-1", proposal: dispositionProposal, showReportWhole: "Show it whole.",
        dispositionReportText, dispositionEvidenceText,
        provisionalPassAssessment: { ...provisionalPassAssessment, ...change }, approvalPolicyBinding,
      },
    })).toThrow();
  });

  it("accepts review off with a material fix", () => {
    expect(assertSchemaAccepts(RespondEnvelopeSchema, responseWithFixConsequence("review-off")))
      .toMatchObject({ payload: { provisionalPassAssessment: { fixConsequence: { kind: "review-off" } } } });
  });

  it("still rejects a material fix that closes the lane", () => {
    assertSchemaRefuses(RespondEnvelopeSchema, responseWithFixConsequence("lane-closes"),
      ["payload", "provisionalPassAssessment", "fixConsequence"]);
  });

  it("accepts a ceiling decision for a fix that is not material", () => {
    expect(RespondEnvelopeSchema.parse({
      ...header("review-respond"),
      state: "awaiting-approval", nextAction: "obtain-approval",
      payload: {
        operationId: "local-1", proposal: dispositionProposal, showReportWhole: "Show it whole.",
        dispositionReportText, dispositionEvidenceText,
        provisionalPassAssessment: {
          ...provisionalPassAssessment,
          proposedSignal: { confirmedFindingCount: 1, maxConfirmedSeverity: "minor", materialFix: false },
        },
        approvalPolicyBinding,
      },
    })).toMatchObject({ payload: { provisionalPassAssessment: { potentialStopReason: "cap-exhausted" } } });
  });

  it("rejects an impossible state/action pair", () => {
    expect(() => LocalPrepareEnvelopeSchema.parse({
      ...header("review-local-prepare"),
      state: "exempt",
      nextAction: "launch-review",
      payload: {},
    })).toThrow();
  });

  it("rejects an untyped local review request", () => {
    expect(() => LocalPrepareEnvelopeSchema.parse({
      ...header("review-local-prepare"),
      state: "ready",
      nextAction: "launch-review",
      payload: {
        operationId: "local-1",
        persistedVersion: 1,
        target,
        request: {},
        reviewerPayload,
        sourceRef: "source/1",
        sourceDigest: digest,
      },
    })).toThrow();
  });

  it("rejects an untyped local reviewer payload", () => {
    expect(() => LocalPrepareEnvelopeSchema.parse({
      ...header("review-local-prepare"),
      state: "ready",
      nextAction: "launch-review",
      payload: {
        operationId: "local-1",
        persistedVersion: 1,
        target,
        request,
        reviewerPayload: {},
        sourceRef: "source/1",
        sourceDigest: digest,
      },
    })).toThrow();
  });

  it("rejects a caller-supplied rubric augmentation from a command payload", () => {
    expect(() => LocalPrepareEnvelopeSchema.parse({
      ...header("review-local-prepare"),
      state: "ready",
      nextAction: "launch-review",
      payload: {
        operationId: "local-1",
        persistedVersion: 1,
        target,
        request,
        reviewerPayload,
        sourceRef: "source/1",
        sourceDigest: digest,
        reviewAugmentation: { rubricId: "security-audit/v1", dimensions: [] },
      },
    })).toThrow();
  });

  it.each([
    localResult,
    { ...localResult, status: "failed", result: null },
    { ...localResult, status: "complete", result: null },
  ])("admits not-attestable only for non-terminal evidence %#", (result) => {
    expect(LocalAttestEnvelopeSchema.parse({
      ...header("review-local-attest"),
      state: "not-attestable",
      nextAction: "rerun-review",
      payload: { operationId: "local-1", persistedVersion: 1, result },
    })).toMatchObject({ state: "not-attestable" });
  });

  it("rejects a complete terminal result from the not-attestable envelope", () => {
    expect(() => LocalAttestEnvelopeSchema.parse({
      ...header("review-local-attest"),
      state: "not-attestable",
      nextAction: "rerun-review",
      payload: {
        operationId: "local-1",
        persistedVersion: 1,
        result: { ...localResult, status: "complete" },
      },
    })).toThrow();
  });

  it("rejects success-only fields on every strict error variant", () => {
    for (const code of ["invalid-input", "corrupt-state", "unexpected-failure"] as const) {
      const error = {
        ...header("review-local-prepare"),
        error: { code, message: "cannot continue" },
      };
      expect(ReviewCommandErrorEnvelopeSchema.parse(error)).toEqual(error);
      for (const forbidden of [
        { state: "ready" },
        { nextAction: "launch-review" },
        { payload: {} },
      ]) {
        expect(() => ReviewCommandErrorEnvelopeSchema.parse({ ...error, ...forbidden })).toThrow();
      }
    }
  });

  it("carries repository preconditions as typed invalid-input diagnostics", () => {
    const error = {
      ...header("review-local-prepare"),
      diagnostics: [{
        code: "repository-precondition",
        message: "working tree must be clean",
        precondition: "clean-worktree",
      }],
      error: { code: "invalid-input", message: "repository precondition failed" },
    };
    expect(ReviewCommandErrorEnvelopeSchema.parse(error)).toEqual(error);
  });

  it("lets an invalid-input or corrupt-state refusal carry a replay remedy, and no other failure", () => {
    const remedy = {
      invariant: "A verified fix is recorded only against the clean committed head that contains it.",
      text: "Commit the fix, then replay the response: `arc review respond -`.",
      argv: ["arc", "review", "respond", "-"],
      stdin: { schemaVersion: 1 },
    };
    const refusal = {
      ...header("review-respond"),
      error: { code: "invalid-input", message: "dirty-worktree" },
      remedy,
    };
    const corrupt = { ...refusal, error: { code: "corrupt-state", message: "the durable record is unreadable" } };
    expect(ReviewCommandErrorEnvelopeSchema.parse(refusal)).toEqual(refusal);
    expect(ReviewCommandErrorEnvelopeSchema.parse(corrupt)).toEqual(corrupt);
    expect(ReviewCommandErrorEnvelopeSchema.parse({ ...corrupt, ...header("review-reduce") }))
      .toEqual({ ...corrupt, ...header("review-reduce") });
    expect(() => ReviewCommandErrorEnvelopeSchema.parse({
      ...refusal,
      error: { code: "unexpected-failure", message: "the review failed" },
    })).toThrow();
  });
});
