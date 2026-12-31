import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { TEST_COST_VITEST_TIMEOUT_META } from "../../../src/lib/test-cost/metrics.js";
import { TABLE_FILE } from "../../../src/lib/time-limit-derivation/table-file.js";
import { writeNearLimitReports } from "../../../src/scripts/portability-near-limits.js";

const table = JSON.parse(readFileSync(new URL(`../../../${TABLE_FILE}`, import.meta.url), "utf8")) as object;
const windowsShard = "full-portability-report-Windows-1-2";
const file = "packages/arc-framework/__tests__/unit/example.test.ts";
const durationMs = 800.25;
const limitMs = 1000;
const fullName = "example suite uses the runner's limit";
const passingRow = {
  fullName, status: "passed", duration: durationMs, failureMessages: [], meta: { [TEST_COST_VITEST_TIMEOUT_META]: limitMs },
};

let directory: string;
afterEach(() => rmSync(directory, { force: true, recursive: true }));

function fixture(nearLimitShare?: number) {
  directory = mkdtempSync(join(tmpdir(), "portability-near-limits-"));
  const reportsDirectory = join(directory, "reports");
  const outputDirectory = join(directory, "output");
  const tablePath = join(directory, "time-limits.json");
  const summaryPath = join(directory, "summary.md");
  writeFileSync(tablePath, JSON.stringify({ ...table, settings: { nearLimitShare } }));
  return {
    run: () => writeNearLimitReports({ reportsDirectory, outputDirectory, tablePath, summaryPath, attempt: 2 }),
    report: (archive: string, content: string, filename = "full-portability-report.json") => {
      const path = join(reportsDirectory, archive, filename);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    },
    result: (platform: string): unknown => JSON.parse(readFileSync(join(outputDirectory, `${platform}.json`), "utf8")),
    summary: () => readFileSync(summaryPath, "utf8"),
  };
}

function vitestReport(rows: readonly object[], status = "passed"): string {
  return JSON.stringify({ success: status === "passed", testResults: [{ name: file, status, assertionResults: rows }] });
}

it("publishes a passing row just above its configured share with its exact timing", () => {
  const run = fixture(0.8);
  run.report(windowsShard, vitestReport([passingRow]));
  run.run();

  expect(run.result("Windows")).toMatchObject({
    platform: "Windows", nearLimitShare: 0.8, cases: [{ platform: "Windows", file, fullName, durationMs, limitMs }],
  });
  expect(run.summary()).toContain(fullName);
});

it("excludes failed and skipped rows, missing limits, and durations at or below the threshold", () => {
  const run = fixture(0.8);
  run.report(windowsShard, vitestReport([
    { ...passingRow, status: "failed", fullName: "failed" },
    { ...passingRow, status: "skipped", fullName: "skipped" },
    { ...passingRow, meta: {}, fullName: "no limit" },
    { ...passingRow, duration: 800, fullName: "at threshold" },
    { ...passingRow, duration: 799.75, fullName: "below threshold" },
    passingRow,
  ]));
  run.run();

  expect(run.result("Windows")).toMatchObject({ cases: [{ fullName, durationMs }] });
});

it("collects shards and timing reports from the attempt and records absent reports", () => {
  const run = fixture(0.7);
  run.report(windowsShard, vitestReport([
    { ...passingRow, fullName: "passed in a failed shard" },
    { ...passingRow, status: "failed", fullName: "failed in a failed shard" },
  ], "failed"));
  run.report(windowsShard, "not a Vitest report", "full-portability-record.json");
  run.report("full-portability-report-Windows-2-2", vitestReport([{ ...passingRow, fullName: "second shard" }]));
  run.report("full-portability-report-Windows-2-1", vitestReport([{ ...passingRow, fullName: "old attempt" }]));
  run.report("full-portability-report-macOS-timing-2", vitestReport([{ ...passingRow, fullName: "timing case" }]),
    "full-portability-timing-report.json");
  run.run();

  expect(run.result("Windows")).toMatchObject({
    reportsRead: [windowsShard, "full-portability-report-Windows-2-2"],
    cases: [{ fullName: "passed in a failed shard" }, { fullName: "second shard" }],
    unreadReports: expect.arrayContaining([{ archive: "full-portability-report-Windows-3-2", status: "missing" }]),
  });
  expect(run.result("macOS")).toMatchObject({
    reportsRead: ["full-portability-report-macOS-timing-2"], cases: [{ platform: "macOS", fullName: "timing case" }],
  });
  expect(run.result("Linux")).toMatchObject({ platform: "Linux", reportsRead: [], cases: [] });
  expect(run.summary()).toContain("### Linux\n\nNo reports read.");
  expect(run.summary()).toContain("full-portability-report-Windows-3-2");
});

