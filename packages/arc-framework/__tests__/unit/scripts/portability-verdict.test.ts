import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { shardRecord } from "../../helpers/portability-record-fixture.js";
import {
  portabilityVerdict, runPortabilityVerdict, type PortabilityPort,
} from "../../../src/scripts/portability-verdict.js";

const branchId = "101";
const mainId = "89";
const branchSha = "b".repeat(40);
const base = "a".repeat(40);
const older = "c".repeat(40);
const newer = "d".repeat(40);
const sample = "packages/arc-framework/__tests__/unit/sample.test.ts";
const win = "portability-files-report-Windows-1-1";
const mac = "portability-files-report-macOS-1-1";
const nightWin = "full-portability-report-Windows-1-1";
const nightMac = "full-portability-report-macOS-1-1";
const nightTiming = "full-portability-report-Windows-timing-1";
const shardReport = "full-portability-report.json";
const recordFile = "full-portability-record.json";

function fixture(name: string): string {
  return readFileSync(new URL(`../../fixtures/portability-verdict/${name}.json`, import.meta.url), "utf8");
}

type Assertion = {
  fullName: string;
  status: "passed" | "failed" | "skipped" | "pending" | "todo";
  failureMessages: string[];
};

function testCase(status: Assertion["status"] = "failed", failure = "Error: expected a record"): Assertion {
  return {
    fullName: "__tests__/unit/sample.test.ts reads a new record",
    status,
    failureMessages: status === "failed" ? [failure] : [],
  };
}

function report(cases: readonly Assertion[] = [testCase()], file = sample, unfinishedFiles?: readonly string[]): string {
  return JSON.stringify({
    unfinishedFiles,
    testResults: [{ name: file, status: cases.some(test => test.status === "failed") ? "failed" : "passed", message: "", assertionResults: cases }],
  });
}

type Archives = Record<string, string | Record<string, string>>;

function fakePort(options: {
  branch?: Archives;
  nightly?: Archives;
  overrides?: Partial<PortabilityPort>;
} = {}) {
  const { branch = { [win]: fixture("dispatch") }, nightly = { [nightWin]: fixture("nightly") }, overrides } = options;
  const available = (id: string) => id === branchId ? branch : nightly;
  return {
    run: vi.fn<PortabilityPort["run"]>(() => ({
      head_sha: branchSha, head_branch: "topic", path: ".github/workflows/ci.yml",
      event: "workflow_dispatch", status: "completed", conclusion: "failure", run_attempt: 1,
      created_at: "2026-12-15T09:17:00Z",
    })),
    jobs: vi.fn<PortabilityPort["jobs"]>(() => [{ name: "Portability targeted (windows-latest, 1)", conclusion: "failure", attempt: 1 }]),
    artifacts: vi.fn<PortabilityPort["artifacts"]>(id => Object.keys(available(id)).map(name => ({ name, expired: false }))),
    download: vi.fn<PortabilityPort["download"]>((id, artifacts, allowMissingFile) => new Map(artifacts.flatMap(({ name, fileName }) => {
      const archive = available(id)[name];
      const content = typeof archive === "string" ? archive : archive?.[fileName];
      if (content === undefined && !allowMissingFile) throw new Error(`Missing file ${fileName} in ${name}`);
      return content === undefined ? [] : [[name, content] as const];
    }))),
    nightlies: vi.fn<PortabilityPort["nightlies"]>(() => [{ id: mainId, head: base, conclusion: "failure" }]),
    fetchMain: vi.fn<PortabilityPort["fetchMain"]>(),
    mergeBase: vi.fn<PortabilityPort["mergeBase"]>(() => base),
    isAncestor: vi.fn<PortabilityPort["isAncestor"]>(() => true),
    changedFiles: vi.fn<PortabilityPort["changedFiles"]>(() => []),
    addedFiles: vi.fn<PortabilityPort["addedFiles"]>(() => []),
    annotations: vi.fn<PortabilityPort["annotations"]>(() => []),
    ...overrides,
  } satisfies PortabilityPort;
}

