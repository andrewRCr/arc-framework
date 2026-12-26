import { REPORT_ARCHIVE_DIGEST } from "../../../helpers/time-limit-runs.js";
import { describe, expect, it } from "vitest";
import type { TimeLimitTable } from "../../../../src/lib/test-cost/time-limit.js";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { DerivationPlatform } from "../../../../src/lib/time-limit-derivation/artifacts.js";
import { fitClasses, type ClassFitInput, type ClassNeed,
  type LimitDeclaration } from "../../../../src/lib/time-limit-derivation/classes.js";
import type { CaseSamples, DurationSample } from "../../../../src/lib/time-limit-derivation/samples.js";
import { fitFactors } from "../../../../src/lib/time-limit-derivation/factors.js";
import type { DerivationPort } from "../../../../src/lib/time-limit-derivation/github.js";
import { readDerivation, type DerivationReading } from "../../../../src/lib/time-limit-derivation/reading.js";

const file = "__tests__/integration/sample.test.ts";
const archives: Record<DerivationPlatform, string> = {
  Windows: "full-portability-report-Windows-14-1",
  macOS: "full-portability-report-macOS-2-1",
  Linux: "full-portability-report-Linux-3-1",
};
const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 0.9, margin: 1.2, classRatio: 2, ceilingMs: 100_000 };
const table: TimeLimitTable = {
  classes: { small: 1000, medium: 2000, large: 4000 },
  factors: { linux: 1, win32: 1.5, darwin: 1.25 },
};

// a passing row's sample as the reader records it
function sample(platform: DerivationPlatform, durationMs: number, runId = "104"): DurationSample {
  return { runId, platform, artifactName: archives[platform], durationMs };
}

// the reader's shape: one group per platform, file and full name, with a sample for each passing row of a run read
function observed(platform: DerivationPlatform, fullName: string, durations: readonly number[]): CaseSamples {
  return {
    platform, file, fullName, failures: [],
    samples: durations.map((durationMs, index) => sample(platform, durationMs, String(104 - index))),
  };
}

function declaration(id: string, ...fullNames: readonly string[]): LimitDeclaration {
  return { id, kind: "case", className: "small", cases: fullNames.map(fullName => ({ file, fullName })) };
}

function fit(cases: readonly CaseSamples[], declarations: readonly LimitDeclaration[],
  changes: Partial<ClassFitInput> = {}): ClassNeed[] {
  return fitClasses({ cases, table, settings, declarations, nameClass: linuxMs => `derived${linuxMs}ms`, ...changes });
}

function summary(need: ClassNeed): readonly unknown[] {
  if (need.outcome === "unsampled") return [need.id, need.outcome];
  const chosen = need.outcome === "fits" ? need.class : need.highest;
  return [need.id, need.outcome, chosen.name, need.decidedBy.platform, need.decidedBy.limitMs];
}

