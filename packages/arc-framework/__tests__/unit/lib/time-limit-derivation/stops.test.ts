import { describe, expect, it } from "vitest";
import type { DerivationPlatform } from "../../../../src/lib/time-limit-derivation/artifacts.js";
import type { DeclarationKind, DecidingSample, LimitDeclaration } from "../../../../src/lib/time-limit-derivation/classes.js";
import type { Listed } from "../../../../src/lib/time-limit-derivation/plan.js";
import type { CaseSamples } from "../../../../src/lib/time-limit-derivation/samples.js";
import { readStops, type StopReading, type StopReadingInput } from "../../../../src/lib/time-limit-derivation/stops.js";
import type { CaseTimeLimits, TimeLimitStop, UnclassifiedRow } from "../../../../src/lib/time-limit-derivation/timeouts.js";

const file = "__tests__/integration/sample.test.ts";
const archives: Record<DerivationPlatform, string> = {
  Windows: "full-portability-report-Windows-14-1",
  macOS: "full-portability-report-macOS-2-1",
  Linux: "full-portability-report-Linux-3-1",
};
// a helper's stop as the reader names it: its TestTimeLimitError's own first line
const helperLine = "runCli timed out after 5000ms";
const hookLine = "Hook timed out in 10000ms.";

// a stop as the reader records it, from one run's archive on its platform
function stop(platform: DerivationPlatform, changes: Partial<TimeLimitStop> & Pick<TimeLimitStop, "timer" | "firstLine">,
  runId = "104"): TimeLimitStop {
  return { runId, artifactName: archives[platform], kind: "test", listed: false, ...changes } as TimeLimitStop;
}

function caseStop(platform: DerivationPlatform, limitMs: number, changes: Partial<TimeLimitStop> = {}, runId = "104"): TimeLimitStop {
  return stop(platform, { timer: "case", firstLine: `Test timed out in ${limitMs}ms.`, ...changes }, runId);
}

// the reader's shape: one group per platform, file and full name
function group(platform: DerivationPlatform, fullName: string, stops: readonly TimeLimitStop[],
  unclassified: readonly UnclassifiedRow[] = []): CaseTimeLimits {
  return { platform, file, fullName, stops: [...stops], unclassified: [...unclassified] };
}

function passes(platform: DerivationPlatform, fullName: string, durations: readonly number[], limitMs?: number): CaseSamples {
  return {
    platform, file, fullName, failures: [],
    samples: durations.map((durationMs, index) => ({
      runId: String(103 - index), platform, artifactName: archives[platform], durationMs,
      ...(limitMs === undefined ? {} : { limitMs }),
    })),
  };
}

function declaration(id: string, kind: DeclarationKind, className: string, ...fullNames: readonly string[]): LimitDeclaration {
  return { id, kind, className, cases: fullNames.map(fullName => ({ file, fullName })) };
}

// the raise plan's too-slow items, decided by a Linux pass past the highest class the ceiling allows
const highest = { name: "interim60s", linuxMs: 60_000, added: false };
function decidedBy(fullName: string): DecidingSample {
  return { platform: "linux", file, fullName, limitMs: 60_000,
    sample: { runId: "103", platform: "Linux", artifactName: archives.Linux, durationMs: 70_000 } };
}

function tooSlow(id: string, fullName: string): Listed {
  return { kind: "too-slow", id, className: "interim60s", highest, case: { file, fullName }, margin: 1.2,
    platforms: [{ platform: "linux", limitMs: 60_000, samples: [decidedBy(fullName).sample] }], raised: false };
}

function defaultCase(id: string, fullName: string, outcome: "fits" | "too-slow"): Listed {
  return { kind: "default-case", id, case: { file, fullName }, className: "interim5s", outcome, needs: highest,
    decidedBy: decidedBy(fullName) };
}

