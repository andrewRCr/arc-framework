/** the boundary of the commands that write an Errand's log: what they refuse, how they exit, and how each answer reads */
import { describe, expect, it } from "vitest";
import { formatErrandMergeWordResult, handleErrandMergeWordAsk, type ErrandMergeWordDependencies } from "../../../src/handlers/errand-merge-word.js";
import { askAboutErrand, type MergeWordAskResult } from "../../../src/lib/merge-word/ask.js";
import { passingReads } from "../../fixtures/merge-word-offer.js";

const SLUG = "tidy-imports", remedy = { text: "Wait for the other command, then retry." };

/** run a handler with nothing below it working but what is given, and keep what it printed and its exit codes */
async function run(handler: (dependencies: Partial<ErrandMergeWordDependencies>) => Promise<void>, given: Partial<ErrandMergeWordDependencies> = {}) {
  const printed: { text: string; stream: string }[] = [], exitCodes: number[] = [];
  await handler({ exec: () => Promise.reject(new Error("Git was called.")), resolveRoot: () => { throw new Error("The project was looked up."); },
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