describe("portability case attribution", () => {
  it("reads the nightly report by filename beside its shard record", () => {
    const port = fakePort({
      branch: { [win]: report() },
      nightly: { [nightWin]: { [recordFile]: JSON.stringify(shardRecord("Windows")), [shardReport]: report() } },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([{ verdict: "pre-existing" }]);
  });

  it("matches Windows paths and compares the failure message before its runner-specific stack", () => {
    const result = portabilityVerdict(branchId, fakePort());
    expect(result.rows).toMatchObject([
      { verdict: "branch's", os: "Windows", file: sample, fullName: testCase().fullName, branchRunId: branchId, nightlyRunId: mainId },
      { verdict: "pre-existing", reason: expect.stringContaining(mainId) },
      { verdict: "unattributed", open: true, failures: { branch: ["Error: unexpected record"], nightly: ["Error: invalid record"] } },
    ]);
    expect(result.counts).toEqual({ "branch's": 1, "pre-existing": 1, unattributed: 1 });
  });

  it("attributes added files before the timing, timeout, and baseline checks", () => {
    const file = "packages/arc-framework/__tests__/integration/store-ref-timing.test.ts";
    const port = fakePort({
      branch: { [win]: report([testCase("failed", "Test timed out")], file) },
      overrides: { addedFiles: vi.fn(() => [file]), nightlies: () => [] },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "branch's", reason: "The branch added the test file." },
    ]);
    expect(port.addedFiles).toHaveBeenCalledWith(base, branchSha);
  });

  it.each(["store-ref-timing", "store-ref-projection-timing"])("leaves a timing suite unattributed", name => {
    const port = fakePort({ branch: { [win]: report([testCase("failed", "Test timed out")], `packages/arc-framework/__tests__/integration/${name}.test.ts`) } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: expect.stringContaining("timing suites") },
    ]);
  });

  it.each([
    "Error: Test timed out in 30000ms.",
    "Error: STACK_TRACE_ERROR\n    at suite (sample.test.ts:20:1)",
    "TestTimeLimitError: Command failed: git status\n    at Timeout._onTimeout (helpers/exec-file-with-time-limit.ts:25:16)",
    "AssertionError: promise rejected \"TestTimeLimitError: Command failed: git status\" instead of resolving",
  ])("asks for a rerun after a first-attempt timeout", failure => {
    const port = fakePort({
      branch: { [win]: report([testCase("failed", failure)]), "portability-files-report-macOS-1-2": report([testCase("passed")]) },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: "Rerun the failed job once before attributing this timeout." },
    ]);
  });

  it("keeps an assertion that only names the time-limit error an ordinary failure", () => {
    const port = fakePort({ branch: { [win]: report([testCase("failed", "AssertionError: expected [Function] to throw TestTimeLimitError")]) } });
    expect(portabilityVerdict(branchId, port).rows[0]).not.toMatchObject({ reason: expect.stringContaining("Rerun the failed job") });
  });

  it("uses the rerun of the same job before attributing a timeout", () => {
    const timeout = report([testCase("failed", "Test timed out")]);
    const port = fakePort({ branch: { [win]: timeout, "portability-files-report-Windows-1-2": timeout } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([{ verdict: "branch's" }]);
  });

  it("does not take a rerun that stopped before reaching the case for a second result", () => {
    const stopped = JSON.stringify({ testResults: [], unfinishedFiles: [sample] });
    const port = fakePort({ branch: { [win]: report([testCase("failed", "Test timed out")]), "portability-files-report-Windows-1-2": stopped } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: "Rerun the failed job once before attributing this timeout." },
    ]);
  });

  it("reports only the dispatch ID when no nightly is ancestral", () => {
    const port = fakePort({ branch: { [win]: report() }, overrides: { isAncestor: () => false } });
    const row = portabilityVerdict(branchId, port).rows[0];
    expect(row).toMatchObject({ verdict: "unattributed", reason: expect.stringContaining("No completed nightly"), branchRunId: branchId });
    expect(row).not.toHaveProperty("nightlyRunId");
  });

  it("uses the newest ancestral nightly even when it was cancelled", () => {
    const port = fakePort({
      branch: { [win]: report() },
      overrides: {
        nightlies: () => [
          { id: "91", head: newer, conclusion: "success" },
          { id: mainId, head: base, conclusion: "cancelled" },
          { id: "70", head: older, conclusion: "success" },
        ],
        isAncestor: vi.fn(head => head !== newer),
      },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: expect.stringContaining("cancelled"), nightlyRunId: mainId },
    ]);
    expect(port.fetchMain).toHaveBeenCalledBefore(vi.mocked(port.mergeBase));
    expect(port.isAncestor).toHaveBeenNthCalledWith(1, newer, branchSha);
    expect(port.isAncestor).toHaveBeenNthCalledWith(2, base, branchSha);
    expect(port.download).toHaveBeenCalledTimes(1);
  });

  it("does not use a passing report from the other OS", () => {
    const port = fakePort({
      branch: { [win]: report() }, nightly: { [nightMac]: report([testCase("passed")]), [nightWin]: report([]) },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: expect.stringContaining("absent"), nightlyRunId: mainId },
    ]);
    expect(port.download).toHaveBeenNthCalledWith(2, mainId, [expect.objectContaining({ name: nightWin })], true);
  });

  it("names a case that was only skipped rather than completing", () => {
    const port = fakePort({ branch: { [win]: report() }, nightly: { [nightWin]: report([testCase("skipped")]) } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: expect.stringContaining("did not complete") },
    ]);
  });

  it("keeps all occurrences of a repeated pair in one row", () => {
    const port = fakePort({ branch: { [win]: report([testCase(), testCase("passed"), testCase()]) } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", reason: expect.stringContaining("Flaky"), fullName: testCase().fullName },
    ]);
  });

  it("combines outcomes from all attempts and shards of either run", () => {
    const pass = report([testCase("passed")]);
    const fail = report();
    const branchRetry = fakePort({ branch: { [win]: fail, "portability-files-report-Windows-1-2": pass } });
    const nightlyRetry = fakePort({
      branch: { [win]: fail }, nightly: { [nightWin]: fail, "full-portability-report-Windows-3-2": pass },
    });
    for (const port of [branchRetry, nightlyRetry]) {
      expect(portabilityVerdict(branchId, port).rows).toMatchObject([
        { verdict: "unattributed", reason: expect.stringContaining("Flaky") },
      ]);
    }
  });

  it("blames the branch for a failure that a crashed rerun listed but never ran again", () => {
    const port = fakePort({
      branch: { [win]: report(), "portability-files-report-Windows-1-2": report([testCase("pending")]) },
      nightly: { [nightWin]: report([testCase("passed")]) },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "branch's", reason: "The case passed on main.", fullName: testCase().fullName },
    ]);
  });

  it("leaves every case on a platform unattributed when its latest nightly attempt lacks a shard report", () => {
    const missing = "full-portability-report-Windows-2-3";
    const timeout = { ...testCase("failed", "Test timed out"), fullName: "sample waits for a record" };
    const runErrors = [{ source: "thrown", error: { name: "Error", message: "Runtime preparation failed", causes: [] } }] as const;
    const port = fakePort({
      branch: { [win]: report([testCase(), timeout]), [mac]: report() },
      nightly: {
        [nightWin]: report([timeout]),
        [missing]: { [recordFile]: JSON.stringify(shardRecord("Windows", 2, 2, { runErrors })) },
        "full-portability-report-Windows-1-3": report([testCase("passed")]),
        [nightMac]: report(),
        "full-portability-report-macOS-2-1": { [recordFile]: JSON.stringify(shardRecord("macOS", 2, 2, { runErrors })) },
        "full-portability-report-macOS-2-2": report([], sample.replace("sample", "other")),
      },
    });
    const reason = `The nightly shard archive ${missing} is missing its report.`;
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { os: "Windows", fullName: testCase().fullName, verdict: "unattributed", reason, nightlyRunId: mainId },
      { os: "Windows", fullName: timeout.fullName, verdict: "unattributed", reason, nightlyRunId: mainId },
      { os: "macOS", verdict: "pre-existing", nightlyRunId: mainId },
    ]);
  });

  it("reads each shard's own latest attempt when only some shards were rerun", () => {
    const missing = "full-portability-report-Windows-1-2";
    const port = fakePort({
      branch: { [win]: report(), [mac]: report() },
      nightly: {
        "full-portability-report-Windows-1-1": report(),
        [missing]: { [recordFile]: JSON.stringify(shardRecord("Windows", 1, 2)) },
        "full-portability-report-Windows-2-3": report([], sample.replace("sample", "other")),
        [nightMac]: report(),
      },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { os: "Windows", verdict: "unattributed", reason: `The nightly shard archive ${missing} is missing its report.` },
      { os: "macOS", verdict: "pre-existing", nightlyRunId: mainId },
    ]);
  });

  it("leaves both candidate verdicts open with the changes since the nightly", () => {
    const changed = ["packages/arc-framework/src/record.ts", "package.json"];
    const port = fakePort({
      overrides: {
        nightlies: () => [{ id: mainId, head: older, conclusion: "failure" }],
        changedFiles: vi.fn(() => changed),
      },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", open: true, candidate: "branch's", changedFiles: changed },
      { verdict: "unattributed", open: true, candidate: "pre-existing", changedFiles: changed },
      { verdict: "unattributed", open: true, changedFiles: changed, failures: { branch: ["Error: unexpected record"], nightly: ["Error: invalid record"] } },
    ]);
    expect(port.changedFiles).toHaveBeenCalledWith(older, base);
  });

  it("leaves a candidate open when the commits differ and the file diff is empty", () => {
    const port = fakePort({
      branch: { [win]: report() },
      overrides: { nightlies: () => [{ id: mainId, head: older, conclusion: "success" }] },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { verdict: "unattributed", open: true, candidate: "branch's", changedFiles: [] },
    ]);
  });

  it("reads the timing artifact under its own filename on the failing platform", () => {
    const port = fakePort({
      branch: { [win]: report() },
      nightly: { [nightTiming]: report([]), [nightMac]: report([]), [nightWin]: report([testCase("passed")]) },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([{ verdict: "branch's" }]);
    expect(port.download).toHaveBeenNthCalledWith(2, mainId, [
      expect.objectContaining({ name: nightTiming, fileName: "full-portability-timing-report.json" }),
      expect.objectContaining({ name: nightWin, fileName: "full-portability-report.json" }),
    ], true);
  });

  it("passes over a Linux timing report, since it compares the Windows and macOS pair", () => {
    const nightLinuxTiming = "full-portability-report-Linux-timing-1";
    const port = fakePort({
      branch: { [win]: report() },
      nightly: { [nightLinuxTiming]: report(), [nightWin]: report([testCase("passed")]) },
    });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([{ verdict: "branch's", os: "Windows" }]);
    expect(port.download).toHaveBeenNthCalledWith(2, mainId, [expect.objectContaining({ name: nightWin })], true);
  });

  it("reports a file-level launch failure with its message and platform", () => {
    const port = fakePort({
      branch: { [win]: report([]), [mac]: fixture("file-failure") },
      overrides: { jobs: vi.fn(() => [{ name: "Portability targeted (macos-latest, 1)", conclusion: "failure", attempt: 1 }]) },
    });
    expect(portabilityVerdict(branchId, port)).toEqual({
      rows: [{
        verdict: "unattributed", os: "macOS", file: sample, fullName: null, branchRunId: branchId, nightlyRunId: mainId,
        reason: "File-level failure. Error: spawn EINVAL\nThe worker did not start.",
      }],
      counts: { "branch's": 0, "pre-existing": 0, unattributed: 1 },
    });
  });

  it("reports a failed job whose report records no failing case or file", () => {
    const port = fakePort({ branch: { [win]: report([testCase("passed")]) } });
    expect(portabilityVerdict(branchId, port)).toEqual({
      rows: [{
        verdict: "unattributed", os: "Windows", file: "(job)", fullName: "Portability targeted, shard 1, attempt 1",
        branchRunId: branchId, nightlyRunId: mainId,
        reason: "The job failed, but its report records no failing case or file. Read the job's log for the run-level error.",
      }],
      counts: { "branch's": 0, "pre-existing": 0, unattributed: 1 },
    });
  });
});