function read(timeLimits: readonly CaseTimeLimits[], cases: readonly CaseSamples[] = [],
  changes: Partial<StopReadingInput> = {}): StopReading {
  return readStops({ timeLimits, runErrorLimits: [], cases, margin: 1.25, declarations: [], plan: { listed: [] }, ...changes });
}

describe("helper and hook stops", () => {
  it("lists a helper stop on Windows or macOS for a session to identify its limit, a listed one marked listed", () => {
    const own = stop("Windows", { timer: "helper", firstLine: "Command failed: git fetch origin" });
    const suite = stop("macOS", { timer: "helper", firstLine: helperLine, kind: "suite", blocked: ["setup waits"], listed: true,
      outerLine: 'promise rejected "TestTimeLimitError: runCli timed out after 5000ms" instead of resolving' });

    const reading = read([group("Windows", "fetches", [own]), group("macOS", "setup", [suite])]);

    expect(reading.listed).toEqual([
      { kind: "helper-limit", platform: "Windows", file, fullName: "fetches", stop: own },
      { kind: "helper-limit", platform: "macOS", file, fullName: "setup", stop: suite },
    ]);
    expect(reading.flagged).toEqual([]);
  });

  it("lists a hook stop on a test, suite or file for an evidenced move, with the cases a suite's or file's blocked", () => {
    const each = stop("Windows", { timer: "hook", firstLine: hookLine, followedCut: "first cut" });
    const suite = stop("Windows", { timer: "hook", firstLine: hookLine, kind: "suite", blocked: ["setup waits"], listed: true });
    const whole = stop("macOS", { timer: "hook", firstLine: 'The setup phase of "aroundAll" hook timed out after 10000ms.',
      kind: "file", blocked: ["never starts"] });

    const reading = read([group("Windows", "setup", [suite]), group("Windows", "stops in its beforeEach", [each]),
      group("macOS", "", [whole])]);

    expect(reading.listed).toEqual([
      { kind: "hook-limit", platform: "Windows", file, fullName: "setup", stop: suite },
      { kind: "hook-limit", platform: "Windows", file, fullName: "stops in its beforeEach", stop: each },
      { kind: "hook-limit", platform: "macOS", file, fullName: "", stop: whole },
    ]);
    expect(reading.flagged).toEqual([]);
  });
});

