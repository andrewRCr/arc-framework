import { describe, expect, it } from "vitest";

import { parseReviewOutcome } from "../../../../../../../src/lib/store/kinds/review/outcome/parser.js";
import { reviewOutcomeMatchesDispositionSet } from "../../../../../../../src/lib/store/kinds/review/outcome/result.js";
import { privateMemberEvidenceFixture } from "../../../../../../fixtures/review-evidence.js";
import { frontlineCleanOutcome } from "../../../../../../fixtures/stored-frontline/outcomes-and-decisions.js";

describe("portable frontline source identity", () => {
  it.each([undefined, "not-a-digest"])("refuses the source-binding digest %s", sourceBindingId => {
    const value = frontlineCleanOutcome.expected;
    expect(parseReviewOutcome(JSON.stringify({ ...value, frontline: { ...value.frontline, sourceBindingId } })))
      .toBeNull();
  });

  it("matches an approved set to the saved source and response identity", () => {
    const { outcome, value } = privateMemberEvidenceFixture();
    const parsed = parseReviewOutcome(JSON.stringify(outcome));
    if (parsed?.frontline === undefined) throw new Error("Expected a stored frontline producer");
    expect(parsed.frontline.responseBinding).toEqual(outcome.frontline?.responseBinding);
    expect(parsed.frontline.admission.frontlineReview.source).toEqual({
      sourceId: "coderabbit-cli", kind: "command", capability: null,
    });
    expect(reviewOutcomeMatchesDispositionSet(parsed, value.dispositionSet)).toBe(true);
    expect(reviewOutcomeMatchesDispositionSet(parsed, { ...value.dispositionSet,
      frontlineBinding: {
        operationId: parsed.attemptId, sourceBindingId: frontlineCleanOutcome.expected.frontline.sourceBindingId,
        outcomeDigest: parsed.frontline.outcomeDigest,
      } })).toBe(false);
  });
});
