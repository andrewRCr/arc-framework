import { expect, it } from "vitest";
import { computeDerivation, deriveAndWrite, deriveLists, type DerivationPorts } from "../../../../src/lib/time-limit-derivation/derive.js";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { readDerivation } from "../../../../src/lib/time-limit-derivation/reading.js";
import { outputDigest } from "../../../../src/lib/time-limit-derivation/record.js";
import { replayDerivation } from "../../../../src/lib/time-limit-derivation/replay.js";
import { readTableFile, writeTableFile, type DerivationTableFile } from "../../../../src/lib/time-limit-derivation/table-file.js";
import { runTimeLimitDerivation } from "../../../../src/scripts/time-limit-derivation.js";
import { defaultCases, projectDefaultFixture } from "../../../fixtures/time-limit-project-defaults.js";
import { expectedListingLines, readListingLines } from "../../../helpers/time-limit-listings.js";
import { LINUX_REPORT, runReport } from "../../../helpers/time-limit-runs.js";

const tablePath = "__tests__/helpers/time-limits.json";
const testPath = "__tests__/unit/derivation-fixture.test.ts";
const failuresPath = "portability-known-failures.json";
const windowsReport = "full-portability-report-Windows-1-1";
const runErrorArchive = "full-portability-report-Windows-2-1";
const linuxDigest = `sha256:${"a".repeat(64)}`;
const windowsDigest = `sha256:${"b".repeat(64)}`;
const revision = "c".repeat(40);
const priorRevision = "d".repeat(40);
const testSource = [
  'import { it } from "vitest";',
  'import { timeLimit } from "../helpers/time-limit.js";',
  'const OUTER = timeLimit("large");',
  'const INNER = timeLimit("small");',
  'it("outer", () => {}, OUTER);',
  'it("inner", () => {}, INNER);',
  "",
].join("\n");

