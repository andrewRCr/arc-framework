/** taking back every approval of a merge given ahead, and saying what may still land */
import { describe, expect, it } from "vitest";
import { withdrawMergeWord, type MergeWordWithdrawPorts } from "../../../../src/lib/merge-word/withdraw.js";
import { readErrandLog } from "../../../../src/lib/merge-word/errand-log-read.js";
import type { StoreRefusal } from "../../../../src/lib/store/index.js";
import { addAutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { StoreRefusalError } from "../../../../src/lib/store/refusal-error.js";
import { drawingFrom, errandLog, foreignEntry, MERGE_ENTRIES, OTHER_CLONE, WRITTEN_AT } from "../../../fixtures/merge-word-log.js";
import { baseCopyOf, HELD_ERRAND, loggedAs, STEP_ON } from "../../../fixtures/merge-word-offer.js";

const [FIRST, SECOND, THIRD, FOURTH, NEW] = ["11111111", "22222222", "33333333", "44444444", "aaaaaaaa"] as const;
const { word, ending, mergeByWord, mergeByGrant, landed } = MERGE_ENTRIES, OFF = "merge.given_ahead: false\n";
const given = errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }]), ELSEWHERE = /given in another copy of the repository, take it back there/u;

/** withdraw over a log held in memory, which the writer that makes real ones adds to, and keep whether the switch was read */
async function withdraw(log: string | null, { settings = STEP_ON as string | Error, refusal = null as StoreRefusal | null, found = undefined as null | Error | undefined } = {}) {
  let content = log, switchReads = 0;
  const titles: string[] = [];
  const append: MergeWordWithdrawPorts["append"] = async (_target, entry, title) => {
    if (refusal !== null) return { status: "refused", refusal };
    const added = addAutonomyEntry(content, entry, { at: WRITTEN_AT, random: drawingFrom(NEW), title });
    if (added.status === "refused") throw new Error(added.condition);
    content = added.log;
    titles.push(title);
    return { status: "ok", result: { id: added.id, written: { reference: loggedAs(null).observed.reference } as never } };
  };
  const result = await withdrawMergeWord(HELD_ERRAND.slug, { append,
    log: async () => { if (found instanceof Error) throw found; return found === null ? null : loggedAs(content); },
    offer: { baseCopy: () => { switchReads++; return settings instanceof Error ? Promise.reject(settings) : baseCopyOf(settings)(); } } });
  const reading = readErrandLog(content);
  return { result, titles, content, switchReads, entries: reading.status === "read" ? reading.entries : [], detail: "detail" in result ? result.detail : "" };
}

describe("a withdrawal", () => {
  it("ends every approval this clone has read, whatever the switch says by then, and does not read it", async () => {
    for (const settings of [STEP_ON, OFF, new Error("No copy.")]) for (const log of [given, errandLog([FIRST, ending])]) {
      const { result, entries, switchReads, titles } = await withdraw(log, { settings });
      expect(result).toMatchObject({ state: "withdrawn", ending: NEW, mayStillLand: "no", detail: expect.stringMatching(/^Every approval .* this copy of the repository has read is taken back\./u) });
      expect(entries.at(-1)).toEqual({ ...ending, id: NEW });
      expect(switchReads).toBe(0);
      expect(titles).toEqual(["Merge approval taken back"]);
    }
  });
  it("says that a merge sent on an approval may still land, and that a revert is then the remedy, until its landing is recorded", async () => {
    const sent = errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }], [THIRD, { ...mergeByWord, word: SECOND }]);
    expect(await withdraw(sent)).toMatchObject({ result: { state: "withdrawn", mayStillLand: "yes" }, detail: expect.stringMatching(/may still land\. If it does, revert it\./u) });
    for (const log of [`${sent}\n${errandLog([FOURTH, landed]).slice("## Log\n\n".length)}`, errandLog([FIRST, ending], [THIRD, mergeByGrant]), given]) {
      expect(await withdraw(log)).toMatchObject({ result: { mayStillLand: "no" }, detail: expect.not.stringMatching(/land/u) });
    }
  });
  it("says to take the approval back where it is held, with another clone's in the log or none", async () => {
    for (const log of [errandLog([FIRST, ending]), errandLog([FIRST, ending], [SECOND, { ...word, clone: OTHER_CLONE }]),
      errandLog([FIRST, ending], [SECOND, { ...word, endings: [FIRST] }], [THIRD, { ...word, clone: OTHER_CLONE }])]) {
      expect(await withdraw(log)).toMatchObject({ result: { heldElsewhere: true }, detail: expect.stringMatching(ELSEWHERE) });
    }
    expect(await withdraw(given)).toMatchObject({ result: { heldElsewhere: false }, detail: expect.not.stringMatching(ELSEWHERE) });
  });
  it("goes into a log it can't read whole, and says that it does not know whether a merge was sent", async () => {
    for (const log of [`## Log\n\n${foreignEntry(FIRST, '{"type":"stop","kind":"design"}')}`, `<!-- a note -->\n\n${given}`]) {
      const { result, content } = await withdraw(log, { settings: OFF });
      expect(result).toMatchObject({ state: "withdrawn", mayStillLand: "not-known", detail: expect.stringMatching(/can't be read here, so a merge may already have been started/u) });
      expect(content?.startsWith(log.trimEnd())).toBe(true);
    }
  });
});

describe("a withdrawal from a log that holds no approval and no ask", () => {
  it.each([["there is no log", null], ["it records only a granted run", errandLog([FIRST, mergeByGrant])]])("writes nothing while the step is off or can't be read, where %s", async (_case, log) => {
    for (const [settings, code] of [[OFF, "step-off"], [new Error("No copy."), "settings-unread"]] as const) {
      const { result, content } = await withdraw(log, { settings });
      expect(result).toEqual({ state: "nothing-to-withdraw", code, detail: expect.stringMatching(/^There is nothing to take back\. .*in another copy of the repository, take it back there/u) });
      expect(content).toBe(log);
    }
  });
  it("writes an ending while the step is on, since another clone may hold the approval", async () => {
    const { result, entries } = await withdraw(null);
    expect(result).toMatchObject({ state: "withdrawn", ending: NEW, heldElsewhere: true });
    expect(entries).toEqual([{ ...ending, id: NEW }]);
  });
  it("writes nothing in a project that keeps no such log", async () => {
    expect((await withdraw(null, { found: null })).result).toEqual({ state: "nothing-to-withdraw", code: "no-log", detail: expect.stringMatching(/^There is nothing to take back\./u) });
  });
});

it("never takes an approval for taken back where the ending is not stored or the log can't be read", async () => {
  const locked: StoreRefusal = { code: "lock-held", class: "recoverable", lock: "state", condition: "The store is locked.", remedy: { text: "Retry." } };
  const { result, content } = await withdraw(given, { refusal: locked });
  expect(result).toEqual({ state: "ending-not-stored", code: "lock-held", earlierApproval: "stands", remedy: locked.remedy,
    detail: "The approval is not taken back. The store is locked. An approval given ahead before it still stands." });
  expect(content).toBe(given);
  expect((await withdraw(given, { found: new StoreRefusalError(locked, true) })).result).toMatchObject({ state: "ending-not-stored", code: "lock-held", earlierApproval: "not-known" });
});