describe("jobs that stopped early", () => {
  const winJob = (attempt = 1, conclusion = "cancelled") =>
    ({ name: "Portability targeted (windows-latest, 1)", conclusion, attempt, id: 40 + attempt });
  const limit = "The job has exceeded the maximum execution time of 1h0m0s";
  const left = "packages/arc-framework/__tests__/integration/slow.test.ts";
  const row = { verdict: "unattributed", os: "Windows", file: "(job)", fullName: "Portability targeted, shard 1, attempt 1" };

  it("names the time limit and the files left, beside the failures the partial report holds", () => {
    const partial = report([testCase()], sample, [`D:\\a\\arc-framework\\arc-framework\\${left.replaceAll("/", "\\")}`]);
    const port = fakePort({ branch: { [win]: partial, [mac]: report([testCase("passed")]) },
      overrides: { jobs: () => [winJob()], annotations: vi.fn(() => ["Node.js 20 is deprecated", "The operation was canceled.", limit]) } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { os: "Windows", file: sample, fullName: testCase().fullName },
      { ...row, reason: `The job was stopped. GitHub says: ${limit}. Files without a result (1): ${left}. Dispatch those again, in a smaller run.` },
    ]);
    expect(port.annotations).toHaveBeenCalledExactlyOnceWith(41);
  });

  it("reports a stopped job that left no report, even when no job left one", () => {
    const port = fakePort({ branch: {}, overrides: { jobs: () => [winJob()] } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { ...row, reason: "The job was cancelled. It left no report, so none of its files has a result. Dispatch them again." },
    ]);
    expect(port.download).not.toHaveBeenCalled();
  });

  it("names the files a crashed job left instead of saying its report is empty", () => {
    const port = fakePort({ branch: { [win]: report([testCase("passed")], sample, [left]) }, overrides: { jobs: () => [winJob(1, "failure")] } });
    expect(portabilityVerdict(branchId, port).rows).toMatchObject([
      { ...row, reason: expect.stringMatching(/^The job failed before all its files ran\. Files without a result \(1\)/u) },
    ]);
    expect(port.annotations).not.toHaveBeenCalled();
  });

  it("drops a stopped attempt once a later one ran every file, but keeps an earlier crash in view", () => {
    const branch = { [win]: report([testCase("passed")], sample, [left]), "portability-files-report-Windows-1-2": report([testCase("passed")], sample, []) };
    const rows = (conclusion: string) => portabilityVerdict(branchId, fakePort({ branch,
      overrides: { jobs: () => [winJob(1, conclusion), winJob(2, "success")] } })).rows;
    expect(rows("cancelled")).toEqual([]);
    expect(rows("failure")).toMatchObject([{ ...row, reason: expect.stringContaining("records no failing case or file") }]);
  });

  it("reads a stopped shard's own attempt when only another shard was rerun", () => {
    const branch = { [win]: report([testCase("passed")], sample, [left]) };
    const jobs = (rerunAt: string) => () => [{ ...winJob(), started_at: "2026-12-24T18:00:00Z" }, { ...winJob(2), started_at: rerunAt }];
    const rows = (rerunAt: string) => portabilityVerdict(branchId, fakePort({ branch, overrides: { jobs: jobs(rerunAt) } })).rows;
    expect(rows("2026-12-24T18:00:00Z")).toMatchObject([{ ...row, reason: expect.stringContaining("Files without a result (1)") }]);
    expect(rows("2026-12-24T19:00:00Z")).toMatchObject([{ ...row, fullName: "Portability targeted, shard 1, attempt 2",
      reason: expect.stringContaining("It left no report") }]);
  });

  it("sends a whole-suite run to its own summary, and is not misled by a skipped whole-suite job", () => {
    const measured = (conclusion: string) => ({ name: "Measure full portability (windows-latest, 1/14)", conclusion, attempt: 1 });
    expect(runPortabilityVerdict([branchId], fakePort({ branch: {}, overrides: { jobs: () => [measured("failure")] } }))).toMatchObject({
      exitCode: 1, error: expect.stringMatching(/ran the whole suite.*Check full portability.*portability:check -- 101/u),
    });
    expect(runPortabilityVerdict([branchId], fakePort({ branch: {}, overrides: { jobs: () => [measured("skipped"), winJob()] } })).exitCode).toBe(0);
  });
});

