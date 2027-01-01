/** the entries that record a merge: each reads back from a log as it was written, and anything else is set apart as unknown */
import { describe, expect, it } from "vitest";
import { parseAutonomyLog, type AutonomyEntry } from "../../../../../../src/lib/store/kinds/autonomy-log/index.js";
import { CLONE, commitOf, errandLog, foreignEntry, LONGEST_BRANCH, MERGE_ENTRIES, withLogged } from "../../../../../fixtures/merge-word-log.js";

type Json = null | string | number | boolean | Json[] | { [member: string]: Json };
type JsonObject = { [member: string]: Json };
const ID = "0a1b2c3d", NEXT = "1b2c3d4e";
const { word, ending, mergeByWord, mergeByGrant, mergeAnswered, landed } = MERGE_ENTRIES;
const FORMS = Object.entries(MERGE_ENTRIES) as [keyof typeof MERGE_ENTRIES, AutonomyEntry][];
const copyOf = (entry: AutonomyEntry): JsonObject => JSON.parse(JSON.stringify(entry)) as JsonObject;
/** a log that holds one object as it is given, and after it an entry that reads */
const storing = (object: unknown): string => withLogged(`## Log\n\n${foreignEntry(ID, JSON.stringify(object))}`, NEXT, ending);
const notKnown = { entries: [{ ...ending, id: NEXT }], unknown: [{ id: ID }] };
const known = (object: object) => ({ entries: [{ ...object, id: ID }, { ...ending, id: NEXT }], unknown: [] });

/** every object in an entry, each with the path to it */
function objectsIn(value: Json, path: readonly string[] = []): { path: readonly string[]; at: JsonObject }[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [];
  return [{ path, at: value }, ...Object.entries(value).flatMap(([member, held]) => objectsIn(held, [...path, member]))];
}
/** a copy of an entry with one of its objects changed */
function changedAt(entry: AutonomyEntry, path: readonly string[], change: (at: JsonObject) => void): JsonObject {
  const copy = copyOf(entry), found = objectsIn(copy).find(object => object.path.join() === path.join());
  if (found === undefined) throw new Error("The copy lost an object");
  change(found.at);
  return copy;
}

describe("an entry that records a merge", () => {
  it.each(FORMS)("reads back as it was written: %s", (_name, entry) => {
    expect(parseAutonomyLog(errandLog([ID, entry]))).toEqual({ entries: [{ ...entry, id: ID }], unknown: [] });
  });
  it("reads back with the longest branch names a host takes, in every form that names one", () => {
    expect(LONGEST_BRANCH).toHaveLength(244);
    const named = [{ ...word, branch: LONGEST_BRANCH, base: LONGEST_BRANCH },
      ...[mergeByWord, mergeByGrant].map(act => ({ ...act, target: { ...act.target, repository: `${"o".repeat(39)}/${"r".repeat(100)}`, base: LONGEST_BRANCH } }))];
    for (const entry of named) expect(parseAutonomyLog(errandLog([ID, entry]))).toEqual({ entries: [{ ...entry, id: ID }], unknown: [] });
  });
  it("is stored as one object on one line, with its members in one order", () => {
    const [head, settings, mergeCommit] = [commitOf("a"), commitOf("b"), commitOf("e")], { policy, terms } = word, { method } = mergeByWord.evidence;
    const text = errandLog([ID, word], [NEXT, ending], ["2c3d4e5f", mergeByWord], ["3d4e5f6a", landed]);
    expect(text.split("\n").filter(line => line.startsWith("{"))).toEqual([
      `{"type":"merge-word","entry":"word","clone":"${CLONE}","head":"${head}","branch":"chore/tidy-imports","base":"main","method":"merge","policy":"${policy}","terms":"${terms}","endings":["1a2b3c4d"]}`,
      `{"type":"merge-word","entry":"ending","clone":"${CLONE}"}`,
      `{"type":"act","kind":"merge","namedBy":"arc review resolve","target":{"repository":"example/project","pullRequest":42,"base":"main","head":"${head}","method":"merge"},"word":"5e6f7a8b","evidence":{"settings":"${settings}","method":"${method}","paths":14,"size":212,"review":"review-pass-1","checks":1,"hostReview":0,"overlap":6}}`,
      `{"type":"close","landed":{"repository":"example/project","pullRequest":42,"head":"${head}","mergeCommit":"${mergeCommit}"}}`]);
  });
  it("keeps a bare comment in a branch name from hiding the entry after it", () => {
    const entry = { ...word, branch: "fix/<!--open" }, log = errandLog([ID, entry], [NEXT, ending]);
    expect(log).not.toContain("<");
    expect(parseAutonomyLog(log)).toEqual(known(entry));
  });
});

