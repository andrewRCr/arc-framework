/** Ref-store origin selectors require qualified entry IDs. */
import { expect, it } from "vitest";
import { resolveInboxEntryOperand } from "../../../../src/lib/inbox-entry-operand.js";

it("admits a qualified ID and refuses a literal title", () => {
  expect(resolveInboxEntryOperand({ literal: "project:12345678", stateOffBranch: true }))
    .toBe("project:12345678");
  expect(() => resolveInboxEntryOperand({ literal: "A title", stateOffBranch: true }))
    .toThrow(/personal:<id>.*project:<id>.*arc inbox/u);
});
