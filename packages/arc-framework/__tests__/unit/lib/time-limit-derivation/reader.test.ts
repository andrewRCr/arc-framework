import { REPORT_ARCHIVE_DIGEST } from "../../../helpers/time-limit-runs.js";
import { describe, expect, it, vi } from "vitest";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { collectCaseSamples } from "../../../../src/lib/time-limit-derivation/samples.js";
import { TEST_COST_VITEST_TIMEOUT_META } from "../../../../src/lib/test-cost/metrics.js";
import { readRunReports, type NamedDerivationRun } from "../../../../src/lib/time-limit-derivation/runs.js";
import { describeReading, readDerivation } from "../../../../src/lib/time-limit-derivation/reading.js";
import { readStops } from "../../../../src/lib/time-limit-derivation/stops.js";
import type { CaseTimeLimits, TimeLimitStop, UnclassifiedRow } from "../../../../src/lib/time-limit-derivation/timeouts.js";
import type { PortabilityError, PortabilityRunError, PortabilityTask } from "../../../../src/lib/portability-record.js";
import type { KnownFailureEntry } from "../../../../src/lib/portability-known-failures.js";

const workflow = ".github/workflows/full-portability.yml";
type Night = ReturnType<DerivationPort["nightlies"]>[number];

function dispatches(...ids: string[]): NamedDerivationRun[] {
  return ids.map(id => ({ id, kind: "dispatch" }));
}

// a run's head commit, which GitHub gives as 40 lowercase hexadecimal digits
function head(id: string): string {
  return id.padStart(40, "0");
}

function night(id: string, changes: Partial<Night> = {}): Night {
  return {
    id, path: workflow, head_branch: "main", head_sha: head(id), event: "schedule", status: "completed", run_attempt: 1,
    ...changes,
  };
}

type Archive = { files: Record<string, string>; expired?: boolean };
const recordFile = "full-portability-record.json";

function fakePort(
  nights: readonly Night[] = [],
  named: Record<string, Night> = {},
  archives: Record<string, Record<string, Archive>> = {},
) {
  return {
    nightlies: vi.fn<DerivationPort["nightlies"]>(() => nights),
    run: vi.fn<DerivationPort["run"]>(id => {
      const run = named[id];
      if (run === undefined) throw new Error(`Unexpected named run ${id}`);
      return run;
    }),
    artifacts: vi.fn<DerivationPort["artifacts"]>(id => Object.entries(archives[id] ?? {}).map(
      ([name, archive]) => ({ name, expired: archive.expired ?? false, digest: REPORT_ARCHIVE_DIGEST }),
    )),
    download: vi.fn<DerivationPort["download"]>((id, artifacts) => new Map(artifacts.map(({ name, fileName }) => {
      const files = archives[id]?.[name]?.files;
      const report = files?.[fileName];
      if (report === undefined) throw new Error(`Missing fixture ${fileName} in ${name}`);
      const record = files?.[recordFile];
      return [name, record === undefined ? { report } : { report, record }];
    }))),
  } satisfies DerivationPort;
}

describe("full-portability run window", () => {
  it("counts only the newest completed full-portability schedules on main as nights", () => {
    const port = fakePort([
      night("108", { status: "in_progress" }),
      night("107", { event: "workflow_dispatch" }),
      night("106", { head_branch: "topic" }),
      night("105", { path: ".github/workflows/ci.yml" }),
      night("104", { run_attempt: 2 }),
      night("103"),
      night("102"),
    ]);

    expect(readRunReports({ nights: 2 }, port)).toEqual([
      expect.objectContaining({ id: "104", kind: "night", attempt: 1 }),
      expect.objectContaining({ id: "103", kind: "night", attempt: 1 }),
    ]);
  });

  it("adds runs named by ID on any branch or event once, including dispatches on main", () => {
    const mainDispatch = night("106", { event: "workflow_dispatch" });
    const port = fakePort([mainDispatch, night("105"), night("104")], {
      "106": mainDispatch,
      "200": night("200", { head_branch: "topic", event: "push", run_attempt: 3 }),
      "104": night("104"),
    }, emptyLinuxReports("106", "200", "104"));

    expect(readRunReports({ nights: 1, namedRuns: dispatches("106", "200", "105", "104", "200") }, port)).toEqual([
      expect.objectContaining({ id: "105", kind: "night", attempt: 1 }),
      expect.objectContaining({ id: "106", kind: "dispatch", attempt: 1 }),
      expect.objectContaining({ id: "200", kind: "dispatch", attempt: 1 }),
      expect.objectContaining({ id: "104", kind: "dispatch", attempt: 1 }),
    ]);
    expect(port.run.mock.calls).toEqual([["106"], ["200"], ["104"]]);
  });

  it.each([
    [{ path: ".github/workflows/ci.yml" }, /Run 200.*Pass the run ID of a full-portability.yml run/u],
    [{ status: "in_progress" }, /Run 200 is in_progress.*Wait for it to complete and retry/u],
  ] as const)("refuses an ineligible named run and can retry with a valid run", (changes, remedy) => {
    const port = fakePort([], { "200": night("200", changes) }, emptyLinuxReports("200"));
    const window = { nights: 0, namedRuns: dispatches("200") };

    expect(() => readRunReports(window, port)).toThrow(remedy);
    expect(port.nightlies).not.toHaveBeenCalled();
    expect(port.artifacts).not.toHaveBeenCalled();

    port.run.mockReturnValue(night("200"));
    expect(readRunReports(window, port)).toEqual([
      expect.objectContaining({ id: "200", kind: "dispatch", attempt: 1 }),
    ]);
  });

  it("carries each run's head commit through scheduled, named and deduplicated reads", () => {
    const port = fakePort([night("105"), night("104")], { "200": night("200", { event: "workflow_dispatch" }),
      "104": night("104", { head_sha: head("999") }) }, emptyLinuxReports("200"));
    const window = { nights: 2, namedRuns: dispatches("200", "104") };

    expect(readRunReports(window, port).map(({ id, kind, headSha }) => [id, kind, headSha])).toEqual([
      ["105", "night", head("105")], ["104", "night", head("104")], ["200", "dispatch", head("200")],
    ]);
    expect(readDerivation(window, [], port).runs.map(({ id, headSha }) => [id, headSha])).toEqual([
      ["105", head("105")], ["104", head("104")], ["200", head("200")],
    ]);
  });

  it.each([
    ["missing", { head_sha: undefined }],
    ["null", { head_sha: null }],
    ["short", { head_sha: "abc123" }],
    ["uppercase", { head_sha: head("200").toUpperCase().replace(/^0/u, "A") }],
  ] as const)("refuses a night or named run whose head commit is %s, naming the run", (_, changes) => {
    const named = fakePort([], { "200": night("200", changes) }, emptyLinuxReports("200"));
    const nightly = fakePort([night("201", changes), night("200")]);

    expect(() => readRunReports({ nights: 0, namedRuns: dispatches("200") }, named)).toThrow(
      /Run 200 has no valid head commit.*Read run 200 again once GitHub reports its head, or drop it, and retry/u);
    expect(() => readRunReports({ nights: 1 }, nightly)).toThrow(/Run 201 has no valid head commit/u);
    expect(named.artifacts).not.toHaveBeenCalled();

    named.run.mockReturnValue(night("200"));
    expect(readRunReports({ nights: 0, namedRuns: dispatches("200") }, named)).toEqual([
      expect.objectContaining({ id: "200", headSha: head("200") }),
    ]);
  });
});

