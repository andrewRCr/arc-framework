import { describe, expect, it } from "vitest";
import { summarizeRunnerWork } from "../../helpers/store/projection/runner-speed.js";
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
