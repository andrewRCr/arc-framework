import { rm } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { measureProjectionRunner, summarizeRunnerWork } from "../../helpers/store/projection/runner-speed.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { projectionTimingFailure } from "../../helpers/store/projection/timing-bound.js";

describe("projection timing bounds", () => {
  it("names the case, median and bound when the median exceeds its bound", () => {
    expect(projectionTimingFailure(751.25, 750, "ten-file fan-out"))
      .toBe("ten-file fan-out median 751.25 ms exceeds its 750 ms bound.");
  });

  it("passes a median at its bound", () => {
    expect(projectionTimingFailure(750, 750, "ten-file fan-out")).toBeUndefined();
  });

  it("passes a recorded median when the case has no bound", () => {
    expect(projectionTimingFailure(751.25, undefined, "unbounded case")).toBeUndefined();
  });
});

describe("runner-adjusted projection timing bounds", () => {
  it.each([
    [1900, 1, false],
    [1800, 0.8, false],
    [2200, 1.2, false],
    [2200, 1.05, true],
  ])("judges a 2 s bar with raw %s ms and factor %s", (raw, runnerFactor, fails) => {
    const result = projectionTimingFailure(raw, 2000, "session start", { runnerFactor, requireRawOverBound: true });
    expect(result !== undefined).toBe(fails);
    if (result !== undefined) expect(result).toBe(
      "session start raw median 2200 ms, adjusted median 2095.24 ms, bound 2000 ms, runner factor 1.050.",
    );
  });

  it("judges a limit below the bar by its adjusted median alone", () => {
    expect(projectionTimingFailure(800, 900, "status", { runnerFactor: 0.8 })).toBe(
      "status raw median 800 ms, adjusted median 1000.00 ms, bound 900 ms, runner factor 0.800.",
    );
  });

  it("refuses to use a missing or invalid runner factor", () => {
    expect(() => projectionTimingFailure(800, 900, "status", { runnerFactor: 0 })).toThrow(/runner factor/iu);
  });
});

describe("projection runner workload summary", () => {
  it("takes the median of paired Git and Node totals from both sides of the timing cases", () => {
    const before = [{ gitMs: 2, nodeMs: 3 }, { gitMs: 5, nodeMs: 3 }, { gitMs: 17, nodeMs: 3 }];
    const after = [{ gitMs: 3, nodeMs: 7 }, { gitMs: 3, nodeMs: 8 }, { gitMs: 85, nodeMs: 5 }];
    expect(summarizeRunnerWork(before, after)).toEqual({ before, after, medianMs: 10.5 });
  });

  it("leaves the runner measurement unavailable when either side is missing", () => {
    const samples = [{ gitMs: 2, nodeMs: 3 }];
    expect(summarizeRunnerWork(samples, undefined)).toBeUndefined();
    expect(summarizeRunnerWork(undefined, samples)).toBeUndefined();
  });
});

describe("runner measurement cleanup", () => {
  // Windows refuses to remove a directory a killed launch still works in; the scratch directory is removed first, so
  // none is left behind
  const busy = async (root: string): Promise<void> => {
    await rm(root, { recursive: true, force: true });
    throw Object.assign(new Error("in use"), { code: "EBUSY" });
  };

  it("keeps a launch's time limit when the removal of its scratch directory then fails", async () => {
    const measure = async (): Promise<never> => { throw new TestTimeLimitError("git timed out after 30000 ms"); };
    await expect(measureProjectionRunner({ measure, remove: busy })).rejects.toBeInstanceOf(TestTimeLimitError);
  });

  it("fails on a removal that fails after a complete measurement", async () => {
    const measure = async () => ({ gitMs: 1, nodeMs: 1 });
    await expect(measureProjectionRunner({ measure, remove: busy })).rejects.toMatchObject({ code: "EBUSY" });
  });
});
