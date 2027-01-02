/** which answers in a log cover a publication or a merge where no grant does, and that none reaches what nobody was asked about */
import { describe, expect, it } from "vitest";
import { answerTo, commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";
import { coversChange, coversCommit, coversMerge, coversPublication } from "../../../../src/lib/autonomy/boundary-cover.js";
import type { AutonomyEntry, AutonomyStop } from "../../../../src/lib/store/kinds/autonomy-log/index.js";

const [BEFORE, HEAD, OTHER] = [commit("b"), commit("a"), commit("c")], [STOP, ANSWER, ACT] = ["11111111", "22222222", "33333333"];
const stopAt = (boundary: AutonomyStop["boundary"], head: string, level: AutonomyStop["level"] = "task"): AutonomyEntry => ({ ...ENTRIES.progress, boundary, head, level });
const approved = (stop: AutonomyEntry): string => logOf([STOP, stop], [ANSWER, answerTo(STOP, "approve")]);
const at = { head: HEAD, parent: BEFORE };

describe("an approval of a publication", () => {
  it.each<[string, AutonomyEntry, boolean]>([
    ["the gate at its head", stopAt("publish", HEAD), true], ["the gate before its commit, at that head", stopAt("commit", HEAD), true], ["its own stop", stopAt("publish", HEAD, "merge-ready"), true],
    ["the gate that its one commit was made on", stopAt("commit", BEFORE), true], ["a held commit's stop there, which asked for the commit alone", stopAt("commit", BEFORE, "merge-ready"), false],
    ["a held commit's stop at its head", stopAt("commit", HEAD, "merge-ready"), false], ["a publication of the head before", stopAt("publish", BEFORE), false], ["the gate further back", stopAt("commit", OTHER), false],
    ["an ask its session composed, whose text the log does not say", { ...ENTRIES.gate, head: HEAD }, false],
  ])("covers the publication only where it asked for it: %s", (_what, stop, covers) => { expect(coversPublication(approved(stop), at)).toBe(covers); });
  it("does not reach past a commit that a grant released on top of the gate", () => {
    const log = logOf([STOP, stopAt("commit", BEFORE)], [ANSWER, answerTo(STOP, "approve")], [ACT, { ...ENTRIES.commit, target: { parent: BEFORE } }]);
    expect(coversPublication(log, at)).toBe(false);
  });
});

describe("an approval of the change as it stands", () => {
  const look = (head: string): AutonomyEntry => ({ ...ENTRIES.findings, head });
  it.each<[string, AutonomyEntry, boolean]>([
    ["the gate at its head", stopAt("publish", HEAD), true], ["the gate before its commit, at that head", stopAt("commit", HEAD), true], ["the gate that its one commit was made on", stopAt("commit", BEFORE), true],
    ["a look's fixes at its head", look(HEAD), true], ["a look's fixes, which its one commit makes", look(BEFORE), true],
    ["the gate at the publication of the head before", stopAt("publish", BEFORE), false], ["the gate further back", stopAt("commit", OTHER), false], ["a look's fixes further back", look(OTHER), false],
    ["a publication that was held on its own", stopAt("publish", HEAD, "merge-ready"), false], ["a commit that was held on its own", stopAt("commit", BEFORE, "merge-ready"), false],
    ["an ask that says nothing of a fix", { ...ENTRIES.gate, head: HEAD }, false],
  ])("covers its review only where it asked about the change: %s", (_what, stop, covers) => { expect(coversChange(approved(stop), at)).toBe(covers); });
  it("covers its publication too, since a look's fixes are published with no other ask", () => {
    for (const head of [HEAD, BEFORE]) expect(coversPublication(approved(look(head)), at)).toBe(true);
  });
  it("is none of a look's whose person approved no fix, or has not answered", () => {
    for (const log of [logOf([STOP, look(HEAD)], [ANSWER, answerTo(STOP, "go-on")]), logOf([STOP, look(HEAD)])]) {
      for (const covers of [coversChange(log, at), coversPublication(log, at), coversCommit(log, HEAD, [])]) expect(covers).toBe(false);
    }
  });
  it("does not reach past a commit that a grant released on top of it", () => {
    const released: [string, AutonomyEntry] = [ACT, { ...ENTRIES.commit, target: { parent: BEFORE } }];
    for (const stop of [look(BEFORE), stopAt("commit", BEFORE)]) expect(coversChange(logOf([STOP, stop], [ANSWER, answerTo(STOP, "approve")], released), at)).toBe(false);
  });
  it("covers a look's fix while that is still to commit, and no second commit", () => {
    expect(coversCommit(approved(look(HEAD)), HEAD, [])).toBe(true);
    expect(coversCommit(approved(look(BEFORE)), HEAD, [{ commit: HEAD, parents: [BEFORE], files: ["order.ts"] }])).toBe(false);
    expect(coversCommit(approved(stopAt("commit", HEAD)), HEAD, [])).toBe(true);
    expect(coversCommit(approved(stopAt("publish", HEAD)), HEAD, [])).toBe(false);
  });
});

describe("an approval of a merge", () => {
  const { request } = ENTRIES.mergeAsk, log = approved(ENTRIES.mergeAsk);
  it("covers that exact merge, and none that differs in anything", () => {
    expect(coversMerge(log, request)).toBe(true);
    for (const other of [{ head: OTHER }, { method: "squash" as const }, { base: "next" }, { pullRequest: 43 }, { repository: "example/other" }]) expect(coversMerge(log, { ...request, ...other })).toBe(false);
  });
  it("is none before its answer", () => { expect(coversMerge(logOf([STOP, ENTRIES.mergeAsk]), request)).toBe(false); });
});
