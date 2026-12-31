/** two sessions add to one direction document: each add is decided from the document as it stands at its write */
import { describe, expect, it } from "vitest";
import { routeEntry, type RouteEntryInput } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { DIRECTION, directionNow, directionText, idOf, itemText, orderIn, seedDirection, TOP_TEXT } from "../helpers/direction-commands.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { success } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const item = (title: string) => `### ${title}\n\n- _Why here:_ It is next.\n`;

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}
const add = (context: InboxContext, title: string, place: RouteEntryInput["place"] = {}) => routeEntry({ to: DIRECTION, content: item(title), place }, context);
const rival = (h: Harness, change: (content: string) => string) => saveList(h.other, h.fixture.reference("project-vector/direction"), change);

describe("an add while another session writes", () => {
  it("lands beside a neighbor where that session has just moved it", async () => {
    const h = await createInboxRaceHarness();
    await seedDirection(h, directionText("a 1 2 | b 3"));
    const { context, writes } = raced(h, { rival: () => rival(h, () => directionText("a 2 | b 3 1")) });
    expect(await add(context, "Mine", { before: idOf("1") })).toMatchObject({ state: "routed" });
    expect(orderIn(await directionNow(h))).toBe("a 2 | b 3 Mine 1");
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
  });

  it("refuses once its neighbor is gone and writes nothing, and one beside an item that is there then lands", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await createInboxRaceHarness();
      await seedDirection(h, directionText("a 1 2"));
      const { context, writes } = raced(h, { observations, rival: () => rival(h, () => directionText("a 1")) });
      const result = await add(context, "Mine", { after: idOf("2") });
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "place-gone", reason: expect.stringContaining(`${DIRECTION}:22222222`) });
        expect(await directionNow(h)).toBe(directionText("a 1"));
        expect(await add(h.context, "Mine", { after: idOf("1") })).toMatchObject({ state: "routed" });
        expect(orderIn(await directionNow(h))).toBe("a 1 Mine");
      } };
    });
  });

  it("goes last when both add to the end of a last list, and leaves the confirmed order's line as it was", async () => {
    const h = await createInboxRaceHarness();
    await seedDirection(h, directionText("a 1 | last 2"));
    const { context, writes } = raced(h, { rival: () => add({ ...h.context, store: h.other }, "Theirs") });
    expect(await add(context, "Mine")).toMatchObject({ state: "routed" });
    const text = await directionNow(h);
    expect(orderIn(text)).toBe("a 1 | last 2 Theirs Mine");
    expect(text.startsWith(`${TOP_TEXT}\n\n${itemText("a")}\n\n`)).toBe(true);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
  });

  it("joins the first item that another session wrote meanwhile", async () => {
    const h = await createInboxRaceHarness();
    const { context, writes } = raced(h, { rival: () => add({ ...h.context, store: h.other }, "Theirs") });
    expect(await add(context, "Mine")).toMatchObject({ state: "routed" });
    const text = await directionNow(h);
    expect(orderIn(text)).toBe("last Theirs Mine");
    expect(text.match(/^# /gmu)).toHaveLength(1);
    expect(text).not.toContain("Order confirmed");
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
  });
});

it("lands beside an item that is in conflict, and leaves that conflict open", async () => {
  const h = await createInboxRaceHarness(), before = await seedDirection(h, directionText("a 1 2"));
  for (const reason of ["Mine", "Theirs"]) {
    await h.other.write({ action: "put", reference: before.reference, expected: before.version, content: before.content.replace("Reason 1", reason), provenance: { verb: "save", lifecycleAction: "edit" } });
  }
  expect(await add(h.context, "New", { after: idOf("2") })).toMatchObject({ state: "routed" });
  expect(orderIn(await directionNow(h))).toBe("a 1 2 New");
  expect(success(await h.context.store.read({ reference: before.reference })).conflicts).toHaveLength(1);
});
