import { describe, expect, it } from "vitest";
import { ungroupedInFlightMark } from "../../../../src/lib/store/projection/ungrouped-in-flight.js";

const IN_FLIGHT = ".arc/active/in-flight";
const COPY_OUT = "Copy out anything wanted, then delete the withheld file. "
  + "If it held an edit to a record, reapply the edit in that record's file once it is projected.";

describe("ungroupedInFlightMark", () => {
  it("refuses any file in a work item's folder from before the grouping, naming no destination", () => {
    for (const path of [`${IN_FLIGHT}/beta/notes-beta.md`, `${IN_FLIGHT}/beta/notes/extra.txt`, `${IN_FLIGHT}/repair/inbound-repair.md`]) {
      expect(ungroupedInFlightMark(path)).toEqual({
        reason: `${path} lies where in-flight work items were laid before they were grouped by kind, so it is not saved from there.`,
        remedy: { text: COPY_OUT },
      });
    }
  });

  it("leaves grouped paths and paths outside the in-flight folders alone", () => {
    for (const path of [`${IN_FLIGHT}/design-units/beta/notes-beta.md`, `${IN_FLIGHT}/errands/repair/x.md`,
      ".arc/active/current/notes-current.md", `${IN_FLIGHT}/loose.md`]) expect(ungroupedInFlightMark(path)).toBeNull();
  });
});
