/** over real Git, a list's size is the one it is stored at, whatever another session added in the meantime */
import { expect, it } from "vitest";
import { appendEntry } from "../../src/lib/inbox/entry-text.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../src/lib/store/limits.js";
import { FILLING_LINE, fillingIn, fillTo, storedBytes } from "../helpers/filling-lists.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { listed, moveRequest, saveList } from "../helpers/inbox-route.js";

const one = "11111111", two = "22222222", three = "33333333";
const HALF = "x".repeat(Math.floor(PROJECTED_RECORD_MAX_BYTES * 0.45));

it("warns about a capture that passes 80% only once it is merged with another session's", async () => {
  const h = await createInboxRaceHarness(), { reference } = await h.inbox("project", entry(one, "One"));
  const race = raceWrites(h.fixture.store, { rival: () => saveList(h.other, reference, text => appendEntry(text, "Inbox", entry(two, "Rival", HALF))) });
  const result = await routeEntry({ to: "project", content: `### **Captured**\n\n${HALF}\n` }, { ...h.context, store: race.store });
  expect(result).toMatchObject({ state: "routed" });
  expect(race.writes).toMatchObject([{ landed: true, merged: [reference] }]);
  expect((await listed(h.context, "project")).map(({ title }) => title).sort()).toEqual(["Captured", "One", "Rival"]);
  const bytes = await storedBytes(h.fixture.store, reference);
  expect(bytes).toBeGreaterThan(FILLING_LINE);
  expect(fillingIn(result)).toEqual([{ list: "project", bytes }]);
});

it("gives a move past the cap its refusal alone, though both of its lists are over 80%", async () => {
  const h = await createInboxRaceHarness();
  const personal = (await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`)).reference, project = (await h.inbox("project", entry(three, "Three"))).reference;
  await fillTo(h.other, personal, FILLING_LINE + 1000);
  await fillTo(h.other, project, PROJECTED_RECORD_MAX_BYTES);
  const result = await routeEntry(await moveRequest(h.context, "personal", two, "project"), h.context);
  expect(result).toMatchObject({ state: "refused", code: "record-malformed" });
  expect(result).not.toHaveProperty("warnings");
});
