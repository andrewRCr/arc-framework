/** the title of a log entry: what a reader sees over its object. it says where the entry came from, and it can't change how the log is read. */
import { describe, expect, it } from "vitest";
import { addAutonomyEntry, MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog, type AutonomyEntry } from "../../../../../../src/lib/store/kinds/autonomy-log/index.js";
import { readEntryList } from "../../../../../../src/lib/store/kinds/entry-list.js";
import { drawingFrom, errandLog, MERGE_ENTRIES, withLogged, WRITTEN_AT } from "../../../../../fixtures/merge-word-log.js";

const ID = "0a1b2c3d", NEXT = "1b2c3d4e", { word, ending, mergeByWord, landed } = MERGE_ENTRIES;
/** each entry's title as the entry list reads it */
function titlesIn(log: string): string[] {
  const list = readEntryList(log, "work-item/autonomy-log");
  if (!list.success) throw new Error(list.error);
  return list.data.entries.map(({ title }) => title);
}

describe("the title of a log entry", () => {
  it.each<[string, AutonomyEntry]>([["Merge-word: word", word], ["Merge-word: ending", ending], ["Act: merge", mergeByWord], ["Close: merged", landed]])(
    "says what the entry is where its writer gives none: %s", (title, entry) => {
      expect(titlesIn(errandLog([ID, entry]))).toEqual([`${title}, 2026-12-23 14:05 UTC`]);
    });
  it("is the one its writer gives, with the time after it", () => {
    expect(withLogged(null, ID, ending, "The person was asked at the change gate")).toBe(["## Log", "",
      "### **The person was asked at the change gate, 2026-12-23 14:05 UTC**", "", "- _Id:_ `0a1b2c3d`", "", JSON.stringify(ending), ""].join("\n"));
  });
  it.each([
    ["an entry's heading", "Asked\n\n### **Close: merged**\n\n- _Id:_ `ffffffff`", "Asked ### **Close: merged** - _Id:_ `ffffffff`"],
    ["a section and a rule", "Asked\r\n## Elsewhere\r\n---\r\n", "Asked ## Elsewhere ---"], ["a line end of its own kind", "Asked\rat\u2028the gate", "Asked at the gate"],
    ["an open comment", "Asked <!-- left open", "Asked \\u003c!-- left open"],
    ["a closed comment", "Asked <!-- - _Id:_ `ffffffff` -->", "Asked \\u003c!-- - _Id:_ `ffffffff` -->"],
  ])("stays a title where it holds %s, and the next entry is read", (_case, given, title) => {
    const log = withLogged(withLogged(null, ID, word, given), NEXT, ending);
    expect(titlesIn(log)).toEqual([`${title}, 2026-12-23 14:05 UTC`, "Merge-word: ending, 2026-12-23 14:05 UTC"]);
    expect(parseAutonomyLog(log)).toEqual({ entries: [{ ...word, id: ID }, { ...ending, id: NEXT }], unknown: [] });
  });
  it("counts toward the 2,000 characters an entry takes, as it is stored", () => {
    const add = (title: string) => addAutonomyEntry(null, ending, { at: WRITTEN_AT, random: drawingFrom(ID), title });
    const room = MAX_AUTONOMY_ENTRY_CHARS - withLogged(null, ID, ending, "").slice("## Log\n\n".length).trimEnd().length;
    expect(MAX_AUTONOMY_ENTRY_CHARS).toBe(2_000);
    // a bare `<` takes six characters once it is stored
    for (const fits of ["x".repeat(room), `${"<".repeat(Math.floor(room / 6))}${"x".repeat(room % 6)}`]) expect(add(fits)).toMatchObject({ status: "added", id: ID });
    for (const over of ["x".repeat(room + 1), `${"<".repeat(Math.floor(room / 6))}${"x".repeat(room % 6 + 1)}`]) expect(add(over)).toEqual({ status: "refused",
      condition: "The log entry takes 2001 characters as it would be stored, and the most is 2000.", remedy: { text: "Shorten its text, then retry." } });
  });
});