const prior: DerivationTableFile = {
  classes: { small: 1000, large: 2000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  hookClass: null,
  settings: { linuxFloorMs: 100, percentile: 1, classRatio: 2, margin: 1.2, ceilingShare: 0.01, nights: 2,
    nearLimitShare: 0.9, rederivationDays: 30, successNights: 3 },
  wrappers: [],
  floors: [],
  reviewedInputs: [],
  derivation: { sourceRevision: priorRevision, locatingRunId: "70", runs: [], outputDigest: linuxDigest },
};

interface Fixture {
  readonly ports: DerivationPorts;
  readonly files: Map<string, string>;
  readonly writes: string[];
  readonly head: { current: string };
}

function fixture(table = prior, source = testSource, duration = 400, innerDuration = 200,
  windowsMultiplier = duration > 1000 ? 2 : 1): Fixture {
  const files = new Map([
    [tablePath, writeTableFile(table)],
    [testPath, source],
    [failuresPath, JSON.stringify({ entries: [] })],
    ["__tests__/helpers/time-limit.ts", "export function timeLimit(name: string): number { return 0; }\n"
      + "export function unscaledTimeLimit(ms: number): number { return ms; }"],
  ]);
  const at = (name: string): number => source.split("\n").findIndex(line => line.startsWith(`it("${name}"`)) + 1;
  const report = (scale: number): string => runReport({ [testPath]: [
    { fullName: "outer", duration: duration * scale, location: { line: at("outer"), column: 1 } },
    { fullName: "inner", duration: innerDuration * scale, location: { line: at("inner"), column: 1 } },
    { fullName: "unknown", status: "failed" },
  ] });
  const run = (id: string, event: string): ReturnType<DerivationPort["run"]> => ({
    path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: id.padStart(40, "0"),
    event, status: "completed", run_attempt: 1,
  });
  const runs: DerivationPort = {
    run: id => run(id, "workflow_dispatch"),
    nightlies: () => ["90", "80", "70"].map(id => ({ id, ...run(id, "schedule") })),
    artifacts: id => id === "80" ? [] : [
      { name: windowsReport, expired: false, digest: windowsDigest },
      { name: LINUX_REPORT, expired: false, digest: linuxDigest },
    ],
    download: (_, archives) => new Map(archives.map(({ name }) => [
      name, { report: report(name === windowsReport ? windowsMultiplier : 1) },
    ])),
  };
  const head = { current: revision };
  const writes: string[] = [];
  const ports: DerivationPorts = {
    runs, defaultExclude: [],
    source: { list: directory => [...files.keys()].filter(path => path.startsWith(`${directory}/`)),
      read: path => files.get(path) },
    tree: { head: () => head.current, differences: () => [] },
    changes: { changed: () => new Set() },
    files: { read: path => files.get(path), write: (path, text) => { writes.push(path); files.set(path, text); } },
  };
  return { ports, files, writes, head };
}

const runErrorItem = { kind: "run-error-limit", runId: "90", artifactName: runErrorArchive, platform: "Windows",
  source: "unhandled", timer: "case", firstLine: "Test timed out in 5000ms." };

function withRunError({ runs, ...ports }: DerivationPorts, firstLine = runErrorItem.firstLine): DerivationPorts {
  const record = JSON.stringify({ schemaVersion: 1, platform: "win32", shard: { index: 2, count: 2 }, tasks: [],
    runErrors: [{ source: "unhandled", error: { name: "Error", message: `${firstLine}\nRetry details`, causes: [] } }],
  });
  return { ...ports, runs: { ...runs,
    artifacts: id => id === "90"
      ? [...runs.artifacts(id), { name: runErrorArchive, expired: false, digest: windowsDigest }]
      : runs.artifacts(id),
    download: (id, archives) => new Map([
      ...runs.download(id, archives.filter(({ name }) => name !== runErrorArchive)),
      ...archives.filter(({ name }) => name === runErrorArchive).map(({ name }) => [name, { report: runReport({}), record }] as const),
    ]),
  } };
}

function runCommand(args: readonly string[], ports: DerivationPorts, recordText?: string): {
  readonly exit: number; readonly stdout: string; readonly stderr: string;
} {
  let stdout = "";
  let stderr = "";
  const exit = runTimeLimitDerivation(args, {
    read: () => { throw new Error("Unexpected read-only command"); },
    write: options => deriveAndWrite(options, ports),
    lists: options => deriveLists(options, ports),
    replay: () => replayDerivation(readTableFile(recordText ?? ""), ports),
    stdout: text => { stdout += text; },
    stderr: text => { stderr += text; },
  });
  return { exit, stdout, stderr };
}

it.each([
  { mode: "later", args: ["--write"] },
  { mode: "first", args: ["--write", "--first"] },
])("marks all categories unavailable when $mode settings are missing", ({ mode, args }) => {
  const table = { ...(mode === "first" ? interim : prior), settings: { nights: 2 } };
  const { ports } = fixture(table);
  const result = runCommand(args, ports);

  expect(result).toMatchObject({ exit: 1, stderr: expect.stringContaining("linuxFloorMs") });
  expect(readListingLines(result.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable" }));
});

const heldUnknown = {
  file: testPath, fullName: "unknown", reasons: [
    { cause: "unclassified", reason: "no-record", platform: "Windows", artifactName: windowsReport, runId: "90" },
    { cause: "unclassified", reason: "no-record", platform: "Linux", artifactName: LINUX_REPORT, runId: "90" },
  ],
};
const unmappedUnknown = {
  kind: "location", reason: "unlocated", file: testPath, fullName: "unknown", group: `file ${testPath}`,
  candidates: [], holds: [`${testPath}:3:15`, `${testPath}:4:15`],
  origins: [
    { platform: "Linux", artifactName: LINUX_REPORT, runId: "90", row: 2 },
    { platform: "Windows", artifactName: windowsReport, runId: "90", row: 2 },
  ],
};

const emptyLists = { hangs: [], stopLimits: [], runErrors: [], conflicts: [], unmapped: [], held: [], defaults: [], other: [] };
const fixedLinux = { kind: "factor-withheld", platform: "linux", from: 1, reason: "fixed-linux-factor" };
const fittedWindows = { kind: "factor-withheld", platform: "win32", from: 2, fitted: 2, reason: "fit-not-lower" };
const noMacRatio = { kind: "factor-withheld", platform: "darwin", from: 1, reason: "no-measured-ratio" };
const lowerOuter = { kind: "declaration", id: `${testPath}:4:15`, from: "derived2000ms", to: "derived1000ms",
  reference: { kind: "binding", file: testPath, name: "OUTER" } };
const lowerInner = { kind: "declaration", id: `${testPath}:7:38`, from: "derived2000ms", to: "derived1000ms",
  reference: { kind: "call", file: testPath, cases: ["inner"] } };
const lowerMac = { kind: "factor", platform: "darwin", from: 1, to: 0.5,
  note: "Shortens every classed limit on this platform that no sample measures, including helper limits." };

it.each(["later", "first", "replay"])("keeps report and mapping evidence at a reviewed-reference stop in %s", mode => {
  const reference = { kind: "binding", file: testPath, name: "MISSING" } as const;
  const floors: DerivationTableFile["floors"] = [{ reference, platform: "linux", effectiveMs: 1000, revision: priorRevision }];
  const { ports, writes } = fixture({ ...(mode === "first" ? interim : prior), floors });
  const recorded = { ...prior, floors, derivation: { sourceRevision: revision, locatingRunId: "90",
    outputDigest: linuxDigest, runs: [
      { id: "90", kind: "night", attempt: 1, headSha: "90".padStart(40, "0"), platforms: ["Linux", "Windows"],
        archives: [{ name: LINUX_REPORT, digest: linuxDigest }, { name: windowsReport, digest: windowsDigest },
          { name: runErrorArchive, digest: windowsDigest }] },
      { id: "80", kind: "night", attempt: 1, headSha: "80".padStart(40, "0"), platforms: [], archives: [] },
    ],
  } } satisfies DerivationTableFile;
  const args = mode === "replay" ? ["--replay", "result.json"] : mode === "first" ? ["--write", "--first"] : ["--write"];
  const result = runCommand(args, withRunError(ports), writeTableFile(recorded));

  expect(result).toMatchObject({ exit: 1, stderr: expect.stringContaining("Some reviewed references") });
  expect(readListingLines(result.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable", categories: {
    "time limits that ended no test": { status: "listed", items: [runErrorItem] },
    "cases held off the come-down list": { status: "listed", items: [heldUnknown] },
    "rows it could not map": { status: "listed", items: [unmappedUnknown] },
    "cases too slow for the ceiling and changes the script could not make consistent": {
      status: "unavailable", items: [{ kind: "unresolved-reference", input: "floor", reference, found: "none" }],
    },
  } }));
  expect(writes).toEqual([]);
});

it("prints an unavailable hook limit when a reviewed reference stops the run before planning", () => {
  const floors: DerivationTableFile["floors"] = [
    { reference: { kind: "binding", file: testPath, name: "MISSING" }, platform: "linux",
      effectiveMs: 1000, revision: priorRevision },
  ];
  const { ports, files } = fixture({ ...prior, floors });
  const firstLine = "Hook timed out in 10000ms.";
  const record = JSON.stringify({ schemaVersion: 1, platform: "win32", shard: { index: 1, count: 1 }, runErrors: [], tasks: [
    { id: "file", parentId: null, kind: "file", file: testPath, name: "", state: "passed", errors: [] },
    { id: "unknown", parentId: "file", kind: "test", file: testPath, name: "unknown", state: "failed",
      errors: [{ name: "Error", message: firstLine, causes: [] }] },
  ] });
  const runs: DerivationPort = { ...ports.runs, download: (id, archives) =>
    new Map([...ports.runs.download(id, archives)].map(([name, data]) =>
      [name, name === windowsReport ? { ...data, record } : data] as const)) };
  const category = {
    category: "helper and hook limits a stop reached", items: [{
      kind: "hook-limit", platform: "Windows", file: testPath, fullName: "unknown",
      stop: { kind: "test", timer: "hook", firstLine, listed: false, runId: "90", artifactName: windowsReport },
    }],
  };

  const result = runCommand(["--write"], { ...ports, runs });

  expect(result).toMatchObject({ exit: 1, stderr: expect.stringContaining("Some reviewed references") });
  expect(readListingLines(result.stdout)).toContainEqual({ ...category, status: "unavailable" });

  files.set(tablePath, writeTableFile(prior));
  const repaired = runCommand(["--write"], { ...ports, runs });
  expect(repaired).toMatchObject({ exit: 0, stderr: "" });
  expect(readListingLines(repaired.stdout)).toContainEqual({ ...category, status: "listed" });
});

it("names every missing setting before reading runs or source", () => {
  const { ports, writes } = fixture({ ...prior, settings: { nights: 2 } });

  expect(deriveAndWrite({}, { ...ports, runs: { ...ports.runs, nightlies: () => { throw new Error("Read too soon"); } } }))
    .toMatchObject({ status: "stopped", reason: expect.stringMatching(
      /linuxFloorMs.*percentile.*classRatio.*margin.*ceilingShare.*nearLimitShare.*rederivationDays.*successNights.*retry/u) });
  expect(writes).toEqual([]);
});

it("refuses a nights argument even when it matches the table", () => {
  const { ports, writes } = fixture();

  expect(deriveAndWrite({ nights: 2 }, ports)).toMatchObject({
    status: "stopped", reason: expect.stringMatching(/--nights.*--write.*table.*retry/u),
  });
  expect(writes).toEqual([]);
});

const interim: DerivationTableFile = {
  ...prior, derivation: { sourceRevision: null, locatingRunId: null, runs: [], outputDigest: null },
};

it.each([
  { table: prior, args: ["--write", "--first"], remedy: "Use --write without --first" },
  { table: interim, args: ["--write"], remedy: "Use --write --first" },
  { table: interim, args: ["--write", "--first", "--lifted", "110"], remedy: "Pass --lift-cap <ms>" },
])("refuses $args before reading reports or source and says $remedy", ({ table, args, remedy }) => {
  const { ports, files, writes } = fixture(table);
  const before = new Map(files);
  const premature = (): never => { throw new Error("Read too soon"); };
  let stderr = "";
  const exit = runTimeLimitDerivation(args, {
    read: premature,
    write: options => deriveAndWrite(options, {
      ...ports, runs: { ...ports.runs, nightlies: premature },
      source: { list: premature, read: premature }, tree: { ...ports.tree, head: premature },
      files: { ...ports.files, read: path => path === tablePath ? files.get(path) : premature() },
    }),
    lists: premature,
    replay: premature,
    stdout: () => {},
    stderr: text => { stderr += text; },
  });

  expect(exit).toBe(1);
  expect(stderr).toContain(remedy);
  expect(writes).toEqual([]);
  expect(files).toEqual(before);
});

const outer = { kind: "binding", file: testPath, name: "OUTER" } as const;
const inner = { kind: "binding", file: testPath, name: "INNER" } as const;
const pair: Extract<DerivationTableFile["reviewedInputs"][number], { kind: "pair" }> = {
  kind: "pair", outer, inner, platforms: ["win32"], revision: priorRevision,
};
const fixed = { ...outer, name: "FIXED" };
const fixedSource = testSource + 'import { unscaledTimeLimit } from "../helpers/time-limit.js";\n'
  + 'const FIXED = unscaledTimeLimit(7_319);\n';

it("stops on a prior floor breach even when the samples would repair it", () => {
  const { ports, files, writes } = fixture({ ...prior, floors: [
    { reference: outer, platform: "linux", effectiveMs: 3000, revision: priorRevision },
  ] }, testSource, 3000);
  const before = new Map(files);

  expect(deriveAndWrite({}, ports)).toMatchObject({
    status: "stopped", reason: expect.stringMatching(/floor.*retry/u), lists: { reached: { conflicts: [
      { kind: "below-floor", id: `${testPath}:3:15`, platform: "linux", floorMs: 3000, currentMs: 2000, writtenMs: 2000 },
    ] } },
  });
  expect(writes).toEqual([]);
  expect(files).toEqual(before);
});

it("stops on a prior pair tied by rounding on one of its platforms", () => {
  const { ports, writes } = fixture({ ...prior, factors: { ...prior.factors, win32: 0.0001 }, reviewedInputs: [pair] },
    testSource, 3000);

  expect(deriveAndWrite({}, ports)).toMatchObject({
    status: "stopped", reason: expect.stringMatching(/pair.*retry/u), lists: { reached: { conflicts: [
      { kind: "pair-out-of-order", outer: `${testPath}:3:15`, inner: `${testPath}:4:15`,
        platform: "win32", outerMs: 1, innerMs: 1 },
    ] } },
  });
  expect(writes).toEqual([]);
});

it("stops on a prior classed inner above its fixed outer on a named platform", () => {
  const table: DerivationTableFile = { ...prior, factors: { ...prior.factors, win32: 8 },
    reviewedInputs: [{ ...pair, outer: fixed }] };
  const { ports } = fixture(table, fixedSource);
  const reading = readDerivation({ nights: 2 }, [], ports.runs);

  expect(computeDerivation({ table, reading, readAt: revision }, ports)).toMatchObject({
    status: "stopped", reason: expect.stringMatching(/prior table.*ordered pair.*retry/u),
    lists: { reached: { conflicts: [{ kind: "pair-out-of-order", outer: `${testPath}#FIXED`, inner: `${testPath}:4:15`,
      platform: "win32", outerMs: 7_319, innerMs: 8_000 }] } },
  });
});

it("lists every missing reviewed reference, including a pair side and a floor for an unnamed call", () => {
  const missing = { ...outer, name: "MISSING" };
  const missingCall = { kind: "call" as const, file: testPath, cases: ["gone"] };
  const { ports, writes } = fixture({ ...prior,
    floors: [{ reference: missingCall, platform: "linux", effectiveMs: 1000, revision: priorRevision }],
    reviewedInputs: [
      { kind: "helper", reference: missing, revision: priorRevision },
      { kind: "move", reference: missing, revision: priorRevision },
      { ...pair, outer: missing },
    ],
  }, testSource, 3000);

  expect(deriveAndWrite({}, ports)).toMatchObject({ status: "stopped", reason: expect.stringMatching(/reference.*retry/u),
    lists: { reached: { conflicts: [
      { kind: "unresolved-reference", input: "floor", reference: missingCall, found: "none" },
      { kind: "unresolved-reference", input: "helper", reference: missing, found: "none" },
      { kind: "unresolved-reference", input: "move", reference: missing, found: "none" },
      { kind: "unresolved-reference", input: "pair outer", reference: missing, found: "none" },
    ] } } });
  expect(writes).toEqual([]);
});

it("lists every candidate of an ambiguous floor reference and writes nothing", () => {
  const source = testSource + '{ const OUTER = timeLimit("large"); void OUTER; }\n';
  const { ports, writes } = fixture({ ...prior,
    floors: [{ reference: outer, platform: "linux", effectiveMs: 1000, revision: priorRevision }],
  }, source, 3000);

  expect(deriveAndWrite({}, ports)).toMatchObject({ status: "stopped", lists: { reached: { conflicts: [
    { kind: "unresolved-reference", input: "floor", reference: outer, found: "several",
      ids: [`${testPath}:3:15`, `${testPath}:7:17`] },
  ] } } });
  expect(writes).toEqual([]);
});

it("lists a fixed reference for each reviewed input that needs an editable declaration", () => {
  const { ports, writes } = fixture({ ...prior,
    floors: [{ reference: fixed, platform: "linux", effectiveMs: 1000, revision: priorRevision }],
    reviewedInputs: [
      { kind: "helper", reference: fixed, revision: priorRevision },
      { kind: "move", reference: fixed, revision: priorRevision },
      { ...pair, outer: fixed },
      { ...pair, inner: fixed },
    ],
  }, fixedSource);

  expect(deriveAndWrite({}, ports)).toMatchObject({
    status: "stopped",
    lists: { reached: { conflicts: ["floor", "helper", "move"].map(input =>
      ({ kind: "unresolved-reference", input, reference: fixed, found: "fixed", ms: 7_319 })) } },
  });
  expect(writes).toEqual([]);
});

it("lists an unlocated row and leaves the exact table bytes and previous record when nothing rises", () => {
  const { ports, files, writes } = fixture();
  const original = `\n${writeTableFile(prior)}\n`;
  files.set(tablePath, original);

  expect(deriveAndWrite({}, { ...ports, tree: { ...ports.tree,
    differences: () => { throw new Error("A list-only run does not need a clean checkout"); },
  } })).toMatchObject({ status: "unchanged", record: prior.derivation, written: [],
    lists: { unmapped: expect.arrayContaining([{ kind: "location", reason: "unlocated", fullName: "unknown",
      file: testPath, group: `file ${testPath}`, origins: expect.any(Array), candidates: [], holds: expect.any(Array) }]) },
  });
  expect(writes).toEqual([]);
  expect(files.get(tablePath)).toBe(original);
});

function categoryLines(stdout: string): unknown[] {
  return readListingLines(stdout).filter(line => (line as { readonly category?: unknown }).category !== "runs and attempts read");
}

it.each([
  { status: "listed", make: () => fixture(prior, testSource, 3000) },
  { status: "unchanged", make: () => fixture() },
  { status: "stopped", make: () => fixture({ ...prior, classes: { small: 1000, medium: 2000, large: 4000 },
    settings: { ...prior.settings, ceilingShare: 0.0004 } }, testSource.replace('timeLimit("large")', 'timeLimit("small")'), 1200) },
])("prints the lists of a $status run without writing or checking the checkout", ({ make }) => {
  const { ports, files, writes } = make();
  const before = new Map(files);
  const listOnly = { ...ports, tree: { ...ports.tree,
    differences: () => { throw new Error("A list-only run does not need a clean checkout"); } } };
  const lists = runCommand(["--lists", "--run", "120"], listOnly);
  const written = runCommand(["--write", "--run", "120"], make().ports);

  expect(writes).toEqual([]);
  expect(files).toEqual(before);
  expect(lists.exit).toBe(written.exit);
  expect(categoryLines(lists.stdout)).toEqual(categoryLines(written.stdout));
});

it("names every file a write would change and the runs it read", () => {
  const { ports, writes } = fixture(prior, testSource, 3000);

  expect(deriveLists({ namedRuns: [{ id: "120", kind: "dispatch" }] }, ports)).toMatchObject({ status: "listed",
    written: [], wouldWrite: [testPath, tablePath],
    runsRead: [{ id: "90", attempt: 1 }, { id: "80", attempt: 1 }, { id: "120", attempt: 1 }] });
  expect(writes).toEqual([]);
});

it("refuses a nights argument to a list-only run", () => {
  const { ports, writes } = fixture();

  expect(deriveLists({ nights: 2 }, ports)).toMatchObject({ status: "stopped",
    reason: "Cannot use --nights with --lists. Set nights in the table, omit --nights and retry." });
  expect(writes).toEqual([]);
});

it("prints the runs and attempts read by an unchanged write beside its categories", () => {
  const { ports, files, writes } = fixture();
  const result = runCommand(["--write", "--run", "120"], ports);

  expect(result).toMatchObject({ exit: 0, stderr: "" });
  expect(readListingLines(result.stdout).at(-1)).toEqual({
    category: "runs and attempts read", runs: [
      { id: "90", attempt: 1 }, { id: "80", attempt: 1 }, { id: "120", attempt: 1 },
    ],
  });
  expect(writes).toEqual([]);
  expect(files.get(tablePath)).toBe(writeTableFile(prior));
});

it.each([
  { description: "the newest night", locatingRunId: undefined, expectedLocator: "90" },
  { description: "the requested dispatch", locatingRunId: "120", expectedLocator: "120" },
])("writes raises and the complete record using $description", ({ locatingRunId, expectedLocator }) => {
  const table = { ...prior, floors: [{ reference: outer, platform: "linux" as const, effectiveMs: 2000,
    revision: priorRevision }], reviewedInputs: [pair] };
  const { ports, files, writes } = fixture(table, testSource, 3000);
  const result = deriveAndWrite({ namedRuns: [{ id: "120", kind: "dispatch" }, { id: "110", kind: "lifted" }],
    ...locatingRunId === undefined ? {} : { locatingRunId } }, ports);

  expect(result).toMatchObject({ status: "written", written: [testPath, tablePath] });
  if (result.status !== "written") throw new Error(JSON.stringify(result));
  expect(writes).toEqual([testPath, tablePath]);
  expect(files.get(testPath)).toBe(testSource.replace('timeLimit("large")', 'timeLimit("derived4000ms")'));
  const text = files.get(tablePath) ?? "";
  const actual = readTableFile(text);
  expect(text).toBe(writeTableFile(actual));
  const run = (id: string, kind: "night" | "dispatch" | "lifted"): DerivationTableFile["derivation"]["runs"][number] => ({
    id, kind, attempt: 1, headSha: id.padStart(40, "0"),
    platforms: id === "80" ? [] : ["Windows", "Linux"],
    archives: id === "80" ? [] : [
      { name: LINUX_REPORT, digest: linuxDigest }, { name: windowsReport, digest: windowsDigest },
    ],
  });
  const expected = { ...table, classes: { ...prior.classes, derived4000ms: 4000 },
    factors: { ...prior.factors, win32: 2 }, derivation: {
      sourceRevision: revision, locatingRunId: expectedLocator,
      runs: [run("90", "night"), run("80", "night"), run("120", "dispatch"), run("110", "lifted")],
      outputDigest: null,
    } };
  const reportRuns = ["110", "120", "90"];
  const lists = { ...emptyLists, comeDown: [fixedLinux, fittedWindows, noMacRatio],
    unmapped: [{ ...unmappedUnknown,
      origins: reportRuns.flatMap(runId => unmappedUnknown.origins.map(origin => ({ ...origin, runId }))) }],
    held: [{ ...heldUnknown,
      reasons: heldUnknown.reasons.flatMap(reason => reportRuns.map(runId => ({ ...reason, runId }))) }],
  };
  expect(result.lists).toEqual(lists);
  const digest = outputDigest({ table: expected, classes: [
    { id: `${testPath}:3:15`, className: "derived4000ms" },
    { id: `${testPath}:4:15`, className: "small" },
  ], lists });
  expect(actual).toEqual({ ...expected, derivation: { ...expected.derivation, outputDigest: digest } });
  expect(result.record).toEqual(actual.derivation);
});

it.each([
  { path: testPath, previous: testSource },
  { path: "__tests__/unit/untracked.test.ts", previous: undefined },
  { path: "vitest.config.ts", previous: "export default {};\n" },
  { path: failuresPath, previous: '{"entries":[]}\n' },
  { path: "src/lib/time-limit-derivation/raise.ts", previous: "export {};\n" },
  { path: "src/scripts/time-limit-derivation.ts", previous: "export {};\n" },
  { path: tablePath, previous: writeTableFile(prior) },
])("withholds the source and table when $path differs and writes after repair", ({ path, previous }) => {
  const { ports, files, writes } = fixture(prior, testSource, 3000);
  if (previous !== undefined) files.set(path, previous);
  const original = new Map(files);
  const tree = { ...ports.tree, differences: () => [...files.keys()].filter(file => files.get(file) !== original.get(file)) };
  files.set(path, `${previous ?? "export {};"}\n`);
  const dirty = new Map(files);

  expect(deriveAndWrite({}, { ...ports, tree })).toMatchObject({
    status: "stopped", reason: expect.stringMatching(/clean checkout.*retry/u),
    lists: { conflicts: expect.arrayContaining([{ kind: "tree", files: [path] }]) },
  });
  expect(writes).toEqual([]);
  expect(files).toEqual(dirty);

  if (previous === undefined) files.delete(path);
  else files.set(path, previous);
  expect(deriveAndWrite({}, { ...ports, tree })).toMatchObject({ status: "written", written: [testPath, tablePath] });
});

it("withholds the source and table when HEAD moves during the read", () => {
  const { ports, files, writes, head } = fixture(prior, testSource, 3000);
  const before = new Map(files);
  const moved = "e".repeat(40);
  const runs = { ...ports.runs, nightlies: () => {
    head.current = moved;
    return ports.runs.nightlies();
  } };

  expect(deriveAndWrite({}, { ...ports, runs })).toMatchObject({ status: "stopped",
    lists: { conflicts: expect.arrayContaining([{ kind: "head", readAt: revision, head: moved }]) } });
  expect(writes).toEqual([]);
  expect(files).toEqual(before);
});

it("prints the completed conflicts with both a plan item and the checkout refusal", () => {
  const table = { ...prior, settings: { ...prior.settings, ceilingShare: 0.0004 } };
  const { ports, writes } = fixture(table, testSource, 3000, 3500, 1);
  const changedFile = "vitest.config.ts";
  const result = runCommand(["--write"], { ...ports, tree: { ...ports.tree, differences: () => [changedFile] } });

  expect(result).toMatchObject({ exit: 1, stderr: expect.stringContaining("Restore a clean checkout") });
  expect(readListingLines(result.stdout)[0]).toEqual({ category: "what could come down", status: "unavailable", items: [] });
  expect(readListingLines(result.stdout)).toContainEqual({
    category: "cases too slow for the ceiling and changes the script could not make consistent", status: "listed",
    items: expect.arrayContaining([
      expect.objectContaining({ kind: "too-slow", case: { file: testPath, fullName: "inner" } }),
      { kind: "tree", files: [changedFile] },
    ]),
  });
  expect(writes).toEqual([]);
});

it("withholds a raise when the source cannot apply the outer edit that keeps its pair in order", () => {
  const source = testSource.replace('timeLimit("large")', String.raw`timeLimit("larg\u0065")`);
  const { ports, writes } = fixture({ ...prior, reviewedInputs: [pair] }, source, 5000, 2500);

  expect(deriveAndWrite({}, ports)).toMatchObject({ status: "stopped", reason: expect.stringMatching(/pair.*retry/u),
    lists: {
      unmapped: expect.arrayContaining([expect.objectContaining({ reason: "no-class-call", id: `${testPath}:3:15` })]),
      conflicts: expect.arrayContaining([
        { kind: "pair-out-of-order", outer: `${testPath}:3:15`, inner: `${testPath}:4:15`,
          platform: "win32", outerMs: 4000, innerMs: 8000 },
      ]),
    } });
  expect(writes).toEqual([]);
});

it("withholds a table write if one of its existing classes exceeds the ceiling", () => {
  const source = testSource.replace('timeLimit("large")', 'timeLimit("small")');
  const { ports, writes } = fixture({ ...prior, classes: { small: 1000, medium: 2000, large: 4000 },
    settings: { ...prior.settings, ceilingShare: 0.0004 } }, source, 1200);

  expect(deriveAndWrite({}, ports)).toMatchObject({ status: "stopped", reason: expect.stringMatching(/ceiling.*retry/u),
    lists: { conflicts: expect.arrayContaining([
      { kind: "class-over-ceiling", className: "large", platform: "linux", limitMs: 4000, ceilingMs: 3600 },
    ]) } });
  expect(writes).toEqual([]);
});

it("writes just the table and a new record for a factor-only raise", () => {
  const { ports, files, writes } = fixture(prior, testSource, 400, 200, 2);

  expect(deriveAndWrite({}, ports)).toMatchObject({ status: "written", written: [tablePath],
    record: { sourceRevision: revision, outputDigest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u) } });
  expect(writes).toEqual([tablePath]);
  expect(files.get(testPath)).toBe(testSource);
  expect(readTableFile(files.get(tablePath) ?? "")).toMatchObject({ factors: { linux: 1, win32: 2, darwin: 1 } });
});

