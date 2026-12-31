/** a removal from the project's order is decided from the document as it stands, and its reason is on the commit that makes it */
import { describe, expect, it } from "vitest";
import { editEntries } from "../../src/lib/inbox/edit.js";
import { removeEntries, type EntryRemovalRequest } from "../../src/lib/inbox/remove.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { parseCommitRemovals } from "../../src/lib/store/commit-provenance.js";
import type { RemovalRecord } from "../../src/lib/store/removal-record.js";
import { DIRECTION, directionItem, directionNow, directionText, idOf, itemText, orderIn, seedDirection, TOP_TEXT } from "../helpers/direction-commands.js";
import { leftIn } from "../helpers/entry-in-place.js";
import { recordedRemovals, removeListed, type AskedRemoval } from "../helpers/entry-removal.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { saveList } from "../helpers/inbox-route.js";
import { makeGitExec } from "../helpers/integration.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const REF = "refs/arc/project/direction", TWO_TRIES = [{ landed: false, merged: [] }, { landed: true, merged: [] }];

async function direction(order: string) {
  const h = await createInboxRaceHarness();
  await seedDirection(h, directionText(order));
  return h;
}
function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}
const removalOf = async (context: InboxContext, name: string, asked: AskedRemoval = {}): Promise<EntryRemovalRequest> => ({ id: idOf(name), from: DIRECTION,
  expectedVersion: (await directionItem(context, name)).version, as: "done", reason: "It is reached", ...asked });
const save = (h: Harness, change: (content: string) => string) => saveList(h.other, h.fixture.reference("project-vector/direction"), change);
const messages = async (h: Harness, ref: string): Promise<string[]> => (await makeGitExec(h.fixture.root)("git", ["log", "--format=%B%x00", ref])).stdout.split("\0").map(text => text.trim()).filter(text => text !== "");

/** read a commit's removals as a build does that came before direction documents: it knows four kinds of list, and one of any
 * other kind keeps it from reading every removal of the commit */
function readByOlderBuild(message: string): RemovalRecord[] | null {
  const known = ["personal/inbox", "project-inbox/inbox", "work-item/inbound", "work-item/description"], read = parseCommitRemovals(message);
  return read?.removals.every(({ list, kept }) => known.includes(list.kind) && (kept === undefined || known.includes(kept.list.kind))) ? read.removals : null;
}

it("records an outcome's removal on the one commit that also moves its entries", async () => {
  const h = await direction("a 1 2 | b | last 3"), before = await messages(h, REF);
  expect(await removeEntries([await removalOf(h.context, "a")], h.context)).toMatchObject({ entries: [{ outcome: "removed", entriesMoved: 2 }] });
  const text = await directionNow(h), [latest = "", ...earlier] = await messages(h, REF);
  expect(earlier).toEqual(before);
  expect(parseCommitRemovals(latest)?.removals).toMatchObject([{ id: idOf("a"), title: "Outcome a", kind: "done", reason: "It is reached", removedBy: "test-user" }]);
  expect(orderIn(text)).toBe("b | last 3 1 2");
  expect(text.startsWith(`${TOP_TEXT}\n\n${itemText("b")}\n\n`)).toBe(true);
  expect(await recordedRemovals(h.context, idOf("a"))).toMatchObject([{ from: { list: DIRECTION }, kind: "done" }]);
});

describe("a removal while another session writes", () => {
  it("moves and counts an entry that the other session has just put under the outcome", async () => {
    const h = await direction("a 1 | last 2"), other = { ...h.context, store: h.other };
    const { context, writes } = raced(h, { rival: () => routeEntry({ to: DIRECTION, content: "### New", place: { under: idOf("a") } }, other) });
    expect(await removeEntries([await removalOf(h.context, "a")], context)).toMatchObject({ entries: [{ outcome: "removed", entriesMoved: 2 }] });
    expect(orderIn(await directionNow(h))).toBe("last 2 1 New");
    expect(writes).toMatchObject(TWO_TRIES);
  });

  it("takes an entry from where the other session has just moved it", async () => {
    const h = await direction("a 1 2 | b 3"), other = { ...h.context, store: h.other };
    const { context, writes } = raced(h, { rival: async () => editEntries([{ id: idOf("1"), in: DIRECTION, expectedVersion: (await directionItem(other, "1")).version, after: idOf("3") }], other) });
    expect(await removeEntries([await removalOf(h.context, "1")], context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(orderIn(await directionNow(h))).toBe("a 2 | b 3");
    expect(writes).toMatchObject(TWO_TRIES);
  });

  it("leaves an item that the other session changed, and records nothing", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await direction("a 1 2"), { context, writes } = raced(h, { observations, rival: () => save(h, text => text.replace("Reason a", "Another reason")) });
      const result = await removeEntries([await removalOf(h.context, "a")], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "changed-entry", foundVersion: (await directionItem(h.context, "a")).version });
        expect(orderIn(await directionNow(h))).toBe("a 1 2");
        expect(await recordedRemovals(h.context, idOf("a"))).toEqual([]);
      } };
    });
  });

  it("leaves an item whose counterpart the other session has just removed", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await direction("a 1 2"), other = { ...h.context, store: h.other };
      const { context, writes } = raced(h, { observations, rival: async () => removeEntries([await removalOf(other, "2")], other) });
      const { version } = await directionItem(h.context, "2");
      const result = await removeEntries([await removalOf(h.context, "1", { as: "duplicate", kept: `${DIRECTION}:${idOf("2")}`, keptVersion: version })], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "kept-gone" });
        expect(orderIn(await directionNow(h))).toBe("a 1");
      } };
    });
  });
});

it("leaves every removal on another list's commit readable by a build from before direction documents", async () => {
  const h = await direction("a 1"), first = "12345678", second = "87654321", inbox = h.fixture.reference("project-inbox/inbox");
  const { version } = await directionItem(h.context, "1"), kept = { kept: `${DIRECTION}:${idOf("1")}`, keptVersion: version };
  await h.inbox("project", `${entry(first, "One")}\n\n${entry(second, "Two")}`);
  const seeded = await messages(h, "refs/arc/project/inbox");
  expect(leftIn(await removeListed(h.context, "project", first, { as: "duplicate", reason: "The order has it", ...kept }))).toMatchObject({ code: "kept-direction" });
  expect(await messages(h, "refs/arc/project/inbox")).toEqual(seeded);
  await removeListed(h.context, "project", first, { as: "folded", reason: "Now an entry of the project's order" });
  const [latest = ""] = await messages(h, "refs/arc/project/inbox");
  expect(readByOlderBuild(latest)).toMatchObject([{ id: first, kind: "folded", reason: "Now an entry of the project's order" }]);
  expect(parseCommitRemovals(latest)?.removals[0]).toEqual(expect.not.objectContaining({ kept: expect.anything() }));
  // the reader above does tell the two apart: it reads none of the document's own removals, on a ref that no older build searches
  await removeEntries([await removalOf(h.context, "1")], h.context);
  expect(readByOlderBuild((await messages(h, REF))[0] ?? "")).toBeNull();
  expect(inbox.kind).toBe("project-inbox/inbox");
});