describe("the class a declaration needs", () => {
  it("takes the smallest class whose effective limit covers the slowest pass with the margin on every sampled platform", () => {
    const cases = [
      observed("Linux", "fits small", [700, 800]),
      // 1,250 ms times 1.2 is small's 1,500 ms on Windows exactly
      observed("Windows", "fits small", [1250, 900]),
      observed("macOS", "fits small", [1000]),
      observed("Linux", "needs medium on Windows", [800]),
      observed("Windows", "needs medium on Windows", [1250.01]),
    ];

    expect(fit(cases, [declaration("small call", "fits small"), declaration("medium call", "needs medium on Windows")]))
      .toEqual([
        { id: "medium call", outcome: "fits", class: { name: "medium", linuxMs: 2000, added: false }, decidedBy: {
          platform: "win32", file, fullName: "needs medium on Windows", sample: sample("Windows", 1250.01), limitMs: 3000,
        } },
        { id: "small call", outcome: "fits", class: { name: "small", linuxMs: 1000, added: false }, decidedBy: {
          platform: "linux", file, fullName: "fits small", sample: sample("Linux", 800, "103"), limitMs: 1000,
        } },
      ]);
  });

  it("compares each sample with the effective limit the runtime rounds up to a whole millisecond", () => {
    // 333 ms times 1.5 is 499.5, which the runtime gives as 500 ms
    const rounded: TimeLimitTable = { classes: { tiny: 333, small: 1000 }, factors: { linux: 1, win32: 1.5, darwin: 1 } };
    const cases = [observed("Windows", "at tiny's limit", [416.66]), observed("Windows", "past it", [416.67])];

    expect(fit(cases, [declaration("at", "at tiny's limit"), declaration("past", "past it")], { table: rounded })
      .map(summary)).toEqual([["at", "fits", "tiny", "win32", 500], ["past", "fits", "small", "win32", 1500]]);
  });

  it("takes the highest class any of its cases needs, sizing a case with no Linux sample on its other platforms", () => {
    const cases = [
      observed("Linux", "quick", [100]), observed("Windows", "quick", [200]),
      observed("Windows", "only on Windows", [2600]),
      observed("Linux", "slower on Linux", [1500]),
    ];

    expect(fit(cases, [declaration("registers three", "quick", "only on Windows", "slower on Linux")])).toEqual([{
      id: "registers three", outcome: "fits", class: { name: "large", linuxMs: 4000, added: false },
      decidedBy: { platform: "win32", file, fullName: "only on Windows", sample: sample("Windows", 2600), limitMs: 6000 },
    }]);
  });

  it("never takes a table class whose effective limit on some platform is above the ceiling", () => {
    // large is 6,000 ms on Windows, past the 5,000 ms ceiling, though neither case ran there
    const cases = [observed("Linux", "needs large", [2000]), observed("Linux", "needs medium", [1000])];

    expect(fit(cases, [declaration("large call", "needs large"), declaration("medium call", "needs medium")],
      { settings: { ...settings, ceilingMs: 5000 } }).map(summary))
      .toEqual([["large call", "too-slow", "medium", "linux", 2000], ["medium call", "fits", "medium", "linux", 2000]]);
  });

  it("needs nothing for a declaration with no passing sample anywhere", () => {
    const failing: CaseSamples = { platform: "Windows", file, fullName: "always fails", samples: [], failures: [{
      runId: "104", platform: "Windows", artifactName: archives.Windows, failureMessages: ["Error: expected 1 to be 2"],
    }] };

    expect(fit([failing], [declaration("unsampled call", "always fails", "never ran")]))
      .toEqual([{ id: "unsampled call", outcome: "unsampled" }]);
  });
});

// the ladder from 100 ms at a ratio of 2.5 runs 250, 625, 1,563 and 3,907 ms, the last 7,814 ms on macOS
const short: TimeLimitTable = { classes: { small: 100, medium: 250 }, factors: { linux: 1, win32: 1, darwin: 2 } };
const ladder: TimeLimitFitSettings = { ...settings, classRatio: 2.5, ceilingMs: 4000 };

describe("classes above the table's top class", () => {
  it("adds the ladder's classes above the top one, each named from its Linux value, and takes the smallest that covers", () => {
    const cases = [
      observed("Linux", "needs the first", [400]),
      observed("Linux", "needs the second", [400]), observed("Windows", "needs the second", [1000]),
    ];

    expect(fit(cases, [declaration("first", "needs the first"), declaration("second", "needs the second")],
      { table: short, settings: ladder })).toEqual([
      { id: "first", outcome: "fits", class: { name: "derived625ms", linuxMs: 625, added: true }, decidedBy: {
        platform: "linux", file, fullName: "needs the first", sample: sample("Linux", 400), limitMs: 625,
      } },
      { id: "second", outcome: "fits", class: { name: "derived1563ms", linuxMs: 1563, added: true }, decidedBy: {
        platform: "win32", file, fullName: "needs the second", sample: sample("Windows", 1000), limitMs: 1563,
      } },
    ]);
  });

  it("reports a declaration no class within the ceiling covers as too slow, naming the highest class the ceiling allows", () => {
    // 3,907 ms would cover it on Linux, but is 7,814 ms on macOS, past the ceiling, though the case never ran there
    const cases = [observed("Linux", "too slow", [1700]), observed("Windows", "too slow", [3000])];

    expect(fit(cases, [declaration("slow", "too slow")], { table: short, settings: ladder })).toEqual([{
      id: "slow", outcome: "too-slow", highest: { name: "derived1563ms", linuxMs: 1563, added: true },
      decidedBy: { platform: "linux", file, fullName: "too slow", sample: sample("Linux", 1700), limitMs: 1563 },
    }]);
  });
});