it.each([
  { status: "written", make: () => fixture(prior, testSource, 3000) },
  { status: "unchanged", make: () => fixture() },
  { status: "stopped", make: () => fixture({ ...prior, classes: { small: 1000, medium: 2000, large: 4000 },
    settings: { ...prior.settings, ceilingShare: 0.0004 } }, testSource.replace('timeLimit("large")', 'timeLimit("small")'), 1200) },
])("includes a run error limit in the later derivation's $status output", ({ status, make }) => {
  const result = deriveAndWrite({}, withRunError(make().ports));

  expect(result.status).toBe(status);
  expect(result.lists.runErrors).toContainEqual(runErrorItem);
});

it("writes a case's explicit raise even when its project default and every factor stay put", () => {
  const source = testSource.replace('it("outer", () => {}, OUTER);', 'it("outer", () => {});');
  const { ports, files } = fixture(prior, source, 1200, 200, 1);
  files.set("vitest.config.ts", [
    'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
    'export default { test: { projects: [{ test: { name: "unit", include: ["__tests__/unit/*.test.ts"],',
    '  testTimeout: timeLimit("small"), hookTimeout: timeLimit("small") } }] } };',
  ].join("\n"));

  expect(deriveAndWrite({}, ports)).toMatchObject({ status: "written", written: [testPath, tablePath] });
  expect(files.get(testPath)).toBe(source.replace('it("outer", () => {});', 'it("outer", () => {}, timeLimit("large"));'));
  expect(readTableFile(files.get(tablePath) ?? "")).toMatchObject({ classes: prior.classes, factors: prior.factors });
});

