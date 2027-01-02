/** what a reply that reverses a decision at a merge ask covers where no grant stands: one commit at that ask's head with its review and its publication, and nothing that nobody was asked about */
import { describe, expect, it } from "vitest";
import { answerTo, commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";
import { coversChange, coversCommit, coversPublication } from "../../../../src/lib/autonomy/boundary-cover.js";
import { canCoverCorrection } from "../../../../src/lib/autonomy/correction-cover.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";

type Logged = readonly [id: string, entry: AutonomyEntry];
const [HEAD, FIXED, LATER] = [commit("a"), commit("b"), commit("c")], [ASK, DECISION] = ["0000000a", "0000000d"];
const given: Logged = ["00000001", ENTRIES.given], ended: Logged = ["00000002", ENTRIES.ended], decided: Logged = [DECISION, ENTRIES.provisional];
const asked = (id = ASK, { head = HEAD, decision = true } = {}): Logged => [id, { ...ENTRIES.mergeAsk, head, decision }];
const reversed: Logged = ["0000000e", answerTo(DECISION, "reverse")], confirmed: Logged = ["0000000e", answerTo(DECISION, "confirm")], other: Logged = ["0000000b", answerTo(ASK, "go-on")];

/** what a log covers: the commit on top of the ask's head, then the review and the publication of that commit */
function covered(...entries: readonly Logged[]): readonly boolean[] {
  const log = logOf(...entries), fix = { head: FIXED, parent: HEAD };
  return [coversCommit(log, HEAD, []), coversChange(log, fix), coversPublication(log, fix)];
}
const ALL = [true, true, true], NONE = [false, false, false];

describe("a reply that reverses a decision at a merge ask", () => {
  it.each<[how: string, answer: AutonomyEntry]>([["go-on", answerTo(ASK, "go-on")], ["approve", answerTo(ASK, "approve")], ["end", { ...ENTRIES.end, to: ASK }]])(
    "covers the correction's commit, its review and its publication, whichever answer the ask has and whichever came first: %s", (_how, answer) => {
      const said: Logged = ["0000000b", answer];
      for (const reply of [[reversed, said], [said, reversed]]) expect(covered(given, decided, asked(), ...reply, ended)).toEqual(ALL);
      for (const reply of [[reversed, said], [said, reversed]]) expect(covered(given, ended, decided, asked(), ...reply)).toEqual(ALL);
      // a run that the same answer ended has its end between the two
      expect(covered(given, decided, asked(), said, ended, reversed)).toEqual(ALL);
    });
  it("covers them once the correction is logged and the merge is asked about again at its head, and no second commit", () => {
    const entries = [given, ended, decided, asked(), reversed, other, ["0000000f", { ...ENTRIES.reversalMade, reverses: DECISION }], asked("000000aa", { head: FIXED, decision: false })] as const;
    expect(covered(...entries)).toEqual(ALL);
    const log = logOf(...entries, ["000000ab", answerTo("000000aa", "go-on")]), second = { head: LATER, parent: FIXED };
    expect([coversCommit(log, FIXED, []), coversChange(log, second), coversPublication(log, second)]).toEqual(NONE);
  });
  it("covers nothing before the ask has its answer, and nothing where no decision was reversed", () => {
    expect(covered(given, ended, decided, asked(), reversed)).toEqual(NONE);
    for (const choice of ["go-on", "approve"] as const) expect(covered(given, ended, decided, asked(), confirmed, ["0000000b", answerTo(ASK, choice)])).toEqual(NONE);
    expect(covered(given, ended, asked(ASK, { decision: false }), other)).toEqual(NONE);
  });
  it("covers nothing for a reversal that came before the ask, though another decision rode on it", () => {
    const rode: Logged = ["000000d2", ENTRIES.provisional], kept: Logged = ["000000c2", answerTo("000000d2", "confirm")];
    expect(covered(given, ended, decided, reversed, rode, asked(), kept, other)).toEqual(NONE);
  });
  it("covers nothing for a decision that was made after the ask, or reversed in reply to a later stop", () => {
    expect(covered(given, ended, asked(ASK, { decision: false }), other, decided, reversed)).toEqual(NONE);
    // the ask had another decision on it, and this one was not there to reverse
    expect(covered(given, ended, ["000000d2", ENTRIES.provisional], asked(), other, decided, reversed)).toEqual(NONE);
    expect(covered(given, ended, decided, asked(), other, ["000000a2", { ...ENTRIES.breakOut, head: FIXED }], ["000000b2", answerTo("000000a2", "go-on")], reversed)).toEqual(NONE);
  });
  it("covers nothing more once something else was asked at the same head, or a grant released a commit there", () => {
    expect(covered(given, ended, decided, asked(), reversed, other, asked("000000aa", { decision: false }), ["000000ab", answerTo("000000aa", "go-on")])).toEqual(NONE);
    expect(covered(given, decided, asked(), reversed, other, ["000000ac", { ...ENTRIES.commit, target: { parent: HEAD } }], ended)).toEqual(NONE);
  });
  it.each<[what: string, signs: readonly Logged[]]>([["moved", [["00000003", ENTRIES.moved]]], ["was given again", [["00000003", { ...ENTRIES.given, grant: "9e8d7c6b" }]]], ["has two ends", [["00000003", ENTRIES.ended]]]])(
    "covers nothing where the log shows that a second clone could have written, and the ask promises nothing there: a run that %s", (_what, signs) => {
      const log = [given, ...signs, decided, asked(), reversed, other, ended] as const;
      expect(covered(...log)).toEqual(NONE);
      expect(canCoverCorrection(logOf(...log))).toBe(false);
      expect(canCoverCorrection(logOf(given, decided, ended))).toBe(true);
    });
  it("covers nothing where the ask says that no decision rode on it, which only a second clone's entries can leave behind", () => {
    expect(covered(given, ended, decided, asked(ASK, { decision: false }), reversed, other)).toEqual(NONE);
  });
});
