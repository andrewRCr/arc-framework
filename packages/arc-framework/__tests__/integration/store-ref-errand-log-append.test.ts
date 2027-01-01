/** adding to an Errand's stored log: a write bound to what its caller read lands on exactly that or not at all, and any other is merged in */
import { describe, expect, it } from "vitest";
import { CLONE, drawingFrom, errandLog, foreignEntry, LONGEST_BRANCH, MERGE_ENTRIES, OTHER_CLONE, WRITTEN_AT } from "../fixtures/merge-word-log.js";
import { withCompetingBatch } from "../helpers/store/decompose-harness.js";
import { errandInTwoClones, provenance } from "../helpers/store/errand-log-clones.js";
import { success } from "../helpers/store/suite-tools.js";
import { appendToErrandLog, type ErrandLogTarget } from "../../src/lib/merge-word/errand-log-append.js";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { recordReferences, type RecordObservation, type Store, type StoreRecord } from "../../src/lib/store/index.js";
import { observeRecords } from "../../src/lib/store/record-observations.js";
import type { AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";

const [FIRST, SECOND, THIRD, FOURTH] = ["11111111", "22222222", "33333333", "44444444"] as const;
const { word, ending, mergeByWord, landed } = MERGE_ENTRIES, theirs = { ...ending, clone: OTHER_CLONE };

const add = (store: Store, log: ErrandLogTarget, id: string, entry: AutonomyEntry, title?: string) =>
  appendToErrandLog(store, { log, entry, provenance, draw: { at: WRITTEN_AT, random: drawingFrom(id), ...(title === undefined ? {} : { title }) } });
/** add an entry, or fail where that is refused */
async function added(...args: Parameters<typeof add>): Promise<string> {
  const appended = await add(...args);
  if (appended.status === "refused") throw new Error(appended.refusal.condition);
  return appended.result.id;
}
const observed = (record: StoreRecord | null): RecordObservation => {
  const [observation] = record === null ? [] : observeRecords([record]);
  if (observation === undefined) throw new Error("The store holds no log to observe");
  return observation;
};
/** a log's readable entries by ID, in no order */
function entriesIn(record: StoreRecord | null): Record<string, unknown> {
  const reading = readErrandLog(record?.content ?? null);
  if (reading.status !== "read" || reading.unknown.length + reading.malformed.length > 0) throw new Error(`Not read whole: ${JSON.stringify(reading)}`);
  return Object.fromEntries(reading.entries.map(({ id, ...entry }) => [id, entry]));
}

describe("adding to an Errand's log", () => {
  it("makes the log with its first entry, adds the next one after it, and says what was stored", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    expect(await add(store, { reference: log }, FIRST, ending, "The person was asked at the change gate")).toMatchObject({ status: "ok", result: { id: FIRST } });
    const second = await add(store, { reference: log }, SECOND, { ...word, base: LONGEST_BRANCH, endings: [FIRST] }), stored = await held(store);
    expect(second).toMatchObject({ status: "ok", result: { id: SECOND, written: { reference: log, version: stored?.version, conflicts: [] } } });
    expect(stored?.content).toBe(`${errandLog([FIRST, ending]).replace("Merge-word: ending", "The person was asked at the change gate")}\n${
      errandLog([SECOND, { ...word, base: LONGEST_BRANCH, endings: [FIRST] }]).slice("## Log\n\n".length)}`);
  });
  it("goes into a log that holds an entry this build does not know, and leaves that entry as it was", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones(), newer = foreignEntry(FIRST, '{"type":"stop","kind":"design"}');
    success(await store.write({ action: "put", reference: log, expected: null, content: `## Log\n\n${newer}`, provenance }));
    await added(store, { reference: log }, SECOND, ending);
    const stored = (await held(store))?.content ?? null;
    expect(stored).toContain(newer);
    expect(readErrandLog(stored)).toEqual({ status: "read", entries: [{ ...ending, id: SECOND }], malformed: [], unknown: [{ id: FIRST }] });
  });
  it("is refused with the store's own answer where the log can't be read, and nothing is written", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    const refusal = { code: "lock-held", class: "recoverable", lock: "state", condition: "The store is locked.", remedy: { text: "Retry." } } as const;
    const locked: Store = { ...store, batch: input => store.batch(input), read: async () => ({ status: "refused", refusal }) };
    expect(await add(locked, { reference: log }, FIRST, ending)).toEqual({ status: "refused", refusal });
    expect(await held(store)).toBeNull();
  });
  it("takes no record but a log", async () => {
    const { h: { a: { store } }, log } = await errandInTwoClones();
    await expect(add(store, { reference: recordReferences["work-item/description"](log.owner) }, FIRST, ending)).rejects.toThrow("work-item/description");
  });
});