const configPath = "vitest.config.ts";
const macReport = "full-portability-report-macOS-1-1";
const cap = 6000;
const firstSource = [
  'import { beforeAll, it } from "vitest";',
  'import { timeLimit } from "../helpers/time-limit.js";',
  'import { nestedRunLimit } from "../helpers/call-limit.js";',
  'const OUTER = timeLimit("large");',
  'beforeAll(() => {});',
  'it("outer", () => {}, OUTER);',
  'it("inner", () => {}, nestedRunLimit(timeLimit("small")));',
  'void `watchdog: ${timeLimit("helper")}`;',
  "",
].join("\n");

const firstConfig = [
  'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
  'export default { test: { projects: [{ test: { name: "unit", include: ["__tests__/unit/*.test.ts"],',
  '  testTimeout: timeLimit("small"), hookTimeout: timeLimit("small") } }] } };',
  "",
].join("\n");

const firstTable: DerivationTableFile = {
  ...interim, classes: { small: 1000, large: 2000, helper: 3000, unused: 500 },
  settings: { ...prior.settings, ceilingShare: 0.001, nights: 1 },
};

function firstFixture(table = firstTable, source = firstSource): Fixture {
  const { files, ports, ...rest } = fixture(table, source);
  files.set(configPath, firstConfig);
  files.set("__tests__/helpers/call-limit.ts", "export const WINDOWS_NESTED_RUN_FACTOR = 3;\n"
    + "export function nestedRunLimit(limit: number): number { return limit * WINDOWS_NESTED_RUN_FACTOR; }\n");
  const durations = new Map([[LINUX_REPORT, 500], [windowsReport, 1000], [macReport, 250]]);
  const runs: DerivationPort = {
    ...ports.runs,
    artifacts: id => (id === "110" ? [windowsReport] : [...durations.keys()])
      .map(name => ({ name, digest: linuxDigest, expired: false })),
    download: (id, archives) => new Map(archives.map(({ name }) => [name, { report: runReport({ [testPath]:
      ["outer", "inner", "inherited"].flatMap(fullName => {
        const line = source.split("\n").findIndex(text => text.startsWith(`it("${fullName}"`)) + 1;
        const duration = durations.get(name) ?? 0;
        return line === 0 ? [] : [{
        fullName, status: id === "110" && fullName === "inner" ? "skipped" : "passed",
          duration: fullName === "inherited" ? duration * 2.2 : duration, location: { line, column: 1 },
        }];
      }),
    }) }])),
  };
  return { files, ports: { ...ports, runs }, ...rest };
}