const shardFile = "full-portability-report.json";
const timingFile = "full-portability-timing-report.json";
const windows = "full-portability-report-Windows-14-1";
const macOS = "full-portability-report-macOS-2-1";
const linux = "full-portability-report-Linux-3-1";
const windowsTiming = "full-portability-report-Windows-timing-1";
const macOSTiming = "full-portability-report-macOS-timing-1";
const shardReport = JSON.stringify({ testResults: [] });
const timingReport = JSON.stringify({ testResults: [], startTime: 1 });

function emptyLinuxReports(...ids: string[]): Record<string, Record<string, Archive>> {
  return Object.fromEntries(ids.map(id => [id, { [linux]: { files: { [shardFile]: shardReport } } }]));
}

describe("full-portability archives", () => {
  it("reads first-attempt shard and timing reports, retaining each run's observed platforms", () => {
    const port = fakePort([night("104", { run_attempt: 2 })], { "200": night("200", { run_attempt: 3 }) }, {
      "104": {
        [windows]: { files: { "full-portability-record.json": "not a Vitest report", [shardFile]: shardReport } },
        [macOS]: { files: { [shardFile]: shardReport } },
        [linux]: { files: { [shardFile]: shardReport } },
        [windowsTiming]: { files: { [timingFile]: timingReport } },
        [macOSTiming]: { files: { [timingFile]: timingReport } },
        "full-portability-report-Windows-14-2": { files: {} },
        "full-portability-report-Linux-timing-2": { files: {} },
        "full-portability-report-macOS-2-10": { files: {} },
        "full-portability-report-Linux-3-01": { files: {} },
        "full-portability-report-Ubuntu-3-1": { files: {} },
        "full-portability-report-Windows-other-1": { files: {} },
        "portability-files-report-Windows-14-1": { files: {} },
        "full-portability-duration-input": { files: {} },
      },
      "200": { [linux]: { files: { [shardFile]: shardReport } } },
    });

    const runs = readRunReports({ nights: 1, namedRuns: dispatches("200") }, port);
    expect(port.artifacts.mock.calls).toEqual([["104"], ["200"]]);
    expect(port.download.mock.calls.map(([id, reports]) => [id, reports.map(({ name }) => name)])).toEqual([
      ["104", [windows, macOS, linux, windowsTiming, macOSTiming]],
      ["200", [linux]],
    ]);
    expect(runs).toEqual([
      expect.objectContaining({
        id: "104", kind: "night", attempt: 1, platforms: ["Windows", "macOS", "Linux"],
        reports: new Map([
          [windows, shardReport], [macOS, shardReport], [linux, shardReport],
          [windowsTiming, timingReport], [macOSTiming, timingReport],
        ]),
        artifacts: [
          { name: windows, platform: "Windows", shard: "14", attempt: 1, fileName: shardFile, digest: REPORT_ARCHIVE_DIGEST },
          { name: macOS, platform: "macOS", shard: "2", attempt: 1, fileName: shardFile, digest: REPORT_ARCHIVE_DIGEST },
          { name: linux, platform: "Linux", shard: "3", attempt: 1, fileName: shardFile, digest: REPORT_ARCHIVE_DIGEST },
          { name: windowsTiming, platform: "Windows", shard: "timing", attempt: 1, fileName: timingFile, digest: REPORT_ARCHIVE_DIGEST },
          { name: macOSTiming, platform: "macOS", shard: "timing", attempt: 1, fileName: timingFile, digest: REPORT_ARCHIVE_DIGEST },
        ],
      }),
      expect.objectContaining({ id: "200", kind: "dispatch", attempt: 1, platforms: ["Linux"] }),
    ]);
  });
});

it("reads each archive's shard record beside its report only where the archive holds one", () => {
  const record = JSON.stringify({ schemaVersion: 1 });
  const port = fakePort([night("104")], {}, {
    "104": {
      [windows]: { files: { [recordFile]: record, [shardFile]: shardReport } },
      [macOS]: { files: { [shardFile]: shardReport } },
      [windowsTiming]: { files: { [timingFile]: timingReport } },
    },
  });

  expect(readRunReports({ nights: 1 }, port)).toEqual([expect.objectContaining({
    reports: new Map([[windows, shardReport], [macOS, shardReport], [windowsTiming, timingReport]]),
    records: new Map([[windows, record]]),
  })]);
});

it("refuses an expired first-attempt report and permits a newer run instead", () => {
  const port = fakePort([], { "200": night("200"), "201": night("201") }, {
    "200": {
      [windows]: { files: { [shardFile]: shardReport } },
      [linux]: { expired: true, files: { [shardFile]: shardReport } },
    },
    "201": {
      [linux]: { files: { [shardFile]: shardReport } },
      "full-portability-report-Linux-3-2": { expired: true, files: {} },
      "full-portability-duration-input": { expired: true, files: {} },
    },
  });

  expect(() => readRunReports({ nights: 0, namedRuns: dispatches("200") }, port)).toThrow(
    /Run 200.*expired.*full-portability-report-Linux-3-1.*90 days.*Read newer runs or drop run 200/u,
  );
  expect(port.download).not.toHaveBeenCalled();

  expect(readRunReports({ nights: 0, namedRuns: dispatches("201") }, port)).toEqual([
    expect.objectContaining({ id: "201", platforms: ["Linux"], reports: new Map([[linux, shardReport]]) }),
  ]);
});

const file = "__tests__/unit/sample.test.ts";
const repoPath = `packages/arc-framework/${file}`;
const fullName = "a suite reads a record";
const location = { line: 12, column: 4 };

interface Assertion {
  fullName: string;
  status: "passed" | "failed" | "skipped" | "pending" | "todo";
  duration?: number | string | null;
  failureMessages: string[] | null;
  location?: { line: number; column: number };
  meta?: Record<string, unknown>;
}

function assertion(changes: Partial<Assertion> = {}): Assertion {
  return { fullName, status: "passed", duration: 14.25, failureMessages: [], ...changes };
}

function reportFile(name: string, rows: readonly Assertion[], failed = rows.some(row => row.status === "failed")) {
  return { name, status: failed ? "failed" : "passed", message: "", assertionResults: rows };
}

function report(...files: ReturnType<typeof reportFile>[]): string {
  return JSON.stringify({ testResults: files });
}

