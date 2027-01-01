/** reading an Errand's log: what can't be read at all, what is malformed and what is unknown are three answers, and the rest is read beside them */
import { describe, expect, it } from "vitest";
import { readErrandLog } from "../../../../src/lib/merge-word/errand-log-read.js";
import { parseAutonomyLog } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { readEntryList } from "../../../../src/lib/store/kinds/entry-list.js";
import { errandLog, foreignEntry, MERGE_ENTRIES, withLogged } from "../../../fixtures/merge-word-log.js";

const ID = "0a1b2c3d", NEXT = "1b2c3d4e", THIRD = "2c3d4e5f", { word, ending, mergeByWord, landed } = MERGE_ENTRIES;
const KIND = "work-item/autonomy-log";
/** an entry whose ID line holds something that is no ID */
const misnamed = foreignEntry("not-an-id", JSON.stringify(ending));
/** an entry of a type only another build knows */
const newer = foreignEntry(THIRD, '{"type":"stop","kind":"design"}');
const readable = [{ ...word, id: ID }, { ...ending, id: NEXT }];
/** two entries that read, with others between them */
const between = (...entries: readonly string[]): string => withLogged(`${errandLog([ID, word])}\n${entries.join("\n")}`, NEXT, ending);

describe("reading an Errand's log", () => {
  it("gives every entry of a log it reads whole, and none where there is no log or no entry", () => {
    expect(readErrandLog(errandLog([ID, word], [NEXT, ending]))).toEqual({ status: "read", entries: readable, malformed: [], unknown: [] });
    for (const none of [null, "", "## Log\n", "# Autonomy Log\n"]) expect(readErrandLog(none)).toEqual({ status: "read", entries: [], malformed: [], unknown: [] });
  });
  it("names an entry it does not know by its ID, and reads the rest", () => {
    expect(readErrandLog(between(newer))).toEqual({ status: "read", entries: readable, malformed: [], unknown: [{ id: THIRD }] });
  });
  it("names an entry without an ID as unknown, by no ID", () => {
    expect(readErrandLog(between(`### **Something else**\n\n${JSON.stringify(ending)}\n`)))
      .toEqual({ status: "read", entries: readable, malformed: [], unknown: [{ id: null }] });
  });
  it("names a malformed entry by its title where its ID can't be read, never as unknown, and reads the rest", () => {
    expect(readErrandLog(between(misnamed))).toEqual({ status: "read", entries: readable, unknown: [], malformed: [{ section: "Log", title: "Something else",
      reason: expect.stringContaining("Invalid Id entry value: not-an-id"), bytes: misnamed.trimEnd() }] });
  });
  it("names a malformed entry by its ID where it has one too", () => {
    const named = misnamed.replace("`not-an-id`", `\`not-an-id\`\n- _Id:_ \`${THIRD}\``);
    expect(readErrandLog(between(named))).toMatchObject({ status: "read", entries: readable, unknown: [], malformed: [{ id: THIRD }] });
  });
  it("tells a malformed entry from an unknown one in the same log", () => {
    expect(readErrandLog(between(newer, misnamed))).toMatchObject({ status: "read", entries: readable, unknown: [{ id: THIRD }], malformed: [{ title: "Something else" }] });
  });
  it("gives nothing but the reason for a log it can't read at all", () => {
    const repeated = foreignEntry(THIRD, JSON.stringify(ending));
    expect(readErrandLog(between(misnamed, repeated, repeated))).toEqual({ status: "unreadable",
      reason: expect.stringMatching(/Invalid Id entry value: not-an-id.*Duplicate entry identity 2c3d4e5f/u) });
  });
  it("can't read a log at all where a comment left open outside its entries hides the rest, since an ending could be there", () => {
    const log = errandLog([ID, word], [NEXT, ending]), at = log.indexOf("### ", log.indexOf("### ") + 1);
    expect(readErrandLog(`${log.slice(0, at)}---\n\n<!-- left open\n\n${log.slice(at)}`)).toEqual({ status: "unreadable", reason: expect.stringContaining("comment") });
  });
  it("never reads a log as whole where a comment left open straight after an entry hides the rest", () => {
    const log = errandLog([ID, word], [NEXT, ending]), at = log.indexOf("### ", log.indexOf("### ") + 1);
    // the open comment belongs to the entry before it, which is then one no build would write
    expect(readErrandLog(`${log.slice(0, at)}<!-- left open\n\n${log.slice(at)}`)).toEqual({ status: "read", entries: [], malformed: [], unknown: [{ id: ID }] });
  });
  it("can't read a log at all where a closed comment holds a whole entry", () => {
    const log = errandLog([ID, word], [NEXT, ending]), at = log.indexOf("### ", log.indexOf("### ") + 1);
    expect(readErrandLog(`${log.slice(0, at)}<!--\n${log.slice(at)}-->\n`)).toMatchObject({ status: "unreadable" });
  });
  it("gives the same entries whatever order they stand in", () => {
    const entries = [[ID, word], [NEXT, ending], [THIRD, mergeByWord], ["3d4e5f6a", landed]] as const, first = readErrandLog(errandLog(...entries));
    if (first.status !== "read") throw new Error(first.reason);
    expect(first.entries).toHaveLength(4);
    for (const order of permutations(entries)) {
      const again = readErrandLog(errandLog(...order));
      expect(again).toMatchObject({ status: "read", malformed: [], unknown: [] });
      expect(again.status === "read" && [...again.entries].sort((one, other) => one.id.localeCompare(other.id))).toEqual(first.entries);
    }
  });
});

describe("the layer that each answer comes from", () => {
  const repeated = foreignEntry(THIRD, JSON.stringify(ending)), twice = between(repeated, repeated);
  it("is the entry list for a malformed entry, which the parser alone would call unknown", () => {
    expect(readEntryList(between(misnamed), KIND)).toMatchObject({ success: true, data: { malformed: [{ title: "Something else" }] } });
    expect(parseAutonomyLog(between(misnamed)).unknown).toEqual([{ id: null }]);
  });
  it("is the parser for an unknown entry, which the entry list takes as any other", () => {
    expect(readEntryList(between(newer), KIND)).toMatchObject({ success: true, data: { malformed: [], entries: [{ id: ID }, { id: THIRD }, { id: NEXT }] } });
    expect(parseAutonomyLog(between(newer)).unknown).toEqual([{ id: THIRD }]);
  });
  it("is the parser for two entries with one ID, which the entry list refuses only beside a malformed entry", () => {
    expect(readEntryList(twice, KIND)).toMatchObject({ success: true, data: { malformed: [] } });
    expect(readErrandLog(twice)).toEqual({ status: "read", entries: readable, malformed: [], unknown: [{ id: THIRD }, { id: THIRD }] });
    expect(readEntryList(between(repeated, misnamed, repeated), KIND)).toMatchObject({ success: false });
    expect(parseAutonomyLog(between(repeated, misnamed, repeated))).toEqual({ entries: readable, unknown: [{ id: THIRD }, { id: null }, { id: THIRD }] });
  });
});

/** every order of a list */
function permutations<Item>(items: readonly Item[]): Item[][] {
  return items.length < 2 ? [[...items]] : items.flatMap((item, index) => permutations(items.filter((_, other) => other !== index)).map(rest => [item, ...rest]));
}
