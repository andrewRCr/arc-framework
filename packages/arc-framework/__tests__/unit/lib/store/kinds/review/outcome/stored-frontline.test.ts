import { expect, it } from "vitest";
import { decodeReviewOutcome } from "../../../../../../../src/lib/store/kinds/review/outcome/parser.js";
import { localOutcome } from "../../../../../../fixtures/review-outcome.js";
import {
  frontlineCleanOutcome, frontlineFailedOutcome,
} from "../../../../../../fixtures/stored-frontline/outcomes-and-decisions.js";

it("decodes the complete stored frontline verdict", () => {
  expect(decodeReviewOutcome(frontlineCleanOutcome.bytes)).toStrictEqual({
    success: true, data: frontlineCleanOutcome.expected,
  });
});

it("decodes the stored frontline failure with its detail trimmed", () => {
  expect(decodeReviewOutcome(frontlineFailedOutcome.bytes)).toStrictEqual({
    success: true, data: frontlineFailedOutcome.expected,
  });
});

it.each([
  ["a frontline binding in the standard lane", () => ({ ...frontlineCleanOutcome.expected, lane: "standard" })],
  ["a frontline source kind with a local binding", () => {
    const value = localOutcome();
    return { ...value, source: { ...value.source, kind: "frontline" } };
  }],
  ["a local source kind in a bound frontline outcome", () => ({
    ...frontlineCleanOutcome.expected, source: { ...frontlineCleanOutcome.expected.source, kind: "local" },
  })],
])("refuses %s", (_label, outcome) => {
  expect(decodeReviewOutcome(JSON.stringify(outcome()))).toMatchObject({ success: false });
});

it.each([
  ["no source binding", () => ({ ...localOutcome(), local: undefined })],
  ["two source bindings", () => ({ ...localOutcome(), frontline: frontlineCleanOutcome.expected.frontline })],
])("refuses %s", (_label, outcome) => {
  expect(decodeReviewOutcome(JSON.stringify(outcome()))).toMatchObject({
    success: false, error: expect.stringContaining("outcome requires exactly one source binding"),
  });
});
