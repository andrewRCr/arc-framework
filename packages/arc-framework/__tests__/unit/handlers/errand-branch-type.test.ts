/** Errand open and link input validation. */
import { expect, it } from "vitest";
import { ErrandLinkInputSchema } from "../../../src/lib/errand/link-input.js";
import { ErrandOpenInputSchema } from "../../../src/lib/errand/open-input.js";

it.each(["fix", "chore", "refactor", "hotfix"])("admits explicit ordinary branch type %s", (type) => {
  expect(ErrandOpenInputSchema.safeParse({ slug: "repair-output", type })).toMatchObject({ success: true, data: { type } });
});

it.each(["feat", "unknown", "fix/other", "", null])("refuses invalid ordinary branch type %s", (type) => {
  expect(ErrandOpenInputSchema.safeParse({ slug: "repair-output", type }).success).toBe(false);
});

it("tells the caller how to supply the required link selector", () => {
  expect(ErrandLinkInputSchema.safeParse({ slug: "repair-output" })).toMatchObject({
    success: false,
    error: { issues: [expect.objectContaining({ message: "Provide --from-inbox <entry>." })] },
  });
});
