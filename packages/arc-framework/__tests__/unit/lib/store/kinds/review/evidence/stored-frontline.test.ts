import { expect, it } from "vitest";
import {
  candidateMemberEvidence,
  frontlineActiveStandardEvidence,
  frontlineDispositionEvidence,
  frontlinePolicyEvidence,
  uncountedFrontlinePassEvidence,
} from "../../../../../../fixtures/stored-frontline/evidence.js";
import { decodeReviewEvidence } from "../../../../../../../src/lib/store/kinds/review/evidence/index.js";
import { sourceDiagnostic } from "../../../../../../../src/scripts/review-gate/policy/review-source-eligibility.js";

it.each([
  ["frontline disposition binding", frontlineDispositionEvidence],
  ["Candidate-owned member binding", candidateMemberEvidence],
  ["standard policy request with frontline active", frontlineActiveStandardEvidence],
] as const)("reads the saved %s", (_name, { bytes, expected }) => {
  expect(decodeReviewEvidence(bytes)).toStrictEqual({ success: true, data: expected });
});

it("reads a saved frontline policy request and checks its terminal pass without a registered source", () => {
  expect(decodeReviewEvidence(frontlinePolicyEvidence.bytes)).toStrictEqual({
    success: true, data: frontlinePolicyEvidence.expected,
  });
  expect(decodeReviewEvidence(uncountedFrontlinePassEvidence.bytes)).toStrictEqual({
    success: false,
    error: "responsePolicyRequest.completedPasses: completedPasses must include the completed terminal pass",
  });
  expect(sourceDiagnostic("coderabbit-cli", "frontline", "whole-target", null)).toMatchObject({ code: "unknown-source" });
});
