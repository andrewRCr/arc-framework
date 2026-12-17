import { describe, expect, it } from "vitest";
import { shardRecord } from "../../helpers/portability-record-fixture.js";
import type { KnownFailureEntry } from "../../../src/lib/portability-known-failures.js";
import { PORTABILITY_RECORD_FILE, type PortabilityRecord } from "../../../src/lib/portability-record.js";
import type { Platform } from "../../../src/lib/portability-verdict/reports.js";
import { gatherPortability, type CheckPort } from "../../../src/lib/portability-check/gather.js";
import { runPortabilityCheck } from "../../../src/scripts/portability-check.js";

const id = "101";
const head = "a".repeat(40);
const checkoutHead = "b".repeat(40);
const nightly = ".github/workflows/full-portability.yml";
const ci = ".github/workflows/ci.yml";

type Job = ReturnType<CheckPort["jobs"]>[number];
type Run = ReturnType<CheckPort["run"]>;

function job(name: string, attempt = 1, started_at = "2026-12-15T09:17:00Z"): Job {
  return { name, attempt, started_at, status: "completed", conclusion: "success" };
}

function artifactName(platform: Platform, shard = 1, attempt = 1): string {
  return `full-portability-report-${platform}-${shard}-${attempt}`;
}

function record(platform: Platform, index = 1, count = 1, runErrors: PortabilityRecord["runErrors"] = []): string {
  return JSON.stringify(shardRecord(platform, index, count, { runErrors }));
}

function archives(files: Record<string, string | undefined>): Pick<CheckPort, "artifacts" | "download"> {
  return {
    artifacts: () => Object.keys(files).map(name => ({ name, expired: false })),
    download: (_id, requested, allowMissingFile) => new Map(requested.flatMap(({ name, fileName }) => {
      const contents = fileName === PORTABILITY_RECORD_FILE ? files[name] : undefined;
      if (contents === undefined && !allowMissingFile) throw new Error(`Missing file ${fileName} in ${name}`);
      return contents === undefined ? [] : [[name, contents] as const];
    })),
  };
}

const win = artifactName("Windows");
const mac = artifactName("macOS");
const completeArchives = { [win]: record("Windows"), [mac]: record("macOS") };

function fakePort(run: Partial<Run> = {}, overrides: Partial<CheckPort> = {}): CheckPort {
  return {
    run: () => ({
      head_sha: head, head_branch: "main", path: nightly, event: "schedule",
      status: "in_progress", conclusion: null, run_attempt: 1, ...run,
    }),
    jobs: () => [job("Full portability (windows-latest, 1/1)"), job("Full portability (macos-latest, 1/1)")],
    ...archives(completeArchives),
    knownFailuresAt: () => '{"entries":[]}',
    checkoutHead: () => head,
    ...overrides,
  };
}

const winRetry = artifactName("Windows", 1, 2);

function retryPort(attempt: number, files: Record<string, string | undefined> = { ...completeArchives, [winRetry]: record("Windows") }): CheckPort {
  const firstWin = job("Full portability (windows-latest, 1/1)");
  const firstMac = job("Full portability (macos-latest, 1/1)");
  const retryWin = job(firstWin.name, 2, "2026-12-15T11:17:00Z");
  const allJobs = [
    { ...firstWin, conclusion: "failure" }, firstMac,
    retryWin, { ...firstMac, attempt: 2 },
    { ...retryWin, attempt: 3 }, { ...firstMac, attempt: 3 },
    { ...job("Check portability", 3), status: "in_progress", conclusion: null },
  ];
  return fakePort({ run_attempt: attempt }, {
    ...archives(files),
    jobs: (_id, attempts) => allJobs.filter(job => job.attempt <= attempts),
  });
}