describe("duration samples and failed rows", () => {
  it("keeps every passing duration, rounded up to a whole millisecond, and failed row in a mixed file", () => {
    const failureMessages = ["Error: bad record\n    at sample.test.ts:16:4", "Error: teardown failed"];
    const content = report(reportFile(repoPath, [
      assertion({ location, meta: { [TEST_COST_VITEST_TIMEOUT_META]: 3000, unrelated: true } }),
      assertion({ fullName: "zero duration", duration: 0 }),
      assertion({ fullName: "just past a whole millisecond", duration: 1000.0000001 }),
      assertion({ fullName: "old passing row", duration: undefined }),
      assertion({ fullName: "string duration", duration: "25" }),
      assertion({ fullName: "null duration", duration: null }),
      assertion({ fullName: "skipped row", status: "skipped" }),
      assertion({ fullName: "pending row", status: "pending" }),
      assertion({ fullName: "todo row", status: "todo" }),
      assertion({
        status: "failed", duration: 800, failureMessages,
        location: { line: 16, column: 4 }, meta: { [TEST_COST_VITEST_TIMEOUT_META]: 3000 },
      }),
    ]));
    const port = fakePort([night("104")], {}, { "104": { [windows]: { files: { [shardFile]: content } } } });
    const cases = collectCaseSamples(readRunReports({ nights: 1 }, port));

    expect(cases).toEqual([
      {
        platform: "Windows", file, fullName,
        samples: [{ runId: "104", platform: "Windows", artifactName: windows, durationMs: 15, location, limitMs: 3000 }],
        failures: [{ runId: "104", platform: "Windows", artifactName: windows, failureMessages, location: { line: 16, column: 4 }, limitMs: 3000 }],
      },
      {
        platform: "Windows", file, fullName: "zero duration",
        samples: [{ runId: "104", platform: "Windows", artifactName: windows, durationMs: 0 }], failures: [],
      },
      {
        platform: "Windows", file, fullName: "just past a whole millisecond",
        samples: [{ runId: "104", platform: "Windows", artifactName: windows, durationMs: 1001 }], failures: [],
      },
    ]);
  });
});

describe("every row of a run, with its location", () => {
  it("keeps each row's status and location whatever its status, with the samples as they are", () => {
    const at = (line: number) => ({ line, column: 3 });
    const failureMessages = ["Error: bad record"];
    const otherFile = "__tests__/unit/other.test.ts";
    const port = fakePort([night("104")], {}, { "104": {
      [windows]: { files: { [shardFile]: report(
        reportFile(repoPath, [
          assertion({ location: at(10) }),
          assertion({ fullName: "skipped row", status: "skipped", duration: undefined, location: at(11) }),
          assertion({ fullName: "pending row", status: "pending", duration: undefined, location: at(12) }),
          assertion({ fullName: "todo row", status: "todo", duration: undefined, location: at(13) }),
          assertion({ fullName: "durationless pass", duration: undefined, location: at(14) }),
          assertion({ fullName: "unlocated skip", status: "skipped", duration: 3 }),
          assertion({ status: "failed", failureMessages, location: at(10) }),
        ]),
        reportFile(`packages/arc-framework/${otherFile}`, [assertion({ location: at(4) })]),
      ) } },
      [macOS]: { files: { [shardFile]: report(reportFile(repoPath, [assertion({ fullName: "skipped row", status: "skipped" })])) } },
    } });
    const origin = { runId: "104", platform: "Windows", artifactName: windows } as const;

    const reading = readDerivation({ nights: 1 }, [], port);

    expect(reading.rows).toEqual([
      { ...origin, file, fullName, row: 0, status: "passed", location: at(10) },
      { ...origin, file, fullName: "skipped row", row: 1, status: "skipped", location: at(11) },
      { ...origin, file, fullName: "pending row", row: 2, status: "pending", location: at(12) },
      { ...origin, file, fullName: "todo row", row: 3, status: "todo", location: at(13) },
      { ...origin, file, fullName: "durationless pass", row: 4, status: "passed", location: at(14) },
      { ...origin, file, fullName: "unlocated skip", row: 5, status: "skipped" },
      { ...origin, file, fullName, row: 6, status: "failed", location: at(10) },
      { ...origin, file: otherFile, fullName, row: 7, status: "passed", location: at(4) },
      { runId: "104", platform: "macOS", artifactName: macOS, file, fullName: "skipped row", row: 0, status: "skipped" },
    ]);
    expect(reading.cases).toEqual([
      { platform: "Windows", file, fullName, samples: [{ ...origin, durationMs: 15, location: at(10) }],
        failures: [{ ...origin, failureMessages, location: at(10) }] },
      { platform: "Windows", file: otherFile, fullName, samples: [{ ...origin, durationMs: 15, location: at(4) }],
        failures: [] },
    ]);
  });
});

describe("case identity across reports", () => {
  it("groups repeated full names, with distinct cases for other files and renamed tests", () => {
    const otherFile = "__tests__/unit/other.test.ts";
    const renamed = "a suite reads the current record";
    const newest = report(
      reportFile(repoPath, [
        assertion({ duration: 10, location }),
        assertion({ duration: 35, location }),
        assertion({ fullName: renamed, duration: 40, location }),
      ]),
      reportFile(`packages/arc-framework/${otherFile}`, [assertion({ duration: 50, location })]),
    );
    const older = report(reportFile(repoPath, [assertion({ duration: 20, location: { line: 14, column: 4 } })]));
    const port = fakePort([night("104"), night("103")], {}, {
      "104": { [windows]: { files: { [shardFile]: newest } } },
      "103": { [windows]: { files: { [shardFile]: older } } },
    });

    const cases = collectCaseSamples(readRunReports({ nights: 2 }, port));

    expect(cases.map(group => ({
      file: group.file,
      fullName: group.fullName,
      observations: group.samples.map(({ runId, durationMs }) => [runId, durationMs]),
    }))).toEqual([
      { file, fullName, observations: [["104", 10], ["104", 35], ["103", 20]] },
      { file, fullName: renamed, observations: [["104", 40]] },
      { file: otherFile, fullName, observations: [["104", 50]] },
    ]);
  });
});

it("normalizes both Windows separators and macOS and Linux paths while keeping each platform separate", () => {
  const windowsBackslashes = `D:/a/arc-framework/arc-framework/${repoPath}`.replaceAll("/", "\\");
  const reports = {
    "104": {
      [windows]: { files: { [shardFile]: report(reportFile(`D:/a/arc-framework/arc-framework/${repoPath}`, [assertion()])) } },
      [macOS]: { files: { [shardFile]: report(reportFile(`/Users/runner/work/arc-framework/arc-framework/${repoPath}`, [assertion()])) } },
      [linux]: { files: { [shardFile]: report(reportFile(`/home/runner/work/arc-framework/arc-framework/${repoPath}`, [assertion()])) } },
    },
    "200": { [windows]: { files: { [shardFile]: report(reportFile(windowsBackslashes, [assertion()])) } } },
  };
  const port = fakePort([night("104")], { "200": night("200", { event: "workflow_dispatch", head_branch: "topic" }) }, reports);

  const cases = collectCaseSamples(readRunReports({ nights: 1, namedRuns: dispatches("200") }, port));

  expect(cases.map(group => ({
    platform: group.platform, file: group.file, fullName: group.fullName, runIds: group.samples.map(sample => sample.runId),
  }))).toEqual([
    { platform: "Windows", file, fullName, runIds: ["104", "200"] },
    { platform: "macOS", file, fullName, runIds: ["104"] },
    { platform: "Linux", file, fullName, runIds: ["104"] },
  ]);
});

