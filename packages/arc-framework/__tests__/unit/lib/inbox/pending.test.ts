/** An entry's age counts from the last answer about it, and otherwise from its capture. */
import { describe, expect, it } from "vitest";
import { entryDate, inboundPendingFigures, setAsidePending } from "../../../../src/lib/inbox/pending.js";

interface Dated { fields: Record<string, string> }
const now = new Date("2026-02-01T12:00:00Z");

describe("an entry's date", () => {
  it.each<Dated & { state: string; date: string | undefined }>([
    { state: "answered", fields: { Created: "2026-01-01", Reviewed: "2026-01-20" }, date: "2026-01-20" },
    { state: "answered before its capture day", fields: { Created: "2026-01-20", Reviewed: "2026-01-01" }, date: "2026-01-01" },
    { state: "never answered", fields: { Created: "2026-01-01" }, date: "2026-01-01" },
    { state: "with words for a review date", fields: { Created: "2026-01-01", Reviewed: "last week" }, date: "2026-01-01" },
    { state: "with a review day no calendar has", fields: { Created: "2026-01-01", Reviewed: "2026-02-30" }, date: "2026-01-01" },
    { state: "with a review month no calendar has", fields: { Created: "2026-01-01", Reviewed: "2026-13-01" }, date: "2026-01-01" },
    { state: "without either date", fields: {}, date: undefined },
    { state: "with neither a calendar date", fields: { Created: "2026-02-30", Reviewed: "soon" }, date: undefined },
  ])("reads one $state", ({ fields, date }) => {
    expect(entryDate(fields)).toBe(date);
  });
  it("sets the oldest age of an inbound list", () => {
    const entries: Dated[] = [{ fields: { Created: "2025-06-01", Reviewed: "2026-01-30" } }, { fields: { Created: "2026-01-22" } }, { fields: {} }];
    expect(inboundPendingFigures(entries, now)).toEqual({ count: 3, oldestDate: "2026-01-22", oldestAgeDays: 10 });
  });
  it("reads the same from an entry set aside", () => {
    const aside = (lines: string[]) => entryDate(setAsidePending({ bytes: ["### **Broken**", ...lines, "- _Cites:_ `nothex`", "", "Prose"].join("\n") }).fields);
    expect(aside(["- _Created:_ `2025-06-01`", "- _Reviewed:_ `2026-01-30`"])).toBe("2026-01-30");
    expect(aside(["- _Created:_ `2025-06-01`", "- _Reviewed:_ `soon`"])).toBe("2025-06-01");
    expect(aside(["- _Reviewed:_ `2026-01-30`"])).toBe("2026-01-30");
    expect(aside([])).toBeUndefined();
  });
});