describe("an entry that does not fit", () => {
  const listing = (count: number) => ({ ...word, endings: Array.from({ length: count }, (_, index) => (index + 1).toString(16).padStart(8, "0")) });
  it("says so for a word whose list of endings is what no longer fits, and the log still takes an ending", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log }, FIRST, ending);
    const before = await held(store);
    expect(await add(store, { reference: log }, SECOND, listing(200))).toEqual({ status: "refused", refusal: { code: "endings-do-not-fit", class: "terminal",
      condition: expect.stringMatching(/takes \d{4} characters .* the most is 2000\. .*200 endings/u), remedy: { text: expect.stringContaining("Ask for the merge") } } });
    expect(await held(store)).toEqual(before);
    await added(store, { reference: log }, SECOND, ending);
    await added(store, { reference: log }, THIRD, listing(20));
    expect(Object.keys(entriesIn(await held(store)))).toEqual([FIRST, SECOND, THIRD]);
  });
  it("says so for any other entry, and for a word that would be too long with one ending", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    const tooLong = { status: "refused", refusal: { code: "entry-too-long", class: "recoverable", condition: expect.stringContaining("the most is 2000."),
      remedy: { text: "Shorten its text, then retry." } } };
    expect(await add(store, { reference: log }, FIRST, { ...mergeByWord, namedBy: "x".repeat(2_000) })).toEqual(tooLong);
    expect(await add(store, { reference: log }, FIRST, { ...listing(3), branch: "x".repeat(2_000) })).toEqual(tooLong);
    expect(await held(store)).toBeNull();
  });
});

describe("a write bound to the log its caller read", () => {
  it("lands while the log is as it was read", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log, expected: null }, FIRST, ending);
    await added(store, observed(await held(store)), SECOND, { ...word, endings: [FIRST] });
    expect(entriesIn(await held(store))).toEqual({ [FIRST]: ending, [SECOND]: { ...word, endings: [FIRST] } });
  });
  it("is refused once the log has changed, writes nothing, and lands when it is made again on a fresh read", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log }, FIRST, ending);
    const stale = observed(await held(store));
    await added(store, { reference: log }, SECOND, ending);
    const before = await held(store);
    expect(await add(store, stale, THIRD, mergeByWord)).toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [log] } });
    expect(await held(store)).toEqual(before);
    await added(store, observed(before), THIRD, mergeByWord);
    expect(Object.keys(entriesIn(await held(store)))).toEqual([FIRST, SECOND, THIRD]);
  });
  it("is refused where it observed no log and there is one now, or observed one that is gone", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log }, FIRST, ending);
    const before = await held(store);
    expect(await add(store, { reference: log, expected: null }, SECOND, ending)).toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
    expect(await held(store)).toEqual(before);
    success(await store.batch({ provenance, writes: [{ action: "remove", reference: log, expected: observed(before).expected!.version }] }));
    expect(await add(store, observed(before), SECOND, ending)).toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
    expect(await held(store)).toBeNull();
  });
  it("is refused where the log's open conflicts are not the ones that were read", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log }, FIRST, ending);
    const before = await held(store), { reference, expected } = observed(before);
    const conflicts = [recordReferences["work-item/conflict-record"](log.owner, "0".repeat(64))];
    expect(await add(store, { reference, expected: { version: expected!.version, conflicts } }, SECOND, ending))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
    expect(await held(store)).toEqual(before);
  });
  it("is refused where another entry lands between its own read and its write", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log }, FIRST, ending);
    const racing = withCompetingBatch(store, async () => { await added(store, { reference: log }, SECOND, ending); });
    expect(await add(racing, observed(await held(store)), THIRD, mergeByWord)).toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
    expect(entriesIn(await held(store))).toEqual({ [FIRST]: ending, [SECOND]: ending });
  });
});

describe("a write bound to nothing", () => {
  it("is merged in where another entry lands between its own read and its write", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    await added(store, { reference: log }, FIRST, ending);
    const racing = withCompetingBatch(store, async () => { await added(store, { reference: log }, SECOND, landed); });
    expect(await added(racing, { reference: log }, THIRD, ending)).toBe(THIRD);
    expect(entriesIn(await held(store))).toEqual({ [FIRST]: ending, [SECOND]: landed, [THIRD]: ending });
  });
  it("is refused where another write makes the log first, and lands when it is made again", async () => {
    const { h: { a: { store } }, log, held } = await errandInTwoClones();
    const racing = withCompetingBatch(store, async () => { await added(store, { reference: log }, FIRST, ending); });
    expect(await add(racing, { reference: log }, SECOND, ending)).toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
    expect(entriesIn(await held(store))).toEqual({ [FIRST]: ending });
    await added(racing, { reference: log }, SECOND, ending);
    expect(Object.keys(entriesIn(await held(store)))).toEqual([FIRST, SECOND]);
  });
});

describe("a log that two clones add to", () => {
  it("keeps every entry of both, and both read the same from it", async () => {
    const { h: { a, b }, log, held, sync } = await errandInTwoClones(), given = { ...word, endings: [FIRST] };
    await added(a.store, { reference: log }, FIRST, ending);
    await sync();
    await added(a.store, { reference: log }, FOURTH, given);
    await added(b.store, { reference: log }, SECOND, theirs);
    await added(b.store, { reference: log }, THIRD, { ...mergeByWord, word: FOURTH });
    await sync();
    const [first, second] = [await held(a.store), await held(b.store)];
    expect(entriesIn(first)).toEqual({ [FIRST]: ending, [SECOND]: theirs, [THIRD]: { ...mergeByWord, word: FOURTH }, [FOURTH]: given });
    expect(readErrandLog(second?.content ?? null)).toEqual(readErrandLog(first?.content ?? null));
    expect([first?.conflicts, second?.conflicts]).toEqual([[], []]);
  });
  it("keeps the entries of both where each of them made the log", async () => {
    const { h: { a, b }, log, held, sync } = await errandInTwoClones();
    await added(a.store, { reference: log }, SECOND, { ...ending, clone: CLONE });
    await added(b.store, { reference: log }, FIRST, theirs);
    await sync();
    for (const { store } of [a, b]) expect(entriesIn(await held(store))).toEqual({ [FIRST]: theirs, [SECOND]: ending });
  });
});