it("retains a failed row with no recorded limit or location for later classification", () => {
  const failureMessages = ["Error: Test timed out in 3000ms."];
  const content = report(reportFile(repoPath, [
    assertion({ status: "failed", duration: 3000, failureMessages, meta: { other: 123 } }),
  ]));
  const port = fakePort([night("104")], {}, { "104": { [linux]: { files: { [shardFile]: content } } } });

  expect(collectCaseSamples(readRunReports({ nights: 1 }, port))).toStrictEqual([{
    platform: "Linux", file, fullName, samples: [],
    failures: [{ runId: "104", platform: "Linux", artifactName: linux, failureMessages }],
  }]);
});

it("reads passing rows from timing reports and gets no cases from a file that did not load", () => {
  const brokenFile = {
    ...reportFile("packages/arc-framework/__tests__/integration/broken.test.ts", [], true),
    message: "Error: worker did not start",
  };
  const port = fakePort([night("104")], {}, {
    "104": {
      [windowsTiming]: { files: {
        [shardFile]: "not the timing report",
        [timingFile]: report(brokenFile, reportFile(repoPath, [assertion({ duration: 80 })])),
      } },
      [macOSTiming]: { files: { [timingFile]: report(reportFile(repoPath, [assertion({ duration: 95 })])) } },
      [windows]: { files: { [shardFile]: report(reportFile(repoPath, [assertion({ duration: 60 })])) } },
    },
  });

  expect(collectCaseSamples(readRunReports({ nights: 1 }, port))).toStrictEqual([
    { platform: "Windows", file, fullName, failures: [], samples: [
      { runId: "104", platform: "Windows", artifactName: windowsTiming, durationMs: 80 },
      { runId: "104", platform: "Windows", artifactName: windows, durationMs: 60 },
    ] },
    { platform: "macOS", file, fullName, failures: [], samples: [
      { runId: "104", platform: "macOS", artifactName: macOSTiming, durationMs: 95 },
    ] },
  ]);
});

it.each(["{", '{"testResults":[{"name":42,"assertionResults":[]}]}'])(
  "diagnoses invalid report JSON with its run and artifact",
  content => {
    const port = fakePort([night("104")], {}, { "104": { [linux]: { files: { [shardFile]: content } } } });

    expect(() => collectCaseSamples(readRunReports({ nights: 1 }, port))).toThrow(
      /Invalid Vitest JSON report in full-portability-report-Linux-3-1 for run 104/u,
    );
  },
);

const caseLimit = error("Test timed out in 5000ms.\nIf this is a long-running test, pass a timeout value as the last argument.");
const hookLimit = error("Hook timed out in 10000ms.\nIf this is a long-running hook, pass a timeout value as the last argument.");
const aroundLimit = error('The setup phase of "aroundAll" hook timed out after 10000ms.', "AroundHookSetupError");
const helperLimit = error('promise rejected "TestTimeLimitError: runCli timed out after 5000ms" instead of resolving',
  "AssertionError", [{ name: "TestTimeLimitError", message: "runCli timed out after 5000ms" }]);
// a helper's stop is read by its own TestTimeLimitError, beside the assertion that carries it
const helperLines = { firstLine: "runCli timed out after 5000ms", outerLine: helperLimit.message };
const ordinary = error("expected 1 to be 2", "AssertionError");

function error(message: string, name = "Error", causes: PortabilityError["causes"] = []): PortabilityError {
  return { name, message, causes };
}

function test(id: string, name: string, errors: readonly PortabilityError[] = [],
  changes: Partial<PortabilityTask> = {}): PortabilityTask {
  return { id, parentId: "file", kind: "test", file, name, state: errors.length > 0 ? "failed" : "passed", errors, ...changes };
}

function group(id: string, name: string, errors: readonly PortabilityError[] = [],
  changes: Partial<PortabilityTask> = {}): PortabilityTask {
  return { ...test(id, name, errors, changes), kind: "suite", ...changes };
}

const fileTask: PortabilityTask = { id: "file", parentId: null, kind: "file", file, name: "", state: "passed", errors: [] };

// each archive's report rows are written from its record's test tasks, so the two always agree
function recorded(platform: string, tasks: readonly PortabilityTask[], shard = { index: 1, count: 1 },
  runErrors: readonly PortabilityRunError[] = []): Record<string, string> {
  const files = [...new Set(tasks.map(task => task.file))];
  const rows = (path: string) => tasks.filter(task => task.kind === "test" && task.file === path).map(task => assertion({
    fullName: task.name, status: task.state === "queued" ? "pending" : task.state,
    failureMessages: task.errors.map(({ name, message }) => `${name}: ${message}`),
  }));
  return {
    [shardFile]: report(...files.map(path => reportFile(`packages/arc-framework/${path}`, rows(path)))),
    [recordFile]: recordText(platform, tasks, shard, runErrors),
  };
}

function recordText(platform: string, tasks: readonly PortabilityTask[], shard = { index: 1, count: 1 },
  runErrors: readonly PortabilityRunError[] = []): string {
  return JSON.stringify({ schemaVersion: 1, platform, shard, tasks, runErrors });
}

function stop(changes: Partial<TimeLimitStop> & Pick<TimeLimitStop, "timer" | "firstLine">): TimeLimitStop {
  return { runId: "104", artifactName: windows, kind: "test", listed: false, ...changes } as TimeLimitStop;
}

function timeLimits(changes: Partial<CaseTimeLimits> & Pick<CaseTimeLimits, "fullName">): CaseTimeLimits {
  return { platform: "Windows", file, stops: [], unclassified: [], ...changes };
}

const lifted = "full-portability-report-Linux-27-1";

