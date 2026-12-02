import { expect, it } from "vitest";
import { mapReviewSource, ReviewMappingSourceError } from "../../../../../../src/lib/store/kinds/review/mapping-error.js";

it.each([undefined, "operation admission"])("attributes a failed mapping step to its source with joins %s", (joins) => {
  expect.assertions(2);
  const source = "outcomes/frontline.json";
  const cause = new Error("Invalid outcome");

  try {
    mapReviewSource(source, () => { throw cause; }, joins);
  } catch (error) {
    expect(error).toBeInstanceOf(ReviewMappingSourceError);
    expect(error).toMatchObject({ source, joins, cause, message: `Review source ${source} cannot be mapped: Invalid outcome` });
  }
});

it("preserves an existing error's source attribution", () => {
  expect.assertions(1);
  const original = new ReviewMappingSourceError("operations/lane.json", new Error("Invalid admission"));

  try {
    mapReviewSource("outcomes/frontline.json", () => { throw original; });
  } catch (error) {
    expect(error).toBe(original);
  }
});
