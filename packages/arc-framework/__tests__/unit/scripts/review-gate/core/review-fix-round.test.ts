/** the reference that carries one fix round, and the answers it carries */
import { describe, expect, it } from "vitest";
import {
  bindReviewFixRound, fixRoundAnswers, parseReviewFixRound, ReviewFixRoundError, ReviewFixRoundReferenceSchema, ReviewFixRoundSchema,
} from "../../../../../src/scripts/review-gate/core/review-fix-round.js";
import { ReviewAskReplyError } from "../../../../../src/scripts/review-gate/core/review-response-ask.js";

const owner = { type: "work-item" as const, name: "fixed-unit", uid: "5f0d3c1e-2b7a-4c55-9a51-3a6f1d2c9e10" };
const round = ReviewFixRoundSchema.parse({
  repositoryId: "repository-1", owner,
  code: { source: { kind: "attested-local" as const, receiptRef: "receipt-1" }, dispositionSetId: `sha256:${"a".repeat(64)}` },
  criteria: { pass: 2, findingIds: ["coverage:F1"] },
  answers: [{ fixId: "report:F1", shippedOutcomeChanged: true, addsDeferral: false }],
});

describe("the fix round reference", () => {
  it("reads back the round it binds", () => {
    const reference = bindReviewFixRound(round);
    expect(ReviewFixRoundReferenceSchema.safeParse(reference).success).toBe(true);
    expect(parseReviewFixRound(reference)).toEqual(round);
  });

  it("carries that no local reader can run, and reads a reference bound without the judgment", () => {
    const judged = { ...round, localCodeReaderUnavailable: true as const };
    expect(parseReviewFixRound(bindReviewFixRound(judged))).toEqual(judged);
    expect(parseReviewFixRound(bindReviewFixRound(round))).not.toHaveProperty("localCodeReaderUnavailable");
  });

  it("refuses a value no response bound, naming what it saw", () => {
    for (const value of ["arc-review-fix-round:v1:%7B", "arc-review-operation:v1:%7B%7D",
      bindReviewFixRound(round).replace("repository-1", "")]) {
      const read = () => parseReviewFixRound(value);
      expect(read).toThrow(ReviewFixRoundError);
      expect(read).toThrow(/Supply the fixRound the approving response printed/u);
    }
    expect(() => bindReviewFixRound({ repositoryId: round.repositoryId, owner: round.owner })).toThrow();
  });
});

describe("the answers a fix round carries", () => {
  it("names each published fix by its finding", () => {
    expect(fixRoundAnswers([
      { read: "code", findingId: "report:F1", shippedOutcomeChanged: true, addsDeferral: false },
      { read: "criteria", findingId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: true },
    ])).toEqual([
      { fixId: "report:F1", shippedOutcomeChanged: true, addsDeferral: false },
      { fixId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: true },
    ]);
    expect(fixRoundAnswers(undefined)).toBeUndefined();
  });

  it("refuses a finding answered for both reads before either answer is lost", () => {
    const both = () => fixRoundAnswers([
      { read: "code", findingId: "shared:F1", shippedOutcomeChanged: true, addsDeferral: false },
      { read: "criteria", findingId: "shared:F1", shippedOutcomeChanged: true, addsDeferral: false },
    ]);
    expect(both).toThrow(ReviewAskReplyError);
    expect(both).toThrow(/shared:F1 is fixed by both the code and the criteria read/u);
  });
});