describe("case stops", () => {
  it("flags a case whose slowest pass on its platform, times the margin, fits the limit its stop's message names", () => {
    // each pass recorded the limit its class gives now, which a raise or a lowering since the stop has moved
    const atFive = caseStop("Windows", 5000);
    const overFive = caseStop("Windows", 5000);
    const atTen = caseStop("macOS", 10_000);
    const timeLimits = [group("Windows", "fits at its limit", [atFive]), group("Windows", "needs more than its limit", [overFive]),
      group("macOS", "fits the limit its message names", [atTen])];
    const cases = [passes("Windows", "fits at its limit", [3000, 4000], 10_000),
      passes("Windows", "needs more than its limit", [4001], 10_000),
      passes("macOS", "fits the limit its message names", [6000], 5000)];
    const declarations = [declaration("named", "case", "interim5s", "fits the limit its message names")];

    expect(read(timeLimits, cases, { declarations }).flagged).toEqual([
      { kind: "intermittent", platform: "Windows", file, fullName: "fits at its limit", stop: atFive, limitMs: 5000,
        slowest: { runId: "102", platform: "Windows", artifactName: archives.Windows, durationMs: 4000, limitMs: 10_000 } },
      { kind: "intermittent", platform: "macOS", file, fullName: "fits the limit its message names", stop: atTen, limitMs: 10_000,
        slowest: { runId: "103", platform: "macOS", artifactName: archives.macOS, durationMs: 6000, limitMs: 5000 } },
    ]);
  });

  it("flags a case stop with no pass on its own platform among the runs read as a suspected hang", () => {
    const windowsOnly = caseStop("Windows", 30_000);
    const nowhere = caseStop("macOS", 5000);
    const timeLimits = [group("Windows", "passes elsewhere", [windowsOnly]), group("macOS", "never passes", [nowhere])];
    const cases = [passes("Linux", "passes elsewhere", [100]), passes("macOS", "passes elsewhere", [120])];

    expect(read(timeLimits, cases).flagged).toEqual([
      { kind: "no-pass", platform: "Windows", file, fullName: "passes elsewhere", stop: windowsOnly, limitMs: 30_000 },
      { kind: "no-pass", platform: "macOS", file, fullName: "never passes", stop: nowhere, limitMs: 5000 },
    ]);
  });

  it("lists a case stop whose message names no whole limit above zero for a session, never comparing its passes", () => {
    // the reader classifies a case stop only by a message naming its limit, so these are built by hand
    const none = caseStop("Windows", 0);
    const unsafe = stop("Windows", { timer: "case", firstLine: "Test timed out in 99999999999999999999ms." });
    const timeLimits = [group("Windows", "names no limit", [none]), group("Windows", "names no safe limit", [unsafe])];
    const cases = [passes("Windows", "names no limit", [100]), passes("Windows", "names no safe limit", [100])];

    const reading = read(timeLimits, cases);

    expect(reading.listed).toEqual([
      { kind: "no-limit", platform: "Windows", file, fullName: "names no limit", stop: none },
      { kind: "no-limit", platform: "Windows", file, fullName: "names no safe limit", stop: unsafe },
    ]);
    expect(reading.flagged).toEqual([]);
  });

  it("lists each case stop of a declaration too slow for the ceiling for the known-failures list, never flagging it", () => {
    const helper = stop("macOS", { timer: "helper", firstLine: helperLine });
    const slow = caseStop("Windows", 60_000);
    const defaultSlow = caseStop("Windows", 5000);
    const defaultFits = caseStop("Windows", 5000);
    const timeLimits = [group("macOS", "slow case", [helper]), group("Windows", "default slow case", [defaultSlow]),
      group("Windows", "default fits case", [defaultFits]), group("Windows", "slow case", [slow])];
    // its passes would fit the limit its stop names, and the default's cases have none on Windows
    const cases = [passes("Windows", "slow case", [40_000])];
    const declarations = [declaration("slow", "case", "interim60s", "slow case"),
      declaration("default", "default", "interim5s", "default slow case", "default fits case")];
    const plan = { listed: [tooSlow("slow", "slow case"), defaultCase("default", "default slow case", "too-slow"),
      defaultCase("default", "default fits case", "fits")] };

    const reading = read(timeLimits, cases, { declarations, plan });

    expect(reading.listed).toEqual([
      { kind: "helper-limit", platform: "macOS", file, fullName: "slow case", stop: helper },
      { kind: "too-slow", platform: "Windows", file, fullName: "default slow case", stop: defaultSlow, id: "default", limitMs: 5000 },
      { kind: "too-slow", platform: "Windows", file, fullName: "slow case", stop: slow, id: "slow", limitMs: 60_000 },
    ]);
    expect(reading.flagged).toEqual([
      { kind: "no-pass", platform: "Windows", file, fullName: "default fits case", stop: defaultFits, limitMs: 5000 },
    ]);
  });

  it("neither flags nor lists a case stop the known-failures list already holds", () => {
    const listed = { listed: true };
    const timeLimits = [
      group("Windows", "fits its limit", [caseStop("Windows", 5000, listed)]),
      group("Windows", "never passes", [caseStop("Windows", 5000, listed)]),
      group("macOS", "slow case", [caseStop("macOS", 60_000, listed)]),
      group("macOS", "names no limit", [caseStop("macOS", 0, listed)]),
    ];
    const cases = [passes("Windows", "fits its limit", [100]), passes("macOS", "names no limit", [100])];
    const options = { declarations: [declaration("slow", "case", "interim60s", "slow case")],
      plan: { listed: [tooSlow("slow", "slow case")] } };

    expect(read(timeLimits, cases, options)).toEqual(expect.objectContaining({ flagged: [], listed: [] }));
  });

  it("flags a case cut right after another cut case in its file as any other, naming the earlier case", () => {
    const first = caseStop("Windows", 5000);
    const after = caseStop("Windows", 5000, { followedCut: "first cut" });
    const timeLimits = [group("Windows", "cut right after a cut", [after]), group("Windows", "first cut", [first])];
    const cases = [passes("Windows", "cut right after a cut", [1000])];

    expect(read(timeLimits, cases).flagged).toEqual([
      { kind: "intermittent", platform: "Windows", file, fullName: "cut right after a cut", limitMs: 5000,
        stop: { ...first, followedCut: "first cut" }, slowest: expect.objectContaining({ durationMs: 1000 }) },
      { kind: "no-pass", platform: "Windows", file, fullName: "first cut", stop: first, limitMs: 5000 },
    ]);
  });
});

