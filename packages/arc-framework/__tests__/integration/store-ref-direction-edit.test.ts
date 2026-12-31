/** two sessions change one direction document: what each asked holds, and neither undoes the other */
import { describe, expect, it } from "vitest";
import { editEntries, type EntryEdit } from "../../src/lib/inbox/edit.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { DIRECTION, directionItem, directionNow, directionText, idOf, itemText, orderIn, seedDirection, TOP_TEXT } from "../helpers/direction-commands.js";
import { leftIn, type AskedEdit } from "../helpers/entry-in-place.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const TWO_TRIES = [{ landed: false, merged: [] }, { landed: true, merged: [] }];

async function direction(order: string) {
  const h = await createInboxRaceHarness();
  await seedDirection(h, directionText(order));
  return h;
}
function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}
const editOf = async (context: InboxContext, name: string, asked: AskedEdit): Promise<EntryEdit> => ({ id: idOf(name), in: DIRECTION, expectedVersion: (await directionItem(context, name)).version, ...asked });
const save = (h: Harness, change: (content: string) => string) => saveList(h.other, h.fixture.reference("project-vector/direction"), change);

describe("a move while another session writes", () => {
  it("holds beside that session's move of another entry, and leaves the confirmed order's line", async () => {
    const h = await direction("a 1 2 3 | b 4"), other = { ...h.context, store: h.other };
    const { context, writes } = raced(h, { rival: async () => editEntries([await editOf(other, "3", { before: idOf("1") })], other) });
    expect(await editEntries([await editOf(h.context, "4", { after: idOf("1") })], context)).toMatchObject({ entries: [{ outcome: "edited" }] });
    const text = await directionNow(h);
    expect(orderIn(text)).toBe("a 3 1 4 2 | b");
    expect(text.startsWith(`${TOP_TEXT}\n\n${itemText("a")}\n\n`)).toBe(true);
    expect(writes).toMatchObject(TWO_TRIES);
  });

  it("goes to where its neighbor stands now", async () => {
    const h = await direction("a 2 1 | b 3 4"), { context, writes } = raced(h, { rival: () => save(h, () => directionText("a 2 | b 3 1 4")) });
    expect(await editEntries([await editOf(h.context, "2", { after: idOf("1") })], context)).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(orderIn(await directionNow(h))).toBe("a | b 3 1 2 4");
    expect(writes).toMatchObject(TWO_TRIES);
  });

  it("leaves the item where it is once its neighbor is gone, and the rest of the request lands", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await direction("a 1 2 | b 3"), { context, writes } = raced(h, { observations, rival: () => save(h, () => directionText("a 1 | b 3")) });
      const result = await editEntries([await editOf(h.context, "1", { after: idOf("2") }), await editOf(h.context, "3", { why: "New." })], context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ entries: [{ outcome: "left", code: "place-gone" }, { outcome: "edited" }] });
        expect(orderIn(await directionNow(h))).toBe("a 1 | b 3");
        expect((await directionItem(h.context, "3")).fields["Why here"]).toBe("New.");
        expect(await editEntries([await editOf(h.context, "1", { after: idOf("3") })], h.context)).toMatchObject({ entries: [{ outcome: "edited" }] });
        expect(orderIn(await directionNow(h))).toBe("a | b 3 1");
      } };
    });
  });

  it("is held to the version given: an item that says something else now is left, with the version found", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await direction("a 1 2"), move = await editOf(h.context, "1", { after: idOf("2") });
      const { context, writes } = raced(h, { observations, rival: () => save(h, content => content.replace("Reason 1", "Another reason")) });
      const result = await editEntries([move], context);
      return { writes, assertRefused: async () => {
        const { version } = await directionItem(h.context, "1");
        expect(leftIn(result)).toMatchObject({ code: "changed-entry", foundVersion: version });
        expect(orderIn(await directionNow(h))).toBe("a 1 2");
        expect(await editEntries([{ ...move, expectedVersion: version }], h.context)).toMatchObject({ entries: [{ outcome: "edited" }] });
      } };
    });
  });
});

it("changes an item's fields where another session has just moved it", async () => {
  const h = await direction("a 1 2 | b 3"), { context, writes } = raced(h, { rival: () => save(h, () => directionText("a 2 | b 1 3")) });
  expect(await editEntries([await editOf(h.context, "1", { work: "`one-unit`" })], context)).toMatchObject({ entries: [{ outcome: "edited" }] });
  expect(orderIn(await directionNow(h))).toBe("a 2 | b 1 3");
  expect((await directionItem(h.context, "1")).fields.Work).toBe("`one-unit`");
  expect(writes).toMatchObject(TWO_TRIES);
});

it("leaves an item that is in conflict, and edits another beside it", async () => {
  const h = await direction("a 1 2"), reference = h.fixture.reference("project-vector/direction"), before = await h.context.store.read({ reference });
  if (before.status === "refused") throw new Error(before.refusal.condition);
  for (const reason of ["Mine", "Theirs"]) {
    await h.other.write({ action: "put", reference, expected: before.result.version, content: before.result.content.replace("Reason 1", reason), provenance: { verb: "save", lifecycleAction: "edit" } });
  }
  expect(await editEntries([await editOf(h.context, "1", { after: idOf("2") }), await editOf(h.context, "2", { why: "New." })], h.context)).toMatchObject({ entries: [{ outcome: "left", code: "entry-conflicted" }, { outcome: "edited" }] });
  expect(orderIn(await directionNow(h))).toBe("a 1 2");
});