describe("time-limit stops from the shard record", () => {
  it("classifies each failed case by the timer its first recorded error names, in a shard or lifted job", () => {
    const tasks = [
      fileTask,
      test("case", "stops at its case limit", [caseLimit, ordinary]),
      test("ordinary", "fails an assertion first", [ordinary, caseLimit]),
      test("passes", "passes"),
      test("each", "stops in its beforeEach", [hookLimit]),
      test("helper", "stops at a helper's limit", [helperLimit]),
    ];
    const port = fakePort([night("104")], {}, { "104": {
      [windows]: { files: recorded("win32", tasks, { index: 14, count: 14 }) },
      [lifted]: { files: recorded("linux", [fileTask, test("lifted", "stops at its lifted limit", [caseLimit])]) },
    } });

    const reading = readDerivation({ nights: 1 }, [], port);

    expect(reading.timeLimits).toEqual([
      timeLimits({ fullName: "stops at its case limit", stops: [stop({ timer: "case", firstLine: "Test timed out in 5000ms." })] }),
      timeLimits({ fullName: "stops in its beforeEach", stops: [stop({ timer: "hook", firstLine: "Hook timed out in 10000ms." })] }),
      timeLimits({ fullName: "stops at a helper's limit", stops: [stop({ timer: "helper", ...helperLines })] }),
      timeLimits({ platform: "Linux", fullName: "stops at its lifted limit", stops: [
        stop({ artifactName: lifted, timer: "case", firstLine: "Test timed out in 5000ms." }),
      ] }),
    ]);
  });

  it("lists the cases a suite's or file's own stop blocks, through its descendants and never as stops", () => {
    const hookFile = "__tests__/unit/hooks.test.ts";
    const inHooks = (task: PortabilityTask): PortabilityTask => ({ ...task, file: hookFile });
    const tasks = [
      fileTask,
      group("setup", "setup stops", [hookLimit], { state: "failed" }),
      test("skipped", "setup stops skipped", [], { parentId: "setup", state: "skipped" }),
      test("bare", "setup stops fails with no error of its own", [], { parentId: "setup", state: "failed" }),
      test("own", "setup stops fails on its own", [ordinary], { parentId: "setup" }),
      test("passed", "setup stops passed before teardown", [], { parentId: "setup" }),
      group("nested", "setup stops nested", [], { parentId: "setup", state: "skipped" }),
      test("deep", "setup stops nested waits", [], { parentId: "nested", state: "skipped" }),
      test("sibling", "setup stops elsewhere", [], { state: "skipped" }),
      group("helped", "helper setup", [helperLimit], { state: "failed" }),
      test("helped-child", "helper setup waits", [], { parentId: "helped", state: "skipped" }),
      inHooks({ ...fileTask, id: "hooks", state: "failed", errors: [aroundLimit] }),
      inHooks(test("queued", "never starts", [], { parentId: "hooks", state: "queued" })),
    ];
    const port = fakePort([night("104")], {}, { "104": { [windows]: { files: recorded("win32", tasks) } } });

    const reading = readDerivation({ nights: 1 }, [], port);

    expect(reading.timeLimits).toEqual([
      timeLimits({ fullName: "setup stops", stops: [stop({
        kind: "suite", timer: "hook", firstLine: "Hook timed out in 10000ms.",
        blocked: ["setup stops skipped", "setup stops fails with no error of its own", "setup stops nested waits"],
      })] }),
      timeLimits({ fullName: "helper setup", stops: [stop({
        kind: "suite", timer: "helper", ...helperLines, blocked: ["helper setup waits"],
      })] }),
      timeLimits({ file: hookFile, fullName: "", stops: [stop({
        kind: "file", timer: "hook", firstLine: aroundLimit.message, blocked: ["never starts"],
      })] }),
      // its failed row has no failed test with an error of its own to explain it
      timeLimits({ fullName: "setup stops fails with no error of its own", unclassified: [
        { runId: "104", artifactName: windows, reason: "no-error" },
      ] }),
    ]);
  });

  it("marks a test cut right after another cut test in its file within one record, and nothing else", () => {
    const otherFile = "__tests__/unit/other.test.ts";
    const suiteFile = "__tests__/unit/suite.test.ts";
    const tasks = [
      fileTask,
      test("a", "first cut", [caseLimit]),
      test("b", "cut right after a cut", [caseLimit]),
      test("c", "cut in its beforeEach after a cut", [hookLimit]),
      test("d", "helper limit after a cut", [helperLimit]),
      test("e", "cut after a helper limit", [caseLimit]),
      test("f", "passes after a cut"),
      test("g", "cut after a pass", [caseLimit]),
      { ...fileTask, id: "other", file: otherFile },
      test("h", "cut first in another file", [caseLimit], { parentId: "other", file: otherFile }),
      { ...fileTask, id: "suite-file", file: suiteFile },
      group("s", "stops its setup", [hookLimit], { parentId: "suite-file", file: suiteFile, state: "failed" }),
      test("k", "stops its setup cut after the suite's stop", [caseLimit], { parentId: "s", file: suiteFile }),
    ];
    const port = fakePort([night("104"), night("103")], {}, {
      "104": { [windows]: { files: recorded("win32", tasks) } },
      "103": { [windows]: { files: recorded("win32", [fileTask, test("a", "first cut", [caseLimit])]) } },
    });

    const reading = readDerivation({ nights: 2 }, [], port);

    const cut = { timer: "case", firstLine: "Test timed out in 5000ms." } as const;
    expect(reading.timeLimits).toEqual([
      timeLimits({ fullName: "first cut", stops: [stop(cut), stop({ ...cut, runId: "103" })] }),
      timeLimits({ fullName: "cut right after a cut", stops: [stop({ ...cut, followedCut: "first cut" })] }),
      timeLimits({ fullName: "cut in its beforeEach after a cut", stops: [stop({
        timer: "hook", firstLine: "Hook timed out in 10000ms.", followedCut: "cut right after a cut",
      })] }),
      timeLimits({ fullName: "helper limit after a cut", stops: [stop({ timer: "helper", ...helperLines })] }),
      timeLimits({ fullName: "cut after a helper limit", stops: [stop(cut)] }),
      timeLimits({ fullName: "cut after a pass", stops: [stop(cut)] }),
      timeLimits({ file: otherFile, fullName: "cut first in another file", stops: [stop(cut)] }),
      timeLimits({ file: suiteFile, fullName: "stops its setup", stops: [stop({
        kind: "suite", timer: "hook", firstLine: "Hook timed out in 10000ms.", blocked: [],
      })] }),
      timeLimits({ file: suiteFile, fullName: "stops its setup cut after the suite's stop", stops: [stop(cut)] }),
    ]);
  });
});

describe("stops the known-failures list holds", () => {
  it("marks a stop listed only by an entry for its platform, file, kind and name that its time-limit error matches", () => {
    const hookFile = "__tests__/unit/hooks.test.ts";
    const entry = (changes: Partial<KnownFailureEntry> = {}): KnownFailureEntry => ({
      platform: "windows", file, kind: "test", name: "stops at its case limit", cause: "per-file", text: "timed out in 5000ms", ...changes,
    });
    const entries = [
      entry(),
      entry({ name: "stops before a listed assertion", text: "expected 1 to be 2" }),
      entry({ name: "stops at a listed helper", text: "runCli timed out after 5000ms" }),
      entry({ name: "setup stops", text: "Hook timed out" }),
      entry({ file: hookFile, kind: "file", name: "", text: "aroundAll" }),
      entry({ platform: "macos", name: "stops on macOS" }),
    ];
    const windowsTasks: PortabilityTask[] = [
      fileTask,
      test("case", "stops at its case limit", [caseLimit]),
      test("assertion", "stops before a listed assertion", [caseLimit, ordinary]),
      test("helper", "stops at a listed helper", [helperLimit]),
      group("setup", "setup stops", [hookLimit], { state: "failed" }),
      { ...fileTask, id: "hooks", file: hookFile, state: "failed", errors: [aroundLimit] },
    ];
    const elsewhere = [fileTask, test("case", "stops at its case limit", [caseLimit]), test("mac", "stops on macOS", [caseLimit])];
    const port = fakePort([night("104")], {}, { "104": {
      [windows]: { files: recorded("win32", windowsTasks) },
      [macOS]: { files: recorded("darwin", elsewhere) },
      [lifted]: { files: recorded("linux", elsewhere) },
    } });

    const reading = readDerivation({ nights: 1 }, entries, port);

    expect(reading.timeLimits.flatMap(({ platform, file: path, fullName, stops }) =>
      stops.map(({ kind, listed }) => [platform, path, kind, fullName, listed]))).toEqual([
      ["Windows", file, "test", "stops at its case limit", true],
      ["Windows", file, "test", "stops before a listed assertion", false],
      ["Windows", file, "test", "stops at a listed helper", true],
      ["Windows", file, "suite", "setup stops", false],
      ["Windows", hookFile, "file", "", true],
      ["macOS", file, "test", "stops at its case limit", false],
      ["macOS", file, "test", "stops on macOS", true],
      ["Linux", file, "test", "stops at its case limit", false],
      ["Linux", file, "test", "stops on macOS", false],
    ]);
  });
});

