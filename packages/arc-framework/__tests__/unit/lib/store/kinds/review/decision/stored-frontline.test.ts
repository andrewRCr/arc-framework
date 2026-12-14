import { expect, it } from "vitest";
import { frontlineSkipDecision } from "../../../../../../fixtures/stored-frontline/outcomes-and-decisions.js";
import { ReviewDecisionSchema } from "../../../../../../../src/lib/store/kinds/review/decision/index.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../../../../helpers/schema-assertion.js";

it("reads a saved frontline lane skip", () => {
  const input: unknown = JSON.parse(frontlineSkipDecision.bytes);
  expect(assertSchemaAccepts(ReviewDecisionSchema, input)).toStrictEqual(frontlineSkipDecision.expected);
});

it("refuses a lane skip for the standard lane", () => {
  const input = { ...frontlineSkipDecision.expected, lane: "standard" };
  assertSchemaRefuses(ReviewDecisionSchema, input, []);
});
