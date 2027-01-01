/** the boundary of the commands that write an Errand's log: what they refuse, how they exit, and how each answer reads */
import { describe, expect, it } from "vitest";
import { formatErrandMergeWordResult, handleErrandMergeWordAsk, handleErrandMergeWordGive, handleErrandMergeWordWithdraw, type ErrandMergeWordDependencies } from "../../../src/handlers/errand-merge-word.js";
import type { MergeWordGiveResult } from "../../../src/lib/merge-word/give.js";
import type { MergeWordWithdrawResult } from "../../../src/lib/merge-word/withdraw.js";
import { spineRemedy } from "../../../src/scripts/integration/spine-refusal.js";
import { askAboutErrand, type MergeWordAskResult } from "../../../src/lib/merge-word/ask.js";
import { MERGE_ENTRIES } from "../../fixtures/merge-word-log.js";
import { HELD_ERRAND, passingReads } from "../../fixtures/merge-word-offer.js";

const SLUG = "tidy-imports", remedy = { text: "Wait for the other command, then retry." };

/** run a handler with nothing below it working but what is given, and keep what it printed and its exit codes */
async function run(handler: (dependencies: Partial<ErrandMergeWordDependencies>) => Promise<void>, given: Partial<ErrandMergeWordDependencies> = {}) {
  const printed: { text: string; stream: string }[] = [], exitCodes: number[] = [];
  await handler({ readText: () => Promise.reject(new Error("The input was read.")), exec: () => Promise.reject(new Error("Git was called.")), resolveRoot: () => { throw new Error("The project was looked up."); },
    write: (text, stream) => { printed.push({ text, stream }); }, setExitCode: code => { exitCodes.push(code); }, ...given });
  return { printed, exitCodes, answer: JSON.parse(printed[0]?.text ?? "null") as Record<string, unknown> };
}

describe("arc errand merge-word ask", () => {
  it.each([["no ask", SLUG, undefined, /^at: .*"change-gate"\|"findings"\|"author-check"\|"other"/u], ["an unknown ask", SLUG, "merge", /^at: /u],
    ["a slug that is none", "Tidy Imports", "other", /^slug: /u]])("refuses %s before it looks for the project", async (_case, slug, at, detail) => {
    const { printed, answer, exitCodes } = await run(over => handleErrandMergeWordAsk(slug, { at, json: true }, undefined, over));
    expect(printed).toEqual([{ stream: "stdout", text: expect.any(String) }]);
    expect(answer).toEqual({ schemaVersion: 1, mode: "errand-merge-word-ask", state: "refused", code: "invalid-input", detail: expect.stringMatching(detail),
      remedy: { text: expect.any(String), argv: ["arc", "errand", "merge-word", "ask", "--help"] } });
    expect(exitCodes).toEqual([64]);
  });
  it.each([["outside a project", { resolveRoot: () => null }, "no-project", /^Not inside an ARC project\./u],
    ["where Git can't be run", { resolveRoot: () => "/nowhere" }, "failed", /^Git was called\./u]])("fails %s, and does not say that the ask is recorded", async (_case, given, code, detail) => {
    const { answer, exitCodes } = await run(over => handleErrandMergeWordAsk(SLUG, { at: "other", json: true }, undefined, over), given);
    expect(answer).toMatchObject({ state: "failed", code, detail: expect.stringMatching(detail), remedy: { text: expect.any(String) } });
    expect(answer.detail).toMatch(/This ask may not be recorded, and an approval given ahead before it may still stand\.$/u);
    expect(exitCodes).toEqual([1]);
  });

  const read = (result: MergeWordAskResult) => formatErrandMergeWordResult("ask", result, false);
  it("reads an offer as the text to show and the step to run after the answer", async () => {
    const offered = await askAboutErrand(SLUG, "change-gate", { offer: passingReads(null), log: () => Promise.reject(new Error("unread")),
      append: async () => ({ status: "ok", result: { id: "aaaaaaaa" } }) as never });
    if (offered.state !== "offered") throw new Error("No offer was made");
    const { text, stream, exitCode } = read(offered);
    expect([stream, exitCode]).toEqual(["stdout", 0]);
    expect(text).toContain(`\n\n${offered.offerText}\n\n`);
    expect(text.split("\n").at(-1)).toBe(`Run: printf '%s\\n' '${JSON.stringify(offered.give.stdin)}' | arc errand merge-word give ${SLUG} - --json`);
    expect(JSON.parse(formatErrandMergeWordResult("ask", offered, true).text)).toEqual({ schemaVersion: 1, mode: "errand-merge-word-ask", ...offered });
  });
  it("says with an ask that offers nothing why, and whether it was recorded", () => {
    const stopped = { state: "not-offered", at: "other", code: "other-ask", reason: "This ask gives no merge." } as const;
    expect(read({ ...stopped, ending: null })).toEqual({ stream: "stdout", exitCode: 0,
      text: "not-offered: This ask gives no merge.\nNothing is recorded, since no approval was ever offered for this Errand." });
    expect(read({ ...stopped, ending: "aaaaaaaa" }).text).toBe("not-offered: This ask gives no merge.\nThis ask is recorded, and it ends every approval given ahead before it.");
  });
  it("exits 1 for an ask that is not stored, with the store's remedy", () => {
    expect(read({ state: "ending-not-stored", code: "lock-held", detail: "This ask is not recorded. The store is locked.", earlierApproval: "none", remedy })).toEqual({ stream: "stderr", exitCode: 1,
      text: "ending-not-stored: This ask is not recorded. The store is locked.\nRemedy: Wait for the other command, then retry." });
  });
});

