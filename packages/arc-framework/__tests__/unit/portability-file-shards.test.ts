/** shard plans for a named-file portability run, from nightly times and recorded durations */
import { describe, expect, it, vi } from "vitest";
import { describePlan, excludedShards, namedDurations, namedFiles, planPlatformShards, PORTABILITY_SHARDS, readNightlyTimes,
  SHARD_BUDGET_MS } from "../helpers/portability-file-shards.js";
import { readResultsDurations } from "../helpers/heavy-first-sequencer.js";

const root = "packages/arc-framework/";
const store = "__tests__/integration/store-ref-a.test.ts";
const timing = "__tests__/integration/store-ref-timing.test.ts";
const burst = "__tests__/integration/store-ref-bursts.test.ts";
const minute = 60_000;
const none = new Map<string, number>();

/** files with one nightly time each, as dispatched and planned */
function timed(times: Readonly<Record<string, number>>, recorded = new Map<string, unknown>()) {
  return namedFiles(Object.keys(times).map((file) => root + file), recorded, new Map(Object.entries(times)));
}

function heavy(count: number, each: number) {
  return timed(Object.fromEntries(Array.from({ length: count }, (_, index) => [`__tests__/integration/h${String(index)}.test.ts`, each])));
}

describe("a named file's time", () => {
  it("comes from the nightly, then from the recording, and is unknown when neither ran the file's tests", () => {
    const recorded = new Map<string, unknown>([[`integration:${store}`, 1000], ["unit:__tests__/unit/b.test.ts", 2000], ["e2e:__tests__/e2e/c.e2e.test.ts", "x"]]);
    expect(namedFiles([store, "__tests__/unit/b.test.ts", "__tests__/e2e/c.e2e.test.ts"].map((file) => root + file), recorded,
      new Map([[store, 9000], ["__tests__/unit/b.test.ts", 0]]))).toEqual([
      { file: store, project: "integration", ms: 9000 },
      { file: "__tests__/unit/b.test.ts", project: "unit", ms: 2000 },
      { file: "__tests__/e2e/c.e2e.test.ts", project: "e2e", ms: undefined },
    ]);
  });

  it("reaches the shards under every project that could run the file", () => {
    const durations = readResultsDurations(namedDurations(timed({ [timing]: 5000 })));
    expect(durations.get(`integration-timing:${timing}`)).toBe(5000);
    expect(namedDurations(namedFiles([root + store], new Map(), none))).toBe('{"results":[]}');
  });
});

describe("main's nightly times", () => {
  const report = (name: string, ms: number) => JSON.stringify({ testResults: [{ name, startTime: 100, endTime: 100 + ms }] });
  const port = (reports: Readonly<Record<string, string>>, expired = false) => ({
    nightlies: () => [{ id: "9", head: "a", conclusion: "cancelled" }, { id: "8", head: "b", conclusion: "failure" }, { id: "7", head: "c", conclusion: "success" }],
    artifacts: vi.fn(() => Object.keys(reports).map((name) => ({ name, expired }))),
    download: vi.fn(() => new Map(Object.entries(reports))),
  });

  it("come from the newest run that was not cancelled, per platform, taking a file's longest time", () => {
    const source = port({
      "full-portability-report-Windows-1-1": report(`D:\\a\\arc\\packages\\arc-framework\\${store.replaceAll("/", "\\")}`, 700),
      "full-portability-report-Windows-1-2": report(`D:/a/arc/${root}${store}`, 900),
      "full-portability-report-macOS-timing-1": report(`/Users/runner/${root}${timing}`, 300),
      "full-portability-report-Linux-timing-1": "not read",
    });
    const { id, times } = readNightlyTimes(source);
    expect(id).toBe("8");
    expect(source.artifacts).toHaveBeenCalledExactlyOnceWith("8");
    expect([...times.Windows]).toEqual([[store, 900]]);
    expect([...times.macOS]).toEqual([[timing, 300]]);
  });

  it("are refused by name when no run or no report is left to read", () => {
    expect(() => readNightlyTimes({ ...port({}), nightlies: () => [] })).toThrow("main has no completed nightly run.");
    expect(() => readNightlyTimes(port({ "full-portability-report-Windows-1-1": "{}" }, true))).toThrow("Nightly 8 has no report left to read.");
  });
});

describe("named-file portability shards", () => {
  it("gives a light selection one shard per platform and excludes the rest", () => {
    const plan = planPlatformShards(namedFiles([root + store, `${root}__tests__/unit/a.test.ts`], new Map(), none), "Windows");
    expect(plan.shards).toBe(1);
    expect(excludedShards([plan, { ...plan, platform: "macOS" }])).toEqual([
      ...[2, 3, 4, 5, 6, 7].map((shard) => ({ os: "windows-latest", shard })),
      ...[2, 3, 4, 5, 6, 7].map((shard) => ({ os: "macos-latest", shard })),
    ]);
  });

  it("adds shards as file time grows, never past the job's count or the number of files", () => {
    expect(planPlatformShards(heavy(3, SHARD_BUDGET_MS * 0.9), "macOS").shards).toBe(3);
    expect(planPlatformShards(heavy(2, SHARD_BUDGET_MS * 5), "macOS").shards).toBe(2);
    const plan = planPlatformShards(heavy(40, SHARD_BUDGET_MS), "Windows");
    expect(plan).toMatchObject({ shards: PORTABILITY_SHARDS, estimateMs: 40 * SHARD_BUDGET_MS });
    expect(excludedShards([plan])).toEqual([]);
  });

  it("times a shard by its runner's workers, its longest file and its serial files one after another", () => {
    const six = Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`__tests__/unit/f${String(index)}.test.ts`, 3 * minute]));
    expect(planPlatformShards(timed(six), "Windows")).toMatchObject({ shards: 1, slowestMs: 6 * minute });
    expect(planPlatformShards(timed(six), "macOS")).toMatchObject({ shards: 1, slowestMs: 9 * minute });
    expect(planPlatformShards(timed({ ...six, [store]: 10 * minute }), "Windows").slowestMs).toBe(10 * minute);
    expect(planPlatformShards(timed({ ...six, [timing]: 4 * minute }), "Windows")).toMatchObject({ shards: 1, slowestMs: 10 * minute });
    const three = Object.fromEntries(Object.entries(six).slice(0, 3));
    expect(planPlatformShards(timed(three), "macOS").slowestMs).toBe(6 * minute);
  });

  it.each([["with", new Map<string, unknown>([[`integration-bursts:${burst}`, 1]])], ["without", new Map<string, unknown>()]])(
    "gives a burst file a shard of its own, %s a recording", (_state, recorded) => {
    const files = timed({ [burst]: 15 * minute, ...Object.fromEntries(Array.from({ length: 3 }, (_, index) => [`__tests__/unit/f${String(index)}.test.ts`, 9 * minute])) }, recorded);
    expect(planPlatformShards(files, "Windows")).toMatchObject({ shards: 2, slowestMs: 15 * minute });
  });

  it("warns only when a shard's own time would reach the limit, however much file time the run holds", () => {
    const log = (times: ReturnType<typeof timed>) => describePlan(planPlatformShards(times, "Windows"), times);
    expect(log(heavy(40, 10 * minute))).toEqual([expect.stringMatching(/^Windows: 40 files, 0 without a recorded time, about 400\.0 min of file time, 7 shards/u)]);
    expect(log(timed({ [timing]: 39 * minute }))).toHaveLength(1);
    expect(log(timed({ [timing]: 56 * minute }))).toEqual([expect.any(String), expect.stringMatching(/^::warning::Windows's slowest shard should take about 56\.0 min/u)]);
  });
});
