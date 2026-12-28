import { expect, it } from "vitest";
import type { KnownFailureEntry } from "../../../../src/lib/portability-known-failures.js";
import { deriveAndWrite, type DerivationPorts } from "../../../../src/lib/time-limit-derivation/derive.js";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { replayDerivation } from "../../../../src/lib/time-limit-derivation/replay.js";
import { listingLines } from "../../../../src/lib/time-limit-derivation/output-lists.js";
import { readTableFile, TABLE_FILE, writeTableFile, type DerivationTableFile } from "../../../../src/lib/time-limit-derivation/table-file.js";
import { LINUX_REPORT, REPORT_ARCHIVE_DIGEST, runReport, type RunRow } from "../../../helpers/time-limit-runs.js";

const testFile = "__tests__/unit/cases.test.ts";
const configFile = "vitest.config.ts";
const defaultsFile = "__tests__/helpers/project-time-limits.ts";
const failuresFile = "portability-known-failures.json";
const windows = "full-portability-report-Windows-1-1";
const macOS = "full-portability-report-macOS-1-1";
const revision = "a".repeat(40);
const prior: DerivationTableFile = {
  classes: { small: 500, medium: 1000, large: 2000 },
  factors: { linux: 1, win32: 2, darwin: 1 },
  hookClass: null,
  settings: { linuxFloorMs: 100, percentile: 0.5, classRatio: 2, margin: 1.2, ceilingShare: 0.01, nights: 1,
    nearLimitShare: 0.9, rederivationDays: 30, successNights: 3 },
  wrappers: [], floors: [], reviewedInputs: [],
  derivation: { sourceRevision: revision, locatingRunId: "70", runs: [], outputDigest: REPORT_ARCHIVE_DIGEST },
};

const source = [
  'import { describe, it } from "vitest";',
  'import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";',
  'const SHARED = timeLimit("medium");',
  'it("direct", () => {}, SHARED);',
  'it("inherited", () => {});',
].join("\n");
const config = [
  'import { CASE_LIMIT, HOOK_LIMIT } from "./__tests__/helpers/project-time-limits.js";',
  'export default { test: { projects: [{ test: { name: "unit", include: ["__tests__/unit/*.test.ts"],',
  '  testTimeout: CASE_LIMIT, hookTimeout: HOOK_LIMIT } }] } };',
].join("\n");

type Archive = { readonly rows: readonly RunRow[]; readonly record?: string };
type Reports = Readonly<Record<string, Readonly<Record<string, Archive>>>>;

function pass(fullName: string, line: number, duration?: number, column = 1): RunRow {
  return { fullName, location: { line, column }, ...duration === undefined ? {} : { duration } };
}

const linuxRows = [pass("direct", 4, 320), pass("inherited", 5, 320)];
const windowsRows = [pass("direct", 4, 320), pass("inherited", 5, 320)];

function fixture({ table = prior, test = source, reports = { "90": {
  [LINUX_REPORT]: { rows: linuxRows }, [windows]: { rows: windowsRows },
} }, failures = [] }: { readonly table?: DerivationTableFile; readonly test?: string;
  readonly reports?: Reports; readonly failures?: readonly KnownFailureEntry[] } = {}) {
  const files = new Map([
    [TABLE_FILE, writeTableFile(table)], [testFile, test], [configFile, config],
    [defaultsFile, 'import { timeLimit } from "./time-limit.js";\n'
      + 'export const CASE_LIMIT = timeLimit("medium");\nexport const HOOK_LIMIT = timeLimit("medium");'],
    [failuresFile, JSON.stringify({ entries: failures })],
    ["__tests__/helpers/time-limit.ts", "export function timeLimit(_: string): number { return 0; }\n"
      + "export function unscaledTimeLimit(ms: number): number { return ms; }"],
  ]);
  const run = (event: string): ReturnType<DerivationPort["run"]> => ({
    path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: revision,
    event, status: "completed", run_attempt: 1,
  });
  const runs: DerivationPort = {
    run: () => run("schedule"),
    nightlies: () => Object.keys(reports).sort().reverse().map(id => ({ id, ...run("schedule") })),
    artifacts: id => Object.keys(reports[id] ?? {}).map(name => ({ name, expired: false, digest: REPORT_ARCHIVE_DIGEST })),
    download: (id, archives) => new Map(archives.map(({ name }) => {
      const archive = reports[id]?.[name];
      if (archive === undefined) throw new Error(`Unexpected archive ${name} of ${id}`);
      const { rows, record } = archive;
      return [name, { report: runReport({ [testFile]: rows }), ...record === undefined ? {} : { record } }];
    })),
  };
  const ports: DerivationPorts = {
    runs, defaultExclude: [],
    source: { list: directory => [...files.keys()].filter(path => path.startsWith(`${directory}/`)), read: path => files.get(path) },
    tree: { head: () => revision, differences: () => [] },
    changes: { changed: () => new Set() },
    files: { read: path => files.get(path), write: (path, text) => { files.set(path, text); } },
  };
  return { ports, files };
}

