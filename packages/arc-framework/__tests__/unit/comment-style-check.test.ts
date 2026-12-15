/** what the comment-style check accepts as a comment restyle and what it reports */

import { describe, expect, it } from "vitest";
import { compareSources, runCommentStyleCheck, type CommentCheckPort } from "../../src/scripts/comment-style-check.js";

const identifiers = new Set(["Candidate", "readValue"]);
const compare = (before: string, after: string): ReturnType<typeof compareSources> =>
  compareSources("src/a.ts", before, after, identifiers);
const messages = (before: string, after: string): string[] => compare(before, after).problems.map(({ message }) => message);

function port(changes: CommentCheckPort["changes"], before: string, after: string): CommentCheckPort {
  return {
    mergeBase: () => "0123456789abcdef",
    changes,
    baseText: () => before,
    workText: () => after,
    sourcePaths: () => ["src/a.ts"],
  };
}

describe("comment restyle comparison", () => {
  it("accepts a change to case and final periods", () => {
    const before = "/** Reads the value. */\nexport function f(): number {\n  // Count the rows.\n  return 1;\n}\n";
    const after = "/** reads the value */\nexport function f(): number {\n  // count the rows\n  return 1;\n}\n";
    expect(compare(before, after)).toEqual({ problems: [], words: [] });
  });

  it.each([
    ["a template tail", "const a = `${b} // Note`;\n", "const a = `${b} // note`;\n"],
    ["a regular expression class", "const a = /[//] Note/u;\n", "const a = /[//] note/u;\n"],
    ["a string", "const a = \"// Note\";\n", "const a = \"// note\";\n"],
  ])("reports text that only looks like a comment inside %s", (_name, before, after) => {
    expect(messages(before, after)).toEqual([expect.stringMatching(/^Code changed/u)]);
  });

  it("reports a line break added between code tokens, which can change how the code parses", () => {
    expect(messages("function f() {\n  return /* The value. */ 1;\n}\n", "function f() {\n  return // the value\n  1;\n}\n"))
      .toEqual(["A line break between code tokens was added or removed; it can change how the code parses."]);
  });

  it("requires directives to keep their exact text", () => {
    const before = "// @ts-expect-error The fixture is untyped.\nconst a: number = \"x\";\n";
    const after = "// @ts-expect-error the fixture is untyped\nconst a: number = \"x\";\n";
    expect(compare(before, after).problems).toEqual([
      { path: "src/a.ts", line: 1, message: "A directive comment changed; directives keep their exact text." },
    ]);
  });

  it.each([
    ["a declared name", "/** @param {string} Name The key. */\nfunction f(Name) {}\n", "/** @param {string} name the key */\nfunction f(Name) {}\n",
      "A doc tag's name, type or declared name changed; tags keep their exact text."],
    ["its wording", "/** Reads the value. */\nconst a = 1;\n", "/** reads a value */\nconst a = 1;\n",
      "A doc block's wording changed beyond case and final periods."],
    ["the block itself", "/** Reads the value. */\nconst a = 1;\n", "const a = 1;\n",
      "A doc block was added or removed; a restyle keeps every doc block."],
  ])("reports a doc block that changes %s", (_name, before, after, message) => {
    expect(messages(before, after)).toEqual([message]);
  });

  it("lets a line comment be rewritten, listing changed words that name an identifier", () => {
    expect(compare("// Increment the count.\na += 1;\n", "// the loop reads one row past the end\na += 1;\n")).toEqual({ problems: [], words: [] });
    expect(compare("// Candidate rows come first.\nconst readValue = 1;\n", "// candidate rows come first\nconst readValue = 1;\n").words)
      .toEqual([{ path: "src/a.ts", line: 1, message: "Candidate became candidate" }]);
  });
});

describe("comment-style check command", () => {
  it("compares modified sources, reports other statuses and lists files it cannot read", () => {
    const changes = (): ReturnType<CommentCheckPort["changes"]> => [
      { status: "M", path: "src/a.ts" }, { status: "A", path: "src/b.ts" }, { status: "M", path: "scripts/run.sh" },
    ];
    const result = runCommentStyleCheck(["main"], port(changes, "// Reads.\nconst a = 1;\n", "// reads\nconst a = 1;\n"));
    expect(result.exitCode).toBe(1);
    expect(result.output).toContain("Compared 1 source file with 0123456789, the merge base of main and HEAD.");
    expect(result.output).toContain("Not read, since the check reads TypeScript and JavaScript only: scripts/run.sh");
    expect(result.output).toContain("  src/b.ts:1 Status A: a restyle only modifies files.");
  });

  it("exits 0 on a clean restyle and 2 without a base", () => {
    const changes = (): ReturnType<CommentCheckPort["changes"]> => [{ status: "M", path: "src/a.ts" }];
    expect(runCommentStyleCheck(["main"], port(changes, "// Reads.\nconst a = 1;\n", "// reads\nconst a = 1;\n")).exitCode).toBe(0);
    expect(runCommentStyleCheck([], port(changes, "", "")).exitCode).toBe(2);
  });

  it("stops with a clear message when the base has no merge base with HEAD", () => {
    const unknown: CommentCheckPort = { ...port(() => [], "", ""), mergeBase: () => { throw new Error("fatal: Not a valid object name nope"); } };
    expect(runCommentStyleCheck(["nope"], unknown)).toEqual({
      exitCode: 2,
      output: "Cannot find the merge base of nope and HEAD. Fetch nope or name another base.",
    });
  });
});