describe("cases held off the come-down list", () => {
  it("leaves every other stop result intact and omits the Linux run limit", () => {
    const timeLimits = [group("Windows", "cut", [caseStop("Windows", 5000)]),
      group("macOS", "fails in a hook", [stop("macOS", { timer: "hook", firstLine: hookLine })])];
    const baseline = read(timeLimits);
    const { listedRunErrors, ...remaining } = read(timeLimits, [], { runErrorLimits: [
      { runId: "104", artifactName: archives.Linux, platform: "Linux", source: "unhandled", timer: "case",
        firstLine: "Test timed out in 5000ms." },
      { runId: "104", artifactName: archives.Windows, platform: "Windows", source: "thrown", timer: "hook",
        firstLine: hookLine },
    ] });

    expect(listedRunErrors).toEqual([{ kind: "run-error-limit", runId: "104", artifactName: archives.Windows,
      platform: "Windows", source: "thrown", timer: "hook", firstLine: hookLine }]);
    expect({ ...remaining, listedRunErrors: [] }).toEqual(baseline);
  });

  it("flags and lists nothing for a Linux stop", () => {
    const timeLimits = [
      group("Linux", "cut on Linux", [caseStop("Linux", 5000)]),
      group("Linux", "stops at a helper's limit", [stop("Linux", { timer: "helper", firstLine: helperLine })]),
      group("Linux", "setup", [stop("Linux", { timer: "hook", firstLine: hookLine, kind: "suite", blocked: ["setup waits"] })]),
    ];

    expect(read(timeLimits)).toEqual(expect.objectContaining({ flagged: [], listed: [] }));
  });

  it("holds every case with a stop on any platform or an unclassified row, with every reason, never a suite or file", () => {
    const origin = (platform: DerivationPlatform, runId = "104") => ({ runId, artifactName: archives[platform], platform });
    const unclassified = (platform: DerivationPlatform, reason: UnclassifiedRow["reason"], runId = "104") =>
      ({ runId, artifactName: archives[platform], reason });
    const timeLimits = [
      group("Windows", "windows cut", [caseStop("Windows", 5000, { listed: true })]),
      group("Windows", "setup", [stop("Windows", { timer: "hook", firstLine: hookLine, kind: "suite",
        blocked: ["setup waits", "setup fails bare"] })]),
      group("Windows", "setup fails bare", [], [unclassified("Windows", "no-error")]),
      group("macOS", "", [stop("macOS", { timer: "helper", firstLine: helperLine, kind: "file", blocked: ["never starts"] })]),
      group("Linux", "windows cut", [caseStop("Linux", 5000)]),
      group("Linux", "linux cut", [caseStop("Linux", 5000, {}, "103")]),
      group("Linux", "fails before the record", [], [unclassified("Linux", "no-record", "103")]),
    ];

    // the setup hook's stop also holds the file's cases it did not block
    const bySetup = { ...origin("Windows"), cause: "file-hook", by: "setup" } as const;
    expect(read(timeLimits).held).toEqual([
      { file, fullName: "fails before the record", reasons: [
        bySetup, { ...origin("Linux", "103"), cause: "unclassified", reason: "no-record" },
      ] },
      { file, fullName: "linux cut", reasons: [bySetup, { ...origin("Linux", "103"), cause: "stop", timer: "case" }] },
      { file, fullName: "never starts", reasons: [bySetup, { ...origin("macOS"), cause: "blocked", timer: "helper", by: "" }] },
      { file, fullName: "setup fails bare", reasons: [
        { ...origin("Windows"), cause: "blocked", timer: "hook", by: "setup" },
        { ...origin("Windows"), cause: "unclassified", reason: "no-error" },
      ] },
      { file, fullName: "setup waits", reasons: [{ ...origin("Windows"), cause: "blocked", timer: "hook", by: "setup" }] },
      { file, fullName: "windows cut", reasons: [
        bySetup, { ...origin("Windows"), cause: "stop", timer: "case" }, { ...origin("Linux"), cause: "stop", timer: "case" },
      ] },
    ]);
  });

  it("holds every case a hook stop's file is known to have, beside those the stop ended or blocked, naming the stop", () => {
    const hooks = "__tests__/integration/hooks.test.ts";
    const helped = "__tests__/integration/helpers.test.ts";
    const inFile = <T extends { readonly file: string }>(path: string, entry: T): T => ({ ...entry, file: path });
    const origin = (platform: DerivationPlatform, runId = "104") => ({ runId, artifactName: archives[platform], platform });
    const timeLimits = [
      inFile(hooks, group("Windows", "setup", [stop("Windows", { timer: "hook", firstLine: hookLine, kind: "suite",
        blocked: ["setup waits"] })])),
      inFile(hooks, group("Linux", "stops in its beforeEach", [stop("Linux", { timer: "hook", firstLine: hookLine }, "103")])),
      inFile(hooks, group("macOS", "fails bare", [], [{ runId: "104", artifactName: archives.macOS, reason: "no-error" }])),
      inFile(helped, group("Windows", "helped", [stop("Windows", { timer: "helper", firstLine: helperLine, kind: "suite",
        blocked: ["helped waits"] })])),
    ];
    const cases = [inFile(hooks, passes("macOS", "passes before setup", [100])),
      inFile(helped, passes("Windows", "passes beside the helper", [100])), passes("Windows", "passes elsewhere", [100])];
    const bySetup = { ...origin("Windows"), cause: "file-hook", by: "setup" } as const;
    const byEach = { ...origin("Linux", "103"), cause: "file-hook", by: "stops in its beforeEach" } as const;

    expect(read(timeLimits, cases).held).toEqual([
      { file: helped, fullName: "helped waits", reasons: [{ ...origin("Windows"), cause: "blocked", timer: "helper", by: "helped" }] },
      { file: hooks, fullName: "fails bare", reasons: [bySetup, { ...origin("macOS"), cause: "unclassified", reason: "no-error" }, byEach] },
      { file: hooks, fullName: "passes before setup", reasons: [bySetup, byEach] },
      { file: hooks, fullName: "setup waits", reasons: [{ ...origin("Windows"), cause: "blocked", timer: "hook", by: "setup" }, byEach] },
      { file: hooks, fullName: "stops in its beforeEach", reasons: [bySetup, { ...origin("Linux", "103"), cause: "stop", timer: "hook" }] },
    ]);
  });
});

