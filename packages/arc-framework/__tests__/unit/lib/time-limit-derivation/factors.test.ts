import { describe, expect, it } from "vitest";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { DerivationPlatform } from "../../../../src/lib/time-limit-derivation/artifacts.js";
import { fitFactors } from "../../../../src/lib/time-limit-derivation/factors.js";
import type { CaseSamples } from "../../../../src/lib/time-limit-derivation/samples.js";

const file = "__tests__/unit/sample.test.ts";
const archives: Record<DerivationPlatform, string> = {
  Windows: "full-portability-report-Windows-14-1",
  macOS: "full-portability-report-macOS-2-1",
  Linux: "full-portability-report-Linux-3-1",
};
const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2.5, ceilingMs: 4_500_000 };

// the reader's shape: one group per platform, file and full name, with a sample for each passing row of a run read
function observed(platform: DerivationPlatform, fullName: string, durations: readonly number[], failed = 0): CaseSamples {
  const artifactName = archives[platform];
  return {
    platform, file, fullName,
    samples: durations.map((durationMs, index) => ({ runId: String(104 - index), platform, artifactName, durationMs })),
    failures: Array.from({ length: failed }, (_, index) => ({
      runId: String(90 - index), platform, artifactName, failureMessages: ["Error: Test timed out in 5000ms."],
    })),
  };
}

describe("a case's ratio", () => {
  it("divides each case's slowest pass on a platform by its slowest on Linux, counted when both passed above the floor", () => {
    const cases = [
      // two cases one declaration registers: the declaration's maxima, 4,000 over 4,000 ms, would give 1
      observed("Linux", "registers first", [800, 1000]), observed("Windows", "registers first", [3000, 4000]),
      observed("Linux", "registers second", [4000]), observed("Windows", "registers second", [1500, 2000]),
      observed("Linux", "at the floor", [500]), observed("Windows", "at the floor", [9000]),
      observed("Linux", "just above the floor", [500.5]), observed("Windows", "just above the floor", [1001]),
      observed("Windows", "only on Windows", [9000]),
      observed("Linux", "only on Linux", [3000]),
      observed("Linux", "fails on Windows", [3000]), observed("Windows", "fails on Windows", [], 2),
      observed("macOS", "registers first", [1500]),
    ];

    const factors = fitFactors(cases, settings);

    expect(factors.linux).toEqual({ platform: "linux", counted: 0, status: "fitted", factor: 1 });
    expect(factors.win32).toEqual({ platform: "win32", counted: 3, status: "fitted", factor: 4,
      chosen: { file, fullName: "registers first", ratio: 4, platformMs: 4000, linuxMs: 1000 } });
    expect(factors.darwin).toEqual({ platform: "darwin", counted: 1, status: "fitted", factor: 1.5,
      chosen: { file, fullName: "registers first", ratio: 1.5, platformMs: 1500, linuxMs: 1000 } });
  });
});

// a case passing in one Linux second and in `windowsMs` on Windows
function pair(fullName: string, windowsMs: number): CaseSamples[] {
  return [observed("Linux", fullName, [1000]), observed("Windows", fullName, [windowsMs])];
}

describe("a platform's factor", () => {
  it("stores the ratio rounded up to two decimals, however small the fraction above them", () => {
    // 3,980,002 over 2,000,001 ms is 1.99 and under half a millionth of a hundredth
    const cases = [observed("Linux", "long", [2_000_001]), observed("Windows", "long", [3_980_002])];

    expect(fitFactors(cases, settings).win32).toMatchObject({ status: "fitted", factor: 2 });
  });

  it("refuses a percentile given to more than four decimal places", () => {
    expect(() => fitFactors(pair("doubles", 2000), { ...settings, percentile: 0.50000001 }))
      .toThrow("Invalid time-limit fit setting percentile: 0.50000001.");
  });

  it("takes the ratio at nearest rank ⌈p × n⌉ of the ascending ratios, never an interpolation", () => {
    const cases = [...pair("triples", 3000), ...pair("halves", 500), ...pair("doubles", 2000), ...pair("matches", 1000)];
    const chosen = (percentile: number) => fitFactors(cases, { ...settings, percentile }).win32.chosen?.fullName;

    expect([0.25, 0.26, 0.5, 0.75, 0.76, 1].map(chosen)).toEqual(
      ["halves", "matches", "matches", "doubles", "triples", "triples"]);
    // rank 55 of 100, where the product 0.55 × 100 carries noise above 55
    const hundred = Array.from({ length: 100 }, (_, index) => pair(`ratio ${index + 1}`, 1000 + 10 * (index + 1))).flat();
    expect(fitFactors(hundred, { ...settings, percentile: 0.55 }).win32).toMatchObject({
      counted: 100, chosen: { fullName: "ratio 55", platformMs: 1550 },
    });
  });

  it("stores the chosen ratio rounded up to two decimal places", () => {
    const stored = (windowsMs: number) => fitFactors(pair("rounds", windowsMs), settings).win32;

    expect(stored(2501)).toMatchObject({ status: "fitted", factor: 2.51, chosen: { ratio: 2.501 } });
    expect(stored(2000.1)).toMatchObject({ status: "fitted", factor: 2.01 });
    expect(stored(2500)).toMatchObject({ status: "fitted", factor: 2.5 });
    // 1.1 × 100 carries noise above 110
    expect(stored(1100)).toMatchObject({ status: "fitted", factor: 1.1 });
  });

  it("gives a platform with no counted ratio Linux's factor", () => {
    const cases = [
      observed("Linux", "at the floor", [500]), observed("Windows", "at the floor", [4000]),
      observed("macOS", "only on macOS", [4000]),
    ];

    expect(fitFactors(cases, settings)).toEqual({
      linux: { platform: "linux", counted: 0, status: "fitted", factor: 1 },
      win32: { platform: "win32", counted: 0, status: "fitted", factor: 1 },
      darwin: { platform: "darwin", counted: 0, status: "fitted", factor: 1 },
    });
  });

  it("reports a computed factor that is not finite and above zero, never returning it as a factor", () => {
    // the reader keeps a passing row's duration of 0
    const factors = fitFactors(pair("passes in no time on Windows", 0), settings);

    expect(factors.win32).toEqual({ platform: "win32", counted: 1, status: "rejected", computed: 0,
      chosen: { file, fullName: "passes in no time on Windows", ratio: 0, platformMs: 0, linuxMs: 1000 } });
  });

  it("refuses settings out of range", () => {
    expect(() => fitFactors(pair("rounds", 2000), { ...settings, percentile: 0 }))
      .toThrow("Invalid time-limit fit setting percentile: 0.");
  });
});
