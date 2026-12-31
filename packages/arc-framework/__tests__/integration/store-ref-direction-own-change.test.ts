/** a change of ARC's own while other sessions write: it decides again from what they left, three times at most, and never undoes their work */
import { describe, expect, it } from "vitest";
import { changeDirection, type OwnChange } from "../../src/lib/direction/own-change.js";
import { DIRECTION, directionNow, directionText, idOf, orderIn, seedDirection } from "../helpers/direction-commands.js";
import { directionConflict, fileConflicts } from "../helpers/direction-document.js";
import { recordedRemovals } from "../helpers/entry-removal.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
async function direction(order: string) {
  const h = await createInboxRaceHarness();
  await seedDirection(h, directionText(order));
  return h;
}
function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}
const save = (h: Harness, change: (content: string) => string) => saveList(h.other, h.fixture.reference("project-vector/direction"), change);
/** take out every entry whose text says that it is done */
const removeDone: OwnChange<number> = { document: DIRECTION, repair: "arc direction tidy", verb: "archive", decide: items => {
  const done = items.filter(({ bytes }) => bytes.includes("done"));
  return { result: done.length, change: { kind: "remove", entries: done.map(({ id = "" }) => ({ id, reason: "Shipped: one" })) } };
} };
const done = (name: string) => (content: string) => content.replace(`Text of ${name}.`, `Text of ${name}, done.`);

describe("a change of ARC's own while another session writes", () => {
  it("is decided again from the document as that session left it", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await direction("a 1 2 3");
      await save(h, done("1"));
      const { context, writes } = raced(h, { observations, rival: () => save(h, content => done("3")(content).replace("Text of 1, done.", "Text of 1, open again.")) });
      const result = await changeDirection(removeDone, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ status: "settled", result: 1, changed: [idOf("3")], notUpdated: null });
        expect(orderIn(await directionNow(h))).toBe("a 1 2");
        expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
        expect(await recordedRemovals(h.context, idOf("1"))).toEqual([]);
      } };
    });
  });

  it("is given up after three tries, with nothing written and one line that says so", async () => {
    const h = await direction("a 1 2");
    await save(h, done("1"));
    const { context, writes } = raced(h, { on: "every", rival: attempt => save(h, content => content.replace(/Reason 2.*/u, `Reason 2, change ${String(attempt)}`)) });
    const result = await changeDirection(removeDone, context);
    expect(writes.map(({ landed }) => landed)).toEqual([false, false, false]);
    expect(result).toMatchObject({ status: "not-updated", code: "version-conflict" });
    expect(result.notUpdated).toMatch(/^The project's direction document was not updated\. It changed again on each of 3 attempts[^\n]*nothing was written\. Run `arc direction tidy` once[^\n]*\.$/u);
    expect(orderIn(await directionNow(h))).toBe("a 1 2");
    expect(await changeDirection(removeDone, h.context)).toMatchObject({ status: "settled", changed: [idOf("1")] });
    expect(await recordedRemovals(h.context, idOf("1"))).toHaveLength(1);
  });

  it("stops at a conflict that the other session's write has just left", async () => {
    const h = await direction("a 1 2");
    await save(h, done("1"));
    const { context, writes } = raced(h, { rival: () => fileConflicts(h.other, directionConflict("one", idOf("2"))) });
    expect(await changeDirection(removeDone, context)).toMatchObject({ status: "not-updated", code: "record-conflicted" });
    expect(writes).toMatchObject([{ landed: false }]);
    expect(orderIn(await directionNow(h))).toBe("a 1 2");
  });
});
