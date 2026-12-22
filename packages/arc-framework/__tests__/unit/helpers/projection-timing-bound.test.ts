import { describe, expect, it } from "vitest";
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
