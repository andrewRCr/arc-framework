import { describe, expect, it } from "vitest";

import { resolveInboxEntryOperand } from "../../src/lib/inbox-entry-operand.js";

describe("in-repo inbox entry selectors", () => {
  it.each([
    ["### `[ ]` **Managed capture title**", "Managed capture title"],
    ["### [ ] **Plain checkbox title**", "Plain checkbox title"],
    ["  Ordinary capture title  ", "  Ordinary capture title  "],
  ])("resolves %j to the exact title %j", (literal, title) => {
    expect(resolveInboxEntryOperand({ literal })).toBe(title);
  });

  it.each(["First\nSecond", "First\n", "First\0Second"])("rejects a non-title literal %j", (literal) => {
    expect(() => resolveInboxEntryOperand({ literal })).toThrow("must be a single line");
  });

  it("rejects an empty literal", () => {
    expect(() => resolveInboxEntryOperand({ literal: "" })).toThrow("must not be empty");
  });
});