const declaration = {
  kind: "declaration", id: `${testFile}:3:16`, reference: { kind: "binding", file: testFile, name: "SHARED" },
  from: "medium", to: "small",
};
const projectDefault = {
  kind: "default", id: `${defaultsFile}:2:27`, reference: { kind: "binding", file: defaultsFile, name: "CASE_LIMIT" },
  projects: ["unit"], from: "medium", to: "small",
} as const;
const factor = {
  kind: "factor", platform: "win32", from: 2, to: 1,
  note: "Shortens every classed limit on this platform that no sample measures, including helper limits.",
};
const fixedLinux = { kind: "factor-withheld", platform: "linux", from: 1, reason: "fixed-linux-factor" };
const emptyMac = { kind: "factor-withheld", platform: "darwin", from: 1, reason: "no-measured-ratio" };

function firstLine(result: ReturnType<typeof deriveAndWrite>): unknown {
  const [line] = listingLines(result.lists);
  return JSON.parse(line ?? "null") as unknown;
}

it("lists a declaration, a project default and a fitted factor without writing them", () => {
  const { ports, files } = fixture();
  const original = new Map(files);

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(firstLine(result)).toEqual({
    category: "what could come down", status: "listed",
    items: [projectDefault, declaration, emptyMac, fixedLinux, factor],
  });
  expect(files).toEqual(original);
});

