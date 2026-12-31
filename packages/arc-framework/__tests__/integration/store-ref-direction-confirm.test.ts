/** a confirmation holds for the document that the person was shown, also when another session writes between its check and its write */
import { describe, expect, it } from "vitest";
import { confirmDirection } from "../../src/lib/direction/confirm.js";
import { removeEntries } from "../../src/lib/inbox/remove.js";
import { localCalendarDate } from "../../src/lib/local-calendar-date.js";
import { CONFIRMED, DIRECTION, directionItem, directionNow, directionText, idOf, orderIn, seedDirection } from "../helpers/direction-commands.js";
import { directionConflict, fileConflicts } from "../helpers/direction-document.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { success } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;

async function direction(order: string) {
  const h = await createInboxRaceHarness();
  return { ...h, document: await seedDirection(h, directionText(order)) };
}
function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}
const readNow = async (h: Harness) => success(await h.fixture.store.read({ reference: h.fixture.reference("project-vector/direction") }));
const removeByOther = async (h: Harness, name: string) => {
  const other = { ...h.context, store: h.other }, { version } = await directionItem(other, name);
  return removeEntries([{ id: idOf(name), from: DIRECTION, expectedVersion: version, as: "done", reason: "It shipped" }], other);
};

describe("a confirmation while another session writes", () => {
  it("is refused after one try, and goes through at the version that is read then", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await direction("a 1 2"), { context, writes } = raced(h, { observations, rival: () => saveList(h.other, h.fixture.reference("project-vector/direction"), () => directionText("a 2 1")) });
      const result = await confirmDirection({ document: "project", expectedVersion: h.document.version }, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "changed-document", remedy: { text: expect.stringContaining("`arc direction`") } });
        expect(writes).toHaveLength(1);
        expect(await directionNow(h)).toBe(directionText("a 2 1"));
        expect(await confirmDirection({ document: "project", expectedVersion: (await readNow(h)).version }, h.context)).toMatchObject({ state: "confirmed" });
        expect(await directionNow(h)).toBe(directionText("a 2 1").replace(CONFIRMED, `- _Order confirmed:_ \`${localCalendarDate(h.context.now())}\``));
      } };
    });
  });

  it.each(["before it reads", "between its check and its write"])("brings no entry back that left %s", async when => {
    const h = await direction("a 1 2"), { context } = raced(h, { rival: async () => when.startsWith("between") ? removeByOther(h, "1") : undefined });
    if (when.startsWith("before")) await removeByOther(h, "1");
    expect(await confirmDirection({ document: "project", expectedVersion: h.document.version }, context)).toMatchObject({ state: "refused", code: "changed-document" });
    expect(orderIn(await directionNow(h))).toBe("a 2");
    expect(await confirmDirection({ document: "project", expectedVersion: (await readNow(h)).version }, h.context)).toMatchObject({ state: "confirmed" });
    expect(orderIn(await directionNow(h))).toBe("a 2");
  });
});

it("dates an order that shows a conflict, and leaves the conflict open", async () => {
  const h = await direction("a 1 2");
  await fileConflicts(h.fixture.store, directionConflict("one", idOf("1")));
  const before = await readNow(h);
  expect(await confirmDirection({ document: "project", expectedVersion: before.version }, h.context)).toMatchObject({ state: "confirmed" });
  expect(await readNow(h)).toMatchObject({ conflicts: before.conflicts, content: expect.stringContaining(`\`${localCalendarDate(h.context.now())}\``) as string });
  expect(before.conflicts).toHaveLength(1);
});
