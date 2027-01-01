/** what a log says is still owed, whatever order its entries stand in and whatever their titles say */
import { describe, expect, expectTypeOf, it } from "vitest";
import { readAutonomyLog, type AutonomyLogReading } from "../../../../src/lib/autonomy/log-reading.js";
import { ENTRY_CONFIGS } from "../../../../src/lib/store/index.js";
import { mergeEntryText } from "../../../../src/lib/store/concurrency/index.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, AT, ENTRIES, GRANT, logOf, strangeEntry, withEntry } from "../../../fixtures/autonomy-log.js";

const [FIRST, SECOND, THIRD, FOURTH] = ["11111111", "22222222", "33333333", "44444444"] as const;
const NO_FACTS = { unansweredStops: [], owedDecisions: [], reversals: [], endedGrants: [], openSuspensions: [], showsGrant: false };
const NOTHING = { status: "whole", ...NO_FACTS };
const logged = <Entry extends AutonomyEntry>(id: string, entry: Entry): Entry & { id: string } => ({ ...entry, id });

/** merge two changed copies of a log as a sync does */
function merged(base: string, current: string, incoming: string): string {
  const side = { ref: "side", writer: "andrew", date: "2026-12-23T00:00:00.000Z" };
  const { content, conflicts } = mergeEntryText({ record: { kind: "work-item/autonomy-log", owner: { type: "work-item", name: "tidy-imports" } } as never,
    base, baseVersion: null, current, incoming, currentLabel: side as never, incomingLabel: side as never }, ENTRY_CONFIGS["work-item/autonomy-log"]);
  expect(conflicts).toEqual([]);
  return content;
}

describe("what a log says is owed", () => {
  it.each([["no log", null], ["an empty one", ""], ["a log with no entries", "## Log\n"]])("is nothing for %s", (_case, log) => {
    expect(readAutonomyLog(log)).toEqual(NOTHING);
  });
  it("is each stop until an answer names it, and an answer to one leaves the other", () => {
    const stops = logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.mergeAsk]);
    expect(readAutonomyLog(stops)).toEqual({ ...NOTHING, unansweredStops: [logged(FIRST, ENTRIES.breakOut), logged(SECOND, ENTRIES.mergeAsk)] });
    for (const choice of ["go-on", "approve", "resume"] as const) expect(readAutonomyLog(withEntry(stops, THIRD, answerTo(FIRST, choice))))
      .toEqual({ ...NOTHING, unansweredStops: [logged(SECOND, ENTRIES.mergeAsk)] });
    expect(readAutonomyLog(withEntry(stops, THIRD, answerTo(FOURTH)))).toMatchObject({ unansweredStops: [{ id: FIRST }, { id: SECOND }] });
  });
  it("is each provisional decision until it is confirmed or reversed, and no other answer settles it", () => {
    const decided = logOf([SECOND, ENTRIES.provisional], [THIRD, ENTRIES.provisionalHeld]), held = logged(THIRD, ENTRIES.provisionalHeld);
    expect(readAutonomyLog(decided)).toEqual({ ...NOTHING, owedDecisions: [logged(SECOND, ENTRIES.provisional), held] });
    for (const entry of [answerTo(SECOND, "go-on"), { ...ENTRIES.end, to: SECOND }]) expect(readAutonomyLog(withEntry(decided, FIRST, entry)))
      .toMatchObject({ owedDecisions: [{ id: SECOND }, { id: THIRD }] });
    expect(readAutonomyLog(withEntry(decided, FIRST, answerTo(SECOND, "confirm")))).toEqual({ ...NOTHING, owedDecisions: [held] });
    expect(readAutonomyLog(withEntry(decided, FIRST, answerTo(SECOND, "reverse")))).toMatchObject({ owedDecisions: [held], reversals: [{ of: SECOND }] });
  });
  it("gives each reversal with what was done about it, or nothing yet", () => {
    const reverse = answerTo(FIRST, "reverse"), made = { ...ENTRIES.reversalMade, reverses: FIRST };
    const log = withEntry(logOf([FIRST, ENTRIES.provisional], [SECOND, reverse]), THIRD, ENTRIES.correction);
    const reversal = { of: FIRST, decision: logged(FIRST, ENTRIES.provisional), answers: [logged(SECOND, reverse)], done: [] };
    expect(readAutonomyLog(log)).toEqual({ ...NOTHING, reversals: [reversal] });
    expect(readAutonomyLog(withEntry(log, FOURTH, made))).toEqual({ ...NOTHING, reversals: [{ ...reversal, done: [logged(FOURTH, made)] }] });
  });
  it("keeps a reversal of a decision it can't read", () => {
    const log = logOf([SECOND, answerTo(FIRST, "reverse")]);
    expect(readAutonomyLog(log)).toMatchObject({ reversals: [{ of: FIRST, decision: null }] });
  });
  it("lets two answers to one question both stand", () => {
    const stopped = logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.provisional]), end = { ...ENTRIES.end, to: FIRST };
    const log = [[THIRD, end], [FOURTH, answerTo(FIRST)], ["55555555", answerTo(SECOND, "confirm")], ["66666666", answerTo(SECOND, "reverse")]] as const;
    expect(readAutonomyLog(log.reduce((text, [id, entry]) => withEntry(text, id, entry), stopped)))
      .toMatchObject({ unansweredStops: [], owedDecisions: [], endedGrants: [GRANT], reversals: [{ of: SECOND, answers: [{ id: "66666666" }], done: [] }] });
  });
  it("names each grant the log ends, once", () => {
    const other = { ...ENTRIES.ended, grant: "0f0f0f0f" };
    expect(readAutonomyLog(logOf([FIRST, ENTRIES.ended], [SECOND, other], [THIRD, ENTRIES.end]))).toMatchObject({ endedGrants: ["0f0f0f0f", GRANT] });
    expect(readAutonomyLog(logOf([FIRST, ENTRIES.given], [SECOND, ENTRIES.suspended], [THIRD, ENTRIES.mergeWithdrawn], [FOURTH, ENTRIES.goOn]))).toMatchObject({ endedGrants: [] });
  });
  it("is each suspension of a grant until a resume names it, and a resume of one leaves the other", () => {
    const log = logOf([SECOND, ENTRIES.suspended], [FIRST, { ...ENTRIES.suspended, grant: "0f0f0f0f", coordinates: ["concern"] }], [THIRD, answerTo(SECOND, "resume")]);
    const first = logged(FIRST, { ...ENTRIES.suspended, grant: "0f0f0f0f", coordinates: ["concern"] }), second = logged(SECOND, ENTRIES.suspended);
    expect(readAutonomyLog(log)).toMatchObject({ openSuspensions: [first, second] });
    expect(readAutonomyLog(withEntry(log, FOURTH, { ...ENTRIES.resumed, answers: SECOND }))).toMatchObject({ openSuspensions: [first] });
    expect(readAutonomyLog(withEntry(log, FOURTH, { ...ENTRIES.resumed, answers: THIRD }))).toMatchObject({ openSuspensions: [first, second] });
  });
  it("shows that the work had a grant by a change to one alone", () => {
    const { given, ended, mergeWithdrawn, suspended, resumed, moved, ...others } = ENTRIES;
    for (const entry of [given, ended, mergeWithdrawn, suspended, resumed, moved]) expect(readAutonomyLog(logOf([FIRST, entry])), entry.kind).toMatchObject({ showsGrant: true });
    for (const [name, entry] of Object.entries(others)) expect(readAutonomyLog(logOf([FIRST, entry])), name).toMatchObject({ showsGrant: false });
  });
});

