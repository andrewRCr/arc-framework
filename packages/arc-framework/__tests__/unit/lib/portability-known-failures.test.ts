/** the known-failures list: the repository's file and the rules every list must meet */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { KNOWN_FAILURES_FILE, readKnownFailures } from "../../../src/lib/portability-known-failures.js";

const packageRoot = resolve(import.meta.dirname, "../../..");

/** a list holding the given entries, one per line as the file keeps them */
function list(...entries: readonly object[]): string {
  return `{\n  "entries": [\n${entries.map((entry) => `    ${JSON.stringify(entry)}`).join(",\n")}\n  ]\n}\n`;
}

const task = { platform: "windows", file: "__tests__/unit/a.test.ts", kind: "test", name: "suite case" };
const failingTest = { ...task, cause: "per-file", text: "Permission denied" };

describe("readKnownFailures", () => {
  it("accepts the repository's list", async () => {
    const reading = readKnownFailures(await readFile(resolve(packageRoot, KNOWN_FAILURES_FILE), "utf8"));
    expect(reading).toMatchObject({ ok: true });
  });

  it("accepts a well-formed list with several text entries on one test", () => {
    const entries = [
      { platform: "macos", file: "__tests__/e2e/z.e2e.test.ts", kind: "file", name: "", cause: "per-file",
        text: "Hook timed out" },
      { ...failingTest, cause: "1a2b3c4d", text: "Executable `/bin/bash` not found" },
      { ...failingTest, cause: "fake-program", text: "spawn ENOENT" },
      { ...failingTest, file: "__tests__/unit/b.test.ts", kind: "suite", name: "suite", text: "EBUSY" },
      { ...failingTest, file: "__tests__/unit/b.test.ts" },
    ];
    expect(readKnownFailures(list(...entries))).toEqual({ ok: true, entries });
  });

  it("accepts a test's entry without text while it waits on a shared fix", () => {
    const entries = [{ ...task, cause: "posix-root" }];
    expect(readKnownFailures(list(...entries))).toEqual({ ok: true, entries });
  });

  it("refuses a list that does not parse", () => {
    expect(readKnownFailures('{ "entries": [')).toEqual({ ok: false, problems: [expect.stringMatching(/^does not parse/u)] });
  });

  it.each([
    ["a list that is not an object", "[]"],
    ["a list without entries", "{}"],
    ["a list with another field", '{ "entries": [], "notes": [] }'],
    ["entries that are not an array", '{ "entries": {} }'],
  ])("refuses %s", (_label, text) => {
    expect(readKnownFailures(text)).toMatchObject({ ok: false, problems: [expect.any(String)] });
  });

  it.each<[string, object]>([
    ["an entry that is not an object", { entry: "x" }],
    ["Linux as the platform", { platform: "linux" }],
    ["a missing platform", { platform: undefined }],
    ["an empty file", { file: "" }],
    ["a file with a backslash", { file: "__tests__\\unit\\a.test.ts" }],
    ["an absolute file", { file: "/__tests__/unit/a.test.ts" }],
    ["a file with a drive letter", { file: "C:/__tests__/unit/a.test.ts" }],
    ["a file with a dot segment", { file: "./__tests__/unit/a.test.ts" }],
    ["a file with a parent segment", { file: "__tests__/../a.test.ts" }],
    ["a file with an empty segment", { file: "__tests__//a.test.ts" }],
    ["an unknown kind", { kind: "hook" }],
    ["a name that is not a string", { name: 1 }],
    ["a test with an empty name", { name: "" }],
    ["a suite with an empty name", { kind: "suite", name: "", text: "x" }],
    ["a file with a name", { kind: "file", name: "suite", text: "x" }],
    ["an unknown cause", { cause: "flaky" }],
    ["a capture ID that is not eight hex digits", { cause: "1A2B3C4D", text: "x" }],
    ["an empty text", { text: "" }],
    ["a text that is not a string", { text: 1 }],
    ["another field", { reason: "x" }],
  ])("refuses %s", (_label, change) => {
    const entry = "entry" in change ? change.entry : { ...failingTest, ...change };
    expect(readKnownFailures(list(entry as object))).toMatchObject({ ok: false, problems: [expect.stringMatching(/^entry 1/u)] });
  });

  it.each<[string, object]>([
    ["a per-file test's entry", { cause: "per-file" }],
    ["a capture's entry", { cause: "1a2b3c4d" }],
    ["a suite's entry waiting on a shared fix", { kind: "suite", name: "suite", cause: "posix-root" }],
    ["a file's entry waiting on a shared fix", { kind: "file", name: "", cause: "posix-root" }],
  ])("refuses %s without text", (_label, change) => {
    expect(readKnownFailures(list({ ...task, ...change }))).toEqual({ ok: false,
      problems: [expect.stringMatching(/^entry 1: .*text/u)] });
  });

  it.each<[string, object, object]>([
    ["platform", { platform: "windows" }, { platform: "macos" }],
    ["file", { file: "__tests__/unit/b.test.ts" }, { file: "__tests__/unit/a.test.ts" }],
    ["kind", { kind: "test" }, { kind: "suite", text: "x" }],
    ["name", { name: "suite case b" }, { name: "suite case a" }],
    ["text", { text: "b" }, { text: "a" }],
    ["text, an entry without one last", { cause: "posix-root", text: "a" }, { cause: "posix-root", text: undefined }],
  ])("refuses entries out of order by %s", (_label, first, second) => {
    expect(readKnownFailures(list({ ...failingTest, ...first }, { ...failingTest, ...second }))).toEqual({ ok: false,
      problems: expect.arrayContaining([expect.stringMatching(/^entry 2: .*order/u)]) });
  });

  it("refuses a repeated entry", () => {
    const entry = { ...failingTest, cause: "fake-program", text: "spawn ENOENT" };
    expect(readKnownFailures(list(entry, { ...entry, cause: "per-file" }))).toEqual({ ok: false,
      problems: [expect.stringMatching(/^entry 2: .*repeats entry 1/u)] });
  });

  it("refuses an entry without text beside another entry on the same test", () => {
    const waiting = { ...task, cause: "posix-root" };
    expect(readKnownFailures(list(waiting, { ...waiting, text: "spawn ENOENT" }))).toEqual({ ok: false,
      problems: [expect.stringMatching(/^entry 1: .*text/u)] });
  });
});