describe("portability check", () => {
  it.each([
    [".github/workflows/other.yml", "Build"],
    [ci, "Portability targeted (windows-latest, 1)"],
    [ci, "Measure full portability timing (windows-latest)"],
  ])("refuses %s with only the job %s", (path, name) => {
    const port = fakePort({ path, event: "workflow_dispatch" }, { jobs: () => [job(name)] });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 2, output: expect.stringContaining(`Run ${id} is not a whole-suite portability run`),
    });
  });

  it.each([
    [nightly, "Full portability", "schedule"],
    [nightly, "Full portability", "workflow_dispatch"],
    [ci, "Measure full portability", "workflow_dispatch"],
  ])("accepts %s with %s shard jobs on %s", (path, prefix, event) => {
    const port = fakePort({ path, event }, {
      jobs: () => [job(`${prefix} (windows-latest, 1/1)`), job(`${prefix} (macos-latest, 1/1)`)],
    });
    expect(runPortabilityCheck([id], port)).toMatchObject({ exitCode: 0, output: expect.stringContaining(`Run ${id} at ${head}`) });
  });

  it("gathers the list from the run's head even when the checkout has another list", () => {
    const entry: KnownFailureEntry = {
      platform: "windows", file: "__tests__/unit/example.test.ts", kind: "test",
      name: "opens a record", cause: "per-file", text: "Permission denied",
    };
    const port = fakePort({}, {
      checkoutHead: () => checkoutHead,
      knownFailuresAt: sha => JSON.stringify({ entries: sha === head ? [entry] : [] }),
    });
    expect(gatherPortability(id, port).knownFailures).toEqual([entry]);
  });

  it.each([
    [undefined, "absent"],
    ['{"entries":{}}', "is not an object holding only an entries array"],
  ])("gives no verdict when the head's list is %s", (content, reason) => {
    const port = fakePort({}, { knownFailuresAt: () => content });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 2, output: expect.stringContaining(reason),
    });
  });

  it.each(["queued", "in_progress"])("waits for a %s shard even after an earlier completion", status => {
    const first = job("Full portability (windows-latest, 1/1)");
    const pending = { ...first, status, conclusion: null, attempt: 2,
      started_at: status === "queued" ? null : "2026-12-15T11:17:00Z" };
    const port = fakePort({ run_attempt: 2 }, { jobs: () => [first, pending] });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 2, output: expect.stringMatching(/incomplete shard.*windows-latest.*retry/iu),
    });
  });

  it("discards the first read when a rerun starts during the list read", () => {
    let attempt = 1;
    const first = fakePort().run(id);
    const port = fakePort({}, {
      run: () => ({ ...first, run_attempt: attempt }),
      knownFailuresAt: () => {
        if (attempt === 2) return '{"entries":[]}';
        attempt = 2;
        throw new Error("Could not read the commit");
      },
    });
    expect(gatherPortability(id, port)).toMatchObject({ latestAttempt: 2, knownFailures: [] });
  });

  it("gives no verdict when attempts keep changing", () => {
    let attempt = 1;
    const first = fakePort().run(id);
    const port = fakePort({}, {
      run: () => ({ ...first, run_attempt: attempt }),
      knownFailuresAt: () => {
        attempt++;
        return '{"entries":[]}';
      },
    });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 2, output: expect.stringMatching(/attempt.*kept changing.*retry/iu),
    });
  });

  it("uses the verdict rule for the headline and exit code even with complete shard coverage", () => {
    const file = "__tests__/unit/example.test.ts";
    const entry: KnownFailureEntry = { platform: "windows", file, kind: "test", name: "reads a record", cause: "per-file",
      text: "Permission denied" };
    const failing = shardRecord("Windows", 1, 1, { tasks: [
      { id: "file", parentId: null, file, kind: "file", name: "", state: "failed", errors: [] },
      { id: "test", parentId: "file", file, kind: "test", name: entry.name, state: "failed",
        errors: [{ name: "Error", message: "Permission denied", causes: [] }] },
    ] });
    const evidence = archives({ ...completeArchives, [win]: JSON.stringify(failing) });
    const listed = fakePort({}, { ...evidence, knownFailuresAt: () => JSON.stringify({ entries: [entry] }) });
    expect(runPortabilityCheck([id], listed)).toMatchObject({
      exitCode: 0, output: expect.stringContaining(`Run ${id} at ${head} — green`),
    });
    expect(runPortabilityCheck([id], fakePort({}, evidence))).toMatchObject({
      exitCode: 1, output: expect.stringContaining(`Run ${id} at ${head} — red`),
    });
  });

  it("prints each platform's coverage and leaves out timing archives", () => {
    const port = fakePort({}, archives({
      ...completeArchives,
      "full-portability-report-Windows-timing-1": undefined,
      "full-portability-report-macOS-timing-1": undefined,
    }));
    const result = runPortabilityCheck([id], port);
    expect(result.exitCode).toBe(0);
    expect(result.output).toContain("Attempts read: 1");
    expect(result.output).toContain("Windows: 1/1 shards");
    expect(result.output).toContain("macOS: 1/1 shards");
    expect(result.output).not.toContain("timing");
  });

  it("names the platform with no record", () => {
    const port = fakePort({}, archives({ [win]: record("Windows") }));
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 1, output: expect.stringContaining("macOS: no shard records"),
    });
  });

  it("names a gap in the shards even if no job for that shard was returned", () => {
    const port = fakePort({}, {
      ...archives({ ...completeArchives, [win]: record("Windows", 1, 2) }),
      jobs: () => [job("Full portability (windows-latest, 1/2)"), job("Full portability (macos-latest, 1/1)")],
    });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 1, output: expect.stringContaining("Windows shard 2: missing"),
    });
  });

  it("names the platform and counts when shard totals disagree", () => {
    const port = fakePort({}, {
      ...archives({ ...completeArchives, [win]: record("Windows", 1, 2), [artifactName("Windows", 2)]: record("Windows", 2, 3) }),
      jobs: () => [
        job("Full portability (windows-latest, 1/2)"), job("Full portability (windows-latest, 2/2)"),
        job("Full portability (macos-latest, 1/1)"),
      ],
    });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 1, output: expect.stringContaining("Windows: shard counts disagree (2, 3)"),
    });
  });

  it.each([
    ["a missing record file", undefined, "is missing"],
    ["invalid JSON", "{", "invalid JSON"],
    ["an unsupported record", "{}", "invalid record"],
    ["the wrong platform", record("macOS"), "record platform or shard does not match"],
    ["the wrong shard", record("Windows", 2, 2), "record platform or shard does not match"],
  ])("names the archive with %s", (_case, contents, reason) => {
    const result = runPortabilityCheck([id], fakePort({}, archives({ ...completeArchives, [win]: contents })));
    expect(result.exitCode).toBe(1);
    expect(result.output).toContain(`${win}: ${reason}`);
  });

  it("takes a rerun shard from the new attempt and a carried shard from its original attempt", () => {
    const input = gatherPortability(id, retryPort(2));
    expect(input.problems).toEqual([]);
    expect(input.lastAttempts).toEqual({ Windows: new Map([[1, 2]]), macOS: new Map([[1, 1]]) });
    expect(input.records.Windows.get(1)?.get(2)?.platform).toBe("win32");
    expect(input.records.macOS.get(1)?.get(1)?.platform).toBe("darwin");
  });

  it.each([
    [{}, "Windows shard 1, attempt 2: no shard archive"],
    [{ [winRetry]: undefined }, `${winRetry}: is missing ${PORTABILITY_RECORD_FILE}`],
  ])("refuses to substitute an older record when the rerun shard's last attempt has no record (%s)", (files, reason) => {
    const result = runPortabilityCheck([id], retryPort(2, { ...completeArchives, ...files }));
    expect(result.exitCode).toBe(1);
    expect(result.output).toContain(reason);
  });

  it("reuses the same records when only the check job is retried", () => {
    const previous = gatherPortability(id, retryPort(2));
    const retried = gatherPortability(id, retryPort(3));
    expect(retried).toMatchObject({
      latestAttempt: 3, problems: [], records: previous.records, lastAttempts: previous.lastAttempts,
    });
    expect(runPortabilityCheck([id], retryPort(3)).output).toContain("Attempts read: 1, 2, 3");
  });

  it("gathers a superseded attempt's record alongside the selected record", () => {
    const runErrors: PortabilityRecord["runErrors"] = [
      { source: "thrown", error: { name: "Error", message: "Worker stopped early", causes: [] } },
    ];
    const port = retryPort(2, {
      ...completeArchives, [win]: record("Windows", 1, 1, runErrors), [winRetry]: record("Windows"),
    });
    const input = gatherPortability(id, port);
    expect(input.records.Windows.get(1)?.get(1)?.runErrors).toEqual(runErrors);
    expect(input.records.Windows.get(1)?.get(2)?.runErrors).toEqual([]);
    expect(input.lastAttempts.Windows.get(1)).toBe(2);
    expect(input.problems).toEqual([]);
  });

  it("names an earlier archive whose record file is missing", () => {
    const port = retryPort(2, { ...completeArchives, [win]: undefined, [winRetry]: record("Windows") });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 1, output: expect.stringContaining(`${win}: is missing ${PORTABILITY_RECORD_FILE}`),
    });
  });

  it("allows a superseded attempt without an archive", () => {
    const port = retryPort(2, { [mac]: record("macOS"), [winRetry]: record("Windows") });
    expect(runPortabilityCheck([id], port)).toEqual({
      exitCode: 0, output: expect.stringContaining("Windows: 1/1 shards"),
    });
  });

  it("names both commits in the replay line", () => {
    const result = runPortabilityCheck([id], fakePort({}, { checkoutHead: () => checkoutHead }));
    expect(result.exitCode).toBe(0);
    expect(result.output.split("\n")).toContain(`Replay of run head ${head} from checkout HEAD ${checkoutHead}`);
  });

  it("puts the verdict summary in the log output", () => {
    const { output } = runPortabilityCheck([id], fakePort({}, { checkoutHead: () => checkoutHead }));
    expect(output.split("\n").slice(0, 5)).toEqual([
      `# Run ${id} at ${head} — green`, "",
      `Replay of run head ${head} from checkout HEAD ${checkoutHead}`, "", "## Totals",
    ]);
    expect(output).toContain("- Recorded errors: 0 (0 covered by an entry, 0 in time-limit cases, 0 red)");
  });

  function summaryFile() {
    const path = "/tmp/step-summary.md";
    const previous = "Previous step output\n\n";
    const files = new Map([[path, previous]]);
    return {
      previous,
      read: () => files.get(path) ?? "",
      port: {
        env: { GITHUB_STEP_SUMMARY: path },
        append: (file: string, content: string) => files.set(file, (files.get(file) ?? "") + content),
      },
    };
  }

  function portWithDiagnostic(message: string): CheckPort {
    return fakePort({}, archives({
      ...completeArchives,
      [win]: record("Windows", 1, 1, [{ source: "unhandled", error: { name: "Error", message, causes: [] } }]),
    }));
  }

  it.each([0, 1])("appends the same summary that goes to the log for exit %s", exitCode => {
    const file = summaryFile();
    const port = exitCode === 0 ? fakePort() : portWithDiagnostic("Worker connection closed");
    const result = runPortabilityCheck([id], port, file.port);
    expect(result.exitCode).toBe(exitCode);
    expect(file.read()).toBe(`${file.previous}${result.output}\n`);
  });

  it("cuts a UTF-8 job summary at a line boundary and keeps the full log output", () => {
    const file = summaryFile();
    const first = `Worker output ${"é".repeat(500_000)}`;
    const second = `More worker output ${"中".repeat(32_000)}`;
    const port = portWithDiagnostic(`Worker reported a diagnostic\n${first}\n${second}\nWorker stopped`);
    const result = runPortabilityCheck([id], port, file.port);
    const written = file.read().slice(file.previous.length);

    expect(result.exitCode).toBe(1);
    expect(Buffer.byteLength(written, "utf8")).toBeGreaterThan(1_000_000);
    expect(Buffer.byteLength(written, "utf8")).toBeLessThanOrEqual(1_048_576);
    const note = "Summary cut to fit the 1 MiB job summary limit. The full text is in the job log.\n";
    expect(written.endsWith(note)).toBe(true);
    const prefix = written.slice(0, -note.length);
    expect(prefix.endsWith(`  ${first}\n`)).toBe(true);
    expect(result.output.startsWith(prefix)).toBe(true);
    expect(result.output.indexOf("Worker stopped")).toBeGreaterThan(prefix.length);
    expect(result.output.length).toBeLessThan(1_048_576);
    expect(Buffer.byteLength(result.output, "utf8")).toBeGreaterThan(1_048_576);
  });

  it("keeps every line of a job summary exactly 1 MiB including its final newline", () => {
    const file = summaryFile();
    const diagnostic = "Worker reported a diagnostic";
    const baseline = runPortabilityCheck([id], portWithDiagnostic(diagnostic));
    const padding = 1_048_576 - Buffer.byteLength(baseline.output + "\n", "utf8");
    const result = runPortabilityCheck([id], portWithDiagnostic(diagnostic + "a".repeat(padding)), file.port);
    const written = file.read().slice(file.previous.length);

    expect(Buffer.byteLength(written, "utf8")).toBe(1_048_576);
    expect(written === result.output + "\n").toBe(true);
  });

  it("keeps the verdict and log output when the job summary cannot be written", () => {
    const file = summaryFile();
    const port = { ...file.port, append: () => { throw new Error("Permission denied"); } };
    const result = runPortabilityCheck([id], fakePort(), port);
    expect(result).toMatchObject({
      exitCode: 0, output: expect.stringContaining(`Run ${id} at ${head} — green`),
      summaryWarning: expect.stringContaining("Could not append the job summary: Permission denied"),
    });
  });
});
