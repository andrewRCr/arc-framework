/** how far the approval of a held commit reaches, and that it ends before any commit that nobody was asked about */
import { describe, expect, it } from "vitest";
import { approvesCommit, listHeldDecisions, planDecisionCommits, type LineCommit } from "../../../../src/lib/autonomy/commit-approval.js";
import type { AutonomyEntry, AutonomyStop } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";

const [SHOWN, ONE, TWO, THREE] = [commit("a"), commit("b"), commit("c"), commit("d")];
const [STOP, FIRST, SECOND] = ["11111111", "aaaaaaaa", "bbbbbbbb"] as const;
type Entries = [id: string, entry: AutonomyEntry][];
const stopAt = (boundary: AutonomyStop["boundary"], head: string, level: AutonomyStop["level"] = "merge-ready"): AutonomyEntry => ({ ...ENTRIES.progress, boundary, head, level });
const held = (...files: [string, ...string[]]): AutonomyEntry => ({ ...ENTRIES.provisionalHeld, files });
const actOn = (parent: string, decision?: string): AutonomyEntry => ({ ...ENTRIES.commit, target: { parent }, ...decision === undefined ? {} : { decision } });
const approval = (stop: AutonomyEntry = stopAt("commit", SHOWN), choice = "approve"): Entries => [[STOP, stop], ["22222222", answerTo(STOP, choice as "approve")]];
/** two decisions in files, each confirmed */
const CONFIRMED: Entries = [[FIRST, held("order.ts", "groups.ts")], ["33333333", answerTo(FIRST, "confirm")], [SECOND, held("names.ts")], ["44444444", answerTo(SECOND, "confirm")]];
const made = (at: string, parent: string, ...files: string[]): LineCommit => ({ commit: at, parents: [parent], files });

describe("the head a stop was shown at", () => {
  it.each<[string, AutonomyEntry, boolean]>([
    ["its own stop there", stopAt("commit", SHOWN), true], ["the gate there", stopAt("commit", SHOWN, "task"), true], ["a stop at another head", stopAt("commit", ONE), false],
    ["the gate at the publication of that head, which showed no such commit", stopAt("publish", SHOWN, "task"), false], ["a suspension", { ...ENTRIES.suspension, boundary: "commit", head: SHOWN }, false],
    ["a look's findings there, whose fixes are committed by the grant and the settings", { ...ENTRIES.findings, head: SHOWN }, false],
  ])("has its commit approved only where that was asked: %s", (_what, stop, approves) => { expect(approvesCommit(logOf(...approval(stop)), SHOWN, [])).toBe(approves); });
  it("takes an answer that approves, and no other", () => {
    expect(approvesCommit(logOf([STOP, stopAt("commit", SHOWN)]), SHOWN, [])).toBe(false);
    expect(approvesCommit(logOf(...approval(undefined, "go-on")), SHOWN, [])).toBe(false);
    expect(approvesCommit(null, SHOWN, [])).toBe(false);
  });
});

