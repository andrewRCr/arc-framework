/** every use of each limit binding across files, through imports, re-exports and aliases, by what it limits */
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { indexTestSources, type SourceIndexInput } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const disk = packageSourcePort(packageRoot);
const helpers = ["__tests__/helpers/time-limit.ts", "__tests__/helpers/call-limit.ts"];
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

function port(): TestSourcePort {
  const all = { ...Object.fromEntries(helpers.map(path => [path, disk.read(path) ?? ""])), ...files };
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
