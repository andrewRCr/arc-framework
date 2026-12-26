import { describe, expect, it } from "vitest";
import { checkFitSettings, coversSample, ladderValue,
  type TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";

describe("the class ladder", () => {
  it("takes each class from the bottom one as ⌈bottom × ratio^k⌉, so rounding never accumulates", () => {
    expect([0, 1, 2, 3].map(steps => ladderValue(100, 2.5, steps))).toEqual([100, 250, 625, 1563]);
    // rounded up from the class below at each step, the fifth class would be 82,426
    expect(ladderValue(100, 3.83, 5)).toBe(82_413);
    // 100 × 1.1² carries noise above 121
    expect(ladderValue(100, 1.1, 2)).toBe(121);
  });

  it("rounds up a fraction too small for six decimals to show", () => {
    // 2,000 × 1.0989⁸ is 4,253 ms and a fraction under half a millionth of a millisecond
    expect(ladderValue(2000, 1.0989, 8)).toBe(4254);
  });
});

describe("covering a sample with the margin", () => {
  it("covers when the limit is at least the unrounded sample times the margin, equality counting", () => {
    expect(coversSample(1200, 1000, 1.2)).toBe(true);
    expect(coversSample(1199, 1000, 1.2)).toBe(false);
    expect(coversSample(1000, 833.33, 1.2)).toBe(true);
    expect(coversSample(1000, 833.34, 1.2)).toBe(false);
    // 100 × 1.1 carries noise above 110
    expect(coversSample(110, 100, 1.1)).toBe(true);
    expect(coversSample(110, 100.000001, 1.1)).toBe(false);
  });
});

describe("the fit's settings", () => {
  const settings: TimeLimitFitSettings = { linuxFloorMs: 0, percentile: 1, margin: 1.01, classRatio: 1.01, ceilingMs: 1 };

  it("accepts each setting at the edge of its range, to four decimal places", () => {
    expect(() => checkFitSettings(settings)).not.toThrow();
    expect(() => checkFitSettings({ linuxFloorMs: 500.5, percentile: 0.9999, margin: 1.0001, classRatio: 1.0101,
      ceilingMs: 4_500_000.25 })).not.toThrow();
  });

  it.each([
    ["linuxFloorMs", -1, "0 or more"], ["linuxFloorMs", Number.NaN, "0 or more"],
    ["percentile", 0, "above 0 and at most 1"], ["percentile", 1.01, "above 0 and at most 1"],
    ["margin", 1, "a finite multiplier above 1"], ["classRatio", 1, "a finite multiplier of at least 1.01"],
    ["classRatio", 1 + Number.EPSILON, "of at least 1.01"], ["classRatio", 1.0099, "of at least 1.01"],
    ["classRatio", Number.POSITIVE_INFINITY, "a finite multiplier of at least 1.01"],
    ["ceilingMs", 0, "above 0"], ["ceilingMs", Number.POSITIVE_INFINITY, "above 0"],
    ["linuxFloorMs", 500.00001, "at most four decimal places"], ["percentile", 0.50000001, "at most four decimal places"],
    ["margin", 1.100000004, "at most four decimal places"], ["classRatio", 1.10001, "at most four decimal places"],
    ["ceilingMs", 4000.00001, "at most four decimal places"],
  ] as const)("refuses %s of %s, naming the range it takes", (name, value, range) => {
    expect(() => checkFitSettings({ ...settings, [name]: value }))
      .toThrow(`Invalid time-limit fit setting ${name}: ${value}. Set it to`);
    expect(() => checkFitSettings({ ...settings, [name]: value })).toThrow(range);
  });
});
