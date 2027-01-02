/** an autonomy log's text: each entry reads back whole or as one this build doesn't know, and adding one changes nothing else */
import { describe, expect, it } from "vitest";
import { AUTONOMY_COORDINATES } from "../../../../../../src/lib/autonomy/terms.js";
import { addAutonomyEntry, MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog, type AutonomyEntry } from "../../../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, AT, commit, drawing, ENTRIES, HOSTILE_TEXT, logOf, strangeEntry, withEntry } from "../../../../../fixtures/autonomy-log.js";

type Json = null | string | number | boolean | Json[] | { [member: string]: Json };
type JsonObject = { [member: string]: Json };
const ID = "0a1b2c3d", NEXT = "1b2c3d4e";
const copyOf = (entry: AutonomyEntry): JsonObject => JSON.parse(JSON.stringify(entry)) as JsonObject;
/** a log that holds one object as it is given, and after it an entry that reads */
const storing = (object: unknown): string => withEntry(`## Log\n\n${strangeEntry(ID, JSON.stringify(object))}`, NEXT, ENTRIES.stall);
const notKnown = { entries: [{ ...ENTRIES.stall, id: NEXT }], unknown: [{ id: ID }] };

/** every object in an entry, those in a list included, each with the path to it */
function objectsIn(value: Json, path: readonly string[] = []): { path: readonly string[]; at: JsonObject }[] {
  if (value === null || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap((held, index) => objectsIn(held, [...path, String(index)]));
  return [{ path, at: value }, ...Object.entries(value).flatMap(([member, held]) => objectsIn(held, [...path, member]))];
}
/** the members an entry may go without, by the path to each */
const MAY_LACK: Record<string, readonly string[]> = { reversalMade: ["reverses"], overlap: ["overlap", "overlap.0.uid", "recommendation"], approve: ["completePass"], mergeByGrant: ["evidence"], decisionCommit: ["decision"], findings: ["releasesFixes"] };
const FORMS = Object.entries(ENTRIES) as [keyof typeof ENTRIES, AutonomyEntry][];

describe("an entry of an autonomy log", () => {
  it.each(FORMS)("reads back as it was written: %s", (_name, entry) => {
    expect(parseAutonomyLog(logOf([ID, entry]))).toEqual({ entries: [{ ...entry, id: ID }], unknown: [] });
  });
  it("is a title with its time, its ID, and one object on one line", () => {
    expect(logOf([ID, ENTRIES.closeAbandoned], [NEXT, { ...ENTRIES.signal, text: "Saw <b> and\n<!--." }, new Date("2027-01-01T00:00:00.000Z")])).toBe([
      "## Log", "", "### **Close: abandoned, 2026-12-23 14:05 UTC**", "", "- _Id:_ `0a1b2c3d`", "", '{"type":"close","end":"abandoned"}', "",
      "### **Deviation: signal, 2027-01-01 00:00 UTC**", "", "- _Id:_ `1b2c3d4e`", "",
      '{"type":"deviation","kind":"signal","text":"Saw \\u003cb> and\\n\\u003c!--."}', ""].join("\n"));
  });
  it("holds a merge in the one form that both of its entries have, whichever step released it", () => {
    const digest = ENTRIES.mergeByWord.evidence.method, [head, settings, landed] = [commit("a"), commit("b"), commit("e")];
    const lines = logOf([ID, ENTRIES.mergeByWord], [NEXT, ENTRIES.closeMerged]).split("\n").filter(line => line.startsWith("{"));
    expect(lines).toEqual([
      `{"type":"act","kind":"merge","namedBy":"merge","target":{"repository":"example/project","pullRequest":42,"base":"main","head":"${head}","method":"merge"},"word":"5e6f7a8b","evidence":{"settings":"${settings}","method":"${digest}","paths":14,"size":212,"review":"review-pass-1","checks":1,"hostReview":0,"overlap":6}}`,
      `{"type":"close","landed":{"repository":"example/project","pullRequest":42,"head":"${head}","mergeCommit":"${landed}"}}`]);
  });
  it("keeps the whole of an answer that holds another entry, a section, a rule and an open comment, and the entry after it", () => {
    const answer = answerTo("4d5e6f7a", "go-on", HOSTILE_TEXT);
    expect(parseAutonomyLog(logOf([ID, answer], [NEXT, ENTRIES.mergeAsk]))).toEqual({ entries: [{ ...answer, id: ID }, { ...ENTRIES.mergeAsk, id: NEXT }], unknown: [] });
  });
});

describe("an entry this build does not know", () => {
  it.each(FORMS)("is one with a member too many, at any depth, in the form of: %s", (_name, entry) => {
    for (const { path } of objectsIn(copyOf(entry))) {
      const copy = copyOf(entry), target = objectsIn(copy).find(found => found.path.join() === path.join());
      if (target === undefined) throw new Error("The copy lost an object");
      target.at.addedLater = 1;
      expect(parseAutonomyLog(storing(copy)), path.join(".") || "(root)").toEqual(notKnown);
    }
  });
  it.each(FORMS)("is one with any member missing, but those it may lack, in the form of: %s", (name, entry) => {
    for (const { path, at } of objectsIn(copyOf(entry))) for (const member of Object.keys(at)) {
      const copy = copyOf(entry), target = objectsIn(copy).find(found => found.path.join() === path.join()), where = [...path, member].join(".");
      if (target === undefined) throw new Error("The copy lost an object");
      Reflect.deleteProperty(target.at, member);
      const read = parseAutonomyLog(storing(copy));
      if (MAY_LACK[name]?.includes(where)) expect(read.entries, where).toContainEqual({ ...copy, id: ID });
      else expect(read, where).toEqual(notKnown);
    }
  });
  it.each(["merge-word", "note", "constructor", "__proto__", "toString", "", 7, null])("is one of the type %j", type => {
    expect(parseAutonomyLog(storing({ ...ENTRIES.signal, type }))).toEqual(notKnown);
  });
  it.each([["no object", "The run stopped here."], ["nothing", ""], ["a list", "[]"], ["null", "null"], ["a broken object", '{"type":"close",'],
    ["an object over several lines", JSON.stringify(ENTRIES.closeAbandoned, null, 2)],
    ["two objects", `${JSON.stringify(ENTRIES.closeAbandoned)}\n${JSON.stringify(ENTRIES.closePromoted)}`],
    ["two objects on one line", `${JSON.stringify(ENTRIES.closeAbandoned)}${JSON.stringify(ENTRIES.closePromoted)}`],
    ["words beside its object", `${JSON.stringify(ENTRIES.closeAbandoned)}\n\nAnd more.`],
    ["its object in a comment", `<!-- ${JSON.stringify(ENTRIES.closeAbandoned)} -->`],
    ["a bare comment inside its object", JSON.stringify({ ...ENTRIES.signal, text: "<!-- hidden -->" })]])("is one that holds %s", (_case, body) => {
    expect(parseAutonomyLog(withEntry(`## Log\n\n${strangeEntry(ID, body)}`, NEXT, ENTRIES.stall))).toEqual(notKnown);
  });
  it.each(Object.entries({
    provisionalHeld: { files: [] }, suspended: { coordinates: [] }, signal: { text: "" }, breakOut: { boundary: "push" }, progress: { level: "hands-off" },
    gate: { head: "main" }, overlap: { overlap: [{ workItem: "Sort Exports", paths: ["src/order.ts"] }] }, goOn: { surprise: "" }, end: { grant: "the grant" },
    review: { target: { launch: "the last one" } }, baseMerge: { movement: "none" }, mergeAsk: { request: { ...ENTRIES.mergeAsk.request, method: "fast-forward" } },
    mergeAnswered: { target: { ...ENTRIES.mergeAnswered.target, pullRequest: 0 } }, publish: { target: { ...ENTRIES.publish.target, repository: "project" } },
    mergeByWord: { evidence: { ...ENTRIES.mergeByWord.evidence, paths: -1 } }, decisionCommit: { decision: "the order of groups" }, moved: { clone: "the laptop" }, closeUnchanged: { proof: "clean" },
  } satisfies Partial<Record<keyof typeof ENTRIES, object>>))("is one with a value its member never takes, in the form of: %s", (name, value) => {
    expect(parseAutonomyLog(storing({ ...ENTRIES[name as keyof typeof ENTRIES], ...value }))).toEqual(notKnown);
  });
  it("is one that recommends something, in every form but a break-out", () => {
    for (const [name, entry] of FORMS) {
      const recommending = { ...entry, recommendation: "Leave it out." }, read = parseAutonomyLog(storing(recommending));
      if (entry.type === "stop" && entry.kind === "break-out") expect(read.entries, name).toContainEqual({ ...recommending, id: ID });
      else expect(read, name).toEqual(notKnown);
    }
    expect(parseAutonomyLog(storing({ ...ENTRIES.breakOut, recommendation: "" }))).toEqual(notKnown);
  });
  it("is a suspension that names anything but what can suspend a grant, and one that names any of those is known", () => {
    for (const name of AUTONOMY_COORDINATES) expect(parseAutonomyLog(storing({ ...ENTRIES.suspended, coordinates: [name] })), name)
      .toEqual({ entries: [{ ...ENTRIES.suspended, coordinates: [name], id: ID }, { ...ENTRIES.stall, id: NEXT }], unknown: [] });
    for (const name of ["pass-ceiling", "plan", "Owner", "the base branch"]) expect(parseAutonomyLog(storing({ ...ENTRIES.suspended, coordinates: ["owner", name] })), name)
      .toEqual(notKnown);
  });
  it("is an act with both a generation and a merge word, or with neither, and any act but a merge with a word", () => {
    const word = "5e6f7a8b", generation = "2b3c4d5e";
    for (const object of [{ ...ENTRIES.mergeByWord, generation }, { ...ENTRIES.mergeByGrant, generation: undefined }, { ...ENTRIES.commit, word },
      { ...ENTRIES.commit, generation: undefined, word }, { ...ENTRIES.mergeAnswered, generation: undefined, word }])
      expect(parseAutonomyLog(storing(object))).toEqual(notKnown);
  });
  it("is one without an ID, and each of two that share one", () => {
    const object = JSON.stringify(ENTRIES.closeAbandoned), named = strangeEntry(ID, object);
    expect(parseAutonomyLog(`## Log\n\n### **Close**\n\n${object}\n\n${named}\n${named}\n${strangeEntry(NEXT, object)}`))
      .toEqual({ entries: [{ ...ENTRIES.closeAbandoned, id: NEXT }], unknown: [{ id: null }, { id: ID }, { id: ID }] });
  });
});

describe("adding an entry to an autonomy log", () => {
  const held = strangeEntry(ID, "{}"), heldEnd = held.trimEnd();
  it.each([["nothing in its section", "## Log\n\n", ""], ["no line end at all", `## Log\n\n${heldEnd}`, ""], ["blank lines at its end", `## Log\n\n${held}\n\n`, ""],
    ["an entry this build does not know", `## Log\n\n${strangeEntry(ID, '{"type":"merge-word","head":"x"}')}`, ""],
    ["Windows line ends", `# Autonomy Log\r\n\r\n## Log\r\n\r\n${held.replaceAll("\n", "\r\n")}`, ""],
    ["text around its entries", `Notes.\n\n## Log\n\n${held}\n`, "## Elsewhere\n\n### **Not an entry**\n"],
    ["a rule after its entries", `## Log\n\n${held}`, "---\n\nNotes."], ["no section yet", "# Autonomy Log\n", ""]])("changes no byte of a log with %s", (_case, before, after) => {
    const added = withEntry(before + after, NEXT, ENTRIES.stall), alone = logOf([NEXT, ENTRIES.stall]).slice("## Log\n\n".length).trimEnd();
    expect(added.startsWith(before) && added.endsWith(after)).toBe(true);
    expect(added.slice(before.length, added.length - after.length).replace("## Log", "").trim()).toBe(alone);
    expect(parseAutonomyLog(added).entries).toEqual([{ ...ENTRIES.stall, id: NEXT }]);
  });
  it("takes 2,000 characters as stored, title and ID included, and refuses one more", () => {
    const empty = logOf([ID, { ...ENTRIES.signal, text: "x" }]).slice("## Log\n\n".length, -1).length - 1, room = MAX_AUTONOMY_ENTRY_CHARS - empty;
    expect(MAX_AUTONOMY_ENTRY_CHARS).toBe(2_000);
    const add = (text: string) => addAutonomyEntry(null, { ...ENTRIES.signal, text }, { at: AT, random: drawing(ID) });
    // the escaped form is what is stored, so a bare `<` takes six
    for (const fits of ["x".repeat(room), `${"<".repeat(Math.floor(room / 6))}${"x".repeat(room % 6)}`]) expect(add(fits)).toMatchObject({ status: "added", id: ID });
    for (const over of ["x".repeat(room + 1), `${"<".repeat(Math.floor(room / 6))}${"x".repeat(room % 6 + 1)}`]) expect(add(over)).toEqual({ status: "refused",
      condition: "The log entry takes 2001 characters as it would be stored, and the most is 2000.", remedy: { text: "Shorten its text, then retry." } });
  });
  it("has room for the evidence of a merge into a base branch with the longest name", () => {
    const entry = { ...ENTRIES.mergeByWord, target: { ...ENTRIES.mergeByWord.target, repository: `${"o".repeat(39)}/${"r".repeat(100)}`, base: "b".repeat(244),
      head: "a".repeat(64) }, evidence: { ...ENTRIES.mergeByWord.evidence, settings: "b".repeat(64), review: "r".repeat(128) } };
    expect(parseAutonomyLog(logOf([ID, entry])).entries).toEqual([{ ...entry, id: ID }]);
  });
  it("draws an ID the log does not hold", () => {
    const log = logOf([ID, ENTRIES.stall]), added = addAutonomyEntry(log, ENTRIES.signal, { at: AT, random: drawing(ID) });
    expect(added).toMatchObject({ status: "added", id: "0a1b2c3e" });
  });
  it("fails where the log would hide the entry", () => {
    expect(() => addAutonomyEntry("## Log\n\n<!-- left open\n", ENTRIES.stall, { at: AT, random: drawing(ID) })).toThrow("hides the entry");
  });
});
