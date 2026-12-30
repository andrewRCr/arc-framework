import { REPORT_ARCHIVE_DIGEST } from "../../../helpers/time-limit-runs.js";
/** each row of a reading mapped through one locating run to the one declaration its source establishes, or listed */
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { checkRowMapping } from "../../../../src/lib/time-limit-derivation/mapping-check.js";
import { planRaises } from "../../../../src/lib/time-limit-derivation/raise.js";
import { readDerivation, type DerivationReading } from "../../../../src/lib/time-limit-derivation/reading.js";
import { mapRows, type MappedDeclaration, type MappingListing,
  type RowMapping } from "../../../../src/lib/time-limit-derivation/row-mapping.js";
import type { SourceChanges } from "../../../../src/lib/time-limit-derivation/source-changes.js";
import { defaultCases, projectDefaultFixture } from "../../../fixtures/time-limit-project-defaults.js";
import { indexTestSources, type SourceIndexInput,
  type TestSourceIndex } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { readStops } from "../../../../src/lib/time-limit-derivation/stops.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";
import { LOCATION_FIXTURES, readLocationReport, type LocationReport } from "../../../helpers/time-limit-locations.js";
import { NESTED_HELPER_PATH, NESTED_HELPER_SOURCE } from "../../../helpers/time-limit-fixture-helpers.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const disk = packageSourcePort(packageRoot);
const fixture = (name: string): string => `${LOCATION_FIXTURES}/${name}`;
const integration = (name: string): string => `__tests__/integration/${name}`;
const vitest = 'import { afterAll, beforeAll, describe, it } from "vitest";';
const classImport = 'import { timeLimit, unscaledTimeLimit, type TimeLimit } from "../helpers/time-limit.js";';
const helperImport = 'import { timeLimit } from "./time-limit.js";';