it("tests each lowering alone after the run raises another platform's factor", () => {
  const { ports, files } = fixture({ reports: { "90": {
    [LINUX_REPORT]: { rows: linuxRows },
    [windows]: { rows: [pass("direct", 4, 620), pass("inherited", 5, 320)] },
    [macOS]: { rows: [pass("direct", 4, 620), pass("inherited", 5, 620)] },
  } } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("written");
  expect(readTableFile(files.get(TABLE_FILE) ?? "").factors).toEqual({ linux: 1, win32: 2, darwin: 1.94 });
  expect(firstLine(result)).toEqual({
    category: "what could come down", status: "listed",
    items: [
      { kind: "factor-withheld", platform: "darwin", from: 1.94, fitted: 1.94, reason: "fit-not-lower" },
      projectDefault, declaration, fixedLinux, factor,
    ],
  });
});

function failedRow(fullName: string, line: number): RunRow {
  return { ...pass(fullName, line), status: "failed" };
}

function failureRecord(names: readonly string[], message: string): string {
  return JSON.stringify({ schemaVersion: 1, platform: "win32", shard: { index: 1, count: 1 }, runErrors: [], tasks: [
    { id: "file", parentId: null, kind: "file", file: testFile, name: "", state: "failed", errors: [] },
    ...names.map(name => ({ id: name, parentId: "file", kind: "test", file: testFile, name, state: "failed",
      errors: [{ name: "Error", message, causes: [] }] })),
  ] });
}

function expectedWithheld(reason: string, fullName: string, platform = "win32") {
  return { kind: "factor-withheld", platform, from: 2, fitted: 1, reason, case: { file: testFile, fullName } };
}

it.each([
  { name: "a case timeout", reason: "timeout", record: failureRecord(["direct", "inherited peer"], "Test timed out in 2000ms.") },
  { name: "a failure without a shard record", reason: "unclassified-failure", record: undefined },
  { name: "a hook timeout", reason: "hook-timeout", record: failureRecord(["direct"], "Hook timed out in 2000ms.") },
])("withholds every lowering that reaches $name even with passing samples", ({ reason, record }) => {
  const cases = source + '\nit("inherited peer", () => {});';
  const test = reason === "hook-timeout" ? cases.replace("describe, it", "beforeEach, describe, it")
    + '\nbeforeEach(() => new Promise(() => {}));' : cases;
  const failed = failedRow("direct", 4);
  const otherFailure = failedRow("inherited peer", 6);
  const peer = pass("inherited peer", 6, 320);
  const { ports } = fixture({ test, reports: {
    "90": {
      [LINUX_REPORT]: { rows: [...linuxRows, peer] },
      [windows]: { rows: [...windowsRows, peer] },
    },
    "80": { [windows]: { rows: reason === "hook-timeout" ? [failed] : [failed, otherFailure],
      ...record === undefined ? {} : { record } } },
  } });

  const result = deriveAndWrite({ namedRuns: [{ id: "80", kind: "dispatch" }] }, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([fixedLinux, expectedWithheld(reason, "direct"), emptyMac]);
});

it.each([
  { name: "skipped everywhere", status: "skipped", withheld: factor },
  { name: "passing without any duration", status: "passed", withheld: expectedWithheld("no-passing-sample", "another direct") },
] as const)("accounts for cases that are $name beside sampled cases", ({ status, withheld }) => {
  const test = source + '\nit("another direct", () => {}, SHARED);\nit("another inherited", () => {});';
  const withoutSamples = [{ ...pass("another direct", 6), status }, { ...pass("another inherited", 7), status }];
  const { ports } = fixture({ test, reports: { "90": {
    [LINUX_REPORT]: { rows: [...linuxRows, ...withoutSamples] },
    [windows]: { rows: [...windowsRows, ...withoutSamples] },
  } } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([fixedLinux, withheld, emptyMac]);
});

it("exempts a case at an unscaled checked limit from factor eligibility", () => {
  const test = source + '\nit("checked", () => {}, unscaledTimeLimit(5));';
  const { ports } = fixture({ test, reports: { "90": {
    [LINUX_REPORT]: { rows: linuxRows },
    [windows]: { rows: [...windowsRows, pass("checked", 6)] },
  } } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toContainEqual(factor);
  expect(result.lists.comeDown).not.toContainEqual(expectedWithheld("unmapped-case", "checked"));
});

it("withholds all declarations an unresolved shared use could reach and its platform's factor", () => {
  const test = source + '\nconst OTHER = timeLimit("medium");\nit("other", () => {}, OTHER);'
    + '\nit("conditional", () => {}, process.env.CI ? SHARED : OTHER);';
  const sampleRows = [pass("other", 7, 320), pass("conditional", 8, 320)];
  const { ports } = fixture({ test, reports: { "90": {
    [LINUX_REPORT]: { rows: [...linuxRows, ...sampleRows] },
    [windows]: { rows: [...windowsRows, ...sampleRows] },
  } } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([projectDefault, fixedLinux, expectedWithheld("unmapped-case", "conditional"), emptyMac]);
});

it.each([
  { kind: "file", name: "", nights: 1 }, { kind: "suite", name: "affected", nights: 1 },
  { kind: "file", name: "", nights: 2 }, { kind: "suite", name: "affected", nights: 2 },
  { kind: "test", name: "affected direct", nights: 1 },
] as const)("holds cases under a listed $kind failure until the scheduled pass is in the $nights-night window, including replay",
  ({ kind, name, nights }) => {
    const test = source.split("\n").slice(0, 3).join("\n") + '\ndescribe("affected", () => {'
      + '\nit("direct", () => {}, SHARED);\nit("inherited", () => {});\n});'
      + '\nit("anchor", () => {}, timeLimit("small"));';
    const affected = [pass("affected direct", 5, 320), pass("affected inherited", 6, 320)];
    const { ports, files } = fixture({
      test, table: { ...prior, settings: { ...prior.settings, nights } },
      reports: { "90": {
        [LINUX_REPORT]: { rows: [...affected, pass("anchor", 8, 160)] },
        [macOS]: { rows: [pass("anchor", 8, 320)] },
        [windows]: { rows: [pass("anchor", 8, 160)] },
      }, "80": { [windows]: { rows: affected } } },
      failures: [{ platform: "windows", kind, file: testFile, name, cause: "per-file", text: "Failed while setting up" }],
    });
    const original = new Map(files);
    const held = kind !== "test" && nights === 1;
    const expected = [
      ...held ? [] : [projectDefault, declaration],
      fixedLinux, held ? expectedWithheld("known-failure", "affected direct") : factor,
      { kind: "factor-withheld", platform: "darwin", from: 2, fitted: 2, reason: "fit-not-lower" },
    ];

    const result = deriveAndWrite({ namedRuns: [{ id: "80", kind: "dispatch" }] }, ports);

    expect(result.status).toBe("written");
    expect(result.lists.comeDown).toEqual(expected);
    const recorded = readTableFile(files.get(TABLE_FILE) ?? "");
    expect(recorded.derivation.runs.find(({ id }) => id === "80")?.kind).toBe(nights === 1 ? "dispatch" : "night");
    for (const [file, text] of original) files.set(file, text);
    expect(replayDerivation(recorded, ports)).toMatchObject({ status: "matched", lists: { comeDown: expected } });
  });

it("only lowers a class past neither its floor nor its ordered inner limit", () => {
  const outer = { kind: "binding", file: testFile, name: "SHARED" } as const;
  const inner = { kind: "binding", file: testFile, name: "FIXED" } as const;
  const test = source + '\nconst FIXED = unscaledTimeLimit(650);';
  const { ports } = fixture({ test, table: {
    ...prior,
    floors: [{ reference: projectDefault.reference, platform: "linux", effectiveMs: 650, revision }],
    reviewedInputs: [{ kind: "pair", outer, inner, platforms: ["linux"], revision }],
  } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([fixedLinux, factor, emptyMac]);
});

it.each([
  { reason: "below-floor", reviewedFloor: true },
  { reason: "pair-out-of-order", reviewedFloor: false },
] as const)("withholds a factor for a hook default's $reason", ({ reason, reviewedFloor }) => {
  const hook = { kind: "binding", file: defaultsFile, name: "HOOK_LIMIT" } as const;
  const fixed = { kind: "binding", file: testFile, name: "FIXED" } as const;
  const { ports } = fixture({ test: source + '\nconst FIXED = unscaledTimeLimit(1500);', table: {
    ...prior,
    floors: reviewedFloor ? [{ reference: hook, platform: "win32", effectiveMs: 1500, revision }] : [],
    reviewedInputs: reviewedFloor ? [] : [{ kind: "pair", outer: hook, inner: fixed, platforms: ["win32"], revision }],
  } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toContainEqual({
    kind: "factor-withheld", platform: "win32", from: 2, fitted: 1, reason,
    breach: reviewedFloor
      ? { kind: "below-floor", id: `${defaultsFile}:3:27`, platform: "win32", floorMs: 1500, currentMs: 2000, writtenMs: 1000 }
      : { kind: "pair-out-of-order", outer: `${defaultsFile}:3:27`, inner: `${testFile}#FIXED`,
        platform: "win32", outerMs: 1000, innerMs: 1500 },
  });
});

it("sizes a factor and a default over the cases their applied classes reach after a new explicit raise", () => {
  const test = source + '\nit("fast inherited", () => {});';
  const { ports, files } = fixture({ test, reports: { "90": {
    [LINUX_REPORT]: { rows: [pass("direct", 4, 320), pass("inherited", 5, 1200), pass("fast inherited", 6, 320)] },
    [windows]: { rows: [pass("direct", 4, 320), pass("inherited", 5, 900), pass("fast inherited", 6, 320)] },
  } } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("written");
  expect(files.get(testFile)).toContain('it("inherited", () => {}, timeLimit("large"));');
  expect(result.lists.comeDown).toEqual([projectDefault, declaration, fixedLinux, factor, emptyMac]);
});

it("lets a slow named-run pass veto lower limits that the faster night fits", () => {
  const { ports } = fixture({ reports: {
    "90": { [LINUX_REPORT]: { rows: linuxRows }, [windows]: { rows: windowsRows } },
    "80": { [windows]: { rows: [pass("direct", 4, 900), pass("inherited", 5, 600)] },
      [LINUX_REPORT]: { rows: [pass("direct", 4, 320), pass("inherited", 5, 600)] } },
  } });

  const result = deriveAndWrite({ namedRuns: [{ id: "80", kind: "dispatch" }] }, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([fixedLinux, expectedWithheld("sample-does-not-fit", "direct"), emptyMac]);
});

it("withholds an empty fit even when its fallback would be below the current factor", () => {
  const { ports } = fixture({ table: { ...prior, factors: { ...prior.factors, darwin: 1.5 } } });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toContainEqual({ ...emptyMac, from: 1.5 });
});

it("does not treat the title of a case outside a listed suite as its ancestry", () => {
  const test = source.split("\n").slice(0, 3).join("\n") + '\ndescribe("affected", () => {'
    + '\nit("direct", () => {}, SHARED);\n});'
    + '\nit("affected outside", () => {}, SHARED);\nit("inherited", () => {});';
  const direct = pass("affected direct", 5, 320);
  const inherited = pass("inherited", 8, 320);
  const { ports } = fixture({ test, reports: { "90": {
    [LINUX_REPORT]: { rows: [direct, inherited, pass("affected outside", 7, 320)] },
    [windows]: { rows: [direct, inherited] },
  } }, failures: [{ platform: "windows", kind: "suite", file: testFile, name: "affected",
    cause: "per-file", text: "Failed while setting up" }] });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([projectDefault, declaration, fixedLinux, factor, emptyMac]);
});

it("withholds the factor for a case hidden from every report by a listed file failure", () => {
  const { ports } = fixture({
    test: source + '\nit("missing", () => {}, SHARED);',
    failures: [{ platform: "windows", kind: "file", file: testFile, name: "", cause: "per-file", text: "File failed to load" }],
  });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([projectDefault, fixedLinux, expectedWithheld("known-failure", "missing"), emptyMac]);
});

it("withholds a factor when a listed suite can hide every row of a parameterized registration", () => {
  const test = source + '\ndescribe("affected", () => {\nit.each([1, 2])("hidden %i", () => {}, SHARED);\n});';
  const failures = [{ platform: "windows", kind: "suite", file: testFile, name: "affected",
    cause: "per-file", text: "Suite failed to load" }] as const;
  const { ports } = fixture({ test, failures });

  const result = deriveAndWrite({}, ports);

  expect(result.status).toBe("unchanged");
  expect(result.lists.comeDown).toEqual([projectDefault, fixedLinux, {
    kind: "factor-withheld", platform: "win32", from: 2, fitted: 1, reason: "known-failure",
    registration: `${testFile}:7:16`,
  }, emptyMac]);

  const rows = [pass("affected hidden 1", 7, 320, 16), pass("affected hidden 2", 7, 320, 16)];
  const withRows = fixture({ test, failures, reports: { "90": {
    [LINUX_REPORT]: { rows: [...linuxRows, ...rows] }, [windows]: { rows: [...windowsRows, ...rows] },
  } } });
  const visible = deriveAndWrite({}, withRows.ports);

  expect(visible.status).toBe("unchanged");
  expect(visible.lists.comeDown).toEqual([projectDefault, declaration, fixedLinux, factor, emptyMac]);
});
