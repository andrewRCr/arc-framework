import { expect, it } from "vitest";
import { ReviewLaunchBindingSchema } from "../../../../../../../src/lib/store/kinds/review/launch/binding.js";

it("binds just the head for an explicitly identified Errand launch", () => {
  const errand = { kind: "errand", headSha: "c".repeat(40) };
  expect(ReviewLaunchBindingSchema.safeParse(errand)).toMatchObject({ success: true, data: errand });
  expect(ReviewLaunchBindingSchema.safeParse({ headSha: errand.headSha }).success).toBe(false);
  expect(ReviewLaunchBindingSchema.safeParse({ ...errand, criteria: [] }).success).toBe(false);
});
