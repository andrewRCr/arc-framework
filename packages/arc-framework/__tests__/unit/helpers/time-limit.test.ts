/** the class function scales a named class by the platform's factor, and the table names each class for its Linux value */
import { describe, expect, it } from "vitest";
import { effectiveTimeLimit, type TimeLimitTable } from "../../../src/lib/test-cost/time-limit.js";
import { timeLimit, unscaledTimeLimit, type TimeLimitClass } from "../../helpers/time-limit.js";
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

it("names every class for its Linux value and gives each its effective limit on the running platform", () => {
  expect(Object.keys(table.classes).length).toBeGreaterThan(0);
  for (const [name, value] of Object.entries(table.classes)) {
    expect(name).toBe(`derived${value}ms`);
    expect(timeLimit(name as TimeLimitClass)).toBe(effectiveTimeLimit(table, name, process.platform));
  }
});
