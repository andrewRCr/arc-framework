/** a rewrite's edits checked against the head, the test tree and each file's text, then written a file at a time */
import { expect, it } from "vitest";
import type { SourceEdit } from "../../../../src/lib/time-limit-derivation/source-edits.js";
import { checkSourceEdits, writeSourceEdits, type RewriteInput, type SourceFiles,
  type SourceTree } from "../../../../src/lib/time-limit-derivation/source-writes.js";

const readAt = "a".repeat(40);
const first = "__tests__/unit/first.test.ts";
const second = "__tests__/unit/second.test.ts";
const texts = {
  [first]: 'it("one", () => {}, timeLimit("interim5s"));\n',
  [second]: 'it("two", () => {});\nit("three", () => {}, timeLimit("interim10s"));\n',
};

// the class name inside a call's quotes, replaced
function replaced(file: keyof typeof texts, oldText: string, newText: string): SourceEdit {
  const start = texts[file].indexOf(`"${oldText}"`) + 1;
  return { file, start, end: start + oldText.length, oldText, newText };
}

// text added after a call's body, replacing nothing
function inserted(file: keyof typeof texts, after: string, newText: string): SourceEdit {
  const start = texts[file].indexOf(after) + after.length;
  return { file, start, end: start, oldText: "", newText };
}

const edits: readonly SourceEdit[] = [replaced(first, "interim5s", "interim10s"),
  inserted(second, 'it("two", () => {}', ', timeLimit("interim10s")'), replaced(second, "interim10s", "interim20s")];

interface Fakes {
  readonly tree: SourceTree;
  readonly files: SourceFiles & { readonly texts: Record<string, string>; readonly writes: string[] };
}

function fakes({ head = readAt, differences = [] as readonly string[], held = { ...texts } as Record<string, string>,
  failOn = "" } = {}): Fakes {
  const writes: string[] = [];
  return {
    tree: { head: () => head, differences: commit => {
      if (commit !== readAt) throw new Error(`asked about ${commit}`);
      return differences;
    } },
    files: { texts: held, writes, read: path => held[path], write: (path, text) => {
      if (path === failOn) throw new Error("disk full");
      writes.push(path);
      held[path] = text;
    } },
  };
}

const input = (given: Fakes, more: Partial<RewriteInput> = {}): RewriteInput => ({ ...given, readAt, edits, ...more });

it("finds no difference while the head, the test tree and every edit's text stand as the edits were made from", () => {
  expect(checkSourceEdits(input(fakes()))).toEqual([]);
});

it("finds a moved head, a test file that differs from the head read or is new, and an edit's text no longer there", () => {
  const held = { ...texts, [second]: texts[second].replace("interim10s", "interim15s") };
  const given = fakes({ head: "b".repeat(40), differences: [second, "__tests__/unit/new.test.ts"], held });

  expect(checkSourceEdits(input(given))).toEqual([
    { kind: "head", readAt, head: "b".repeat(40) },
    { kind: "tree", files: [second, "__tests__/unit/new.test.ts"] },
    { kind: "text", file: second, start: edits[2]?.start, end: edits[2]?.end },
  ]);
  // a file that is gone, and a range past a file's end, differ too
  expect(checkSourceEdits(input(fakes({ held: { [second]: "" } })))).toEqual([
    { kind: "text", file: first, start: edits[0]?.start, end: edits[0]?.end },
    { kind: "text", file: second, start: edits[1]?.start, end: edits[1]?.end },
    { kind: "text", file: second, start: edits[2]?.start, end: edits[2]?.end },
  ]);
});

it("withholds every edit when the check finds any difference, and writes nothing", () => {
  const given = fakes({ differences: ["__tests__/unit/new.test.ts"] });

  expect(writeSourceEdits(input(given))).toEqual({ outcome: "withheld",
    differences: [{ kind: "tree", files: ["__tests__/unit/new.test.ts"] }] });
  expect(given.files.writes).toEqual([]);
});

it("applies each file's edits together and writes each file whole, once", () => {
  const given = fakes();

  expect(writeSourceEdits(input(given))).toEqual({ outcome: "written", written: [first, second] });
  expect(given.files.writes).toEqual([first, second]);
  expect(given.files.texts).toEqual({
    [first]: 'it("one", () => {}, timeLimit("interim10s"));\n',
    [second]: 'it("two", () => {}, timeLimit("interim10s"));\nit("three", () => {}, timeLimit("interim20s"));\n',
  });
});

it("stops at a file it cannot write, naming the files written and those not, so a session reconciles from a fresh read", () => {
  const given = fakes({ failOn: second });

  expect(writeSourceEdits(input(given))).toEqual({ outcome: "interrupted", written: [first], unwritten: [second],
    failed: { file: second, reason: "disk full" } });
  expect(given.files.writes).toEqual([first]);
});

it("refuses edits that overlap in a file before it writes any file", () => {
  const given = fakes();
  const overlapping = [...edits, { ...replaced(second, "interim10s", "interim30s") }];

  expect(() => writeSourceEdits(input(given, { edits: overlapping }))).toThrow(
    /edits of __tests__\/unit\/second\.test\.ts overlap at \d+/u);
  expect(given.files.writes).toEqual([]);
});