const sources: Readonly<Record<string, string>> = {
  "vitest.config.ts": [
    'import { defineConfig } from "vitest/config";',
    'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
    "export default defineConfig({ test: { projects: [{ test: {",
    `  name: "fixtures", include: ["${LOCATION_FIXTURES}/*.test.ts", "__tests__/integration/*.test.ts"],`,
    '  testTimeout: timeLimit("interim5s"), hookTimeout: timeLimit("interim10s"),',
    "} }] } });",
  ].join("\n"),
  "__tests__/helpers/lifecycle.ts": `${helperImport}\nexport const LIFECYCLE_MS = timeLimit("interim90s");\n`,
  [integration("fast.test.ts")]: `${vitest}\nimport { LIFECYCLE_MS } from "../helpers/lifecycle.js";\nit("fast", () => {}, LIFECYCLE_MS);\n`,
  [integration("fast-too.test.ts")]: `${vitest}\nimport { LIFECYCLE_MS } from "../helpers/lifecycle.js";\nit("fast too", () => {}, LIFECYCLE_MS);\n`,
  [integration("slow.test.ts")]: `${vitest}\nimport { LIFECYCLE_MS } from "../helpers/lifecycle.js";\nit("slow", () => {}, LIFECYCLE_MS);\n`,
  [integration("unrun.test.ts")]: `${vitest}\nimport { LIFECYCLE_MS } from "../helpers/lifecycle.js";\nit("never run", () => {}, LIFECYCLE_MS);\n`,
  [integration("same-spelling.test.ts")]: [vitest, classImport, 'const LIFECYCLE_MS = timeLimit("interim90s");',
    'it("own binding", () => {}, LIFECYCLE_MS);'].join("\n"),
  [integration("limits.test.ts")]: [vitest, classImport, 'import { nestedRunLimit } from "../helpers/call-limit.js";',
    "const slow = process.platform === \"win32\";",
    'it("nested", () => {}, nestedRunLimit(timeLimit("interim30s")));',
    'it("checked", () => {}, unscaledTimeLimit(2000));',
    'it("candidates", () => {}, slow ? timeLimit("interim60s") : timeLimit("interim30s"));',
    'function register(timeout: TimeLimit): void { it("parameter", () => {}, timeout); }',
    'register(timeLimit("interim30s"));'].join("\n"),
  [integration("timing.test.ts")]: [vitest, classImport, 'const TIMING_MS = timeLimit("interim60s");',
    "const ALIAS_MS = TIMING_MS;", "beforeAll(() => {}, TIMING_MS);", 'it("timed", () => {}, ALIAS_MS);'].join("\n"),
  "__tests__/helpers/burst-limits.ts": `${helperImport}\nexport const BURST_MS = timeLimit("interim60s");\n`,
  "__tests__/helpers/bursts.ts": [vitest, 'import { BURST_MS } from "./burst-limits.js";',
    "export function registerBurst(layout: string): void {",
    '  describe(layout, () => { it("a", () => {}, BURST_MS); it("b", () => {}, BURST_MS); });', "}"].join("\n"),
  "__tests__/helpers/mixed-bursts.ts": [vitest, helperImport, 'import { BURST_MS } from "./burst-limits.js";',
    "export function registerMixed(layout: string): void {",
    '  describe(layout, () => { it("a", () => {}, BURST_MS); it("b", () => {}, timeLimit("interim30s")); });', "}"].join("\n"),
  "__tests__/helpers/family.ts": [vitest, helperImport, "export function registerFamily(name: string): void {",
    '  describe(name, () => { it("one", () => {}, timeLimit("interim30s")); });', "}"].join("\n"),
  [integration("burst-default.test.ts")]: 'import { registerBurst } from "../helpers/bursts.js";\nregisterBurst("default");\n',
  [integration("burst-hooked.test.ts")]: [vitest, 'import { registerBurst } from "../helpers/bursts.js";',
    'registerBurst("hooked");', "afterAll(() => {});"].join("\n"),
  [integration("burst-mixed.test.ts")]: 'import { registerMixed } from "../helpers/mixed-bursts.js";\nregisterMixed("mixed");\n',
  // a call to a package's member, such as a module mock, is no family; the mock is spelled in parts so the guard that
  // keeps module-mocking files in the isolated tier does not read this fixture text as a mock of this file's own
  [integration("family.test.ts")]: 'import { vi } from "vitest";\nimport { registerFamily } from "../helpers/family.js";\n'
    + "vi." + 'mock("node:fs");\nregisterFamily("family");\n',
};

