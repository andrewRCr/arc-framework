/** whether a word stands, over logs made by the real writer and read by the real reader */
import { describe, expect, it } from "vitest";
import { addAutonomyEntry, type AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { readErrandLog } from "../../../../src/lib/merge-word/errand-log-read.js";
import { findStandingWord, type StandingWordAnswer, type StandingWordQuestion } from "../../../../src/lib/merge-word/standing-word.js";
import { CLONE, commitOf, drawingFrom, errandLog, foreignEntry, MERGE_ENTRIES, OTHER_CLONE } from "../../../fixtures/merge-word-log.js";

type WordEntry = Extract<AutonomyEntry, { entry: "word" }>;
const { ending, landed, mergeAnswered, mergeByGrant, mergeByWord } = MERGE_ENTRIES;
const E1 = "1a2b3c4d", E2 = "2b3c4d5e", W1 = "4d5e6f70", W2 = "5e6f7081", OTHER = "6f708192";
/** the fixture's word, listing the first ending unless told otherwise */
const word = (other: Partial<WordEntry> = {}): WordEntry => ({ ...MERGE_ENTRIES.word, endings: [E1], ...other });
/** the merge that the fixture's word covers */
const merge = { head: MERGE_ENTRIES.word.head, branch: MERGE_ENTRIES.word.branch, base: MERGE_ENTRIES.word.base };
/** ask about that merge in the clone that wrote the fixture's entries */
const ask = (log: string | null, other: Partial<StandingWordQuestion> = {}): StandingWordAnswer =>
  findStandingWord({ log: readErrandLog(log), conflicted: false, clone: CLONE, merge, ...other });
/** add one entry under the ID given, written at the time given */
function withLoggedAt(log: string | null, id: string, entry: AutonomyEntry, at: Date): string {
  const added = addAutonomyEntry(log, entry, { at, random: drawingFrom(id) });
  if (added.status === "refused") throw new Error(added.condition);
  return added.log;
}

describe("a log that is read whole", () => {
  it("holds no word at all where there is no log", () => {
    expect(ask(null)).toEqual({ status: "none", failed: ["no-word"] });
  });
  it("holds a word that stands where its clone, head, branch and base branch match and it lists every ending", () => {
    expect(ask(errandLog([E1, ending], [W1, word()]))).toEqual({ status: "stands", word: { ...word(), id: W1 } });
  });
  it("holds no standing word where an ending isn't listed, whether it was written before the word or after", () => {
    for (const log of [errandLog([E1, ending], [E2, ending], [W1, word()]), errandLog([E1, ending], [W1, word()], [E2, ending])])
      expect(ask(log)).toEqual({ status: "none", failed: ["unlisted-ending"] });
  });
  it.each([
    ["head", { head: commitOf("c") }, "other-head"], ["branch", { branch: "chore/other" }, "other-branch"], ["base branch", { base: "release" }, "other-base"],
  ] as const)("holds no standing word for another %s, and names that alone", (_part, other, failure) => {
    expect(ask(errandLog([E1, ending], [W1, word()]), { merge: { ...merge, ...other } })).toEqual({ status: "none", failed: [failure] });
  });
  it("names every part that failed at once", () => {
    const stopped = errandLog([E1, ending], [W1, word()], [E2, ending]), elsewhere = { head: commitOf("c"), branch: "chore/other", base: "release" };
    expect(ask(stopped, { merge: { ...merge, head: elsewhere.head } })).toEqual({ status: "none", failed: ["unlisted-ending", "other-head"] });
    expect(ask(stopped, { merge: elsewhere })).toEqual({ status: "none", failed: ["unlisted-ending", "other-head", "other-branch", "other-base"] });
  });
  it.each([
    ["another clone's word alone", errandLog([E1, ending], [W1, word({ clone: OTHER_CLONE })])],
    ["another clone's word beside its own", errandLog([E1, ending], [W1, word()], [W2, word({ clone: OTHER_CLONE })])],
    ["another clone's ending, which the word lists", errandLog([E1, { ...ending, clone: OTHER_CLONE }], [W1, word()])],
  ])("holds no standing word where the log has %s", (_case, log) => {
    expect(ask(log)).toEqual({ status: "none", failed: ["other-clone"] });
  });
  it("holds no standing word for a second identity in the same directory, whose clone ID is its own", () => {
    expect(ask(errandLog([E1, ending], [W1, word()]), { clone: OTHER_CLONE })).toEqual({ status: "none", failed: ["other-clone"] });
  });
  it("names another clone's ending beside the word that isn't there", () => {
    expect(ask(errandLog([E1, { ...ending, clone: OTHER_CLONE }]))).toEqual({ status: "none", failed: ["no-word", "other-clone"] });
  });
});

describe("a log that holds two words", () => {
  const both = [E1, E2], old = commitOf("c");
  it("leaves only the one that a later ask gave standing", () => {
    const given = [[E1, ending], [W1, word()], [E2, ending], [W2, word({ endings: both })]] as const;
    for (const log of [errandLog(...given), errandLog(...[...given].reverse())]) expect(ask(log)).toEqual({ status: "stands", word: { ...word({ endings: both }), id: W2 } });
  });
  it.each([
    ["later", word({ head: old }), word({ endings: both, base: "release" }), ["other-base"]],
    ["earlier", word(), word({ endings: both, head: old, branch: "chore/other" }), ["unlisted-ending"]],
  ] as const)("names only what the %s one failed, where that is less", (_which, first, second, failed) => {
    expect(ask(errandLog([E1, ending], [W1, first], [E2, ending], [W2, second]))).toEqual({ status: "none", failed });
  });
  it("names what the one that lists more endings failed, where both failed as much", () => {
    expect(ask(errandLog([E1, ending], [W1, word()], [E2, ending], [W2, word({ endings: both, head: old })]))).toEqual({ status: "none", failed: ["other-head"] });
  });
  it("gives the same answer in either order where nothing else tells the two apart", () => {
    const entries = [[E1, ending], [W1, word({ head: old })], [W2, word({ branch: "chore/other" })]] as const;
    expect(ask(errandLog(...entries))).toEqual(ask(errandLog(...[...entries].reverse())));
  });
});

describe("a log that can't be read whole", () => {
  const given = errandLog([E1, ending], [W1, word()]), possible = { ...word(), id: W1 };
  /** an entry that shows a grant, which this build doesn't know, and one whose ID is no ID */
  const unknown = foreignEntry(OTHER, '{"type":"change","grant":"given"}'), malformed = foreignEntry("not-an-id", JSON.stringify(ending));
  const causes = {
    unreadable: { cause: "unreadable", reason: expect.stringContaining("comment") },
    conflict: { cause: "open-conflict" },
    unknown: { cause: "unknown-entry", entries: [{ id: OTHER }] },
    malformed: { cause: "malformed-entry", entries: [expect.objectContaining({ title: "Something else" })] },
  };
  it("gives no verdict and no word where none of it can be read", () => {
    expect(ask(given.replace("### ", "<!-- left open\n\n### "))).toEqual({ status: "no-verdict", causes: [causes.unreadable], possible: null });
  });
  it.each([
    ["an open conflict", given, { conflicted: true }, [causes.conflict]],
    ["an unknown entry", `${given}\n${unknown}`, {}, [causes.unknown]],
    ["a malformed entry", `${given}\n${malformed}`, {}, [causes.malformed]],
    ["all three at once", `${given}\n${unknown}\n${malformed}`, { conflicted: true }, [causes.conflict, causes.unknown, causes.malformed]],
  ])("gives no verdict for %s, names each cause, and gives the word that is still possible", (_case, log, other, named) => {
    expect(ask(log, other)).toEqual({ status: "no-verdict", causes: named, possible });
  });
  it.each([
    ["no word", errandLog([E1, ending]), merge],
    ["only a word that an ending stops", errandLog([E1, ending], [W1, word()], [E2, ending]), merge],
    ["only a word for another head", given, { ...merge, head: commitOf("c") }],
  ])("gives no verdict and no word where it can read %s", (_case, log, asked) => {
    expect(ask(`${log}\n${unknown}`, { merge: asked })).toEqual({ status: "no-verdict", causes: [causes.unknown], possible: null });
  });
  it.each([
    ["isn't in the log", errandLog([E1, ending], [W1, word({ endings: [E1, OTHER] })])],
    ["belongs to a merge that was admitted", errandLog([E1, ending], [OTHER, mergeByWord], [W1, word({ endings: [E1, OTHER] })])],
    ["belongs to another word", errandLog([E1, ending], [OTHER, word({ head: commitOf("c") })], [W1, word({ endings: [E1, OTHER] })])],
  ])("gives no verdict where an ID the word lists %s, names it, and gives the word", (_case, log) => {
    expect(ask(log)).toEqual({ status: "no-verdict", causes: [{ cause: "missing-ending", endings: [OTHER] }], possible: { ...word({ endings: [E1, OTHER] }), id: W1 } });
  });
  it("names a missing ending of any word still possible, once, and gives the word that lists more", () => {
    const log = errandLog([E1, ending], [W1, word({ endings: [E1, E2] })], [W2, word({ endings: [E1, E2, OTHER] })]);
    expect(ask(log)).toEqual({ status: "no-verdict", causes: [{ cause: "missing-ending", endings: [E2, OTHER] }], possible: { ...word({ endings: [E1, E2, OTHER] }), id: W2 } });
  });
  it("isn't held up by a missing ending of a word that is ruled out anyway", () => {
    const old = word({ head: commitOf("c"), endings: [E1, OTHER] });
    expect(ask(errandLog([E1, ending], [W1, old]))).toEqual({ status: "none", failed: ["other-head"] });
    expect(ask(errandLog([E1, ending], [W1, old], [E2, ending], [W2, word({ endings: [E1, E2] })]))).toMatchObject({ status: "stands", word: { id: W2 } });
  });
});

describe("what ends no word", () => {
  it("is a merge that was admitted or a landing, of any kind", () => {
    const log = errandLog([E1, ending], [W1, word()], [E2, mergeByWord], [W2, mergeByGrant], [OTHER, mergeAnswered], ["708192a3", landed]);
    expect(ask(log)).toMatchObject({ status: "stands", word: { id: W1 } });
  });
  it("is the time in a title: a listed ending may be later than the word, and one not listed may be earlier", () => {
    const at = (day: string): Date => new Date(`2026-12-${day}T09:00:00.000Z`);
    const written = withLoggedAt(withLoggedAt(null, W1, word(), at("10")), E1, ending, at("20"));
    expect(ask(written)).toMatchObject({ status: "stands", word: { id: W1 } });
    expect(ask(withLoggedAt(written, E2, ending, at("05")))).toEqual({ status: "none", failed: ["unlisted-ending"] });
  });
});