it.each([
  { label: "unreadable", text: "{", reason: /JSON/u },
  { label: "unsupported", text: JSON.stringify({ schemaVersion: 2, platform: "win32", shard: null, tasks: [], runErrors: [] }),
    reason: /shape or schema version is unsupported/u },
  { label: "another platform's", text: recordText("darwin", [fileTask], { index: 14, count: 14 }),
    reason: /names platform darwin, but the archive is a Windows \(win32\) archive/u },
])("refuses an $label shard record with its run and archive, and reads a run whose record is sound", ({ text, reason }) => {
  const sound = recorded("win32", [fileTask, test("case", "stops at its case limit", [caseLimit])]);
  const port = fakePort([], { "200": night("200"), "201": night("201") }, {
    "200": { [windows]: { files: { ...sound, [recordFile]: text } } },
    "201": { [windows]: { files: sound } },
  });

  expect(() => readDerivation({ nights: 0, namedRuns: dispatches("200") }, [], port)).toThrow(
    new RegExp(`^Invalid shard record in ${windows} for run 200\\. .*${reason.source}`, "u"),
  );
  expect(readDerivation({ nights: 0, namedRuns: dispatches("201") }, [], port).timeLimits).toEqual([
    timeLimits({ fullName: "stops at its case limit", stops: [
      stop({ runId: "201", timer: "case", firstLine: "Test timed out in 5000ms." }),
    ] }),
  ]);
});

describe("failed rows the shard record cannot classify", () => {
  it("sets apart a failed row of an archive without a record, and one its record holds no test of", () => {
    const timedOut = ["Error: Test timed out in 5000ms."];
    const failed = (fullName: string, failureMessages = timedOut) => assertion({ fullName, status: "failed", failureMessages });
    const tasks = [
      fileTask,
      test("case", "stops at its case limit", [caseLimit]),
      test("ordinary", "fails an assertion", [ordinary]),
      group("named", "names only a suite", [], { state: "failed" }),
    ];
    const port = fakePort([night("104"), night("103")], {}, {
      "104": {
        [windows]: { files: {
          [shardFile]: report(reportFile(repoPath, [
            failed("stops at its case limit"), failed("fails an assertion", ["AssertionError: expected 1 to be 2"]),
            failed("missing from the record"), failed("names only a suite"),
          ])),
          [recordFile]: recordText("win32", tasks),
        } },
        [windowsTiming]: { files: { [timingFile]: report(reportFile(repoPath, [
          failed("stops at its case limit"), failed("times out in the timing job"), assertion({ fullName: "passes in the timing job" }),
        ])) } },
        [macOS]: { files: { [shardFile]: report(reportFile(repoPath, [failed("fails in an archive without the file")])) } },
      },
      "103": { [linux]: { files: { [shardFile]: report(reportFile(repoPath, [failed("fails before the record")])) } } },
    });

    const reading = readDerivation({ nights: 2 }, [], port);

    const noRecord = (runId: string, artifactName: string) => ({ runId, artifactName, reason: "no-record" } as const);
    const noTest = { runId: "104", artifactName: windows, reason: "no-test" } as const;
    expect(reading.timeLimits).toEqual([
      timeLimits({ fullName: "stops at its case limit", stops: [stop({ timer: "case", firstLine: "Test timed out in 5000ms." })],
        unclassified: [noRecord("104", windowsTiming)] }),
      timeLimits({ fullName: "missing from the record", unclassified: [noTest] }),
      timeLimits({ fullName: "names only a suite", unclassified: [noTest] }),
      timeLimits({ fullName: "times out in the timing job", unclassified: [noRecord("104", windowsTiming)] }),
      timeLimits({ platform: "macOS", fullName: "fails in an archive without the file", unclassified: [noRecord("104", macOS)] }),
      timeLimits({ platform: "Linux", fullName: "fails before the record", unclassified: [noRecord("103", linux)] }),
    ]);
  });
});

describe("failed rows explained by a failed test of their own", () => {
  const failedRow = (fullName: string) => assertion({ fullName, status: "failed", failureMessages: ["AssertionError: expected 1 to be 2"] });
  const unexplained = (reason: UnclassifiedRow["reason"]): UnclassifiedRow => ({ runId: "104", artifactName: windows, reason });

  // a report and record written apart, so a row can fail where its record's test did not
  function archive(rows: readonly Assertion[], tasks: readonly PortabilityTask[]): Archive {
    return { files: { [shardFile]: report(reportFile(repoPath, rows)), [recordFile]: recordText("win32", tasks) } };
  }

  it("counts a failed row unexplained where its record holds the name only on tests that did not fail", () => {
    const tasks = [fileTask, test("passed", "passes in the record"), test("skipped", "is skipped in the record", [], { state: "skipped" })];
    const rows = [failedRow("passes in the record"), failedRow("is skipped in the record")];
    const port = fakePort([night("104")], {}, { "104": { [windows]: archive(rows, tasks) } });

    expect(readDerivation({ nights: 1 }, [], port).timeLimits).toEqual([
      timeLimits({ fullName: "passes in the record", unclassified: [unexplained("not-failed")] }),
      timeLimits({ fullName: "is skipped in the record", unclassified: [unexplained("not-failed")] }),
    ]);
  });

  it("counts a failed row unexplained where its record's failed tests of the name have no error of their own", () => {
    const tasks = [
      fileTask,
      test("bare", "fails with nothing recorded", [], { state: "failed" }),
      test("passed", "passes once and fails bare once"),
      test("bare twin", "passes once and fails bare once", [], { state: "failed" }),
    ];
    const rows = [failedRow("fails with nothing recorded"), failedRow("passes once and fails bare once")];
    const port = fakePort([night("104")], {}, { "104": { [windows]: archive(rows, tasks) } });

    expect(readDerivation({ nights: 1 }, [], port).timeLimits).toEqual([
      timeLimits({ fullName: "fails with nothing recorded", unclassified: [unexplained("no-error")] }),
      timeLimits({ fullName: "passes once and fails bare once", unclassified: [unexplained("no-error")] }),
    ]);
  });

  it("explains only as many failed rows of a name as its record has failed tests with an error of their own", () => {
    const tasks = [fileTask, test("once", "fails twice in the report", [ordinary])];
    const rows = [failedRow("fails twice in the report"), failedRow("fails twice in the report")];
    const port = fakePort([night("104")], {}, { "104": { [windows]: archive(rows, tasks) } });

    expect(readDerivation({ nights: 1 }, [], port).timeLimits).toEqual([
      timeLimits({ fullName: "fails twice in the report", unclassified: [unexplained("outnumbered")] }),
    ]);
  });

  it("explains each failed row by a failed test of its own with an error, counted in each archive apart", () => {
    const otherShard = "full-portability-report-Windows-13-1";
    const twice = [fileTask, test("first", "fails twice", [ordinary]), test("second", "fails twice", [caseLimit])];
    const once = [fileTask, test("first", "fails twice", [ordinary])];
    const port = fakePort([night("104")], {}, { "104": {
      [windows]: archive([failedRow("fails twice"), failedRow("fails twice")], twice),
      [otherShard]: archive([failedRow("fails twice")], once),
    } });

    expect(readDerivation({ nights: 1 }, [], port).timeLimits).toEqual([
      timeLimits({ fullName: "fails twice", stops: [stop({ timer: "case", firstLine: "Test timed out in 5000ms." })] }),
    ]);
  });
});

