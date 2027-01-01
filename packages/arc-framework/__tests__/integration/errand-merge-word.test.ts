/** the commands that write an Errand's log, run at their handlers on a real repository and its stored Errand, with a stand-in for the host */
import { access } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handleErrandMergeWordAsk } from "../../src/handlers/errand-merge-word.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import type { LoggedEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { errandLog, foreignEntry, MERGE_ENTRIES } from "../fixtures/merge-word-log.js";
import { allowing, BRANCH, CLAIM, cloneOf, COMMON, errandCheckout, failing, runMergeWord, SLUG } from "../helpers/merge-word-checkout.js";

type Checkout = Awaited<ReturnType<typeof errandCheckout>>;
const ask = (checkout: Checkout, at: string, host = failing) => runMergeWord(checkout, over => handleErrandMergeWordAsk(SLUG, { at, json: true }, undefined, over), host);
/** the entries the store holds for the Errand, in the order it keeps them */
async function held({ heldLog }: Checkout): Promise<readonly LoggedEntry[]> {
  const reading = readErrandLog(await heldLog());
  if (reading.status !== "read" || reading.unknown.length + reading.malformed.length > 0) throw new Error("The log was not read whole");
  return reading.entries;
}

describe("arc errand merge-word ask", () => {
  it("stores the ask before it offers the approval, and lists every ask in what the approval is stored from", async () => {
    const checkout = await errandCheckout(), clone = await cloneOf(checkout.cwd);
    const first = await ask(checkout, "change-gate", allowing), second = await ask(checkout, "findings", allowing), entries = await held(checkout);
    expect(entries).toEqual([{ ...MERGE_ENTRIES.ending, clone, id: first.answer.ending }, { ...MERGE_ENTRIES.ending, clone, id: second.answer.ending }]);
    expect(second).toMatchObject({ exitCode: 0, remoteCalls: [], answer: { schemaVersion: 1, mode: "errand-merge-word-ask", state: "offered", at: "findings",
      give: { stdin: { ask: "findings", claim: { slug: SLUG, claimId: CLAIM, branch: BRANCH }, base: "main", endings: entries.map(({ id }) => id) } } } });
    expect(await checkout.heldLog()).toMatch(/### \*\*Asked at the change gate, .*### \*\*Asked about review findings, /su);
  });
  it("writes nothing, fetches nothing and asks no host where the step is off and there is no log", async () => {
    const checkout = await errandCheckout(`${COMMON}merge.given_ahead: false\n`), refs = await checkout.git("for-each-ref");
    for (const [at, code] of [["change-gate", "step-off"], ["other", "other-ask"]] as const) {
      expect(await ask(checkout, at)).toMatchObject({ exitCode: 0, remoteCalls: [], hostCalls: [], answer: { state: "not-offered", code, ending: null } });
    }
    await expect(access(join(checkout.cwd, ".git", "FETCH_HEAD"))).rejects.toMatchObject({ code: "ENOENT" });
    expect(await checkout.git("for-each-ref")).toBe(refs);
  });
  it("still ends an approval once the step is turned off, and from a checkout that no longer holds the Errand", async () => {
    const checkout = await errandCheckout(`${COMMON}merge.given_ahead: false\n`), clone = await cloneOf(checkout.cwd);
    await checkout.seedLog(errandLog(["11111111", { ...MERGE_ENTRIES.ending, clone }], ["22222222", { ...MERGE_ENTRIES.word, clone, endings: ["11111111"] }]));
    await checkout.git("switch", "main");
    for (const [at, code] of [["change-gate", "claim-not-held"], ["other", "other-ask"]] as const) {
      const { answer } = await ask(checkout, at);
      expect(answer).toMatchObject({ state: "not-offered", code, ending: expect.any(String) });
      expect((await held(checkout)).at(-1)).toEqual({ ...MERGE_ENTRIES.ending, clone, id: answer.ending });
    }
  });
  it.each([["made", []], ["added to", [["11111111", MERGE_ENTRIES.ending]]]] as const)("stores the ask and offers nothing where the log is %s while the host is asked", async (_case, before) => {
    const checkout = await errandCheckout(), clone = await cloneOf(checkout.cwd), own = { ...MERGE_ENTRIES.ending, clone };
    if (before.length > 0) await checkout.seedLog(errandLog(...before.map(([id]) => [id, own] as const)));
    /** another command's ending, stored after the log was read for the offer and before this ask is stored */
    const overtake = async (): Promise<string> => {
      if (before.length > 0) return (await ask(checkout, "other")).answer.ending as string;
      await checkout.seedLog(errandLog(["22222222", own]));
      return "22222222";
    };
    let overtaken: Promise<string> | undefined;
    const racing: typeof allowing = async (...args) => {
      await (overtaken ??= overtake());
      return allowing(...args);
    };
    const { answer, exitCode } = await ask(checkout, "change-gate", racing);
    expect(answer).toMatchObject({ state: "not-offered", code: "log-changed", ending: expect.any(String), continuation: { argv: expect.arrayContaining(["ask", SLUG, "change-gate"]) } });
    expect(exitCode).toBe(0);
    expect((await held(checkout)).map(({ id }) => id)).toEqual([...before.map(([id]) => id), await overtaken, answer.ending]);
    expect((await ask(checkout, "change-gate", allowing)).answer.state).toBe("offered");
  });
  it("stores the ask beside an entry this build does not know, and leaves that entry as it was", async () => {
    const checkout = await errandCheckout(), newer = foreignEntry("11111111", '{"type":"stop","kind":"design"}');
    await checkout.seedLog(`## Log\n\n${newer}`);
    expect((await ask(checkout, "change-gate")).answer).toMatchObject({ state: "not-offered", code: "log-unknown-entry", ending: expect.any(String) });
    expect(await checkout.heldLog()).toContain(newer);
  });
  it("says that the ask may not be recorded where this clone holds no open Errand of that name", async () => {
    const checkout = await errandCheckout();
    const { answer, exitCode } = await runMergeWord(checkout, over => handleErrandMergeWordAsk("tidy-import", { at: "other", json: true }, undefined, over));
    expect(answer).toMatchObject({ state: "ending-not-stored", earlierApproval: "not-known", detail: expect.stringContaining("no open Errand named tidy-import.") });
    expect(exitCode).toBe(1);
  });
  it("offers nothing and writes nothing where Git replaces objects, since the change could not be trusted", async () => {
    const checkout = await errandCheckout(), head = await checkout.git("rev-parse", "HEAD");
    await checkout.write("src/new.ts", "1\n");
    await checkout.commit();
    await checkout.git("replace", head, "HEAD");
    expect(await ask(checkout, "change-gate", allowing)).toMatchObject({ exitCode: 1, hostCalls: [], answer: { state: "failed", detail: expect.stringContaining("git replace -d") } });
    expect(await checkout.holdsLog()).toBe(false);
  });
});