it("reads each job's newest report up to the attempt, so a rerun keeps the jobs it did not rerun", () => {
  const run = fixture(0.7);
  run.report("full-portability-report-Windows-1-1", vitestReport([{ ...passingRow, fullName: "not rerun" }]));
  run.report("full-portability-report-Windows-2-1", vitestReport([{ ...passingRow, fullName: "replaced" }]));
  run.report("full-portability-report-Windows-2-2", vitestReport([{ ...passingRow, fullName: "rerun" }]));
  run.report("full-portability-report-Windows-3-3", vitestReport([{ ...passingRow, fullName: "later attempt" }]));
  run.report("full-portability-report-macOS-timing-1", vitestReport([{ ...passingRow, fullName: "timing" }]),
    "full-portability-timing-report.json");
  run.report("full-portability-report-Linux-7-1", vitestReport([{ ...passingRow, fullName: "extra job" }]));
  run.run();

  expect(run.result("Windows")).toMatchObject({
    reportsRead: ["full-portability-report-Windows-1-1", "full-portability-report-Windows-2-2"],
    cases: [{ fullName: "not rerun" }, { fullName: "rerun" }],
    unreadReports: expect.arrayContaining([{ archive: "full-portability-report-Windows-3-2", status: "missing" }]),
  });
  expect(run.result("macOS")).toMatchObject({
    reportsRead: ["full-portability-report-macOS-timing-1"], cases: [{ fullName: "timing" }],
  });
  expect(run.result("Linux")).toMatchObject({
    reportsRead: ["full-portability-report-Linux-7-1"], cases: [{ fullName: "extra job" }],
  });
  expect(run.summary()).not.toContain("full-portability-report-Windows-1-2");
});

it("records an unset share and unreadable reports while still reading other archives", () => {
  const run = fixture();
  run.report(windowsShard, vitestReport([passingRow]));
  const invalidJson = "full-portability-report-Linux-1-2";
  const wrongShape = "full-portability-report-Linux-2-2";
  run.report(invalidJson, "{");
  run.report(wrongShape, '{"testResults": null}');
  run.report("full-portability-report-Linux-3-2", vitestReport([passingRow]));
  run.run();

  expect(run.result("Windows")).toMatchObject({ nearLimitShare: null, reportsRead: [windowsShard], cases: [] });
  expect(run.result("Linux")).toMatchObject({
    nearLimitShare: null, reportsRead: ["full-portability-report-Linux-3-2"], cases: [],
    unreadReports: expect.arrayContaining([
      { archive: invalidJson, status: "unreadable" }, { archive: wrongShape, status: "unreadable" },
    ]),
  });
  expect(run.summary()).toContain("The near-limit share is not set.");
  expect(run.summary()).toContain(`Unreadable report: ${invalidJson}`);
});

it("also reads a report present beyond the expected shard inventory", () => {
  const run = fixture(0.7);
  const archive = "full-portability-report-Linux-7-2";
  run.report(archive, vitestReport([{ ...passingRow, duration: 750 }]));
  run.run();

  expect(run.result("Linux")).toMatchObject({
    reportsRead: [archive],
    cases: [{ platform: "Linux", fullName, durationMs: 750, limitMs }],
  });
});