it("returns each time limit among a record's run errors with its run, archive, platform, source, timer and first line", () => {
  const commandLimit = error("Command failed: git fetch origin\nfatal: the remote end hung up", "TestTimeLimitError");
  const port = fakePort([night("104")], {}, { "104": {
    [windows]: { files: recorded("win32", [fileTask], undefined, [
      { source: "unhandled", error: commandLimit }, { source: "close", error: ordinary },
    ]) },
    [macOS]: { files: recorded("darwin", [fileTask], undefined, [{ source: "thrown", error: helperLimit }]) },
  } });

  expect(readDerivation({ nights: 1 }, [], port).runErrorLimits).toEqual([
    { runId: "104", artifactName: windows, platform: "Windows", source: "unhandled", timer: "helper",
      firstLine: "Command failed: git fetch origin" },
    { runId: "104", artifactName: macOS, platform: "macOS", source: "thrown", timer: "helper", ...helperLines },
  ]);
});

it("lists each Windows and macOS run time limit separately with its origin and message lines", () => {
  const firstLine = "Command timed out after 2000 milliseconds: git status";
  const outerLine = "git status did not complete";
  const helper = error(`${firstLine}\n\nstderr: (none)`, "TestTimeLimitError");
  const wrapped = error(`${outerLine}\ncommand details`, "GitProcessError", [{ name: helper.name, message: helper.message }]);
  const errors = [
    { source: "unhandled", error: hookLimit }, { source: "unhandled", error: wrapped },
    { source: "unhandled", error: helper }, { source: "unhandled", error: caseLimit },
    { source: "unhandled", error: caseLimit }, { source: "close", error: ordinary },
  ] satisfies readonly PortabilityRunError[];
  const port = fakePort([night("104")], {}, { "104": {
    [macOS]: { files: recorded("darwin", [fileTask], undefined, errors) },
    [windows]: { files: recorded("win32", [fileTask], undefined, errors) },
  } });

  const reading = readDerivation({ nights: 1 }, [], port);
  const stops = readStops({ ...reading, margin: 1.25, declarations: [], plan: { listed: [] } });
  const expected = (platform: string, artifactName: string) => {
    const origin = { kind: "run-error-limit", runId: "104", artifactName, platform, source: "unhandled" };
    const testLimit = { ...origin, timer: "case", firstLine: "Test timed out in 5000ms." };
    return [testLimit, testLimit,
      { ...origin, timer: "helper", firstLine }, { ...origin, timer: "helper", firstLine, outerLine },
      { ...origin, timer: "hook", firstLine: "Hook timed out in 10000ms." }];
  };

  expect(stops).toEqual({ flagged: [], listed: [], held: [],
    listedRunErrors: [...expected("Windows", windows), ...expected("macOS", macOS)] });
});

it("names a helper's stop and run error by its TestTimeLimitError's own first line, beside the error that carries it", () => {
  const carried = "Command timed out after 2000 milliseconds: git -c alias.ssh-policy=!true fetch origin";
  const sshLimit = error("git -c: timed-out", "GitProcessError", [
    { name: "Error", message: "git fetch failed" }, { name: "TestTimeLimitError", message: `${carried}\nstderr: (none)` },
  ]);
  const ownLimit = error("Command timed out after 2000 milliseconds: git status\nstderr: (none)", "TestTimeLimitError");
  const tasks = [fileTask, test("ssh", "prefers the configured ssh command", [sshLimit]), test("own", "times out its own command", [ownLimit])];
  const port = fakePort([night("104")], {}, { "104": {
    [windows]: { files: recorded("win32", tasks, undefined, [{ source: "unhandled", error: sshLimit }]) },
  } });

  const reading = readDerivation({ nights: 1 }, [], port);

  expect(reading.timeLimits).toEqual([
    timeLimits({ fullName: "prefers the configured ssh command", stops: [
      stop({ timer: "helper", firstLine: carried, outerLine: "git -c: timed-out" }),
    ] }),
    timeLimits({ fullName: "times out its own command", stops: [
      stop({ timer: "helper", firstLine: "Command timed out after 2000 milliseconds: git status" }),
    ] }),
  ]);
  expect(reading.runErrorLimits).toEqual([{ runId: "104", artifactName: windows, platform: "Windows", source: "unhandled",
    timer: "helper", firstLine: carried, outerLine: "git -c: timed-out" }]);
});

it("describes the runs read, the samples, the stops, the failed rows no record classifies and the run errors' limits", () => {
  const tasks = [
    fileTask,
    test("a", "first cut", [caseLimit]),
    test("b", "second cut", [caseLimit]),
    test("h", "listed helper", [helperLimit]),
    test("p", "passes"),
    group("s", "setup stops", [hookLimit], { state: "failed" }),
    test("w", "setup stops waits", [], { parentId: "s", state: "skipped" }),
  ];
  const failed = (fullName: string) => assertion({ fullName, status: "failed", failureMessages: ["Error: Test timed out in 5000ms."] });
  const port = fakePort([night("104")], { "200": night("200") }, {
    "104": {
      [windows]: { files: {
        ...recorded("win32", [...tasks, test("x", "missing\tfrom the record", [ordinary])]),
        [recordFile]: recordText("win32", tasks, undefined, [
          { source: "unhandled", error: error("Command failed: git fetch origin\nfatal: the remote end hung up", "TestTimeLimitError") },
          { source: "close", error: helperLimit },
        ]),
      } },
      [windowsTiming]: { files: { [timingFile]: report(reportFile(repoPath, [failed("times out in the timing job"), assertion({ fullName: "passes" })])) } },
      [macOS]: { files: recorded("darwin", [fileTask, test("m", "stops on macOS", [caseLimit])]) },
    },
    "200": { [linux]: { files: { [shardFile]: report(reportFile(repoPath, [failed("fails before the record")])) } } },
  });
  const entries: KnownFailureEntry[] = [
    { platform: "windows", file, kind: "test", name: "listed helper", cause: "per-file", text: "runCli timed out" },
  ];

  expect(describeReading(readDerivation({ nights: 1, namedRuns: dispatches("200") }, entries, port)).split("\n")).toEqual([
    "Runs read: 2",
    "  104\tnight\tattempt 1\tWindows, macOS",
    "  200\tdispatch\tattempt 1\tLinux",
    "Samples by platform",
    "  Windows\tsamples 2\tcases with samples 1\tfailed rows 5",
    "  macOS\tsamples 0\tcases with samples 0\tfailed rows 1",
    "  Linux\tsamples 0\tcases with samples 0\tfailed rows 1",
    "Time-limit stops by platform and timer",
    "  Windows\tcase 2\thook 1\thelper 1",
    "  macOS\tcase 1\thook 0\thelper 0",
    "  Linux\tcase 0\thook 0\thelper 0",
    "Windows case stops: 2",
    `  test\t${file}\tfirst cut\trun 104\tunlisted\tTest timed out in 5000ms.`,
    `  test\t${file}\tsecond cut\trun 104\tunlisted\tafter cut "first cut"\tTest timed out in 5000ms.`,
    "Windows hook stops: 1",
    `  suite\t${file}\tsetup stops\trun 104\tunlisted\tblocks 1 case\tHook timed out in 10000ms.`,
    "Windows helper stops: 1",
    `  test\t${file}\tlisted helper\trun 104\tlisted\trunCli timed out after 5000ms\twrapped in: ${helperLimit.message}`,
    "macOS case stops: 1",
    `  test\t${file}\tstops on macOS\trun 104\tunlisted\tTest timed out in 5000ms.`,
    "Unclassified failed rows by reason and platform: 3",
    "  no-record\tWindows 1\tmacOS 0\tLinux 1",
    "  no-test\tWindows 1\tmacOS 0\tLinux 0",
    "  not-failed\tWindows 0\tmacOS 0\tLinux 0",
    "  no-error\tWindows 0\tmacOS 0\tLinux 0",
    "  outnumbered\tWindows 0\tmacOS 0\tLinux 0",
    "Failed rows their shard record does not explain: 1",
    `  Windows\t${file}\tmissing\\tfrom the record\trun 104\t${windows}\tno-test`,
    "Time limits among run errors: 2",
    `  Windows\trun 104\t${windows}\tunhandled\thelper\tCommand failed: git fetch origin`,
    `  Windows\trun 104\t${windows}\tclose\thelper\trunCli timed out after 5000ms\twrapped in: ${helperLimit.message}`,
  ]);
});

