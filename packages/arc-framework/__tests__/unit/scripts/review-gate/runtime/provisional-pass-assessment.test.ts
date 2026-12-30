/** Provisional ceiling position follows counted coverage rather than the attempt ordinal. */
import { describe, expect, it } from "vitest";
import { provisionalPassFactsFixture } from "../../../../fixtures/provisional-pass-facts.js";
import { findingsHostedResult, approvedRecord } from "../../../../fixtures/review-response-proof.js";
import { proposeDispositionSet } from "../../../../../src/scripts/review-gate/core/dispositions.js";
import { projectProvisionalPassAssessment } from "../../../../../src/scripts/review-gate/runtime/provisional-pass-assessment.js";
import { ProvisionalPassAssessmentSchema } from "../../../../../src/scripts/review-gate/core/provisional-pass-assessment.js";

const assessment = {
  status: "provisional", lane: "standard", admittedLogicalPass: 5, ceilingPassCount: 2, configuredMaxPasses: 2,
  proposedSignal: { confirmedFindingCount: 1, maxConfirmedSeverity: "major", materialFix: false },
  capPosition: "at-ceiling", fixConsequence: { kind: "no-fix" }, potentialStopReason: null,
  nextPassAuthority: "none", summaryText: "Complete pass count remains two after three fix checks.",
  positionText: "Standard code review — fix check, round 3 since pass 2 (limit reached), Codex (hosted)",
  nextActivityText: null,
};

describe("provisional ceiling facts", () => {
  it("keeps the ceiling position unchanged after fix checks", () => {
    expect(ProvisionalPassAssessmentSchema.parse(assessment)).toMatchObject({ ceilingPassCount: 2, capPosition: "at-ceiling" });
    expect(ProvisionalPassAssessmentSchema.safeParse({ ...assessment, capPosition: "above-ceiling" }).success).toBe(false);
  });

  it("admits incremental follow-up at the ceiling and still refuses complete follow-up", () => {
    const followUp = { ...assessment, proposedSignal: { ...assessment.proposedSignal, materialFix: true } };
    expect(ProvisionalPassAssessmentSchema.parse({ ...followUp,
      fixConsequence: { kind: "next-pass", coverage: "incremental-when-proven" } }).fixConsequence.kind).toBe("next-pass");
    expect(ProvisionalPassAssessmentSchema.safeParse({ ...followUp,
      fixConsequence: { kind: "next-pass", coverage: "complete" } }).success).toBe(false);
    expect(ProvisionalPassAssessmentSchema.parse({ ...followUp, fixConsequence: { kind: "ceiling-decision" },
      potentialStopReason: "cap-exhausted" }).potentialStopReason).toBe("cap-exhausted");
  });
});


it.each((["complete", "incremental"] as const).flatMap(coverage =>
  [true, false].map(chainAdequate => ({ coverage, chainAdequate, ceiling: chainAdequate ? 2 : 3 }))))(
  "projects $coverage coverage from the complete count with adequate chain=$chainAdequate", ({ coverage, chainAdequate, ceiling }) => {
  const original = findingsHostedResult(["major"]);
  const logicalPass = coverage === "complete" ? 5 : 6;
  const result = { ...original, admission: { ...original.admission, logicalPass,
    requestedCoverage: coverage, effectiveCoverage: coverage,
    ...(coverage === "incremental" ? { correctionScope: { schemaVersion: 1 as const,
      predecessorProducerId: "complete-look-five", predecessorHeadSha: "b".repeat(40),
      basisHeadSha: "b".repeat(40), headSha: original.target.headSha, requiredFindings: [] } } : {}) } };
  const approved = approvedRecord(result, [{ sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" }]);
  const proposal = proposeDispositionSet(approved.approvedDispositionLineage[0]!.approvedDisposition.dispositionSet);
  const projected = projectProvisionalPassAssessment({ proposal, result, lane: "standard", admittedLogicalPass: logicalPass,
    configuredMaxPasses: ceiling,
    standardFacts: provisionalPassFactsFixture({ completePasses: 2, ceiling, chainAdequate,
      fixChecksSinceLastComplete: coverage === "complete" ? [] : [3, 4, 5, 6].map(pass => ({
        producerId: pass === 6 ? result.producerId : `fix-check-${pass}`, logicalPass: pass,
        coverage: "fix-check", outcome: "findings" })) }) });
  expect(projected).toMatchObject({ admittedLogicalPass: logicalPass, ceilingPassCount: 2,
    capPosition: chainAdequate ? "at-ceiling" : "below-ceiling" });
  const position = `Standard code review — ${coverage === "complete" ? "" : "fix check, round 4, "}complete passes 2 of ${ceiling}`
    + `${chainAdequate ? " (limit reached)" : ""}, Codex (hosted)`;
  expect(projected.summaryText).toContain(`${position}. `);
  expect(projected.summaryText).not.toContain(`pass ${logicalPass}`);
  expect(projected.summaryText).toContain(!chainAdequate ? "needs another standard complete pass"
    : coverage === "complete" ? "needs a fix check, round 1" : "needs a fix check, round 5");
  expect(projected.positionText).toBe(position);
  expect(projected.nextActivityText).toBe(!chainAdequate ? "another standard complete pass"
    : `fix check, round ${coverage === "complete" ? 1 : 5}, where its chain is proven`);
});

it("marks a pass past the configured limit as over it with the count against the ceiling", () => {
  const original = findingsHostedResult(["major"]);
  const result = { ...original, admission: { ...original.admission, logicalPass: 12 } };
  const approved = approvedRecord(result, [{ sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" }]);
  const proposal = proposeDispositionSet(approved.approvedDispositionLineage[0]!.approvedDisposition.dispositionSet);
  const projected = projectProvisionalPassAssessment({ proposal, result, lane: "standard",
    admittedLogicalPass: result.admission.logicalPass, configuredMaxPasses: 2,
    standardFacts: provisionalPassFactsFixture({ completePasses: 3, ceiling: 2 }) });
  expect(projected.capPosition).toBe("above-ceiling");
  expect(projected.positionText).toBe("Standard code review — complete passes 3 of 2 (over limit), Codex (hosted)");
  expect(projected.summaryText).not.toMatch(/pass (?:12|13)\b/u);
});