describe("portability verdict command", () => {
  it.each([{ event: "push" }, { path: ".github/workflows/other.yml" }])("refuses an unrelated run", override => {
    const port = fakePort();
    const other = fakePort({ overrides: { run: () => ({ ...port.run(branchId), ...override }) } });
    expect(runPortabilityVerdict([branchId], other)).toMatchObject({ exitCode: 1, error: expect.stringContaining("Pass the run ID of a ci.yml dispatch") });
    expect(other.artifacts).not.toHaveBeenCalled();
  });

  it("refuses a missing failed-job report, then accepts a dispatch with the report", () => {
    const jobs: PortabilityPort["jobs"] = () => [{ name: "Portability targeted (macos-latest, 1)", conclusion: "failure", attempt: 1 }];
    const missing = fakePort({ overrides: { jobs } });
    expect(runPortabilityVerdict([branchId], missing)).toMatchObject({
      exitCode: 1, error: expect.stringMatching(/macos-latest.*Merge main and dispatch again/u),
    });
    expect(missing.download).not.toHaveBeenCalled();
    const repaired = fakePort({ branch: { [win]: report(), [mac]: fixture("file-failure") }, overrides: { jobs } });
    expect(runPortabilityVerdict([branchId], repaired).exitCode).toBe(0);
  });

  it("refuses runs without named-files evidence even when no targeted job failed", () => {
    const port = fakePort({ branch: {}, overrides: { jobs: () => [] } });
    expect(runPortabilityVerdict([branchId], port)).toMatchObject({
      exitCode: 1, error: expect.stringContaining("no named-files reports"),
    });
  });

  it("refuses a named-file archive missing its report", () => {
    const missing = fakePort({ branch: { [win]: { "unexpected.json": report() } } });
    expect(runPortabilityVerdict([branchId], missing)).toMatchObject({
      exitCode: 1, error: expect.stringMatching(/Missing file portability-files-report\.json.*Merge main and dispatch again/u),
    });
    const repaired = fakePort({ branch: { [win]: { "portability-files-report.json": report() } } });
    expect(runPortabilityVerdict([branchId], repaired).exitCode).toBe(0);
  });

  it("refuses a lost earlier attempt even when the latest job passed", () => {
    const port = fakePort({ branch: { "portability-files-report-Windows-1-2": report([testCase("passed")]) } });
    expect(runPortabilityVerdict([branchId], port)).toMatchObject({
      exitCode: 1, error: expect.stringContaining("attempt 1"),
    });
  });

  it("diagnoses an invalid downloaded report instead of returning zero failures", () => {
    const port = fakePort({ branch: { [win]: "{}" } });
    expect(runPortabilityVerdict([branchId], port)).toMatchObject({
      exitCode: 1, error: expect.stringContaining("Invalid Vitest JSON report"),
    });
  });

  it("emits one line per row and a count line or one equivalent JSON document", () => {
    const port = fakePort({ branch: { [win]: fixture("dispatch"), [mac]: fixture("file-failure") } });
    const result = portabilityVerdict(branchId, port);
    expect(runPortabilityVerdict([branchId, "--json"], port)).toEqual({ exitCode: 0, output: JSON.stringify(result) });
    const text = runPortabilityVerdict([branchId], port);
    expect(text.exitCode).toBe(0);
    if (text.exitCode !== 0) throw new Error(text.error);
    expect(text.output.split("\n")).toHaveLength(5);
    expect(text.output).toContain("dispatch failure text");
    expect(text.output).toContain("main failure text");
    expect(text.output).toContain("spawn EINVAL\\nThe worker");
    expect(text.output.split("\n").at(-1)).toBe("branch's 1\tpre-existing 1\tunattributed 2");
  });

  it("rejects malformed arguments without reading a run", () => {
    const port = fakePort();
    expect(runPortabilityVerdict(["--json"], port)).toMatchObject({ exitCode: 1, error: expect.stringContaining("Usage") });
    expect(port.run).not.toHaveBeenCalled();
  });
});
