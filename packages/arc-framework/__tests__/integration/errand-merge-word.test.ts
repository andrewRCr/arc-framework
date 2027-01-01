/** the commands that write an Errand's log, run at their handlers on a real repository and its stored Errand, with a stand-in for the host */
import { access } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handleErrandMergeWordAsk, handleErrandMergeWordGive, handleErrandMergeWordWithdraw } from "../../src/handlers/errand-merge-word.js";
import type { MergeWordGiveInput } from "../../src/lib/merge-word/give-step.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import type { LoggedEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { errandLog, foreignEntry, MERGE_ENTRIES } from "../fixtures/merge-word-log.js";
import { allowing, BRANCH, CLAIM, cloneOf, COMMON, CONFIG, errandCheckout, failing, runMergeWord, SLUG } from "../helpers/merge-word-checkout.js";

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

/** turn the step off on the base branch, as a merge there would, and take that copy into this clone */
async function turnOff({ git, write, commit }: Checkout): Promise<void> {
  await git("switch", "main");
  await write(CONFIG, `${COMMON}merge.given_ahead: false\n`);
  await commit();
  await git("push", "origin", "main");
  await git("switch", BRANCH);
}

describe("arc errand merge-word give", () => {
  /** an ask that offered the approval, and the input its step carries */
  async function offered(checkout: Checkout, at = "change-gate"): Promise<MergeWordGiveInput> {
    const { answer } = await ask(checkout, at, allowing);
    return (answer.give as { stdin: MergeWordGiveInput }).stdin;
  }
  const give = (checkout: Checkout, input: unknown, afterHead: () => Promise<void> = async () => {}) => runMergeWord(checkout,
    over => handleErrandMergeWordGive(SLUG, "-", { json: true }, undefined, { ...over, readText: async () => JSON.stringify(input) }), failing,
    async args => { if (args.includes(`refs/heads/${BRANCH}^{commit}`)) await afterHead(); });
  const commit = async (checkout: Checkout, name: string): Promise<string> => {
    await checkout.write(`src/${name}.ts`, "1\n");
    await checkout.commit();
    return checkout.git("rev-parse", "HEAD");
  };
  /** something one run waits for and another brings about */
  const gate = () => {
    let open = (): void => {};
    const opened = new Promise<void>(resolve => { open = resolve; });
    return { open, opened };
  };
  const words = async (checkout: Checkout) => (await held(checkout)).filter(entry => entry.type === "merge-word" && entry.entry === "word");

  it("stores the approval at the head the answer left, asks no host, fetches nothing, and gives it back to a second run", async () => {
    const checkout = await errandCheckout(), clone = await cloneOf(checkout.cwd), input = await offered(checkout), head = await commit(checkout, "gate");
    const first = await give(checkout, input);
    expect(first).toMatchObject({ exitCode: 0, hostCalls: [], remoteCalls: [], answer: { schemaVersion: 1, mode: "errand-merge-word-give", state: "written", head } });
    expect(await give(checkout, input)).toMatchObject({ exitCode: 0, answer: { state: "already-written", word: first.answer.word, head } });
    const { base, method, policy, terms, endings } = input;
    expect(await words(checkout)).toEqual([{ base, method, policy, terms, endings, type: "merge-word", entry: "word", clone, head, branch: BRANCH, id: first.answer.word }]);
    await expect(access(join(checkout.cwd, ".git", "FETCH_HEAD"))).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("covers the head the ask was about where nothing was committed, and is never carried to a later commit", async () => {
    const checkout = await errandCheckout(), head = await checkout.git("rev-parse", "HEAD"), input = await offered(checkout, "findings");
    expect((await give(checkout, input)).answer).toMatchObject({ state: "written", head });
    await commit(checkout, "later");
    expect(await give(checkout, input)).toMatchObject({ exitCode: 0, answer: { state: "not-written", code: "given-at-other-head" } });
    expect(await words(checkout)).toHaveLength(1);
  });
  it("leaves one approval of two runs that overlap with a commit between them, whichever of them writes first", async () => {
    const later = await errandCheckout(), fromLater = await offered(later);
    // the run that read the later head writes while the one that read the earlier head is still at its read
    let second: Awaited<ReturnType<typeof give>> | undefined;
    const overtaken = await give(later, fromLater, async () => {
      if (second !== undefined) return;
      await commit(later, "between");
      second = await give(later, fromLater);
    });
    expect([second?.answer.state, overtaken.answer]).toEqual(["written", expect.objectContaining({ state: "not-written", code: "log-changed" })]);
    expect(await words(later)).toHaveLength(1);
    expect((await give(later, fromLater)).answer).toMatchObject({ state: "already-written", word: second?.answer.word });

    const earlier = await errandCheckout(), fromEarlier = await offered(earlier), readLater = gate(), wrote = gate();
    let waiting: ReturnType<typeof give> | undefined;
    const first = await give(earlier, fromEarlier, async () => {
      await commit(earlier, "between");
      waiting = give(earlier, fromEarlier, async () => { readLater.open(); await wrote.opened; });
      await readLater.opened;
    });
    wrote.open();
    expect([first.answer.state, (await waiting)?.answer]).toEqual(["written", expect.objectContaining({ state: "not-written", code: "log-changed" })]);
    expect(await words(earlier)).toEqual([expect.objectContaining({ id: first.answer.word, head: first.answer.head })]);
    expect((await give(earlier, fromEarlier)).answer).toMatchObject({ state: "not-written", code: "given-at-other-head" });
  });
  it("writes nothing once the base branch's copy has the step off, the Errand was asked about again, or the claim is another", async () => {
    const checkout = await errandCheckout(), input = await offered(checkout);
    expect((await give(checkout, { ...input, claim: { slug: SLUG, claimId: "cd".repeat(16), branch: BRANCH } })).answer).toMatchObject({ state: "not-written", code: "claim-not-held" });
    await ask(checkout, "other");
    expect((await give(checkout, input)).answer).toMatchObject({ state: "not-written", code: "unlisted-ending" });
    await turnOff(checkout);
    expect((await give(checkout, input)).answer).toMatchObject({ state: "not-written", code: "step-off" });
    expect(await words(checkout)).toEqual([]);
  });
});

describe("arc errand merge-word withdraw", () => {
  const withdraw = (checkout: Checkout) => runMergeWord(checkout, over => handleErrandMergeWordWithdraw(SLUG, { json: true }, undefined, over));
  it("ends the stored approval with the step on and since turned off, asks no host and fetches nothing", async () => {
    for (const since of [async () => {}, turnOff]) {
      const checkout = await errandCheckout(), clone = await cloneOf(checkout.cwd);
      await checkout.seedLog(errandLog(["11111111", { ...MERGE_ENTRIES.ending, clone }], ["22222222", { ...MERGE_ENTRIES.word, clone, endings: ["11111111"] }]));
      await since(checkout);
      const { answer, exitCode, hostCalls, remoteCalls } = await withdraw(checkout);
      expect([exitCode, hostCalls, remoteCalls]).toEqual([0, [], []]);
      expect(answer).toMatchObject({ schemaVersion: 1, mode: "errand-merge-word-withdraw", state: "withdrawn", mayStillLand: "no", heldElsewhere: false });
      expect((await held(checkout)).at(-1)).toEqual({ ...MERGE_ENTRIES.ending, clone, id: answer.ending });
      expect(await checkout.heldLog()).toMatch(/### \*\*Merge approval taken back, /u);
    }
  });
  it("writes nothing and says there is nothing to take back where the step is off and there is no log", async () => {
    const checkout = await errandCheckout(`${COMMON}merge.given_ahead: false\n`), refs = await checkout.git("for-each-ref");
    expect(await withdraw(checkout)).toMatchObject({ exitCode: 0, hostCalls: [], remoteCalls: [], answer: { state: "nothing-to-withdraw", code: "step-off" } });
    expect(await checkout.git("for-each-ref")).toBe(refs);
  });
  it("is not held up by objects that Git replaces, since it reads no commit", async () => {
    const checkout = await errandCheckout(), head = await checkout.git("rev-parse", "HEAD");
    await checkout.write("src/new.ts", "1\n");
    await checkout.commit();
    await checkout.git("replace", head, "HEAD");
    expect((await withdraw(checkout)).answer).toMatchObject({ state: "withdrawn", heldElsewhere: true });
  });
});