const firstOptions = { first: true, namedRuns: [{ id: "110", kind: "lifted" }], liftCapMs: cap } as const;

it("prints the class scan's diagnostics as unavailable if replay cannot read a lifted bound", () => {
  const { ports, files } = firstFixture(firstTable, firstSource + '\nvoid timeLimit("missing");\n');
  const original = new Map(files);
  expect(deriveAndWrite(firstOptions, ports).status).toBe("written");
  const table = readTableFile(files.get(tablePath) ?? "");
  for (const [path, contents] of original) files.set(path, contents);
  const runs = table.derivation.runs.map(run => {
    const withoutCap = { ...run };
    delete withoutCap.liftCapMs;
    return withoutCap;
  });
  const record = writeTableFile({ ...table, derivation: { ...table.derivation, runs } });

  const result = runCommand(["--replay", "result.json"], ports, record);

  expect(result).toMatchObject({ exit: 1, stderr: expect.stringContaining("Lifted run 110 has no recorded lift cap") });
  expect(readListingLines(result.stdout)).toContainEqual({
    category: "other diagnostics", status: "unavailable",
    items: [expect.objectContaining({ reason: "unknown-class" })],
  });
});

it.each([
  { status: "written", table: firstTable },
  { status: "stopped", table: { ...firstTable, settings: { ...firstTable.settings, ceilingShare: 0.0005 } } },
])("includes a run error limit in the first derivation's $status output", ({ status, table }) => {
  const { ports } = firstFixture(table);

  const result = deriveAndWrite(firstOptions, withRunError(ports));

  expect(result.status).toBe(status);
  expect(result.lists.runErrors).toContainEqual(runErrorItem);
});

