/** how the house comment style reads directives, doc blocks and sentence ends, and where its final-period rule reports */

import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import {
  commentFinalPeriodRule,
  docBlockParts,
  finalPeriodProblem,
  isDirectiveComment,
  normalizeDocProse,
} from "../../eslint/comment-style.js";

const linter = new Linter({ configType: "flat" });
const config: Linter.Config[] = [{
  plugins: { arc: { rules: { "comment-final-period": commentFinalPeriodRule } } },
  rules: { "arc/comment-final-period": "error" },
}];

function findings(code: string): [string | undefined, number][] {
  return linter.verify(code, config)
    .filter(({ ruleId }) => ruleId === "arc/comment-final-period")
    .map(({ messageId, line }) => [messageId, line]);
}

describe("directive comments", () => {
  it.each([
    ["line", " @ts-expect-error the fixture is untyped"],
    ["line", " eslint-disable-next-line no-console -- the command prints"],
    ["line", " eslint-disable-line no-console"],
    ["block", " exported value "],
    ["block", " eslint-disable max-lines "],
    ["block", " global window "],
    ["line", "/ <reference types=\"node\" />"],
    ["block", "! legal notice "],
    ["block", "#__PURE__"],
    ["line", " c8 ignore next"],
    ["line", "#region helpers"],
  ] as const)("treats a %s comment %j as a directive", (kind, value) => {
    expect(isDirectiveComment({ kind, value })).toBe(true);
  });

  it.each([
    ["line", " Global state lives in the store."],
    ["line", " eslintrc files are not read"],
    ["block", "* @param value the input "],
    ["line", " the @ts-expect-error below covers the fixture"],
    ["line", " exported for tests"],
    ["line", " global config overrides the environment"],
    ["line", " eslint reads the flat config"],
  ] as const)("leaves a %s comment %j to the style", (kind, value) => {
    expect(isDirectiveComment({ kind, value })).toBe(false);
  });

  it("matches ESLint, which reads a global declaration only in a block comment", () => {
    const undefinedNames = (code: string): number =>
      linter.verify(code, [{ rules: { "no-undef": "error" } }]).filter(({ ruleId }) => ruleId === "no-undef").length;
    expect(undefinedNames("// global value\nvalue;\n")).toBe(1);
    expect(undefinedNames("/* global value */\nvalue;\n")).toBe(0);
  });
});

describe("doc block parts", () => {
  it("keeps tag names, types and declared names as heads, an example whole, and the rest as prose", () => {
    const value = "*\n * Reads the value.\n *\n * @param {string} name the key\n * @param [limit=3] how many\n"
      + " * @returns {number} the count\n * @example\n * read(\"a\");\n ";
    expect(docBlockParts(value)).toEqual({
      heads: ["@param {string} name", "@param [limit=3]", "@returns {number}", "@example\nread(\"a\");\n"],
      prose: ["Reads the value.", "the key", "how many", "the count", ""],
    });
  });

  it("compares prose apart from case and final periods, keeping code spans exact", () => {
    expect(normalizeDocProse("Reads the `Value`. Then\n stops.")).toBe(normalizeDocProse("reads the `Value` then stops"));
    expect(normalizeDocProse("reads the `Value`")).not.toBe(normalizeDocProse("reads the `value`"));
    expect(normalizeDocProse("reads the value")).not.toBe(normalizeDocProse("reads a value"));
    expect(normalizeDocProse("uses `\"a  b\"`")).not.toBe(normalizeDocProse("uses `\"a b\"`"));
    expect(normalizeDocProse("for example:\n```\nconst  a = 1;\n```")).not.toBe(normalizeDocProse("for example:\n```\nconst a = 1;\n```"));
  });
});

describe("final periods", () => {
  it.each([
    ["reads the value.", "drop"],
    ["reads the value", undefined],
    ["reads the value, e.g. a count", undefined],
    ["counts items, files, etc.", undefined],
    ["is it set?", undefined],
    ["returns one of:\n- a match.\n- none.", undefined],
    ["reads the value. then stops", "add"],
    ["reads the value. then stops.", undefined],
    ["reads the value.\n\nthen stops.", undefined],
    ["reads the value\n\nthen stops.", "add"],
    ["see `foo.ts`.", "drop"],
    ["see https://example.com/a.b", undefined],
    ["uses version 1.2 of the format", undefined],
    ["```\nconst a = 1.\n```", undefined],
    ["----", undefined],
  ])("judges %j as %s", (prose, problem) => {
    expect(finalPeriodProblem(prose)).toBe(problem);
  });
});

describe("final-period rule", () => {
  it("reads consecutive own-line comments as one comment", () => {
    expect(findings("// reads the value.\n// then stops\nconst a = 1;\n")).toEqual([["add", 1]]);
  });

  it("reads a trailing comment on its own", () => {
    expect(findings("const a = 1; // the count.\n// reads the value\n")).toEqual([["drop", 1]]);
  });

  it("judges a doc block's description and each tag apart", () => {
    expect(findings("/**\n * reads the value. then stops.\n * @param a the input.\n */\nfunction f(a) { return a; }\n"))
      .toEqual([["drop", 1]]);
  });

  it("skips directives and a shebang", () => {
    expect(findings("#!/usr/bin/env node\n// eslint-disable-next-line no-unused-vars\nconst a = 1;\n")).toEqual([]);
  });
});