const table: SourceIndexInput["table"] = {
  classes: { interim5s: 5000, interim10s: 10_000, interim15s: 15_000, interim20s: 20_000, interim30s: 30_000,
    interim60s: 60_000, interim90s: 90_000,
    derived5767ms: 5767, derived12975ms: 12_975, derived19462ms: 19_462, derived29193ms: 29_193, derived43790ms: 43_790 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [
    { wrapper: "registerNow", module: fixture("register.ts"), declaration: "REGISTERED_LIMIT",
      declarationModule: fixture("register.ts") },
    { wrapper: "registerBurst", module: "__tests__/helpers/bursts.ts", declaration: "BURST_MS",
      declarationModule: "__tests__/helpers/burst-limits.ts" },
    { wrapper: "registerMixed", module: "__tests__/helpers/mixed-bursts.ts", declaration: "BURST_MS",
      declarationModule: "__tests__/helpers/burst-limits.ts" },
  ],
};

function sourcePort(reverse = false): TestSourcePort {
  const paths = [...disk.list(LOCATION_FIXTURES), "__tests__/helpers/time-limit.ts"];
  const files: Record<string, string> = { ...Object.fromEntries(paths.map(path => [path, disk.read(path) ?? ""])),
    [NESTED_HELPER_PATH]: NESTED_HELPER_SOURCE, ...sources };
  return {
    list: directory => {
      const listed = Object.keys(files).filter(path => path.startsWith(`${directory}/`));
      return reverse ? listed.reverse() : listed;
    },
    read: path => files[path],
  };
}

// the 1-based line and column where a needle first appears in a source file, as the runner and the index give them
function where(file: string, needle: string): { line: number; column: number } {
  const text = sources[file] ?? disk.read(file) ?? "";
  const offset = text.indexOf(needle);
  if (offset < 0) throw new Error(`No ${needle} in ${file}`);
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
}

function spot(file: string, needle: string, after = ""): string {
  const text = sources[file] ?? disk.read(file) ?? "";
  const start = after === "" ? 0 : text.indexOf(after) + after.length;
  const before = text.slice(0, text.indexOf(needle, start)).split("\n");
  return `${file}:${before.length}:${(before.at(-1)?.length ?? 0) + 1}`;
}

interface Row {
  readonly fullName: string;
  readonly status?: "passed" | "failed" | "skipped";
  readonly duration?: number;
  readonly location?: { line: number; column: number };
}

function report(files: Readonly<Record<string, readonly Row[]>>, located: LocationReport = { testResults: [] }): string {
  return JSON.stringify({ testResults: [...located.testResults, ...Object.entries(files).map(([file, rows]) => ({
    name: `packages/arc-framework/${file}`,
    assertionResults: rows.map(({ status = "passed", ...row }) => ({ ...row, status, failureMessages: [] })),
  }))] });
}

const located = (file: string, fullName: string): Row => ({ fullName, location: where(file, `it("${fullName}"`) });
const head = (id: string): string => id.padStart(40, "0");

interface Run {
  readonly kind: "night" | "dispatch";
  readonly archives: Readonly<Record<string, string>>;
}

function readRuns(runs: Readonly<Record<string, Run>>, reverse = false): DerivationReading {
  const listed = (kind: Run["kind"]) => Object.keys(runs).filter(id => runs[id]?.kind === kind).sort().reverse();
  const run = (id: string) => ({ id, path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: head(id),
    event: runs[id]?.kind === "night" ? "schedule" : "workflow_dispatch", status: "completed", run_attempt: 1 });
  const port: DerivationPort = {
    nightlies: () => listed("night").map(run),
    run,
    artifacts: id => Object.keys(runs[id]?.archives ?? {}).map(name => ({ name, expired: false, digest: REPORT_ARCHIVE_DIGEST })),
    download: (id, artifacts) => new Map(artifacts.map(({ name }) => [name, { report: runs[id]?.archives[name] ?? "" }])),
  };
  const reading = readDerivation({ nights: listed("night").length, namedRuns: listed("dispatch").map(id => ({ id, kind: "dispatch" })) }, [], port);
  return reverse ? { ...reading, runs: [...reading.runs].reverse(), rows: [...reading.rows].reverse() } : reading;
}

let locations: LocationReport;
beforeAll(async () => {
  locations = await readLocationReport();
});

const linux = "full-portability-report-Linux-1-1";
const windowsArchive = "full-portability-report-Windows-1-1";

// the locating run: the runner's own report of the location fixtures, and rows for the in-memory files
function locatingArchives(): Record<string, string> {
  return {
    [linux]: report({
      [integration("fast.test.ts")]: [located(integration("fast.test.ts"), "fast")],
      [integration("fast-too.test.ts")]: [located(integration("fast-too.test.ts"), "fast too")],
      [integration("slow.test.ts")]: [{ fullName: "slow" }],
      [integration("same-spelling.test.ts")]: [located(integration("same-spelling.test.ts"), "own binding")],
      [integration("limits.test.ts")]: ["nested", "checked", "candidates", "parameter"]
        .map(name => located(integration("limits.test.ts"), name)),
      [integration("timing.test.ts")]: [located(integration("timing.test.ts"), "timed")],
      [integration("burst-default.test.ts")]: [{ fullName: "default a" }, { fullName: "default b", status: "skipped" }],
      [integration("burst-hooked.test.ts")]: [{ fullName: "hooked a" }],
      [integration("burst-mixed.test.ts")]: [{ fullName: "mixed a" }, { fullName: "mixed b" }],
      [integration("family.test.ts")]: [{ fullName: "family one" }],
    }, locations),
    // the same names elsewhere in the locating run: one at another call, one with no location
    [windowsArchive]: report({ [fixture("cases.test.ts")]: [
      { fullName: "concurrent", location: where(fixture("cases.test.ts"), "skip(\"skipped\"") },
      { fullName: "test call" },
    ] }),
  };
}

// an older night, its rows at locations the source no longer has, with the durations the fit reads
const older: Run = { kind: "night", archives: { "full-portability-report-Windows-2-1": report({
  [fixture("cases.test.ts")]: [
    { fullName: "same-line call", duration: 120, location: where(fixture("cases.test.ts"), "it(\"second on its line\"") },
    { fullName: "renamed away", duration: 40, location: { line: 8, column: 1 } },
  ],
  [integration("fast.test.ts")]: [{ fullName: "fast", duration: 100_000, location: { line: 40, column: 1 } }],
  [integration("slow.test.ts")]: [{ fullName: "slow", duration: 50 }],
}) } };

function noChanges(): SourceChanges & { readonly asked: [string, readonly string[]][] } {
  return changedOnly([]);
}

function changedOnly(changed: readonly string[]): SourceChanges & { readonly asked: [string, readonly string[]][] } {
  const asked: [string, readonly string[]][] = [];
  return { asked, changed: (commit, paths) => {
    asked.push([commit, paths]);
    return new Set(paths.filter(path => changed.includes(path)));
  } };
}

function index(reverse = false): TestSourceIndex {
  return indexTestSources({ port: sourcePort(reverse), table, defaultExclude: [] });
}

function map(changes: SourceChanges = noChanges(), runs: Readonly<Record<string, Run>> = { "200": older,
  "300": { kind: "dispatch", archives: locatingArchives() } }): RowMapping {
  return mapRows({ reading: readRuns(runs), index: index(), changes, locatingRunId: "300" });
}

const short = (id: string): string => id.slice(id.lastIndexOf("/") + 1);

function declared(declarations: readonly MappedDeclaration[], file?: string): string[] {
  return declarations.filter(({ cases }) => cases.length > 0 && (file === undefined || cases.some(key => key.file === file)))
    .map(({ id, kind, className, calls, held }) => `${short(id)} ${kind} ${className}${held ? " held" : ""}: ${calls
      .map(({ registration, cases }) => `${short(registration)} [${cases.map(({ fullName }) => fullName).join(", ")}]`)
      .join("; ")}`);
}

function listedRows(listings: readonly MappingListing[], file?: string): string[] {
  return listings.filter(listing => listing.fullName !== undefined && (file === undefined || listing.file === file))
    .map(({ kind, reason, detail, fullName, file: from }) => `${kind} ${reason}${detail === undefined ? "" : ` (${detail})`}`
      + ` ${short(from)} ${fullName ?? ""}`);
}

const cases = fixture("cases.test.ts");

it("credits the inheriting rows once to each project's named case default", () => {
  const { index, mapping } = projectDefaultFixture();

  for (const { project, binding, file, fullName } of defaultCases) {
    expect.soft(index.registrations.find(registration => registration.file === file)?.inherits)
      .toMatchObject({ from: "default", project });
    expect.soft(mapping.declarations.filter(site =>
      site.cases.some(key => key.file === file && key.fullName === fullName))).toMatchObject([
      { kind: "default", binding: { name: binding }, projects: expect.arrayContaining([project]), held: false },
    ]);
  }
  expect(mapping.declarations.flatMap(({ cases: keys }) => keys)).toHaveLength(defaultCases.length);
  expect(mapping.listings).toEqual([]);
});

const configDefault = spot("vitest.config.ts", "timeLimit(\"interim5s\")");

describe("the locating run", () => {
  it("maps each row through the named locating run's rows of its file and full name, never through its own location", () => {
    const mapping = map();

    expect(mapping.locatingRun).toEqual({ id: "300", kind: "dispatch", attempt: 1, headSha: head("300"),
      platforms: ["Linux", "Windows"],
      archives: Object.keys(locatingArchives()).map(name => ({ name, digest: REPORT_ARCHIVE_DIGEST })) });
    // the older night's sample sits at the other call on line 9, but the locating run puts the case on line 8
    expect(declared(mapping.declarations, cases).filter(line => line.includes("same-line call")
      || line.includes("second on its line"))).toEqual([
      // a listed row of the file holds every declaration the file can reach
      `cases.test.ts:8:32 case derived5767ms held: cases.test.ts:8:1 [same-line call]`,
      expect.stringMatching(/^vitest\.config\.ts:\d+:16 default interim5s held: .*cases\.test\.ts:9:36 \[second on its line\]/u),
    ]);
  });

  it("takes the newest night read when no locating run is named, and refuses one the reading lacks", () => {
    const runs = { "200": older, "300": { kind: "night", archives: locatingArchives() } } as const;
    const reading = readRuns(runs, true);

    expect(mapRows({ reading, index: index(), changes: noChanges() }).locatingRun.id).toBe("300");
    expect(() => mapRows({ reading, index: index(), changes: noChanges(), locatingRunId: "301" })).toThrow(
      /Locating run 301 is not among the runs read. Read it as well, or name a run read, and retry/u);
    expect(() => mapRows({ reading: readRuns({ "300": { kind: "dispatch", archives: locatingArchives() } }), index: index(),
      changes: noChanges() })).toThrow(/No night was read to locate the rows/u);
  });

  it("lists a name the locating run lacks, holds at more than one location, or holds only with no location", () => {
    const mapping = map();
    const listing = (fullName: string) => mapping.listings.find(item => item.fullName === fullName);

    // grouped by the helper a file calls to register them, else by file, so a session reads one group at a time
    expect(listedRows(mapping.listings).filter(line => line.startsWith("location"))).toEqual([
      "location unlocated burst-hooked.test.ts hooked a",
      "location unlocated family.test.ts family one",
      "location unlocated (wrapper-limits) burst-mixed.test.ts mixed a",
      "location unlocated (wrapper-limits) burst-mixed.test.ts mixed b",
      "location unlocated wrapped.test.ts registered later case in a helper's suite",
      "location absent cases.test.ts renamed away",
      "location no-call cases.test.ts template each 1",
      "location no-call cases.test.ts template each 2",
      "location several-locations cases.test.ts concurrent",
      "location several-locations cases.test.ts test call",
      "location unlocated slow.test.ts slow",
    ]);
    expect(mapping.listings.filter(({ reason }) => reason === "unlocated").map(({ group }) => group)).toEqual([
      "family registerBurst", "family registerFamily", "family registerMixed", "family registerMixed",
      "family registerNow, registerSuite", `file ${integration("slow.test.ts")}`,
    ]);
    expect(listing("test call")?.candidates).toEqual(["10:1", "unlocated"]);
    // a row whose call is not established holds every declaration its file can reach, its project's default among them
    expect(listing("renamed away")?.holds).toEqual(expect.arrayContaining([`${cases}:8:32`, configDefault]));
    expect(listing("renamed away")?.origins).toEqual([{ runId: "200", platform: "Windows",
      artifactName: "full-portability-report-Windows-2-1", row: 1 }]);
  });
});

describe("the declaration a registration reaches", () => {
  it("maps an own limit to its class call, a wrapper call to its entry's, and an inherited one to the nearest suite's or the default's", () => {
    const mapping = map();
    const suites = fixture("suites.test.ts");

    expect(declared(mapping.declarations, suites)).toEqual([
      `suites.test.ts:12:${where(suites, "timeLimit(\"derived43790ms\")").column} suite derived43790ms: suites.test.ts:13:5 [suite with a limit nested override inherits the override]`,
      `suites.test.ts:15:4 suite derived19462ms: suites.test.ts:10:5 [suite with a limit nested without a limit inherits through the nested suite]; suites.test.ts:7:3 [suite with a limit inherits the suite limit]`,
      `suites.test.ts:8:${where(suites, "timeLimit(\"derived29193ms\")").column} case derived29193ms: suites.test.ts:8:3 [suite with a limit declares its own]`,
      expect.stringMatching(/^vitest\.config\.ts:\d+:16 default interim5s held: /u),
    ]);
    const defaults = mapping.declarations.find(({ id }) => id === configDefault);
    expect(defaults?.projects).toEqual(["fixtures"]);
    // each call's cases stay together, so a case that needs more takes a class at its own call
    expect(defaults?.calls.filter(({ registration }) => registration.startsWith(suites) || registration.startsWith(cases))
      .map(({ registration, cases: keys }) => `${short(registration)} ${keys.map(({ fullName }) => fullName).join(", ")}`))
      .toEqual([
        "cases.test.ts:21:16 one-line each 1, one-line each 2", "cases.test.ts:29:20 skip if",
        "cases.test.ts:32:20 chained modifiers 1", "cases.test.ts:34:21 local alias each 1, local alias each 2",
        "cases.test.ts:9:1 first on its line", "cases.test.ts:9:36 second on its line",
        "suites.test.ts:17:3 suite without a limit inherits the project default",
        "suites.test.ts:20:3 suite each 1 case in each suite, suite each 2 case in each suite",
      ]);
    expect(declared(mapping.declarations, fixture("wrapped.test.ts"))).toEqual([
      `register.ts:6:${where(fixture("register.ts"), "timeLimit(").column} case derived12975ms held: wrapped.test.ts:4:1 [registered now]`,
    ]);
    expect(listedRows(mapping.listings, cases).filter(line => line.startsWith("source"))).toEqual([
      "source inheritance (function) cases.test.ts helper registered in a local function",
    ]);
  });

  it("maps a nested limit to its inner class with today's values, and lists a checked, a conditional and an unresolved one", () => {
    const mapping = map();
    const limits = integration("limits.test.ts");
    const inner = spot(limits, "timeLimit(\"interim30s\")");
    const choices = [spot(limits, "timeLimit(\"interim60s\")"), spot(limits, "timeLimit(\"interim30s\")", "interim60s")];

    expect(mapping.declarations.find(({ id }) => id === inner)).toEqual(expect.objectContaining({
      kind: "case", className: "interim30s", cases: [{ file: limits, fullName: "nested" }],
      nested: { outer: expect.objectContaining({ file: limits }), effectiveMs: { linux: 30_000, win32: 90_000, darwin: 30_000 } },
    }));
    expect(mapping.listings.filter(({ file, fullName }) => file === limits && fullName !== undefined)
      .map(({ reason, detail, fullName, candidates, holds }) =>
      [reason, detail, fullName, candidates, holds.length])).toEqual([
      ["checked", undefined, "checked", [spot(limits, "unscaledTimeLimit(2000)")], 0],
      ["unresolved", "parameter", "parameter", [spot(limits, "timeout); }")], expect.any(Number)],
      ["candidates", undefined, "candidates", [...choices].sort(), 2],
    ]);
  });

  it("makes one declaration of every registration that reaches one class call, in whatever file", () => {
    const lifecycle = spot("__tests__/helpers/lifecycle.ts", "timeLimit(");
    const declarations = map().declarations.filter(({ id }) => id === lifecycle);

    expect(declarations).toEqual([expect.objectContaining({ kind: "case", className: "interim90s",
      binding: { file: "__tests__/helpers/lifecycle.ts", name: "LIFECYCLE_MS" },
      cases: [{ file: integration("fast-too.test.ts"), fullName: "fast too" }, { file: integration("fast.test.ts"), fullName: "fast" }],
      calls: [
        { registration: `${integration("fast-too.test.ts")}:3:1`, cases: [{ file: integration("fast-too.test.ts"), fullName: "fast too" }] },
        { registration: `${integration("fast.test.ts")}:3:1`, cases: [{ file: integration("fast.test.ts"), fullName: "fast" }] },
      ] })]);
  });
});

describe("a wrapper's unlocated rows", () => {
  it("maps them only where the file's one registration is one call to a wrapper that registers every case under one declaration", () => {
    const mapping = map();
    const burst = spot("__tests__/helpers/burst-limits.ts", "timeLimit(");

    expect(declared(mapping.declarations, integration("burst-default.test.ts"))).toEqual([
      `${short(burst)} case interim60s held: burst-default.test.ts:2:1 [default a, default b]`,
    ]);
    expect(listedRows(mapping.listings).filter(line => line.includes("burst-") || line.includes("family"))).toEqual([
      "location unlocated burst-hooked.test.ts hooked a",
      "location unlocated family.test.ts family one",
      "location unlocated (wrapper-limits) burst-mixed.test.ts mixed a",
      "location unlocated (wrapper-limits) burst-mixed.test.ts mixed b",
    ]);
  });
});

describe("shared and mixed bindings", () => {
  it("lists every row of a declaration whose binding also limits a hook, an alias's included, and writes none of them", () => {
    const mapping = map();
    const timing = spot(integration("timing.test.ts"), "timeLimit(");

    expect(mapping.declarations.find(({ id }) => id === timing)).toEqual(expect.objectContaining({ kind: "hook",
      cases: [], held: true }));
    expect(mapping.listings.filter(({ holds }) => holds.includes(timing)).map(({ kind, reason, fullName, candidates }) =>
      [kind, reason, fullName, candidates])).toEqual([
      ["binding", "mixed", undefined, [`${integration("timing.test.ts")}#ALIAS_MS`, `${integration("timing.test.ts")}#TIMING_MS`]],
      ["binding", "mixed", "timed", [`${integration("timing.test.ts")}#ALIAS_MS`, `${integration("timing.test.ts")}#TIMING_MS`]],
    ]);
  });

  it("holds from lowering a declaration with a use whose rows are listed or that maps no row, the listing naming it", () => {
    const mapping = map();
    const lifecycle = spot("__tests__/helpers/lifecycle.ts", "timeLimit(");
    const own = spot(integration("same-spelling.test.ts"), "timeLimit(");

    expect(mapping.declarations.filter(({ id }) => id === lifecycle || id === own).map(({ id, held, cases }) =>
      [short(id), held, cases.length])).toEqual([[short(lifecycle), true, 2], [short(own), false, 1]]);
    expect(mapping.listings.filter(({ holds }) => holds.includes(lifecycle)).map(({ kind, reason, fullName, candidates }) =>
      [kind, reason, fullName ?? candidates.map(short).join(", ")])).toEqual([
      ["use", "unmapped", "slow.test.ts:3:1, unrun.test.ts:3:1"],
      ["location", "unlocated", "slow"],
    ]);
  });
});

describe("changed source", () => {
  it("lists every row whose file, binding file or wrapper source changed since the locating run's head, the file first", () => {
    const changes = changedOnly([integration("fast.test.ts"), "__tests__/helpers/lifecycle.ts", "__tests__/helpers/bursts.ts",
      cases]);
    const mapping = map(changes);

    expect(listedRows(mapping.listings).filter(line => line.startsWith("changed") && !line.includes("cases.test.ts")))
      .toEqual([
        "changed source-changed burst-default.test.ts default a",
        "changed source-changed burst-default.test.ts default b",
        "changed source-changed fast-too.test.ts fast too",
        "changed file-changed fast.test.ts fast",
      ]);
    expect(mapping.listings.find(({ fullName }) => fullName === "fast too")?.candidates).toEqual(["__tests__/helpers/lifecycle.ts"]);
    // a changed file comes before every other reason, so a name its locating run lacks is listed as changed
    expect(mapping.listings.find(({ fullName }) => fullName === "renamed away")?.reason).toBe("file-changed");
    expect(listedRows(mapping.listings, cases).every(line => line.startsWith("changed file-changed"))).toBe(true);
    expect(changes.asked).toEqual([[head("300"), expect.arrayContaining([integration("fast.test.ts"),
      "__tests__/helpers/lifecycle.ts", "__tests__/helpers/bursts.ts", "__tests__/helpers/burst-limits.ts", "vitest.config.ts"])]]);
  });
});

describe("the fit's input", () => {
  const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2, ceilingMs: 1_000_000 };

  it("gives planRaises and readStops declarations they take unchanged, a held declaration's raise going through", () => {
    const reading = readRuns({ "200": older, "300": { kind: "dispatch", archives: locatingArchives() } });
    const mapping = mapRows({ reading, index: index(), changes: noChanges(), locatingRunId: "300" });
    const plan = planRaises({ cases: reading.cases, table, settings, declarations: mapping.declarations, pairs: [],
      nameClass: linuxMs => `derived${linuxMs}ms` });

    expect(plan.raises.map(({ id, from, to }) => [short(id), from, to.name])).toEqual([
      [short(spot("__tests__/helpers/lifecycle.ts", "timeLimit(")), "interim90s", "derived160000ms"],
    ]);
    expect(readStops({ ...reading, margin: settings.margin, declarations: mapping.declarations, plan }))
      .toEqual({ flagged: [], listed: [], listedRunErrors: [], held: [] });
  });

  it("gives every row of the reading one declaration or one listing, the same whatever order the input comes in", () => {
    const runs = { "200": older, "300": { kind: "dispatch", archives: locatingArchives() } } as const;
    const reading = readRuns(runs);
    const mapping = mapRows({ reading, index: index(), changes: noChanges(), locatingRunId: "300" });
    const outcomes = reading.rows.map(row => mapping.declarations.filter(({ cases: keys }) => keys.some(key =>
      key.file === row.file && key.fullName === row.fullName)).length + mapping.listings.filter(({ origins }) =>
      origins.some(origin => origin.runId === row.runId && origin.artifactName === row.artifactName && origin.row === row.row))
      .length);

    expect(outcomes.every(count => count === 1)).toBe(true);
    expect(mapRows({ reading: readRuns(runs, true), index: index(true), changes: noChanges(), locatingRunId: "300" }))
      .toEqual(mapping);
  });

  it("refuses a mapping that gives a row no outcome or two, or marks a declaration held that no listing holds", () => {
    const reading = readRuns({ "200": older, "300": { kind: "dispatch", archives: locatingArchives() } });
    const mapping = mapRows({ reading, index: index(), changes: noChanges(), locatingRunId: "300" });
    const slow = mapping.listings.find(({ fullName }) => fullName === "slow");
    const fast = mapping.declarations.find(({ cases: keys }) => keys.some(({ fullName }) => fullName === "fast"));

    expect(() => checkRowMapping(reading.rows, { ...mapping, listings: mapping.listings.filter(listing => listing !== slow) }))
      .toThrow(/gives row \d+ of .* in run \d+ .*slow.* 0 outcomes.*a defect in the mapping/u);
    expect(() => checkRowMapping(reading.rows, { ...mapping, declarations: mapping.declarations.map(declaration =>
      declaration === fast ? { ...declaration, cases: [...declaration.cases, { file: integration("slow.test.ts"), fullName: "slow" }] }
        : declaration) })).toThrow(/slow.* 2 outcomes/u);
    expect(() => checkRowMapping(reading.rows, { ...mapping, declarations: mapping.declarations.map(declaration =>
      declaration.held ? { ...declaration, held: false } : declaration) })).toThrow(/marks .* not held, which its listings do not/u);
  });
});
