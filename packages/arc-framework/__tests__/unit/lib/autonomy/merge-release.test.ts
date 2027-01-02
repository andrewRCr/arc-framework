/** which answers in a run's log release one exact merge, and that none does before every question with it has its answer and every reversal its correction */
import { describe, expect, it } from "vitest";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";
import { answerTo, commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";
import { describeOtherRequest, findMergeHold, releasesMerge } from "../../../../src/lib/autonomy/merge-release.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";

type Logged = readonly [id: string, entry: AutonomyEntry];
const { request } = ENTRIES.mergeAsk, [ASK, DECISION] = ["0000000a", "0000000d"];
const given: Logged = ["00000001", ENTRIES.given], moved: Logged = ["00000002", ENTRIES.moved], ended: Logged = ["00000003", ENTRIES.ended];
/** the merge ask under an ID of its own, with a decision riding on it or none */
const asked = (id = ASK, decision = false): Logged => [id, { ...ENTRIES.mergeAsk, decision }];
const approved = (to = ASK, id = "0000000b"): Logged => [id, answerTo(to, "approve")];
const decided: Logged = [DECISION, ENTRIES.provisional], reversed: Logged = ["0000000e", answerTo(DECISION, "reverse")], confirmed: Logged = ["0000000c", answerTo(DECISION, "confirm")];
const corrected: Logged = ["0000000f", { ...ENTRIES.reversalMade, reverses: DECISION }];
const releases = (...entries: readonly Logged[]): boolean => releasesMerge(logOf(...entries), request);
const hold = (...entries: readonly Logged[]) => findMergeHold(logOf(...entries), request, true);

describe("an approval of a merge", () => {
  it("releases that exact merge, and none that differs in anything", () => {
    const log = logOf(given, asked(), approved());
    expect(releasesMerge(log, request)).toBe(true);
    for (const other of [{ head: commit("c") }, { method: "squash" as const }, { base: "next" }, { pullRequest: 43 }, { repository: "example/other" }]) expect(releasesMerge(log, { ...request, ...other })).toBe(false);
  });
  it("is none before its answer, and none where the same ask was answered with an end too, with another pass of review, or with something else to do first", () => {
    expect(releases(given, asked())).toBe(false);
    expect(releases(given, asked(), approved(), ["0000000c", { ...ENTRIES.end, to: ASK }])).toBe(false);
    expect(releases(given, asked(), ["0000000b", { ...ENTRIES.approve, to: ASK }])).toBe(false);
    expect(releases(given, asked(), ["0000000b", answerTo(ASK, "go-on")])).toBe(false);
    // the ask that came after that pass has an answer of its own
    expect(releases(given, asked(), ["0000000b", { ...ENTRIES.approve, to: ASK }], asked("000000aa"), approved("000000aa", "000000ab"))).toBe(true);
  });
  it("is none for an ask that a decision rode on and that decision was reversed, in either order, also once it is corrected", () => {
    for (const answers of [[reversed, approved()], [approved(), reversed]]) {
      expect(releases(given, decided, asked(ASK, true), ...answers)).toBe(false);
      expect(releases(given, decided, asked(ASK, true), ...answers, corrected)).toBe(false);
      // the ask after the correction shows what was done, so its answer releases the same merge
      expect(releases(given, decided, asked(ASK, true), ...answers, corrected, asked("000000aa"), approved("000000aa", "000000ab"))).toBe(true);
    }
  });
  it("is none for an ask with no decision on it where one was made and reversed after that", () => {
    expect(releases(given, asked(), approved(), decided, reversed, corrected)).toBe(false);
  });
  it("releases a merge whose ask came after an earlier reversal was corrected, though another decision rode on it", () => {
    const other = "000000d2", rode: Logged = [other, ENTRIES.provisional], ok: Logged = ["000000c2", answerTo(other, "confirm")];
    expect(releases(given, decided, reversed, corrected, rode, asked(ASK, true), ok, approved())).toBe(true);
    // a second correction came after the ask, which did not show it
    expect(releases(given, decided, reversed, corrected, rode, asked(ASK, true), ok, approved(), ["000000f2", { ...ENTRIES.reversalMade, reverses: DECISION }])).toBe(false);
  });
  it.each([["a run that moved", moved], ["a run that ended", ended]] as const)("goes by whether the ask carried a decision where a second clone could have written: %s", (_what, sign) => {
    // no place in such a log says what came first, so an ask that carried a decision is put once more, and one that carried none is enough
    expect(releases(given, decided, reversed, corrected, sign, asked(ASK, true), approved())).toBe(false);
    expect(releases(given, asked(), sign, decided, reversed, corrected, approved())).toBe(true);
    expect(releases(given, decided, confirmed, sign, asked(ASK, true), approved())).toBe(true);
  });
});

describe("what holds a merge", () => {
  it("is a decision with no answer first, then a reversal with no correction, then the missing approval, and nothing once all are there", () => {
    expect(hold(given, decided, asked(ASK, true), approved())).toMatchObject({ reason: "decision-owed", condition: expect.stringContaining(DECISION) });
    expect(hold(given, decided, asked(ASK, true), approved(), reversed)).toMatchObject({ reason: "correction-owed", condition: expect.stringContaining(DECISION), remedy: { text: expect.stringContaining("arc autonomy note") } });
    expect(hold(given, decided, asked(ASK, true), approved(), reversed, corrected)).toMatchObject({ reason: "merge-not-approved", condition: expect.stringContaining(`change request #42 in example/project at ${request.head}, into main by merge`) });
    expect(hold(given, decided, asked(ASK, true), approved(), confirmed)).toBeNull();
    expect(hold(given)).toMatchObject({ reason: "merge-not-approved" });
  });
  it("is the same once the grant has ended, and nothing at all for work that never had one", () => {
    expect(hold(given, ended)).toMatchObject({ reason: "merge-not-approved" });
    expect(findMergeHold(logOf(given), request, false)).toMatchObject({ reason: "merge-not-approved" });
    expect(findMergeHold(null, request, true)).toMatchObject({ reason: "merge-not-approved" });
    expect(findMergeHold(null, request, false)).toBeNull();
    // an answer or an act alone is no sign of a grant
    expect(findMergeHold(logOf(asked()), request, false)).toBeNull();
  });
});

describe("the change request that a grant names", () => {
  const grant = (changeRequest: number | null, repository = "example/project") => {
    const whole = wholeGrant();
    return { ...whole, coordinates: { ...whole.coordinates, publication: { repository, baseBranch: "main", changeRequest } } };
  };
  it("is another than the merge's where its number or its repository differs, and none is where the grant names no number yet", () => {
    expect(describeOtherRequest(grant(42, "Example/Project"), request)).toBeNull();
    expect(describeOtherRequest(grant(null, "example/other"), request)).toBeNull();
    expect(describeOtherRequest(grant(41), request)).toBe("The grant names pull request #41 in example/project, and this merge is of #42 in example/project.");
    expect(describeOtherRequest(grant(42, "example/other"), request)).toContain("#42 in example/other");
  });
});
