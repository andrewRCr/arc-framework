import { expect, it } from "vitest";
import { parseWindow } from "../../../../src/scripts/time-limit-derivation.js";

it("parses dispatches and a lifted run in flag order, with a separately named locator", () => {
  expect(parseWindow(["--lifted", "300", "--run", "200", "--run", "201", "--locating-run", "100", "--nights", "2"]))
    .toEqual({
      nights: 2,
      namedRuns: [{ id: "300", kind: "lifted" }, { id: "200", kind: "dispatch" }, { id: "201", kind: "dispatch" }],
      locatingRunId: "100",
    });
});

it("accepts a lifted-only window and locator", () => {
  expect(parseWindow(["--lifted", "300", "--locating-run", "300"])).toEqual({
    nights: 0, namedRuns: [{ id: "300", kind: "lifted" }], locatingRunId: "300",
  });
});