it.each([
  { mode: "later", args: ["--write"], make: () => fixture(prior, testSource, 3000), evidence: {
    "what could come down": { items: [fittedWindows, noMacRatio, fixedLinux] },
    "rows it could not map": { items: [unmappedUnknown] }, "cases held off the come-down list": { items: [heldUnknown] },
  } },
  { mode: "first", args: ["--write", "--first", "--lifted", "110", "--lift-cap", "6000"], make: () => firstFixture(),
    evidence: { "what could come down": { items: [fittedWindows, lowerOuter, lowerInner, lowerMac, fixedLinux] } } },
])("prints the expected $mode lists and replays them from a saved record with reversed archives", ({ args, make, evidence }) => {
  const { ports, files } = make();
  const original = new Map(files);
  const recordedPorts = withRunError(ports);
  const written = runCommand(args, recordedPorts);
  const categories = expectedListingLines({ defaultStatus: "listed", categories: {
    ...evidence, "time limits that ended no test": { items: [runErrorItem] },
  } });

  expect(written).toMatchObject({ exit: 0, stderr: "" });
  expect(readListingLines(written.stdout)).toEqual(categories);
  const table = readTableFile(files.get(tablePath) ?? "");
  for (const [path, text] of original) files.set(path, text);
  const reversed = { ...table, derivation: { ...table.derivation, runs: table.derivation.runs.map(run => ({
    ...run, archives: [...run.archives].reverse(),
  })) } };
  const unexpected = (): never => { throw new Error("Replay selected a new run or attempted a write"); };
  const replayPorts = { ...recordedPorts, files: { ...ports.files, write: unexpected }, runs: {
    ...recordedPorts.runs, nightlies: unexpected, run: unexpected,
    artifacts: (id: string) => [...recordedPorts.runs.artifacts(id)].reverse(),
  } };
  const result = runCommand(["--replay", "record.json"], replayPorts, writeTableFile(reversed));

  expect(result).toMatchObject({ exit: 0, stderr: `Replay matches ${table.derivation.outputDigest}.\n` });
  expect(readListingLines(result.stdout)).toEqual(categories);
  expect(result.stdout).toBe(written.stdout);

  const changed = { ...reversed, derivation: { ...reversed.derivation, outputDigest: windowsDigest } };
  const different = runCommand(["--replay", "record.json"], replayPorts, writeTableFile(changed));
  expect(different).toEqual({ exit: 1, stdout: written.stdout,
    stderr: `Replay differs. Expected ${windowsDigest}, reproduced ${table.derivation.outputDigest}.\n` });
  const otherError = "Test timed out in 5001ms.";
  const changedListing = replayDerivation(reversed, withRunError(ports, otherError));
  expect(changedListing).toMatchObject({
    status: "different", expected: table.derivation.outputDigest, actual: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u),
    lists: { runErrors: [{ ...runErrorItem, firstLine: otherError }] },
  });
  expect(changedListing).not.toMatchObject({ actual: table.derivation.outputDigest });
  expect(files).toEqual(original);
});

