/** what a result says of a run that ended with its Errand, within the most that the result can hold */
import { describe, expect, it } from "vitest";
import { ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";
import { tellRunEnd, type RunEndNews } from "../../../../src/lib/autonomy/run-end.js";
import { listUnshownConcerns } from "../../../../src/lib/autonomy/stop-report.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";

const TITLE = "**Found along the way so far.**", DONE = "Abandoned Errand 'tidy-imports'.";
const news = (items: readonly string[], note: string | null = null): RunEndNews => ({ slug: "tidy-imports", note, concerns: { title: TITLE, items } });
const concern = (text: string) => ({ ...ENTRIES.concern, text });

describe("what a result says of a run that ended", () => {
  it("follows what the result says already, with each concern on a line of its own", () => {
    expect(tellRunEnd(DONE, news(["One", "Two"]), 4_096)).toBe(`${DONE}\n\n${TITLE}\n\n- One\n- Two`);
    expect(tellRunEnd("", news(["One"]), 4_096)).toBe(`${TITLE}\n\n- One`);
  });
  it("says why the records were left as they are before it gives the concerns", () => {
    expect(tellRunEnd(DONE, news([], "Both were left."), 4_096)).toBe(`${DONE} Both were left.`);
    expect(tellRunEnd(DONE, news(["One"], "Both were left."), 4_096)).toBe(`${DONE} Both were left.\n\n${TITLE}\n\n- One`);
  });
  it("shows each concern that fits whole, and counts the rest, whichever of them is the long one", () => {
    const told = tellRunEnd(DONE, news(["One", "x".repeat(500), "Three"]), 400);
    expect(told).toBe(`${DONE}\n\n${TITLE}\n\n- One\n- Three\n\n1 more did not fit here. \`arc autonomy show tidy-imports\` lists it with its proposed route.`);
  });
  it("fills the room to its last character and never goes past it", () => {
    const items = Array.from({ length: 9 }, (_, index) => `${index}${"x".repeat(99)}`), whole = tellRunEnd(DONE, news(items), 4_096);
    expect(tellRunEnd(DONE, news(items), whole.length)).toBe(whole);
    for (let limit = 300; limit <= whole.length; limit += 1) {
      const told = tellRunEnd(DONE, news(items), limit), shown = told.match(/^- /gmu)?.length ?? 0;
      expect(told.length).toBeLessThanOrEqual(limit);
      expect(shown + Number(/^(\d+) more did not fit/mu.exec(told)?.[1] ?? (shown === 0 ? 9 : 0))).toBe(9);
    }
  });
  it("still gives the count where nothing fits, and shortens what was said only where that count would not", () => {
    const told = tellRunEnd("y".repeat(4_050), news(["a".repeat(400), "b".repeat(400)]), 4_096);
    expect(told.length).toBeLessThanOrEqual(4_096);
    expect(told).toMatch(/^y+…\n\n/u);
    expect(told).toContain("The 2 concerns do not fit here. `arc autonomy show tidy-imports` lists each with its proposed route.");
    expect(tellRunEnd("y".repeat(5_000), news([], "Both were left."), 4_096)).toHaveLength(4_096);
  });
});

describe("the concerns that no ask is sure to have shown", () => {
  const given = ["00000001", ENTRIES.given] as const, shown = ["00000002", concern("Shown.")] as const, asked = ["00000003", ENTRIES.gate] as const,
    answered = ["00000004", { ...ENTRIES.goOn, to: "00000003" }] as const, later = ["00000005", concern("Later.")] as const;
  const texts = (...entries: readonly (readonly [id: string, entry: AutonomyEntry])[]) => listUnshownConcerns(logOf(...entries));

  it("are those since the last answered stop, where one clone alone wrote", () => {
    expect(texts(given, shown, asked, answered, later)).toEqual({ title: "**Found along the way since the last answered stop.** A route is taken only once a person agrees to it.",
      items: ["**Later.** Proposed route: the project inbox"] });
  });
  it("are all of them while the stop has no answer, since nothing says that anyone saw it", () => {
    expect(texts(given, shown, asked, later).items).toHaveLength(2);
  });
  it("are all of them where a second clone could have written, or an entry can't be read", () => {
    const moved = ["00000006", ENTRIES.moved] as const;
    expect(texts(given, shown, asked, answered, moved, later)).toMatchObject({ title: expect.stringContaining("so far, some perhaps in an earlier report"), items: { length: 2 } });
    expect(listUnshownConcerns(`${logOf(given, shown, asked, answered, later)}\n### **Something else**\n\n- _Id:_ \`ffffffff\`\n\n{}\n`).items).toHaveLength(2);
  });
  it("leave out what a merge ask has shown, whoever could have written by then", () => {
    const ended = ["00000006", ENTRIES.ended] as const, merge = ["00000007", ENTRIES.mergeAsk] as const, said = ["00000008", { ...ENTRIES.approve, to: "00000007" }] as const, gate = ["00000009", ENTRIES.gate] as const, passed = ["0000000a", { ...ENTRIES.goOn, to: "00000009" }] as const;
    expect(texts(given, shown, ended, merge, said).items).toEqual([]);
    expect(texts(given, shown, ended, merge, said, later, gate, passed)).toEqual({ title: "**Found along the way since the last answered merge ask.** A route is taken only once a person agrees to it.", items: ["**Later.** Proposed route: the project inbox"] });
    // with no answer nobody is sure to have seen it, and an entry that can't be read could be its answer's end
    expect(texts(given, shown, ended, merge).items).toHaveLength(1);
    expect(listUnshownConcerns(`${logOf(given, shown, ended, merge, said)}\n### **Something else**\n\n- _Id:_ \`ffffffff\`\n\n{}\n`).items).toHaveLength(1);
  });
  it("are none for a work item with no log", () => { expect(listUnshownConcerns(null).items).toEqual([]); });
});
