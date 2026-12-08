import { describe, it, expect } from "vitest";
import { evaluatePredicate, parsePredicate } from "../../../src/lib/template/index.js";

describe("evaluatePredicate", () => {
  it.each([
    { operator: "==", value: "none", expected: true },
    { operator: "==", value: "external", expected: false },
    { operator: "!=", value: "none", expected: false },
    { operator: "!=", value: "external", expected: true },
  ] as const)("compares a set key with $operator $value", ({ operator, value, expected }) => {
    const predicate = { key: "pm.mode", operator, value };
    expect(evaluatePredicate(predicate, { "pm.mode": "none" })).toBe(expected);
  });

  it.each([
    { operator: "==", expected: false },
    { operator: "!=", expected: true },
  ] as const)("compares an unset key with $operator", ({ operator, expected }) => {
    const predicate = { key: "pm.mode", operator, value: "none" };
    expect(evaluatePredicate(predicate, {})).toBe(expected);
  });
});

describe("parsePredicate", () => {
  it.each([
    "  pm.mode none\t",
    "pm.mode == ",
    " != none",
    "pm.mode >= none",
    "pm.mode == arc in git",
    "pm-mode == none",
  ])("quotes malformed predicate %j in the diagnostic", (text) => {
    expect(parsePredicate(text)).toEqual({
      ok: false,
      error: `Invalid predicate "${text}". Expected KEY == VALUE or KEY != VALUE.`,
    });
  });

  it.each([
    { text: "pm.mode==arc-in-git", operator: "==", value: "arc-in-git" },
    { text: " \tpm.mode\t!= external \r\n", operator: "!=", value: "external" },
    { text: "pm.mode==-->", operator: "==", value: "-->" },
  ])("parses $text", ({ text, operator, value }) => {
    expect(parsePredicate(text)).toEqual({
      ok: true,
      predicate: { key: "pm.mode", operator, value },
    });
  });
});