describe("an entry this build does not know", () => {
  it.each(FORMS)("is one with a member too many, at any depth, in the form of: %s", (_name, entry) => {
    for (const { path } of objectsIn(copyOf(entry)))
      expect(parseAutonomyLog(storing(changedAt(entry, path, at => { at.addedLater = 1; }))), path.join(".") || "(root)").toEqual(notKnown);
  });
  it.each(FORMS)("is one with any member missing, in the form of: %s", (name, entry) => {
    for (const { path, at } of objectsIn(copyOf(entry))) for (const member of Object.keys(at)) {
      const where = [...path, member].join("."), copy = changedAt(entry, path, object => { Reflect.deleteProperty(object, member); });
      // a merge the person answered for in a granted run has no evidence, and is the one form that may lack a member
      expect(parseAutonomyLog(storing(copy)), where).toEqual(name === "mergeByGrant" && where === "evidence" ? known(copy) : notKnown);
    }
  });
  it.each(["stop", "answer", "deviation", "change", "note", "constructor", "__proto__", "toString", "", 7, null])("is one of the type %j", type => {
    expect(parseAutonomyLog(storing({ ...ending, type }))).toEqual(notKnown);
  });
  it.each([
    ["a stop", { type: "stop", kind: "design", boundary: null, reason: "A choice is open.", level: "merge-ready", head: commitOf("a"), imposedBy: "arc", decision: true }],
    ["a change to a grant", { type: "change", kind: "given", grant: "1a2b3c4d", verb: "arc autonomy set", reason: "The person said so." }],
    ["an act other than a merge", { type: "act", kind: "commit", namedBy: "publish", target: { parent: commitOf("a") }, generation: "2b3c4d5e" }],
    ["an end other than a landing", { type: "close", end: "abandoned" }],
  ])("is %s", (_case, object) => { expect(parseAutonomyLog(storing(object))).toEqual(notKnown); });
  it.each([["no object", "The person said yes."], ["nothing", ""], ["a list", "[]"], ["null", "null"], ["a broken object", '{"type":"merge-word",'],
    ["an object over several lines", JSON.stringify(ending, null, 2)], ["two objects", `${JSON.stringify(ending)}\n${JSON.stringify(ending)}`],
    ["words beside its object", `${JSON.stringify(ending)}\n\nAnd more.`], ["its object in a comment", `<!-- ${JSON.stringify(ending)} -->`],
    ["a bare comment inside its object", JSON.stringify({ ...word, branch: "<!-- hidden -->" })]])("is one that holds %s", (_case, body) => {
    expect(parseAutonomyLog(withLogged(`## Log\n\n${foreignEntry(ID, body)}`, NEXT, ending))).toEqual(notKnown);
  });
  it.each<[string, object]>([
    ["a word that lists no ending", { ...word, endings: [] }], ["a word that lists something other than an entry", { ...word, endings: ["1a2b3c4d", "the gate"] }],
    ["a word for something other than a commit", { ...word, head: "main" }], ["a word on no branch", { ...word, branch: "" }], ["a word into no branch", { ...word, base: "" }],
    ["a word with a method no host has", { ...word, method: "fast-forward" }], ["a word with a policy that is no digest", { ...word, policy: commitOf("a") }],
    ["a word with terms that are no digest", { ...word, terms: "sha256:abc" }], ["an ending of a clone without an ID", { ...ending, clone: "the laptop" }],
    ["a merge of no pull request", { ...mergeByWord, target: { ...mergeByWord.target, pullRequest: 0 } }],
    ["a merge in a repository without an owner", { ...mergeByWord, target: { ...mergeByWord.target, repository: "project" } }],
    ["a merge with a count below zero", { ...mergeByWord, evidence: { ...mergeByWord.evidence, paths: -1 } }],
    ["a merge nothing names", { ...mergeByWord, namedBy: "" }], ["a merge on a word that is no entry", { ...mergeByWord, word: "the word" }],
    ["a landing on no commit", { ...landed, landed: { ...landed.landed, mergeCommit: "main" } }],
  ])("is %s", (_case, object) => { expect(parseAutonomyLog(storing(object))).toEqual(notKnown); });
  it("is a merge that names both a word and a generation, or neither", () => {
    const generation = "2b3c4d5e", released = "5e6f7a8b";
    for (const object of [{ ...mergeByWord, generation }, { ...mergeByGrant, word: released }, { ...mergeAnswered, word: released }, { ...mergeByWord, word: undefined }])
      expect(parseAutonomyLog(storing(object))).toEqual(notKnown);
  });
  it("is a merge on a word without its evidence", () => {
    expect(parseAutonomyLog(storing({ ...mergeByWord, evidence: undefined }))).toEqual(notKnown);
  });
});
