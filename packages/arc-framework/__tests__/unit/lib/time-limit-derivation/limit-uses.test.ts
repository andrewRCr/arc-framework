/** every use of each limit binding across files, through imports, re-exports and aliases, by what it limits */
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { indexTestSources, type SourceIndexInput } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { NESTED_HELPER_PATH, NESTED_HELPER_SOURCE } from "../../../helpers/time-limit-fixture-helpers.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const disk = packageSourcePort(packageRoot);
const helpers = ["__tests__/helpers/time-limit.ts"];
const table: SourceIndexInput["table"] = {
  classes: { interim30s: 30_000, interim90s: 90_000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [],
};
const vitest = 'import { beforeAll, describe, it } from "vitest";';
const classFunction = 'import { timeLimit } from "../helpers/time-limit.js";';

const files: Readonly<Record<string, string>> = {
  "__tests__/helpers/lifecycle.ts": 'import { timeLimit } from "./time-limit.js";\nexport const LIFECYCLE_MS = timeLimit("interim90s");\n',
  "__tests__/helpers/reexport.ts": 'export { LIFECYCLE_MS as RENAMED_MS } from "./lifecycle.js";\n',
  "__tests__/e2e/cases.e2e.test.ts": [vitest, 'import { LIFECYCLE_MS } from "../helpers/lifecycle.js";',
    'it("positional", () => {}, LIFECYCLE_MS);', 'it("option", { timeout: LIFECYCLE_MS }, () => {});',
    'describe("suite", () => {}, LIFECYCLE_MS);'].join("\n"),
  "__tests__/e2e/hooks.e2e.test.ts": [vitest, 'import { RENAMED_MS } from "../helpers/reexport.js";',
    "const ALIAS_MS = RENAMED_MS;", 'it("aliased", () => {}, ALIAS_MS);', "beforeAll(() => {}, RENAMED_MS);"].join("\n"),
  "__tests__/unit/same-spelling.test.ts": [vitest, classFunction, 'const LIFECYCLE_MS = timeLimit("interim30s");',
    'it("own binding", () => {}, LIFECYCLE_MS);'].join("\n"),
  "__tests__/unit/helper-argument.test.ts": [vitest, classFunction, 'const TIMING_MS = timeLimit("interim90s");',
    'it("timed", () => {}, TIMING_MS);', "startWriter(TIMING_MS);", "const options = { timeoutMs: TIMING_MS };"].join("\n"),
  "__tests__/unit/nested.test.ts": [vitest, classFunction, 'import { nestedRunLimit } from "../helpers/call-limit.js";',
    'const CALL_MS = timeLimit("interim30s");', "const NESTED_MS = nestedRunLimit(CALL_MS);",
    'it("nested", () => {}, NESTED_MS);', 'it("inline nested", () => {}, nestedRunLimit(CALL_MS));',
    "runChild({ limit: NESTED_MS });"].join("\n"),
};

function port(sources = files): TestSourcePort {
  const all: Readonly<Record<string, string>> = { ...Object.fromEntries(helpers.map(path => [path, disk.read(path) ?? ""])),
    [NESTED_HELPER_PATH]: NESTED_HELPER_SOURCE, ...sources };
  return { list: directory => Object.keys(all).filter(path => path.startsWith(`${directory}/`)), read: path => all[path] };
}

it("indexes each binding's uses as a case's, suite's or hook's limit or any other, a mixed binding among them", () => {
  const index = indexTestSources({ port: port(), table, defaultExclude: [] });
  const bindings = index.bindings.filter(({ binding }) => !binding.file.startsWith("__tests__/helpers/time-limit")
    && !binding.file.startsWith("__tests__/helpers/call-limit"));

  expect(bindings.map(({ binding, uses, mixed }) => [binding.id, mixed,
    uses.map(({ kind, file, line, column, via }) => `${kind} ${file.split("/").pop() ?? ""}:${line}:${column}${
      via === binding.id ? "" : ` via ${via.split("#").pop() ?? ""}`}`)])).toEqual([
    ["__tests__/e2e/hooks.e2e.test.ts#ALIAS_MS", false, ["case hooks.e2e.test.ts:4:25"]],
    ["__tests__/helpers/lifecycle.ts#LIFECYCLE_MS", true, [
      "case cases.e2e.test.ts:3:28", "case cases.e2e.test.ts:4:25", "suite cases.e2e.test.ts:5:29",
      "case hooks.e2e.test.ts:4:25 via ALIAS_MS", "hook hooks.e2e.test.ts:5:21",
    ]],
    ["__tests__/unit/helper-argument.test.ts#TIMING_MS", true, [
      "case helper-argument.test.ts:4:23", "other helper-argument.test.ts:5:13", "other helper-argument.test.ts:6:30",
    ]],
    ["__tests__/unit/nested.test.ts#CALL_MS", true, [
      "case nested.test.ts:6:24 via NESTED_MS", "case nested.test.ts:7:46", "other nested.test.ts:8:19 via NESTED_MS",
    ]],
    ["__tests__/unit/nested.test.ts#NESTED_MS", true, ["case nested.test.ts:6:24", "other nested.test.ts:8:19"]],
    ["__tests__/unit/same-spelling.test.ts#LIFECYCLE_MS", false, ["case same-spelling.test.ts:4:29"]],
  ]);
});

function assertionBindings(...lines: readonly string[]) {
  const file = "__tests__/unit/assertion.test.ts";
  const source = ['import { expect, expect as check, it } from "vitest";', classFunction,
    'const U = timeLimit("interim30s");', ...lines].join("\n");
  return indexTestSources({ port: port({ [file]: source }), table, defaultExclude: [] })
    .bindings.filter(({ binding }) => binding.file === file);
}

it.each([
  "expect(actual).toBe(U);",
  'check(actual).toHaveProperty("timeout", U);',
])("leaves out the expected value in %s", assertion => {
  expect(assertionBindings(assertion)).toMatchObject([{ binding: { name: "U" }, mixed: false, uses: [] }]);
});

it("keeps the actual, property name and poll timeout reads of a genuinely mixed binding", () => {
  expect(assertionBindings(
    'it("timed", () => {}, U);',
    "expect(U).toBe(actual);",
    "expect(actual).toHaveProperty(U, value);",
    "expect.poll(fn, { timeout: U }).toBe(U);",
  )).toMatchObject([{ binding: { name: "U" }, mixed: true, uses: [
    { kind: "case", line: 4 }, { kind: "other", line: 5 }, { kind: "other", line: 6 },
    { kind: "other", line: 7, column: 28 },
  ] }]);
});

it("leaves out an inline nested expected object without crediting a second binding of the same value", () => {
  expect(assertionBindings(
    'const V = timeLimit("interim30s");',
    'it("timed", () => {}, V);',
    "expect(actual).toEqual({ project: { hookTimeout: U, U } });",
  )).toMatchObject([
    { binding: { name: "U" }, mixed: false, uses: [] },
    { binding: { name: "V" }, mixed: false, uses: [{ kind: "case", line: 5 }] },
  ]);
});

it("leaves out a local expected object through shorthand, aliases and repeated assertions", () => {
  expect(assertionBindings(
    "const unit = { testTimeout: U, hookTimeout: U };",
    "const expected = { unit };",
    "function useOtherUnit(unit) { startTimer(unit); }",
    "expect(actual).toEqual(expected);",
    "expect(actual).not.toEqual({ unit });",
  )).toMatchObject([{ binding: { name: "U" }, mixed: false, uses: [] }]);
});

it("keeps the read into a local object that also escapes its expected uses", () => {
  expect(assertionBindings(
    "const expected = { timeout: U };",
    "expect(actual).toEqual(expected);",
    "startTimer(expected);",
  )).toMatchObject([{ binding: { name: "U" }, mixed: true, uses: [{ kind: "other", line: 4 }] }]);
});

it("keeps the expected-looking read when a function parameter shadows Vitest's expect", () => {
  expect(assertionBindings(
    "function compare(expect) { expect(actual).toBe(U); }",
  )).toMatchObject([{ binding: { name: "U" }, mixed: true, uses: [{ kind: "other", line: 4 }] }]);
});
