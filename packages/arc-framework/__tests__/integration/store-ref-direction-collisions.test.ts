/** a change of the project's order that loses to another session on every try writes nothing, says so, and lands once when it is asked again */
import { expect, it } from "vitest";
import { editEntries } from "../../src/lib/inbox/edit.js";
import { removeEntries } from "../../src/lib/inbox/remove.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { DIRECTION, directionItem, directionNow, directionText, idOf, orderIn, seedDirection } from "../helpers/direction-commands.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { success } from "../helpers/store/suite-tools.js";

interface Request { ask: (context: InboxContext, version: string) => Promise<object>; order: string }
const REQUESTS: Record<string, Request> = {
  "an add": { ask: context => routeEntry({ to: DIRECTION, content: "### New\n", place: { after: idOf("1") } }, context), order: "a 1 New 2 | b" },
  "an edit": { ask: (context, version) => editEntries([{ id: idOf("1"), in: DIRECTION, expectedVersion: version, work: "`one-unit`" }], context), order: "a 1 2 | b" },
  "a move": { ask: (context, version) => editEntries([{ id: idOf("1"), in: DIRECTION, expectedVersion: version, under: idOf("b") }], context), order: "a 2 | b 1" },
  "a removal": { ask: (context, version) => removeEntries([{ id: idOf("1"), from: DIRECTION, expectedVersion: version, as: "done", reason: "It is reached" }], context), order: "a 2 | b" },
};

it.each(Object.entries(REQUESTS))("%s", async (_, { ask, order }) => {
  const h = await createInboxRaceHarness(), { reference } = await seedDirection(h, directionText("a 1 2 | b")), { version } = await directionItem(h.context, "1");
  const history = async () => success(await h.context.store.history({ reference })).length;
  const { store, writes } = raceWrites(h.context.store, { on: "every", rival: attempt => saveList(h.other, reference, content => content.replace(/A note that somebody wrote\..*$/mu, `A note that somebody wrote. ${String(attempt)}`)) });
  const refused = await ask({ ...h.context, store }, version);
  expect(refused).toMatchObject({ state: "refused", code: "version-conflict", reason: "The project's direction document kept changing: each of the 3 attempts to write this request found it changed again. Nothing was written.",
    remedy: { text: "Run the same request again once the other sessions' writes have finished." } });
  expect(writes.map(({ landed }) => landed)).toEqual([false, false, false]);
  const left = directionText("a 1 2 | b").replace("somebody wrote.", "somebody wrote. 3"), before = await history();
  expect(await directionNow(h)).toBe(left);

  expect(await ask(h.context, version)).not.toMatchObject({ state: "refused" });
  expect([orderIn(await directionNow(h)), await history()]).toEqual([order, before + 1]);
  expect(await directionNow(h)).not.toBe(left);
}, 60_000);