describe("inputs the class fit cannot apply", () => {
  it("refuses settings out of range", () => {
    expect(() => fit([], [], { settings: { ...settings, margin: 1 } })).toThrow("Invalid time-limit fit setting margin: 1.");
  });

  it("refuses a class ratio below 1.01, under which the ladder climbs too slowly to reach the ceiling", () => {
    expect(() => fit([], [], { settings: { ...settings, classRatio: 1.0099 } }))
      .toThrow("Invalid time-limit fit setting classRatio: 1.0099.");
  });

  it.each([
    [{ classes: {}, factors: table.factors }, "The time-limit table holds no class."],
    [{ classes: { small: 0 }, factors: table.factors }, "Time-limit class small is 0 ms."],
    [{ classes: { small: Number.NaN }, factors: table.factors }, "Time-limit class small is NaN ms."],
    [{ classes: table.classes, factors: { ...table.factors, darwin: 0 } }, "Time-limit factor darwin is 0."],
    [{ classes: table.classes, factors: { ...table.factors, win32: Number.POSITIVE_INFINITY } },
      "Time-limit factor win32 is Infinity."],
  ] as const)("refuses a table whose classes or factors are not finite and above zero", (refused, message) => {
    expect(() => fit([], [], { table: refused })).toThrow(message);
  });

  it("refuses a name for an added class that another class already has", () => {
    const first = observed("Linux", "needs the first", [400]);
    const second = observed("Linux", "needs the second", [800]);
    const declarations = [declaration("first", "needs the first"), declaration("second", "needs the second")];

    expect(() => fit([first], declarations, { table: short, settings: ladder, nameClass: () => "medium" }))
      .toThrow("The name medium for the added 625 ms class is taken.");
    expect(() => fit([first, second], declarations, { table: short, settings: ladder, nameClass: () => "derived" }))
      .toThrow("The name derived for the added 1563 ms class is taken.");
  });

  it("refuses a ceiling that not even the bottom class stays within on every platform", () => {
    const over: TimeLimitTable = { classes: { small: 1000 }, factors: { linux: 1, win32: 1, darwin: 5 } };

    expect(() => fit([observed("Linux", "slow", [4000])], [declaration("slow", "slow")],
      { table: over, settings: { ...settings, ceilingMs: 4000 } }))
      .toThrow("No time-limit class stays within the 4000 ms ceiling on every platform.");
  });
});

type Row = readonly [fullName: string, durationMs: number | "failed"];
type Night = Partial<Record<DerivationPlatform, readonly Row[]>>;

function archive(platform: DerivationPlatform): string {
  return `full-portability-report-${platform}-1-1`;
}

// each night's shard reports, without shard records, read through the reader itself
function read(nights: Readonly<Record<string, Night>>): DerivationReading {
  const report = (rows: readonly Row[]) => JSON.stringify({ testResults: [{
    name: `packages/arc-framework/${file}`,
    assertionResults: rows.map(([fullName, durationMs]) => durationMs === "failed"
      ? { fullName, status: "failed", failureMessages: ["Error: expected 1 to be 2"] }
      : { fullName, status: "passed", duration: durationMs, failureMessages: [] }),
  }] });
  const port: DerivationPort = {
    nightlies: () => Object.keys(nights).sort().reverse().map(id => ({
      id, path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: id.padStart(40, "0"),
      event: "schedule", status: "completed", run_attempt: 1,
    })),
    run: id => { throw new Error(`Unexpected named run ${id}`); },
    artifacts: id => Object.keys(nights[id] ?? {}).map(platform => ({ name: archive(platform as DerivationPlatform),
      expired: false, digest: REPORT_ARCHIVE_DIGEST })),
    download: (id, artifacts) => new Map(artifacts.map(({ name, platform }) =>
      [name, { report: report(nights[id]?.[platform] ?? []) }])),
  };
  return readDerivation({ nights: Object.keys(nights).length }, [], port);
}

