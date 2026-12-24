/** the class function scales a named class by the platform's factor, and the interim table keeps today's values */
import { describe, expect, it } from "vitest";
import { effectiveTimeLimit, TIME_LIMIT_LIFT_MULTIPLIER, type TimeLimitTable } from "../../../src/lib/test-cost/time-limit.js";
import { TIME_LIMIT_LIFT, timeLimit, unscaledTimeLimit, type TimeLimitClass } from "../../helpers/time-limit.js";
import table from "../../helpers/time-limits.json";

const fixture: TimeLimitTable = { classes: { short: 1_001, round: 1_000, brief: 100 }, factors: { linux: 1.5, win32: 2.5, darwin: 1.1 } };

describe("effective limits", () => {
  it("returns the class's Linux value times the platform's factor, rounded up to a whole millisecond", () => {
    expect(effectiveTimeLimit(fixture, "short", "win32")).toBe(2_503);
    expect(effectiveTimeLimit(fixture, "round", "win32")).toBe(2_500);
    // 100 × 1.1 is 110.00000000000001 in floating point, which must not round up to 111
    expect(effectiveTimeLimit(fixture, "brief", "darwin")).toBe(110);
  });

  it("gives a platform the table has no factor for Linux's", () => {
    expect(effectiveTimeLimit(fixture, "round", "freebsd")).toBe(1_500);
    expect(effectiveTimeLimit({ ...fixture, factors: { linux: 1.5 } }, "round", "win32")).toBe(1_500);
  });

  it("lifts a limit to ten times its value, capped by the lift cap", () => {
    expect(effectiveTimeLimit(fixture, "round", "linux", { cap: 60_000 })).toBe(15_000);
    expect(effectiveTimeLimit(fixture, "round", "win32", { cap: 20_000 })).toBe(20_000);
  });

  it("refuses a class the table does not define", () => {
    expect(() => effectiveTimeLimit(fixture, "missing", "linux")).toThrow("Unknown time-limit class: missing");
  });
});

it("brands an unscaled limit unchanged", () => {
  // eslint-disable-next-line arc/time-limit-class -- the test checks that the constructor returns the value unchanged
  expect(unscaledTimeLimit(7_319)).toBe(7_319);
  // eslint-disable-next-line arc/time-limit-class -- the test checks that the constructor returns the value unchanged
  expect(unscaledTimeLimit(2_000)).toBe(2_000);
});

const interim: Readonly<Record<string, number>> = {
  interim100ms: 100, interim250ms: 250, interim900ms: 900, interim1s: 1_000, interim1500ms: 1_500, interim2s: 2_000,
  interim2500ms: 2_500, interim3s: 3_000, interim5s: 5_000, interim8s: 8_000, interim10s: 10_000, interim15s: 15_000,
  interim20s: 20_000, interim25s: 25_000, interim29s: 29_000, interim30s: 30_000, interim35s: 35_000,
  interim40s: 40_000, interim45s: 45_000, interim60s: 60_000, interim90s: 90_000, interim120s: 120_000,
  interim150s: 150_000, interim180s: 180_000, interim210s: 210_000, interim240s: 240_000, interim300s: 300_000,
  interim360s: 360_000, interim900s: 900_000, interim2760s: 2_760_000, interim3000s: 3_000_000,
};

// the class function returns a class's value through the lift a lifted-limit run's commit sets
function throughLift(value: number): number {
  return TIME_LIMIT_LIFT === undefined ? value : Math.min(value * TIME_LIMIT_LIFT_MULTIPLIER, TIME_LIMIT_LIFT.cap);
}

it("keeps every interim class at the value it is named for on every platform", () => {
  expect(Object.keys(table.classes).sort()).toEqual(Object.keys(interim).sort());
  for (const [name, value] of Object.entries(interim)) {
    for (const platform of ["linux", "win32", "darwin"]) expect(effectiveTimeLimit(table, name, platform), `${name} on ${platform}`).toBe(value);
    expect(timeLimit(name as TimeLimitClass)).toBe(throughLift(value));
  }
});