describe("the order of what is owed", () => {
  const [opened, one, two, three] = ["00000000", "aaaaaaaa", "bbbbbbbb", "cccccccc"] as const;
  const stops = (...ids: readonly string[]): string => logOf(...ids.map(id => [id, ENTRIES.breakOut] as const));
  it("is the same whether two clones synced once or twice, though the list is not", () => {
    const once = merged(stops(opened), stops(opened, one, three), stops(opened, two));
    const twice = merged(stops(opened, one), stops(opened, one, three), merged(stops(opened), stops(opened, one), stops(opened, two)));
    expect(once).not.toBe(twice);
    expect(readAutonomyLog(once)).toEqual(readAutonomyLog(twice));
    expect(readAutonomyLog(once)).toMatchObject({ unansweredStops: [opened, one, two, three].map(id => ({ id })) });
  });
  it("is the same with the entries' times and places shuffled, and so is the rest of the reading", () => {
    const entries = [[THIRD, ENTRIES.provisional], [FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.mergeAsk], [FOURTH, answerTo(THIRD, "reverse")],
      ["55555555", { ...ENTRIES.reversalMade, reverses: THIRD }], ["66666666", { ...ENTRIES.end, to: SECOND }], ["77777777", ENTRIES.given],
      ["88888888", { ...ENTRIES.ended, grant: "0f0f0f0f" }], ["99999999", ENTRIES.provisionalHeld], ["aaaaaaaa", ENTRIES.breakOut], ["bbbbbbbb", ENTRIES.provisional],
      ["dddddddd", ENTRIES.suspended], ["cccccccc", ENTRIES.suspended]] as const;
    const read = readAutonomyLog(logOf(...entries));
    expect(read).toMatchObject({ unansweredStops: [{ id: FIRST }, { id: "aaaaaaaa" }], owedDecisions: [{ id: "99999999" }, { id: "bbbbbbbb" }],
      endedGrants: ["0f0f0f0f", GRANT], openSuspensions: [{ id: "cccccccc" }, { id: "dddddddd" }], showsGrant: true });
    for (const turn of entries.keys()) {
      const shuffled = [...entries.slice(turn), ...entries.slice(0, turn)].reverse().map(([id, entry], index) => [id, entry, new Date(AT.getTime() - index * 86_400_000)] as const);
      expect(readAutonomyLog(logOf(...shuffled))).toEqual(read);
    }
  });
});

describe("a log with an entry this build does not know", () => {
  const log = withEntry(`## Log\n\n${strangeEntry(SECOND, '{"type":"merge-word"}')}`, FIRST, ENTRIES.breakOut);
  it("releases nothing, names the entry, and keeps what the others say apart", () => {
    expect(readAutonomyLog(log)).toEqual({ status: "holds-unknown", releases: "nothing", unknown: [{ id: SECOND }],
      known: { ...NO_FACTS, unansweredStops: [logged(FIRST, ENTRIES.breakOut)] } });
  });
  it("can't be taken for a whole one", () => {
    expectTypeOf<Extract<AutonomyLogReading, { status: "holds-unknown" }>["releases"]>().toEqualTypeOf<"nothing">();
    // @ts-expect-error a caller finds out whether the log is whole before it can read what is owed
    const owed: unknown = readAutonomyLog(log).unansweredStops;
    expect(owed).toBeUndefined();
  });
  it.each(["<!--", "### ", "## Log\n### ", "## Log\n### **x**\n- _Id:_ `11111111`\n", `## Log\n### **x**\n- _Id:_ \`11111111\`\n${"[".repeat(50_000)}`, "\0\r\n---\n\uD800",
    "## Log\n### <!--\n- _Id:_ `11111111`\n{}"])("gives a reading and never throws, whatever the text is: %j", text => {
    expect(["whole", "holds-unknown"]).toContain(readAutonomyLog(text).status);
  });
});