describe("arc errand merge-word give", () => {
  const { policy, terms } = MERGE_ENTRIES.word;
  const input = { schemaVersion: 1, ask: "change-gate", claim: { slug: SLUG, claimId: HELD_ERRAND.claimId, branch: HELD_ERRAND.branch }, base: "main", method: "merge",
    policy, terms, endings: ["11111111"] };
  it.each([["what is no JSON", "{", /^The input could not be read as JSON: /u], ["a claim that is none", { ...input, claim: { ...input.claim, claimId: "1" } }, /^claim\.claimId: /u],
    ["a branch that is not the Errand's", { ...input, claim: { ...input.claim, branch: "main" } }, /^claim\.branch: /u], ["a digest that is none", { ...input, terms: "sha256:1" }, /^terms: /u],
    ["an approval of another Errand", { ...input, claim: { ...input.claim, slug: "other", branch: "chore/other" } }, /^The input is for the Errand other, not tidy-imports\.$/u],
  ])("refuses %s before anything is read", async (_case, given, detail) => {
    const { printed, answer, exitCodes } = await run(over => handleErrandMergeWordGive(SLUG, "-", { json: true }, undefined, over), {
      readText: async () => typeof given === "string" ? given : JSON.stringify(given) });
    expect(printed).toHaveLength(1);
    expect(answer).toMatchObject({ mode: "errand-merge-word-give", state: "refused", code: "invalid-input", detail: expect.stringMatching(detail) });
    expect(exitCodes).toEqual([64]);
  });
  it("refuses an empty source and a slug that is none before it reads the input", async () => {
    for (const [slug, source, detail] of [[SLUG, " ", /^input: /u], ["Tidy Imports", "-", /^slug: /u]] as const) {
      expect((await run(over => handleErrandMergeWordGive(slug, source, { json: true }, undefined, over))).answer).toMatchObject({ state: "refused", detail: expect.stringMatching(detail) });
    }
  });
  it("fails where a read fails, and does not say that the approval is stored", async () => {
    const { answer, exitCodes } = await run(over => handleErrandMergeWordGive(SLUG, "-", { json: true }, undefined, over), { readText: async () => JSON.stringify(input), resolveRoot: () => "/nowhere" });
    expect(answer).toMatchObject({ state: "failed", detail: "Git was called. The approval may not be stored." });
    expect(exitCodes).toEqual([1]);
  });
  it("reads each answer as what is approved now, and at which commit", () => {
    const read = (result: MergeWordGiveResult) => formatErrandMergeWordResult("give", result, false), head = "a".repeat(40);
    expect(read({ state: "written", word: "aaaaaaaa", head })).toEqual({ stream: "stdout", exitCode: 0, text: `written: The merge is approved ahead at ${head}, and at no other commit.` });
    expect(read({ state: "already-written", word: "aaaaaaaa", head })).toMatchObject({ stream: "stdout", exitCode: 0, text: expect.stringMatching(/^already-written: .* before, with the same answer\.$/u) });
    expect(read({ state: "not-written", code: "step-off", reason: "It is off." })).toEqual({ stream: "stdout", exitCode: 0,
      text: "not-written: It is off.\nNothing is approved ahead at this commit. Ask for the merge once it is ready." });
    const continuation = spineRemedy("It changed.", "Run the same step again", ["arc", "errand", "merge-word", "give", SLUG, "-", "--json"], input);
    expect(read({ state: "not-written", code: "log-changed", reason: "It changed.", continuation })).toEqual({ stream: "stdout", exitCode: 0,
      text: `not-written: It changed.\nRemedy: Run the same step again.\nRun: printf '%s\\n' '${JSON.stringify(input)}' | arc errand merge-word give ${SLUG} - --json` });
  });
});

describe("arc errand merge-word withdraw", () => {
  it("refuses a slug that is none before it looks for the project", async () => {
    const { answer, exitCodes } = await run(over => handleErrandMergeWordWithdraw("Tidy Imports", { json: true }, undefined, over));
    expect(answer).toMatchObject({ mode: "errand-merge-word-withdraw", state: "refused", detail: expect.stringMatching(/^slug: /u) });
    expect(exitCodes).toEqual([64]);
  });
  it("fails where a read fails, and does not say that the approval is taken back", async () => {
    const { answer, exitCodes } = await run(over => handleErrandMergeWordWithdraw(SLUG, { json: true }, undefined, over), { resolveRoot: () => "/nowhere" });
    expect(answer).toMatchObject({ state: "failed", detail: "Git was called. The approval may not be taken back, and may still stand." });
    expect(exitCodes).toEqual([1]);
  });
  it("reads each answer as what it says to the person", () => {
    const read = (result: MergeWordWithdrawResult) => formatErrandMergeWordResult("withdraw", result, false);
    expect(read({ state: "withdrawn", ending: "aaaaaaaa", mayStillLand: "no", heldElsewhere: false, detail: "It is taken back." })).toEqual({ stream: "stdout", exitCode: 0, text: "withdrawn: It is taken back." });
    expect(read({ state: "nothing-to-withdraw", code: "step-off", detail: "There is nothing to take back." })).toEqual({ stream: "stdout", exitCode: 0, text: "nothing-to-withdraw: There is nothing to take back." });
    expect(read({ state: "ending-not-stored", code: "lock-held", detail: "The approval is not taken back.", earlierApproval: "stands", remedy })).toMatchObject({ stream: "stderr", exitCode: 1 });
  });
});