it("reads the same flags, lists and held cases in a fixed order whatever the order of its input", () => {
  const input: StopReadingInput = {
    runErrorLimits: [],
    timeLimits: [
      group("Windows", "a slow case", [caseStop("Windows", 60_000), caseStop("Windows", 60_000, {}, "103")]),
      group("Windows", "b flaky", [caseStop("Windows", 5000), caseStop("Windows", 5000, {}, "103")]),
      group("macOS", "b flaky", [caseStop("macOS", 5000)]),
      group("Linux", "b flaky", [caseStop("Linux", 5000)]),
      group("Windows", "c helper", [stop("Windows", { timer: "helper", firstLine: helperLine })]),
      group("macOS", "c helper", [stop("macOS", { timer: "helper", firstLine: helperLine, listed: true })]),
      group("Windows", "", [stop("Windows", { timer: "hook", firstLine: hookLine, kind: "file", blocked: ["d waits", "e waits"] })]),
    ],
    cases: [passes("Windows", "b flaky", [1000, 2000]), passes("Windows", "a slow case", [50_000, 30_000])],
    margin: 1.25,
    declarations: [declaration("slow", "case", "interim60s", "a slow case", "f other"), declaration("flaky", "case", "interim5s", "b flaky")],
    plan: { listed: [tooSlow("slow", "a slow case"), defaultCase("default", "b flaky", "fits")] },
  };
  const reversed = <T>(items: readonly T[]): T[] => [...items].reverse();
  const shuffled: StopReadingInput = {
    ...input,
    timeLimits: reversed(input.timeLimits).map(entry => ({ ...entry, stops: reversed(entry.stops) })),
    cases: reversed(input.cases).map(entry => ({ ...entry, samples: reversed(entry.samples) })),
    declarations: reversed(input.declarations).map(entry => ({ ...entry, cases: reversed(entry.cases) })),
    plan: { listed: reversed(input.plan.listed) },
  };

  const reading = readStops(input);

  const shown = (items: readonly { kind: string; platform: string; fullName: string; stop: TimeLimitStop }[]) =>
    items.map(({ kind, platform, fullName, stop: { runId } }) => [kind, platform, fullName, runId]);
  expect(shown(reading.flagged)).toEqual([
    ["intermittent", "Windows", "b flaky", "103"], ["intermittent", "Windows", "b flaky", "104"], ["no-pass", "macOS", "b flaky", "104"],
  ]);
  expect(shown(reading.listed)).toEqual([
    ["helper-limit", "Windows", "c helper", "104"], ["helper-limit", "macOS", "c helper", "104"], ["hook-limit", "Windows", "", "104"],
    ["too-slow", "Windows", "a slow case", "103"], ["too-slow", "Windows", "a slow case", "104"],
  ]);
  expect(reading.held.map(({ fullName }) => fullName)).toEqual(["a slow case", "b flaky", "c helper", "d waits", "e waits"]);
  expect(readStops(shuffled)).toEqual(reading);
});

it.each([
  { label: "a margin of 1", changes: { margin: 1 }, refusal: /^Invalid time-limit fit setting margin: 1\. Set it to a finite multiplier above 1, given to at most four decimal places, and retry\.$/u },
  { label: "a margin given to more than four decimal places", changes: { margin: 1.100000004 },
    refusal: /margin: 1\.100000004\. Set it to a finite multiplier above 1, given to at most four decimal places/u },
  { label: "a margin that is not a number", changes: { margin: Number.NaN }, refusal: /margin: NaN\. Set it to a finite multiplier above 1/u },
  { label: "a too-slow item naming no declaration given", changes: { plan: { listed: [tooSlow("gone", "a slow case")] } },
    refusal: /^The raise plan lists gone as too slow, but no declaration gone is given\. Read the stops with the declarations the plan was made from and retry\.$/u },
])("refuses $label, and reads the same stops once it is put right", ({ changes, refusal }) => {
  const timeLimits = [group("Windows", "a slow case", [caseStop("Windows", 5000)])];

  expect(() => read(timeLimits, [], changes)).toThrow(refusal);
  expect(read(timeLimits).flagged).toEqual([expect.objectContaining({ kind: "no-pass", fullName: "a slow case" })]);
});
