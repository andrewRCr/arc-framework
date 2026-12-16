import { describe, expect, it } from "vitest";
import { ReviewOutcomeSchema } from "../../../../../../../src/lib/store/kinds/review/outcome/schema.js";
import { reviewOutcomeResultDigest, reviewOutcomeDispositionContext } from
  "../../../../../../../src/lib/store/kinds/review/outcome/result.js";
import { dispositionSourceContextForResult } from
  "../../../../../../../src/scripts/review-gate/core/review-result-disposition.js";
import type { RecordedEvaluatorDisclosure } from
  "../../../../../../../src/scripts/review-gate/core/evaluator-disclosure.js";
import { acceptedDisclosure, recordedDisclosure } from "../../../../../../fixtures/evaluator-disclosure.js";
import { createLocalContinuationFixture } from "../../../../../../fixtures/local-review-continuation.js";

import { frontlineCleanOutcome } from "../../../../../../fixtures/stored-frontline/outcomes-and-decisions.js";

async function concludedLocalReview(disclosure?: RecordedEvaluatorDisclosure) {
  const fixture = await createLocalContinuationFixture();
  const state = fixture.original;
  const receipt = await fixture.conclude(state, "findings", disclosure);
  const result = await fixture.resultReader.readResult(state.operationId);
  const attempt = fixture.laneProgress()?.attempts.find(({ attemptId }) => attemptId === state.operationId);
  if (attempt?.local === undefined) throw new Error("expected local lane attempt");
  const outcome = ReviewOutcomeSchema.parse({ schemaVersion: 1, attemptId: state.operationId,
    lane: "standard", lineage: state.lineage, logicalPass: state.logicalPass, retryGeneration: state.retryGeneration,
    source: { kind: "local", sourceId: state.laneSourceId }, target: state.target, requirement: state.requirement,
    requestedCoverage: attempt.local.requestedCoverage, effectiveCoverage: attempt.local.effectiveCoverage,
    outcome: "findings", findings: receipt.findings, endedAt: "2026-10-19T13:00:00Z",
    local: { ...attempt.local, request: state.request, attestation: state.attestation,
      policyVersion: state.policyVersion, policyBindingDigest: state.policyBindingDigest,
      attestationRuntimeKind: state.attestationRuntimeKind, sourceDigest: state.sourceDigest,
      guidanceDigest: state.guidanceDigest, receipt } });
  return { result, outcome };
}

describe("portable result identities", () => {
  it("reproduces the production local reader's digest and approval context from stored facts alone", async () => {
    const { result, outcome } = await concludedLocalReview();
    expect(reviewOutcomeResultDigest(outcome)).toBe(result.resultDigest);
    expect(reviewOutcomeDispositionContext(outcome)).toEqual(dispositionSourceContextForResult(result));
  });

  it("keeps the digests of a receipt recorded without a disclosure", async () => {
    const { result, outcome } = await concludedLocalReview();
    const recorded = "sha256:f0be0954dc506d1191c720285ba2da59f53fedb21296793e467d1f258e9cf7f6";
    expect([result.resultDigest, reviewOutcomeResultDigest(outcome)]).toEqual([recorded, recorded]);
  });

  it("covers the disclosure, its label and its acceptance with both digests", async () => {
    const { statements } = acceptedDisclosure();
    const digests = await Promise.all([
      undefined,
      recordedDisclosure(),
      recordedDisclosure({ sessionFiles: [{ name: "AGENTS.md", origins: ["harness"] }] }),
      { ...recordedDisclosure(), contributors: [{ reviewRunId: "chunk-1", statements: recordedDisclosure().statements }] },
      { ...acceptedDisclosure(), statements: recordedDisclosure().statements,
        contributors: [{ reviewRunId: "chunk-1", statements }] },
      acceptedDisclosure(),
      acceptedDisclosure({ acceptedBy: "owner-2" }),
    ].map(async (disclosure) => {
      const { result, outcome } = await concludedLocalReview(disclosure);
      expect(reviewOutcomeResultDigest(outcome)).toBe(result.resultDigest);
      return result.resultDigest;
    }));
    expect(new Set(digests).size).toBe(digests.length);
  });

  it("retains the original digest and binding from a stored outcome", () => {
    const outcome = ReviewOutcomeSchema.parse(JSON.parse(frontlineCleanOutcome.bytes));
    const { frontline, attemptId } = frontlineCleanOutcome.expected;
    expect(reviewOutcomeResultDigest(outcome)).toBe(frontline.outcomeDigest);
    expect(reviewOutcomeDispositionContext(outcome)).toMatchObject({ producerId: attemptId,
      frontlineBinding: { operationId: attemptId, sourceBindingId: frontline.sourceBindingId,
        outcomeDigest: frontline.outcomeDigest } });
  });
});