it("writes the complete ladder, every site's class and the cap with the first record", () => {
  const table: DerivationTableFile = { ...firstTable, reviewedInputs: [
    { ...pair, inner: { kind: "call", file: testPath, cases: ["inner"] } },
  ] };
  const { ports, files, writes } = firstFixture(table);

  const result = deriveAndWrite(firstOptions, ports);

  expect(result).toMatchObject({ status: "written" });
  if (result.status !== "written") throw new Error(JSON.stringify(result));
  expect(writes.sort()).toEqual([tablePath, testPath, configPath].sort());
  // 2 × 2000 covers the nested 3 × 1000 on Windows. the pair takes another rung.
  expect(files.get(testPath)).toBe(firstSource
    .replace('import { nestedRunLimit } from "../helpers/call-limit.js";\n', "")
    .replace('nestedRunLimit(timeLimit("small"))', 'timeLimit("derived2000ms")')
    .replace('timeLimit("large")', 'timeLimit("derived4000ms")')
    .replace('timeLimit("helper")', 'timeLimit("derived4000ms")'));
  // the inherited setup finished under min(10 × 1000, 6000), requiring the 8000 ms Windows limit
  expect(files.get(configPath)).toBe(firstConfig
    .replace('testTimeout: timeLimit("small")', 'testTimeout: timeLimit("derived1000ms")')
    .replace('hookTimeout: timeLimit("small")', 'hookTimeout: timeLimit("derived4000ms")'));
  const archive = (name: string): { name: string; digest: string } => ({ name, digest: linuxDigest });
  const expected: DerivationTableFile = {
    ...table, classes: { derived1000ms: 1000, derived2000ms: 2000, derived4000ms: 4000 },
    factors: { linux: 1, win32: 2, darwin: 1 }, hookClass: { className: "derived4000ms", revision },
    derivation: { sourceRevision: revision, locatingRunId: "90", outputDigest: null, runs: [
      { id: "90", kind: "night", attempt: 1, headSha: "90".padStart(40, "0"), platforms: ["Linux", "Windows", "macOS"],
        archives: [archive(LINUX_REPORT), archive(windowsReport), archive(macReport)] },
      { id: "110", kind: "lifted", attempt: 1, headSha: "110".padStart(40, "0"), platforms: ["Windows"],
        archives: [archive(windowsReport)], liftCapMs: 6000 },
    ] },
  };
  const lists = { ...emptyLists, comeDown: [lowerInner, fixedLinux, fittedWindows, lowerMac] };
  expect(result.lists).toEqual(lists);
  const digest = outputDigest({ table: expected, lists, classes: [
    { id: `${testPath}:4:15`, className: "derived4000ms" },
    { id: `${testPath}:7:38`, className: "derived2000ms" },
    { id: `${testPath}:8:19`, className: "derived4000ms" },
    { id: `${configPath}:3:16`, className: "derived1000ms" },
    { id: `${configPath}:3:49`, className: "derived4000ms" },
  ] });
  expect(readTableFile(files.get(tablePath) ?? "")).toEqual({
    ...expected, derivation: { ...expected.derivation, outputDigest: digest },
  });
});

