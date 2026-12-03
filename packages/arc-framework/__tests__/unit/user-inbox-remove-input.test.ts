import { expect, it } from "vitest";

import { UserInboxRemoveInputSchema } from "../../src/handlers/user-inbox-remove-input.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../helpers/schema-assertion.js";

const id = "12345678";
const expectedVersion = "v1:1234567890abcdef";

it.each([
  [{}, ["id", "expectedVersion"]],
  [{ expectedVersion }, ["id"]],
  [{ id }, ["expectedVersion"]],
] as const)("requires both an ID and an exact version for %j", (input, missing) => {
  for (const field of missing) assertSchemaRefuses(UserInboxRemoveInputSchema, input, [field]);
});

it("accepts an ID with its exact version", () => {
  const input = { id, expectedVersion };
  expect(assertSchemaAccepts(UserInboxRemoveInputSchema, input)).toEqual(input);
});