it("reads nights first, distinguishing each named dispatch and lifted run in the output", () => {
  const port = fakePort([night("104")], {
    "200": night("200", { event: "workflow_dispatch", head_branch: "topic" }),
    "300": night("300", { event: "workflow_dispatch", head_branch: "lifted" }),
  }, {
    "200": { [linux]: { files: { [shardFile]: shardReport } } },
    "300": { [windows]: { files: { [shardFile]: shardReport } } },
  });
  const window = { nights: 1, namedRuns: [{ id: "200", kind: "dispatch" }, { id: "300", kind: "lifted" }] } as const;
  const lines = describeReading(readDerivation(window, [], port)).split("\n");
  expect(lines.slice(0, 4)).toEqual([
    "Runs read: 3", "  104\tnight\tattempt 1\t", "  200\tdispatch\tattempt 1\tLinux",
    "  300\tlifted\tattempt 1\tWindows",
  ]);
});

it("refuses an explicit locating run outside the read window, then accepts one in the window", () => {
  const port = fakePort([night("104"), night("103")]);
  const window = { nights: 1, locatingRunId: "103" };
  expect(() => readDerivation(window, [], port)).toThrow(/Locating run 103.*Read it as well/u);
  expect(readDerivation({ ...window, locatingRunId: "104" }, [], port).runs.map(({ id }) => id)).toEqual(["104"]);
});

describe("first-attempt archive digests", () => {
  it("keeps the listed digest with each selected archive and ignores other artifacts with missing digests", () => {
    const record = JSON.stringify({ schemaVersion: 1 });
    const windowsDigest = `sha256:${"a".repeat(64)}`;
    const linuxDigest = `sha256:${"b".repeat(64)}`;
    const port = fakePort([night("104")], {}, {
      "104": {
        [windows]: { files: { [recordFile]: record, [shardFile]: shardReport } },
        [linux]: { files: { [shardFile]: shardReport } },
      },
    });
    port.artifacts.mockReturnValue([
      { name: windows, expired: false, digest: windowsDigest },
      { name: linux, expired: false, digest: linuxDigest },
      { name: "full-portability-report-Linux-3-2", expired: false },
      { name: "full-portability-duration-input", expired: false },
    ]);
    const [run] = readRunReports({ nights: 1 }, port);
    expect(run?.artifacts.map(({ name, digest }) => ({ name, digest }))).toEqual([
      { name: windows, digest: windowsDigest }, { name: linux, digest: linuxDigest },
    ]);
    expect(run?.records.get(windows)).toBe(record);
  });

  it.each([{}, { digest: null }, { digest: `sha256:${"A".repeat(64)}` }])(
    "refuses a selected archive without a valid digest (%j) and permits a retry",
    listing => {
      const port = fakePort([night("104")], {}, { "104": { [windows]: { files: { [shardFile]: shardReport } } } });
      port.artifacts.mockReturnValue([{ name: windows, expired: false, ...listing }]);
      expect(() => readRunReports({ nights: 1 }, port))
        .toThrow(/Run 104.*full-portability-report-Windows-14-1.*digest.*Read.*or drop/u);
      port.artifacts.mockReturnValue([{ name: windows, expired: false, digest: `sha256:${"a".repeat(64)}` }]);
      expect(readRunReports({ nights: 1 }, port)[0]?.reports.get(windows)).toBe(shardReport);
    },
  );
});

describe("a run with no attempt-one reports", () => {
  it.each(["dispatch", "lifted"] as const)("stops on a named %s and accepts it after a report becomes available", kind => {
    const otherAttempt = "full-portability-report-Linux-3-2";
    const port = fakePort([], { "200": night("200", { run_attempt: 2 }) }, {
      "200": {
        [linux]: { files: { [shardFile]: shardReport } },
        [otherAttempt]: { files: { [shardFile]: shardReport } },
      },
    });
    const window = { nights: 0, namedRuns: [{ id: "200", kind }] };
    port.artifacts.mockReturnValueOnce(kind === "dispatch" ? [] : [
      { name: otherAttempt, expired: false, digest: REPORT_ARCHIVE_DIGEST },
    ]);
    expect(() => readDerivation(window, [], port)).toThrow(
      /Run 200.*no report archive.*attempt 1.*Read.*or drop run 200/u,
    );
    expect(readDerivation(window, [], port).runs).toMatchObject([{ id: "200", kind, platforms: ["Linux"] }]);
  });

  it("keeps an empty night in the read window", () => {
    const port = fakePort([night("104")]);
    expect(readRunReports({ nights: 1 }, port)).toMatchObject([
      { id: "104", kind: "night", platforms: [], artifacts: [], reports: new Map(), records: new Map() },
    ]);
  });
});

it("carries archive names and their digests into the reading, including an empty night", () => {
  const digest = `sha256:${"e".repeat(64)}`;
  const port = fakePort([night("104"), night("103")], {}, emptyLinuxReports("104"));
  port.artifacts.mockImplementation(id => id === "104" ? [{ name: linux, expired: false, digest }] : []);
  expect(readDerivation({ nights: 2 }, [], port).runs).toEqual([
    { id: "104", kind: "night", attempt: 1, headSha: head("104"), platforms: ["Linux"], archives: [{ name: linux, digest }] },
    { id: "103", kind: "night", attempt: 1, headSha: head("103"), platforms: [], archives: [] },
  ]);
});