const nestedAlias = 'const INNER = timeLimit("kept");\n';
const aliasSource = firstSource.replace('it("inner"', nestedAlias + 'it("inner"')
  .replace('nestedRunLimit(timeLimit("small"))', 'nestedRunLimit(INNER)');
const aliasTable = { ...firstTable, classes: { ...firstTable.classes, kept: 1200 } };

it("keeps the interim class a refused nested binding still names", () => {
  const { ports, files } = firstFixture(aliasTable, aliasSource);

  expect(deriveAndWrite(firstOptions, ports)).toMatchObject({ status: "written", lists: { unmapped: expect.arrayContaining([
    expect.objectContaining({ kind: "source-unwritten", id: `${testPath}:7:15`, className: "kept",
      proposed: { name: "derived2000ms", linuxMs: 2000, added: true } }),
    expect.objectContaining({ reason: "no-class-call", id: `${testPath}:7:15`, from: "kept", to: "derived2000ms" }),
  ]) } });
  expect(files.get(testPath)).toContain(nestedAlias + 'it("inner", () => {}, nestedRunLimit(INNER));');
  expect(readTableFile(files.get(tablePath) ?? "").classes).toEqual({
    derived1000ms: 1000, derived2000ms: 2000, derived4000ms: 4000, kept: 1200,
  });
});

it("lists every hard ceiling cause before writing any file", () => {
  const table: DerivationTableFile = {
    ...firstTable, settings: { ...firstTable.settings, ceilingShare: 0.0005 },
    floors: [{ reference: outer, platform: "linux", effectiveMs: 3500, revision: priorRevision }],
    reviewedInputs: [{ ...pair, inner: { kind: "call", file: testPath, cases: ["inner"] } }],
  };
  const { ports, files, writes } = firstFixture(table);
  const before = new Map(files);

  const result = deriveAndWrite(firstOptions, ports);
  expect(result).toMatchObject({ status: "stopped", reason: expect.stringMatching(/ceiling.*retry/u) });
  expect(result.lists.conflicts?.filter(item => item !== null && typeof item === "object"
    && "kind" in item && (item.kind === "site-over-ceiling" || item.kind === "pair-over-ceiling"))).toEqual([
    { kind: "site-over-ceiling", id: `${testPath}:4:15`, rule: "floor",
      platform: "linux", requiredMs: 3500, highestMs: 2000, ceilingMs: 4500 },
    { kind: "site-over-ceiling", id: `${testPath}:8:19`, rule: "today",
      platform: "linux", requiredMs: 3000, highestMs: 2000, ceilingMs: 4500 },
    { kind: "site-over-ceiling", id: `${testPath}:8:19`, rule: "today",
      platform: "darwin", requiredMs: 3000, highestMs: 2000, ceilingMs: 4500 },
    { kind: "site-over-ceiling", id: `${configPath}:3:49`, rule: "hook",
      platform: "win32", requiredMs: 6000, highestMs: 4000, ceilingMs: 4500 },
    { kind: "pair-over-ceiling", outer: `${testPath}:4:15`, inner: `${testPath}:7:38`,
      platform: "win32", innerMs: 4000, highestMs: 4000, ceilingMs: 4500 },
  ]);
  expect(writes).toEqual([]);
  expect(files).toEqual(before);
});

it("withholds every write when a retained nested limit exceeds the fitted ceiling", () => {
  const { ports, files, writes } = firstFixture({
    ...aliasTable, settings: { ...aliasTable.settings, ceilingShare: 0.0007 },
    classes: { ...aliasTable.classes, helper: 2000 },
  }, aliasSource);
  const before = new Map(files);

  expect(deriveAndWrite({ ...firstOptions, liftCapMs: 3000 }, ports)).toMatchObject({
    status: "stopped", lists: { conflicts: expect.arrayContaining([
      { kind: "unwritten-over-ceiling", id: `${testPath}:7:15`, className: "kept",
        platform: "win32", limitMs: 7200, ceilingMs: 6300 },
    ]) },
  });
  expect(writes).toEqual([]);
  expect(files).toEqual(before);
});

it("places the explicit class exposed when a project's default edit is refused", () => {
  const { ports, files } = firstFixture(aliasTable, firstSource + 'it("inherited", () => {});\n');
  files.set(configPath, 'import { nestedRunLimit } from "./__tests__/helpers/call-limit.js";\n'
    + 'import { timeLimit } from "./__tests__/helpers/time-limit.js";\n'
    + 'const CASE = timeLimit("kept");\n'
    + 'export default { test: { projects: [{ test: { name: "unit", include: ["__tests__/unit/*.test.ts"],\n'
    + '  testTimeout: nestedRunLimit(CASE), hookTimeout: timeLimit("small") } }] } };\n');

  // the 1100 ms Linux pass needs 1320 ms with margin. the refused default stays at 1200 ms there.
  expect(deriveAndWrite(firstOptions, ports)).toMatchObject({ status: "written", lists: { defaults: expect.arrayContaining([
    expect.objectContaining({ kind: "default-case", case: { file: testPath, fullName: "inherited" },
      needs: { linuxMs: 2000, name: "derived2000ms", added: true } }),
  ]) } });
  expect(files.get(testPath)).toContain('it("inherited", () => {}, timeLimit("derived2000ms"));');
  expect(readTableFile(files.get(tablePath) ?? "").classes["kept"]).toBe(1200);
});

it.each(["firstMs", "laterMs"] as const)("places all six explicit classes from the project default samples (%s)", phase => {
  const { input, ports } = projectDefaultFixture();
  const table = phase === "firstMs" ? input.table : { ...input.table, derivation: prior.derivation };
  const result = computeDerivation({ ...input, table }, ports);

  expect(result.status).toBe("ready");
  if (result.status !== "ready") return;
  for (const { file, [phase]: ms } of defaultCases) {
    const className = phase === "firstMs" ? `derived${ms}ms` : `interim${ms / 1000}s`;
    expect.soft(result.edits.edits.filter(edit => edit.file === file).map(edit => edit.newText).join("\n"))
      .toContain(`timeLimit("${className}")`);
  }
});
