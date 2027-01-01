/** the log as it is shown: each entry with its time, each act with its grant, and nothing left out */
import { describe, expect, it } from "vitest";
import { listLogEntries } from "../../../../src/lib/autonomy/log-entries.js";
import { ENTRIES, GRANT, HOSTILE_TEXT, logOf, strangeEntry } from "../../../fixtures/autonomy-log.js";

const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;

describe("a log's entries", () => {
  it("are none where there is no log", () => { for (const log of [null, "", "## Log\n"]) expect(listLogEntries(log)).toEqual([]); });
  it("stand in the order they are stored, each with the time in its title", () => {
    const shown = listLogEntries(logOf([SECOND, ENTRIES.given, new Date("2026-12-23T09:30:00Z")], [FIRST, { ...ENTRIES.signal, text: HOSTILE_TEXT }, new Date("2026-12-22T23:59:00Z")]));
    expect(shown.map(({ id, at }) => ({ id, at }))).toEqual([{ id: SECOND, at: "2026-12-23 09:30 UTC" }, { id: FIRST, at: "2026-12-22 23:59 UTC" }]);
    expect(shown.map(({ entry }) => entry)).toEqual([{ ...ENTRIES.given, id: SECOND }, { ...ENTRIES.signal, text: HOSTILE_TEXT, id: FIRST }]);
  });
  it("name the grant that an act was released under, whatever has become of it", () => {
    const act = { ...ENTRIES.review, generation: FIRST }, log = logOf([FIRST, ENTRIES.given], [SECOND, act], [THIRD, ENTRIES.ended], ["44444444", act], ["55555555", ENTRIES.commit], ["66666666", ENTRIES.mergeByWord]);
    expect(listLogEntries(log).map(({ id, grant }) => [id, grant])).toEqual([[FIRST, undefined], [SECOND, GRANT], [THIRD, undefined], ["44444444", GRANT], ["55555555", null], ["66666666", undefined]]);
  });
  it("keep their place and their text where this build can't read them", () => {
    const newer = strangeEntry(SECOND, '{"type":"merge-word","head":"x"}'), log = `${logOf([FIRST, ENTRIES.given])}\n${newer}\n${strangeEntry(THIRD, "words alone")}`;
    expect(listLogEntries(log)).toMatchObject([{ id: FIRST, entry: { kind: "given" } }, { id: SECOND, at: null, entry: null, text: newer.trim() }, { id: THIRD, entry: null }]);
  });
  it("are both given as unread where two hold one ID", () => {
    const one = logOf([FIRST, ENTRIES.given]);
    expect(listLogEntries(`${one}\n${one.slice(one.indexOf("###"))}`)).toMatchObject([{ id: FIRST, entry: null }, { id: FIRST, entry: null }]);
  });
  it("come with whatever else the log holds, its own headings apart", () => {
    const log = `${logOf([FIRST, ENTRIES.given])}\n<!-- a person's remark -->\n\n## Elsewhere\n\nWords that no entry holds.\n`;
    expect(listLogEntries(log).slice(1)).toEqual([{ id: null, at: null, entry: null, text: expect.stringContaining("a person's remark") as string }]);
    expect(listLogEntries(log)[1]?.text).toContain("Words that no entry holds.");
  });
});
