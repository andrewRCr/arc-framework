/** the source index's registrations, as the rows the runner locates name them */
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { indexTestSources, type LocatedCall, type SourceIndexInput,
  type TestSourceIndex } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { LOCATION_FIXTURES, readLocationReport } from "../../../helpers/time-limit-locations.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const disk = packageSourcePort(packageRoot);
const fixture = (name: string): string => `${LOCATION_FIXTURES}/${name}`;
const table: SourceIndexInput["table"] = {
  classes: { interim5s: 5000, interim10s: 10_000, interim15s: 15_000, interim20s: 20_000, interim30s: 30_000,
    derived5767ms: 5767, derived12975ms: 12_975, derived19462ms: 19_462, derived29193ms: 29_193, derived43790ms: 43_790 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [{ wrapper: "registerNow", module: fixture("register.ts"), declaration: "REGISTERED_LIMIT",
    declarationModule: fixture("register.ts") }],
};

function memoryPort(files: Readonly<Record<string, string>>): TestSourcePort {
  return {
    list: directory => Object.keys(files).filter(path => path.startsWith(`${directory}/`)),
    read: path => files[path],
  };
}

// the location fixtures and the helpers they import, read from the package as they stand
function fixturePort(extra: Readonly<Record<string, string>> = {}): TestSourcePort {
  const paths = [...disk.list(LOCATION_FIXTURES), "__tests__/helpers/time-limit.ts"];
  return memoryPort({ ...Object.fromEntries(paths.map(path => [path, disk.read(path) ?? ""])), ...extra });
}

function described(found: LocatedCall): string {
  if (found.found !== "registration") return found.found === "call" ? `call ${found.callee}` : found.reason;
  const { name, modifiers, title } = found.registration;
  return [[name, ...modifiers].join("."), ...title === undefined ? [] : [title]].join(" ");
}

it("selects exactly one registration for each row the runner locates, and none for a location no call has", async () => {
  const index = indexTestSources({ port: fixturePort(), table, defaultExclude: [] });
  const located = (await readLocationReport()).testResults.flatMap(({ name, assertionResults }) =>
    assertionResults.map(({ fullName, location }) => [name.replace(`packages/arc-framework/${LOCATION_FIXTURES}/`, ""),
      fullName, location === undefined ? "unlocated" : described(index.locate(name.replace("packages/arc-framework/", ""),
        location))]));

  expect(located).toEqual([
    ["cases.test.ts", "same-line call", "it same-line call"],
    ["cases.test.ts", "first on its line", "it first on its line"],
    ["cases.test.ts", "second on its line", "it second on its line"],
    ["cases.test.ts", "test call", "test test call"],
    ["cases.test.ts", "multiline call", "it multiline call"],
    ["cases.test.ts", "options first", "it options first"],
    ["cases.test.ts", "array each a", "it.each array each %s"],
    ["cases.test.ts", "array each b", "it.each array each %s"],
    ["cases.test.ts", "one-line each 1", "it.each one-line each %i"],
    ["cases.test.ts", "one-line each 2", "it.each one-line each %i"],
    // the runner maps a tagged template's call to a position no call starts at
    ["cases.test.ts", "template each 1", "no-call"],
    ["cases.test.ts", "template each 2", "no-call"],
    ["cases.test.ts", "for 1", "it.for for %i"],
    ["cases.test.ts", "for 2", "it.for for %i"],
    ["cases.test.ts", "run if", "it.runIf run if"],
    ["cases.test.ts", "skip if", "it.skipIf skip if"],
    ["cases.test.ts", "skipped", "it.skip skipped"],
    ["cases.test.ts", "concurrent", "it.concurrent concurrent"],
    ["cases.test.ts", "chained modifiers 1", "test.skip.each chained modifiers %i"],
    ["cases.test.ts", "local alias", "it.runIf local alias"],
    ["cases.test.ts", "local alias each 1", "it.runIf.each local alias each %i"],
    ["cases.test.ts", "local alias each 2", "it.runIf.each local alias each %i"],
    ["cases.test.ts", "named body", "it named body"],
    ["cases.test.ts", "helper registered in a local function", "it"],
    ["defaults.test.ts", "takes the default", "it takes the default"],
    ["defaults.test.ts", "takes the default with options", "it takes the default with options"],
    ["only.test.ts", "only", "it.only only"],
    ["only.test.ts", "left out by only", "it left out by only"],
    ["suites.test.ts", "suite with a limit inherits the suite limit", "it inherits the suite limit"],
    ["suites.test.ts", "suite with a limit declares its own", "it declares its own"],
    ["suites.test.ts", "suite with a limit nested without a limit inherits through the nested suite",
      "it inherits through the nested suite"],
    ["suites.test.ts", "suite with a limit nested override inherits the override", "it inherits the override"],
    ["suites.test.ts", "suite without a limit inherits the project default", "it inherits the project default"],
    ["suites.test.ts", "suite each 1 case in each suite", "it case in each suite"],
    ["suites.test.ts", "suite each 2 case in each suite", "it case in each suite"],
    // a helper registering at once leaves the test file's call on the stack; one whose suite collects later, none
    ["wrapped.test.ts", "registered now", "registerNow"],
    ["wrapped.test.ts", "registered later case in a helper's suite", "unlocated"],
  ]);
});

it("names a call that registers nothing, a file it does not hold and a location past the file's end", () => {
  const index = indexTestSources({ port: fixturePort(), table: { ...table, wrappers: [] }, defaultExclude: [] });
  const wrapped = fixture("wrapped.test.ts");

  expect([
    index.locate(wrapped, { line: 4, column: 1 }), index.locate(fixture("missing.test.ts"), { line: 1, column: 1 }),
    index.locate(wrapped, { line: 40, column: 1 }), index.locate(wrapped, { line: 4, column: 90 }),
  ].map(described)).toEqual(["call registerNow", "no-file", "outside-file", "outside-file"]);
});

function ownLimits(index: TestSourceIndex, file: string): string[] {
  return index.registrations.filter(registration => registration.file === file).map(({ location, kind, limit }) => {
    const { source } = limit ?? {};
    const site = source === undefined ? "" : source.kind === "class" ? source.call.className
      : source.kind === "unresolved" ? `unresolved ${source.reason}` : source.kind;
    return [`${location.line}:${location.column}`, kind, ...limit === undefined ? [] : [limit.form, site]].join(" ");
  });
}

it("reads a case's, suite's and hook's own limit, positional or as an option, through every registration form", () => {
  const index = indexTestSources({ port: fixturePort(), table, defaultExclude: [] });

  expect(ownLimits(index, fixture("cases.test.ts"))).toEqual([
    "8:1 case positional derived5767ms", "9:1 case", "9:36 case", "10:1 case positional derived5767ms",
    "11:1 case positional derived12975ms", "16:1 case option derived12975ms", "20:3 case positional derived12975ms", "21:16 case",
    "26:2 case positional derived12975ms", "27:15 case option derived12975ms", "28:18 case positional derived12975ms", "29:20 case",
    "30:4 case positional derived12975ms", "31:4 case positional derived12975ms", "32:20 case", "33:1 case positional derived12975ms",
    "34:21 case", "36:1 case positional derived12975ms", "38:3 case",
  ]);
  expect(ownLimits(index, fixture("suites.test.ts"))).toEqual([
    "5:1 suite positional derived19462ms", "6:3 hook positional derived5767ms", "7:3 case", "8:3 case positional derived29193ms",
    "9:3 suite", "10:5 case", "12:3 suite option derived43790ms", "13:5 case", "16:1 suite", "17:3 case", "19:22 suite",
    "20:3 case",
  ]);
});

it("reads no limit from options it cannot see, and none from a third argument that is the body", () => {
  const source = [
    'import { afterAll, it } from "vitest";',
    'import { timeLimit } from "../helpers/time-limit.js";',
    "const options = { timeout: timeLimit(\"interim5s\") };",
    "const timeout = timeLimit(\"interim10s\");",
    'it("spread", { ...options }, () => {});',
    'it("named options", options, () => {});',
    'it("shorthand", { timeout }, () => {});',
    'it("retry only", { retry: 2 }, () => {});',
    "afterAll(() => {}, timeout);",
  ].join("\n");
  const index = indexTestSources({ port: fixturePort({ "__tests__/unit/options.test.ts": source }), table,
    defaultExclude: [] });

  expect(ownLimits(index, "__tests__/unit/options.test.ts")).toEqual([
    "5:1 case option unresolved options", "6:1 case option unresolved options", "7:1 case option interim10s", "8:1 case",
    "9:1 hook positional interim10s",
  ]);
});

const fixtureConfig = [
  'import { defineConfig } from "vitest/config";',
  'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
  "export default defineConfig({ test: { projects: [{ test: {",
  `  name: "fixtures", include: ["${LOCATION_FIXTURES}/*.test.ts"],`,
  '  testTimeout: timeLimit("interim5s"), hookTimeout: timeLimit("interim10s"),',
  "} }] } });",
].join("\n");

function inherited(index: TestSourceIndex, file: string): string[] {
  return index.registrations.filter(registration => registration.file === file && registration.inherits !== undefined)
    .map(({ location, inherits }) => {
      const from = inherits?.from === "suite" ? `suite ${inherits.suite.slice(inherits.suite.lastIndexOf("/") + 1)}`
        : inherits?.from === "default" ? `${inherits.project} ${inherits.option} ${inherits.source.kind === "class"
          ? `${inherits.source.call.className} at ${inherits.source.call.line}:${inherits.source.call.column}`
          : inherits.source.kind}`
          : `unresolved ${inherits?.reason ?? ""}`;
      return `${location.line}:${location.column} ${from}`;
    });
}

it("inherits the nearest enclosing suite's limit, else the project default, and nothing a function's callers decide", () => {
  const index = indexTestSources({ port: fixturePort({ "vitest.config.ts": fixtureConfig }), table, defaultExclude: [] });

  expect(inherited(index, fixture("suites.test.ts"))).toEqual([
    "7:3 suite suites.test.ts:5:1", "9:3 suite suites.test.ts:5:1", "10:5 suite suites.test.ts:5:1",
    "13:5 suite suites.test.ts:12:3", "16:1 fixtures testTimeout interim5s at 5:16",
    "17:3 fixtures testTimeout interim5s at 5:16", "19:22 fixtures testTimeout interim5s at 5:16",
    "20:3 fixtures testTimeout interim5s at 5:16",
  ]);
  expect(inherited(index, fixture("cases.test.ts")).filter(entry => !entry.includes("testTimeout"))).toEqual([
    "38:3 unresolved function",
  ]);
});

it("gives a hook with no limit its project's hook default, and leaves a file outside every project unresolved", () => {
  const files = {
    "vitest.config.ts": fixtureConfig,
    [fixture("hooks.test.ts")]: 'import { afterAll, describe } from "vitest";\ndescribe("s", () => { afterAll(() => {}); });\n',
    "__tests__/helpers/registers.ts": 'import { it } from "vitest";\nexport function register(): void { it("x", () => {}); }\nit("y", () => {});\n',
  };
  const index = indexTestSources({ port: fixturePort(files), table, defaultExclude: [] });

  expect(inherited(index, fixture("hooks.test.ts"))).toEqual(["2:1 fixtures testTimeout interim5s at 5:16",
    "2:23 fixtures hookTimeout interim10s at 5:53"]);
  expect(inherited(index, "__tests__/helpers/registers.ts")).toEqual(["2:36 unresolved function",
    "3:1 unresolved no-project"]);
});

function wrapperCalls(index: TestSourceIndex): string[] {
  return index.registrations.filter(({ kind }) => kind === "wrapper").map(({ file, location, name, wrapper }) => {
    const source = wrapper?.declaration;
    const site = source?.kind === "class" ? `${source.call.className} at ${source.call.file}:${source.call.line}`
      : `unresolved ${source?.kind === "unresolved" ? source.reason : ""}`;
    return `${file}:${location.line}:${location.column} ${name} ${site}${wrapper?.onlyRegistration === true ? " only" : ""}`;
  });
}

it("marks a call to a wrapper with its entry's declaration site, and whether it is its file's only registration", () => {
  const burst = 'import { it } from "vitest";\nimport { BURST_MS } from "./burst-limits.js";\n'
    + "export function registerBurst(layout: string): void { it(layout, () => {}, BURST_MS); }\n";
  const files = {
    "__tests__/helpers/bursts.ts": burst,
    "__tests__/helpers/burst-limits.ts": 'import { timeLimit } from "./time-limit.js";\nexport const BURST_MS = timeLimit("interim30s");\n',
    "__tests__/helpers/other-bursts.ts": "export function registerBurst(layout: string): void { void layout; }\n",
    "__tests__/integration/only.test.ts": '/** one call */\nimport { registerBurst } from "../helpers/bursts.js";\n\nregisterBurst("default");\n',
    "__tests__/integration/with-hook.test.ts": 'import { afterAll } from "vitest";\nimport { registerBurst } from "../helpers/bursts.js";\n'
      + 'registerBurst("default");\nafterAll(() => {});\n',
    "__tests__/integration/with-statement.test.ts": 'import { registerBurst } from "../helpers/bursts.js";\nregisterBurst("a");\nprepare();\n',
    "__tests__/integration/lookalike.test.ts": 'import { registerBurst } from "../helpers/other-bursts.js";\nregisterBurst("default");\n',
  };
  const wrappers = [
    { wrapper: "registerNow", module: fixture("register.ts"), declaration: "REGISTERED_LIMIT", declarationModule: fixture("register.ts") },
    { wrapper: "registerBurst", module: "__tests__/helpers/bursts.ts", declaration: "BURST_MS",
      declarationModule: "__tests__/helpers/burst-limits.ts" },
  ];
  const index = indexTestSources({ port: fixturePort(files), table: { ...table, wrappers }, defaultExclude: [] });
  const missing = indexTestSources({ port: fixturePort(files), defaultExclude: [],
    table: { ...table, wrappers: [{ ...wrappers[1]!, declaration: "ABSENT_MS" }] } });

  expect(wrapperCalls(index)).toEqual([
    `${fixture("wrapped.test.ts")}:4:1 registerNow derived12975ms at ${fixture("register.ts")}:6`,
    "__tests__/integration/only.test.ts:4:1 registerBurst interim30s at __tests__/helpers/burst-limits.ts:2 only",
    "__tests__/integration/with-hook.test.ts:3:1 registerBurst interim30s at __tests__/helpers/burst-limits.ts:2",
    "__tests__/integration/with-statement.test.ts:2:1 registerBurst interim30s at __tests__/helpers/burst-limits.ts:2",
  ]);
  expect(wrapperCalls(missing)).toContain("__tests__/integration/only.test.ts:4:1 registerBurst unresolved export only");
});

it("gives its results in the same order whatever order the port lists files in", () => {
  const port = fixturePort({ "vitest.config.ts": fixtureConfig });
  const reversed: TestSourcePort = { ...port, list: directory => [...port.list(directory)].reverse() };
  const order = (index: TestSourceIndex): string[][] => [index.registrations.map(({ id }) => id),
    index.bindings.map(({ binding, uses }) => [binding.id, ...uses.map(({ file, line, column }) => `${file}:${line}:${column}`)].join(" "))];

  expect(order(indexTestSources({ port: reversed, table, defaultExclude: [] })))
    .toEqual(order(indexTestSources({ port, table, defaultExclude: [] })));
  expect(order(indexTestSources({ port, table, defaultExclude: [] }))[0]?.[0]).toBe(`${fixture("cases.test.ts")}:8:1`);
});
