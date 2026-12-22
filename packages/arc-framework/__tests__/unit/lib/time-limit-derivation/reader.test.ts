import { describe, expect, it, vi } from "vitest";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { collectCaseSamples } from "../../../../src/lib/time-limit-derivation/samples.js";
import { TEST_COST_VITEST_TIMEOUT_META } from "../../../../src/lib/test-cost/metrics.js";
import { readRunReports } from "../../../../src/lib/time-limit-derivation/runs.js";

const workflow = ".github/workflows/full-portability.yml";
type Night = ReturnType<DerivationPort["nightlies"]>[number];

function night(id: string, changes: Partial<Night> = {}): Night {
  return {
    id, path: workflow, head_branch: "main", event: "schedule", status: "completed", run_attempt: 1, ...changes,
  };
}

type Archive = { files: Record<string, string>; expired?: boolean };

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
      ([name, archive]) => ({ name, expired: archive.expired ?? false }),
    )),
    download: vi.fn<DerivationPort["download"]>((id, artifacts) => new Map(artifacts.map(({ name, fileName }) => {
      const content = archives[id]?.[name]?.files[fileName];
      if (content === undefined) throw new Error(`Missing fixture ${fileName} in ${name}`);
      return [name, content];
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
    });

    expect(readRunReports({ nights: 1, namedRunIds: ["106", "200", "105", "104", "200"] }, port)).toEqual([
      expect.objectContaining({ id: "105", kind: "night", attempt: 1 }),
      expect.objectContaining({ id: "106", kind: "named", attempt: 1 }),
      expect.objectContaining({ id: "200", kind: "named", attempt: 1 }),
      expect.objectContaining({ id: "104", kind: "named", attempt: 1 }),
    ]);
    expect(port.run.mock.calls).toEqual([["106"], ["200"], ["104"]]);
  });

  it.each([
    [{ path: ".github/workflows/ci.yml" }, /Run 200.*Pass the run ID of a full-portability.yml run/u],
    [{ status: "in_progress" }, /Run 200 is in_progress.*Wait for it to complete and retry/u],
  ] as const)("refuses an ineligible named run and can retry with a valid run", (changes, remedy) => {
    const port = fakePort([], { "200": night("200", changes) });
    const window = { nights: 0, namedRunIds: ["200"] };

    expect(() => readRunReports(window, port)).toThrow(remedy);
    expect(port.nightlies).not.toHaveBeenCalled();
    expect(port.artifacts).not.toHaveBeenCalled();

    port.run.mockReturnValue(night("200"));
    expect(readRunReports(window, port)).toEqual([
      expect.objectContaining({ id: "200", kind: "named", attempt: 1 }),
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

    const runs = readRunReports({ nights: 1, namedRunIds: ["200"] }, port);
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
          { name: windows, platform: "Windows", shard: "14", attempt: 1, fileName: shardFile },
          { name: macOS, platform: "macOS", shard: "2", attempt: 1, fileName: shardFile },
          { name: linux, platform: "Linux", shard: "3", attempt: 1, fileName: shardFile },
          { name: windowsTiming, platform: "Windows", shard: "timing", attempt: 1, fileName: timingFile },
          { name: macOSTiming, platform: "macOS", shard: "timing", attempt: 1, fileName: timingFile },
        ],
      }),
      expect.objectContaining({ id: "200", kind: "named", attempt: 1, platforms: ["Linux"] }),
    ]);
  });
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

  expect(() => readRunReports({ nights: 0, namedRunIds: ["200"] }, port)).toThrow(
    /Run 200.*expired.*full-portability-report-Linux-3-1.*90 days.*Read newer runs or drop run 200/u,
  );
  expect(port.download).not.toHaveBeenCalled();

  expect(readRunReports({ nights: 0, namedRunIds: ["201"] }, port)).toEqual([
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
  it("keeps every passing duration and failed row in a mixed file", () => {
    const failureMessages = ["Error: bad record\n    at sample.test.ts:16:4", "Error: teardown failed"];
    const content = report(reportFile(repoPath, [
      assertion({ location, meta: { [TEST_COST_VITEST_TIMEOUT_META]: 3000, unrelated: true } }),
      assertion({ fullName: "zero duration", duration: 0 }),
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
        samples: [{ runId: "104", platform: "Windows", artifactName: windows, durationMs: 14.25, location, limitMs: 3000 }],
        failures: [{ runId: "104", platform: "Windows", artifactName: windows, failureMessages, location: { line: 16, column: 4 }, limitMs: 3000 }],
      },
      {
        platform: "Windows", file, fullName: "zero duration",
        samples: [{ runId: "104", platform: "Windows", artifactName: windows, durationMs: 0 }], failures: [],
      },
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

  const cases = collectCaseSamples(readRunReports({ nights: 1, namedRunIds: ["200"] }, port));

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