describe("an approval on a later head", () => {
  const log = (...more: Entries): string => logOf(...approval(), ...CONFIRMED, ...more), first: Entries[number] = ["55555555", actOn(SHOWN, FIRST)], second: Entries[number] = ["66666666", actOn(ONE, SECOND)];
  it("reaches over each confirmed decision's own commit, to the one commit after them", () => {
    expect(approvesCommit(log(first), ONE, [made(ONE, SHOWN, "order.ts")])).toBe(true);
    expect(approvesCommit(log(first, second), TWO, [made(TWO, ONE, "names.ts"), made(ONE, SHOWN, "order.ts", "groups.ts")])).toBe(true);
  });
  it("ends with the change's own commit, which no act names a decision for, whatever that changed", () => {
    for (const file of ["rest.ts", "order.ts"]) expect(approvesCommit(log(first, ["77777777", actOn(ONE)]), TWO, [made(TWO, ONE, file), made(ONE, SHOWN, "order.ts")])).toBe(false);
  });
  it.each<[string, Entries, readonly LineCommit[]]>([
    ["changed a file that its decision does not name", [first], [made(ONE, SHOWN, "order.ts", "rest.ts")]],
    ["changed the files of another decision", [first], [made(ONE, SHOWN, "names.ts")]],
    ["had no act entered for it", [], [made(ONE, SHOWN, "order.ts")]],
    ["had an act entered on another head", [["55555555", actOn(THREE, FIRST)]], [made(ONE, SHOWN, "order.ts")]],
    ["was named for an entry that is no decision", [["55555555", actOn(SHOWN, STOP)]], [made(ONE, SHOWN, "order.ts")]],
    ["is a merge", [first], [{ ...made(ONE, SHOWN, "order.ts"), parents: [SHOWN, THREE] }]],
    ["is not behind the head that is asked about", [first], [made(THREE, SHOWN, "order.ts")]],
  ])("ends at a commit that %s", (_what, more, line) => { expect(approvesCommit(log(...more), ONE, line)).toBe(false); });
  it("ends at one bad commit, though a good one came after it", () => {
    expect(approvesCommit(log(first, second), TWO, [made(TWO, ONE, "names.ts"), made(ONE, SHOWN, "rest.ts")])).toBe(false);
  });
  it.each([["reversed", [[FIRST, held("order.ts")], ["33333333", answerTo(FIRST, "reverse")]]], ["not answered", [[FIRST, held("order.ts")]]]] as [string, Entries][])("does not reach over the commit of a decision that was %s", (_what, decision) => {
    expect(approvesCommit(logOf(...approval(), ...decision, first), ONE, [made(ONE, SHOWN, "order.ts")])).toBe(false);
  });
});

describe("the decisions that take a commit of their own", () => {
  const idsOf = (log: string | null, head = SHOWN): string[] => listHeldDecisions(log, head).map(({ decision }) => decision.id);
  const plan = (log: string, ...uncommitted: string[]) => planDecisionCommits(listHeldDecisions(log, SHOWN), uncommitted).map(({ decision, files }) => [decision.id, files]);
  it("are those in files that nobody reversed, in the order an ask lists them, each with whether it is confirmed", () => {
    expect(listHeldDecisions(logOf([SECOND, held("names.ts")], [FIRST, held("order.ts")], ["33333333", answerTo(SECOND, "confirm")], ["cccccccc", ENTRIES.provisional]), SHOWN))
      .toMatchObject([{ decision: { id: FIRST }, confirmed: false }, { decision: { id: SECOND }, confirmed: true }]);
    expect(idsOf(logOf([FIRST, held("order.ts")], ["33333333", answerTo(FIRST, "reverse")]))).toEqual([]);
    expect(idsOf(null)).toEqual([]);
  });
  it("leave out one that an act named on another head, and keep one that is asked about again on the same head", () => {
    const log = logOf(...CONFIRMED, ["55555555", actOn(SHOWN, FIRST)]);
    expect(idsOf(log, ONE)).toEqual([SECOND]);
    expect(idsOf(log, SHOWN)).toEqual([FIRST, SECOND]);
  });
  it("come one after the other before the other work, each with its files that are still to commit", () => {
    expect(plan(logOf(...CONFIRMED), "names.ts", "order.ts", "groups.ts", "rest.ts")).toEqual([[FIRST, ["order.ts", "groups.ts"]], [SECOND, ["names.ts"]]]);
    expect(plan(logOf(...CONFIRMED), "groups.ts", "rest.ts")).toEqual([[FIRST, ["groups.ts"]]]);
  });
  it("leave the last commit to the change, also where a decision is all there is left", () => {
    expect(plan(logOf(...CONFIRMED), "order.ts", "groups.ts")).toEqual([]);
    expect(plan(logOf(...CONFIRMED), "order.ts", "names.ts")).toEqual([[FIRST, ["order.ts"]]]);
    expect(plan(logOf(...CONFIRMED), "rest.ts")).toEqual([]);
  });
});
