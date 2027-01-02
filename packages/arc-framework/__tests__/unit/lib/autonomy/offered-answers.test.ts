/** which answers each entry of a log takes, and the command that records each */
import { describe, expect, it } from "vitest";
import { listWaiting, offerAnswers, offeredChoices } from "../../../../src/lib/autonomy/offered-answers.js";
import { readAutonomyLog } from "../../../../src/lib/autonomy/log-reading.js";
import type { AutonomyStop, LoggedEntry, ProvisionalDecision } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";

const ID = "11111111";

describe("the choices an entry offers", () => {
  it.each<[what: string, entry: AutonomyStop | ProvisionalDecision, choices: string[]]>([
    ["a break-out", ENTRIES.breakOut, ["go-on", "end"]],
    ["a break-out over an overlap", ENTRIES.overlap, ["go-on", "end"]],
    ["a design ask no boundary made", ENTRIES.design, ["go-on", "end"]],
    ["a gate ask no boundary made", ENTRIES.gate, ["go-on", "end"]],
    ["an ask whose yes releases its fixes, which can also go on with none made", ENTRIES.findings, ["approve", "go-on", "end"]],
    ["a progress ask no boundary made", { ...ENTRIES.progress, boundary: null }, ["go-on", "end"]],
    ["a held commit", ENTRIES.progress, ["approve", "end"]],
    ["a held publication", { ...ENTRIES.progress, boundary: "publish" }, ["approve", "end"]],
    ["a missed change gate", { ...ENTRIES.gate, boundary: "publish" }, ["approve", "end"]],
    ["a merge ask", ENTRIES.mergeAsk, ["approve", "go-on", "end"]],
    ["a suspension", ENTRIES.suspension, ["resume", "end"]],
    ["a decision in its commit", ENTRIES.provisional, ["confirm", "reverse"]],
    ["a decision in files that wait for one", ENTRIES.provisionalHeld, ["confirm", "reverse"]],
  ])("are those of %s", (_what, entry, choices) => { expect(offeredChoices(entry)).toEqual(choices); });
});

describe("the commands beside an entry", () => {
  it("are one for each choice it offers and no other, each with the person's words on stdin", () => {
    for (const entry of [ENTRIES.breakOut, ENTRIES.mergeAsk, ENTRIES.progress, ENTRIES.suspension, ENTRIES.provisional] as const) {
      const offered = offerAnswers({ ...entry, id: ID } as LoggedEntry<AutonomyStop | ProvisionalDecision>);
      expect(offered).toEqual(offeredChoices(entry).map(choice => ({ choice, command: ["arc", "autonomy", "answer", ID, choice, "--words", "-"] })));
    }
  });
  it("are listed for every stop and decision that still waits, and for none that has its answer", () => {
    const log = logOf(["11111111", ENTRIES.breakOut], ["22222222", ENTRIES.provisional], ["33333333", ENTRIES.mergeAsk], ["44444444", ENTRIES.provisionalHeld],
      ["55555555", answerTo("33333333", "approve")], ["66666666", answerTo("44444444", "confirm")]);
    const reading = readAutonomyLog(log);
    if (reading.status !== "whole") throw new Error("The log reads whole");
    expect(listWaiting(reading)).toEqual([
      { entry: "11111111", about: ENTRIES.breakOut.reason, answers: offerAnswers({ ...ENTRIES.breakOut, id: "11111111" }) },
      { entry: "22222222", about: ENTRIES.provisional.text, answers: offerAnswers({ ...ENTRIES.provisional, id: "22222222" }) }]);
  });
  it("come with what a break-out recommends, since going on approves that", () => {
    const reading = readAutonomyLog(logOf(["11111111", ENTRIES.overlap]));
    if (reading.status !== "whole") throw new Error("The log reads whole");
    expect(listWaiting(reading)).toMatchObject([{ entry: "11111111", about: ENTRIES.overlap.reason, recommendation: ENTRIES.overlap.recommendation }]);
  });
});