describe("from the reader's samples to factors and classes", () => {
  const nights: Record<string, Night> = {
    "104": {
      Linux: [["registers first", 1000], ["registers second", 4000], ["at the floor", 500], ["tied", 300],
        ["also fourfold", 600]],
      Windows: [["registers first", 4000], ["registers second", 2000], ["at the floor", 900], ["only on Windows", 2600],
        ["also fourfold", 2400], ["never passes", "failed"]],
      macOS: [["registers first", 1500]],
    },
    "103": {
      Linux: [["registers first", 800], ["tied", 300]],
      Windows: [["registers first", 3000], ["never passes", "failed"]],
    },
  };
  const derived: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 0.9, margin: 1.2, classRatio: 2, ceilingMs: 200_000 };
  const declarations = [
    declaration("each call", "registers first", "registers second"),
    declaration("floor call", "at the floor"),
    declaration("fourfold call", "also fourfold"),
    declaration("never passes", "never passes"),
    declaration("tied call", "tied"),
    declaration("windows only", "only on Windows"),
  ];

  function decisions(cases: readonly CaseSamples[], declared: readonly LimitDeclaration[]) {
    const factors = fitFactors(cases, derived);
    const stored: Record<string, number> = {};
    for (const fitted of Object.values(factors)) if (fitted.status === "fitted") stored[fitted.platform] = fitted.factor;
    const needs = fitClasses({ cases, settings: derived, declarations: declared, table: { classes: table.classes,
      factors: stored }, nameClass: linuxMs => `derived${linuxMs}ms` });
    return { factors, needs };
  }

  it("decides each factor and class, and decides them the same from the same input in another order", () => {
    const { cases } = read(nights);
    const result = decisions(cases, declarations);

    expect(result.factors).toEqual({
      linux: { platform: "linux", counted: 0, status: "fitted", factor: 1 },
      win32: { platform: "win32", counted: 3, status: "fitted", factor: 4,
        chosen: { file, fullName: "registers first", ratio: 4, platformMs: 4000, linuxMs: 1000 } },
      darwin: { platform: "darwin", counted: 1, status: "fitted", factor: 1.5,
        chosen: { file, fullName: "registers first", ratio: 1.5, platformMs: 1500, linuxMs: 1000 } },
    });
    const linux = (durationMs: number, runId = "104") => ({ ...sample("Linux", durationMs, runId), artifactName: archive("Linux") });
    expect(result.needs).toEqual([
      // the Linux pass of 4,000 ms needs 4,800, above the top class, so the ladder's next class is added
      { id: "each call", outcome: "fits", class: { name: "derived8000ms", linuxMs: 8000, added: true },
        decidedBy: { platform: "linux", file, fullName: "registers second", sample: linux(4000), limitMs: 8000 } },
      { id: "floor call", outcome: "fits", class: { name: "small", linuxMs: 1000, added: false },
        decidedBy: { platform: "linux", file, fullName: "at the floor", sample: linux(500), limitMs: 1000 } },
      { id: "fourfold call", outcome: "fits", class: { name: "small", linuxMs: 1000, added: false },
        decidedBy: { platform: "linux", file, fullName: "also fourfold", sample: linux(600), limitMs: 1000 } },
      { id: "never passes", outcome: "unsampled" },
      { id: "tied call", outcome: "fits", class: { name: "small", linuxMs: 1000, added: false },
        decidedBy: { platform: "linux", file, fullName: "tied", sample: linux(300, "103"), limitMs: 1000 } },
      { id: "windows only", outcome: "fits", class: { name: "small", linuxMs: 1000, added: false }, decidedBy: {
        platform: "win32", file, fullName: "only on Windows",
        sample: { ...sample("Windows", 2600), artifactName: archive("Windows") }, limitMs: 4000,
      } },
    ]);

    const reordered = [...cases].reverse().map(group => ({ ...group, samples: [...group.samples].reverse() }));
    const redeclared = [...declarations].reverse().map(declared => ({ ...declared, cases: [...declared.cases].reverse() }));
    expect(decisions(reordered, redeclared)).toEqual(result);
  });
});
