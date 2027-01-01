/** which answers in a log cover a publication or a merge where no grant does, and that none reaches what nobody was asked about */
import { describe, expect, it } from "vitest";
import { answerTo, commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";
import { coversMerge, coversPublication } from "../../../../src/lib/autonomy/boundary-cover.js";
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

describe("an approval of a merge", () => {
  const { request } = ENTRIES.mergeAsk, log = approved(ENTRIES.mergeAsk);
  it("covers that exact merge, and none that differs in anything", () => {
    expect(coversMerge(log, request)).toBe(true);
    for (const other of [{ head: OTHER }, { method: "squash" as const }, { base: "next" }, { pullRequest: 43 }, { repository: "example/other" }]) expect(coversMerge(log, { ...request, ...other })).toBe(false);
  });
  it("is none before its answer", () => { expect(coversMerge(logOf([STOP, ENTRIES.mergeAsk]), request)).toBe(false); });
});
