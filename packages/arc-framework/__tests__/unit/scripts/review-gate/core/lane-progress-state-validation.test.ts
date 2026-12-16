import { expect, it } from "vitest";

import { frontlineLaneProgress } from "../../../../fixtures/stored-frontline/operations.js";
import { LaneProgressStateSchema } from "../../../../../src/scripts/review-gate/core/operation-state-schema.js";

it("refuses a persisted frontline admission belonging to a different lane owner", () => {
  const owner = structuredClone(frontlineLaneProgress.expected);
  expect(LaneProgressStateSchema.parse(owner)).toEqual(owner);
  const wrongOwner = { ...owner, repositoryId: "123e4567-e89b-42d3-a456-426614174009" };
  const result = LaneProgressStateSchema.safeParse(wrongOwner);
  expect(result.success ? [] : result.error.issues).toContainEqual(expect.objectContaining({
    path: ["attempts", 0, "frontline"],
    message: "frontline attempt must remain inside its lane owner",
  }));
});
