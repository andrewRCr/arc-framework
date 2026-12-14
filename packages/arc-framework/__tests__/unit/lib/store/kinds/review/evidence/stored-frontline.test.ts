import { expect, it } from "vitest";
import {
  candidateMemberEvidence,
  frontlineActiveStandardEvidence,
  frontlineDispositionEvidence,
  frontlinePolicyEvidence,
  uncountedFrontlinePassEvidence,
} from "../../../../../../fixtures/stored-frontline/evidence.js";
import { decodeReviewEvidence } from "../../../../../../../src/lib/store/kinds/review/evidence/index.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../../../../../../../src/scripts/review-gate/policy/review-source-eligibility.js";

it.each([
  ["frontline disposition binding", frontlineDispositionEvidence],
  ["Candidate-owned member binding", candidateMemberEvidence],
  ["frontline policy request with a ceiling override", frontlinePolicyEvidence],
  ["standard policy request with frontline active", frontlineActiveStandardEvidence],
] as const)("reads the saved %s", (_name, { bytes, expected }) => {
  expect(decodeReviewEvidence(bytes)).toStrictEqual({ success: true, data: expected });
});

it("refuses an uncounted terminal frontline pass without a registered source", () => {
  const sourceId = "coderabbit-cli";
  const capability = Object.getOwnPropertyDescriptor(REVIEW_SOURCE_CAPABILITIES, sourceId);
  try {
    expect(Reflect.deleteProperty(REVIEW_SOURCE_CAPABILITIES, sourceId)).toBe(true);
    expect(decodeReviewEvidence(frontlinePolicyEvidence.bytes)).toStrictEqual({
      success: true, data: frontlinePolicyEvidence.expected,
    });
    expect(decodeReviewEvidence(uncountedFrontlinePassEvidence.bytes)).toStrictEqual({
      success: false,
      error: "responsePolicyRequest.completedPasses: completedPasses must include the completed terminal pass",
    });
  } finally {
    if (capability !== undefined) Object.defineProperty(REVIEW_SOURCE_CAPABILITIES, sourceId, capability);
  }
});
