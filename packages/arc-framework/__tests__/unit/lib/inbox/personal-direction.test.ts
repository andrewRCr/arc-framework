/** a person's own order takes every change that the project's does, and is changed and searched for its owner alone */
import { describe, expect, it } from "vitest";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { findEntryRemovals, searchRecentRemovals } from "../../../../src/lib/inbox/past-removals.js";
import { removeEntries, type EntryRemovalRequest } from "../../../../src/lib/inbox/remove.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { splitEntry } from "../../../../src/lib/inbox/split.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { BOTH_DOCUMENTS, DIRECTION, directionItem, directionNow, directionText, idOf, orderIn, PERSONAL_DIRECTION, seedDirection } from "../../../helpers/direction-commands.js";
import { ownReference } from "../../../helpers/direction-document.js";
import { leftIn } from "../../../helpers/entry-in-place.js";
import { keeping, recordedRemovals, removeListed } from "../../../helpers/entry-removal.js";
import { FILLING_LINE } from "../../../helpers/filling-lists.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { raceWrites } from "../../../helpers/inbox-race.js";
import { saveList } from "../../../helpers/inbox-route.js";

const inbox = "12345678", mine = "77777777";

/** both orders and both inboxes, with every write that the commands make from then on */
async function orders(own = "a 1 2 | b 3 | last 4", shared = "c 5 6") {
  const h = createInboxHarness(), text = directionText(own), project = directionText(shared), batches: BatchInput[] = [];
  await seedDirection(h, text, PERSONAL_DIRECTION);
  await seedDirection(h, project);
  await h.inbox("project", entry(inbox));
  await h.inbox("personal", entry(mine));
  const batch = h.context.store.batch.bind(h.context.store);
  h.context.store.batch = input => { batches.push(input); return batch(input); };
  const version = async (name: string, list: typeof PERSONAL_DIRECTION | typeof DIRECTION = PERSONAL_DIRECTION) => (await directionItem(h.context, name, list)).version;
  const removalOf = async (name: string, asked: Partial<EntryRemovalRequest> = {}, list: typeof PERSONAL_DIRECTION | typeof DIRECTION = PERSONAL_DIRECTION): Promise<EntryRemovalRequest> =>
    ({ id: idOf(name), from: list, expectedVersion: await version(name, list), as: "declined", reason: "Not now", ...asked });
  return { h, text, project, batches, version, removalOf, now: () => directionNow(h, PERSONAL_DIRECTION), shared: () => directionNow(h), order: async () => orderIn(await directionNow(h, PERSONAL_DIRECTION)) };
}
const kindsWritten = (batches: readonly BatchInput[]) => batches.map(({ writes }) => writes.map(({ reference }) => reference.kind));

describe("a change to a person's own order", () => {
  it("adds an item in its place, and the first one starts the document under its own title", async () => {
    const d = await orders();
    expect(await routeEntry({ to: PERSONAL_DIRECTION, content: "### New\n", place: { after: idOf("1") } }, d.h.context)).toMatchObject({ state: "routed", destination: { list: PERSONAL_DIRECTION } });
    expect([await d.order(), await d.shared(), kindsWritten(d.batches)]).toEqual(["a 1 New 2 | b 3 | last 4", d.project, [["user-vector/direction"]]]);
    const empty = createInboxHarness();
    expect(await routeEntry({ to: PERSONAL_DIRECTION, content: "### New\n" }, empty.context)).toMatchObject({ state: "routed" });
    expect(await directionNow(empty, PERSONAL_DIRECTION)).toMatch(/^# Direction: my order\n/u);
    await expect(directionNow(empty)).rejects.toThrow("No direction document is stored");
  });

  it("edits, moves and removes an item, and an outcome's entries stay", async () => {
    const d = await orders();
    expect(await editEntries([{ id: idOf("1"), in: PERSONAL_DIRECTION, expectedVersion: await d.version("1"), why: "Now.", under: idOf("b") }], d.h.context)).toMatchObject({ entries: [{ list: PERSONAL_DIRECTION, outcome: "edited" }] });
    expect((await directionItem(d.h.context, "1", PERSONAL_DIRECTION)).fields).toMatchObject({ "Why here": "Now." });
    expect(await removeEntries([await d.removalOf("b", { as: "done", reason: "Reached" })], d.h.context)).toMatchObject({ entries: [{ list: PERSONAL_DIRECTION, outcome: "removed", entriesMoved: 2 }] });
    expect([await d.order(), await d.shared()]).toEqual(["a 2 | last 4 3 1", d.project]);
    expect(kindsWritten(d.batches)).toEqual([["user-vector/direction"], ["user-vector/direction"]]);
  });

  it("goes with one to the project's order in one request file, each in its own document", async () => {
    const d = await orders(), edits = [{ id: idOf("1"), in: PERSONAL_DIRECTION, expectedVersion: await d.version("1"), after: idOf("2") }, { id: idOf("5"), in: DIRECTION, expectedVersion: await d.version("5", DIRECTION), after: idOf("6") }];
    expect(await editEntries(edits, d.h.context)).toMatchObject({ entries: [{ list: PERSONAL_DIRECTION, outcome: "edited" }, { list: DIRECTION, outcome: "edited" }] });
    expect([await d.order(), orderIn(await d.shared())]).toEqual(["a 2 1 | b 3 | last 4", "c 6 5"]);
  });

  it("needs to know whose order it is", async () => {
    const d = await orders(), context = { ...d.h.context, identity: "" };
    expect(await routeEntry({ to: PERSONAL_DIRECTION, content: "### New\n" }, context)).toMatchObject({ code: "identity-missing" });
    expect(await editEntries([{ id: idOf("1"), in: PERSONAL_DIRECTION, expectedVersion: await d.version("1"), why: "Now." }], context)).toMatchObject({ code: "identity-missing" });
    expect(await removeEntries([await d.removalOf("1")], context)).toMatchObject({ code: "identity-missing" });
    expect(d.batches).toEqual([]);
  });

  it("reaches the order of the person who runs it and no other", async () => {
    const d = await orders();
    d.h.fixture.identity("alice");
    const alice = { ...d.h.context, identity: "alice" };
    expect(leftIn(await editEntries([{ id: idOf("1"), in: PERSONAL_DIRECTION, expectedVersion: "v1:0000000000000000", why: "Now." }], alice))).toMatchObject({ code: "entry-gone" });
    expect(await routeEntry({ to: PERSONAL_DIRECTION, content: "### Hers\n" }, alice)).toMatchObject({ state: "routed" });
    expect(d.batches.flatMap(({ writes }) => writes.map(({ reference }) => reference.owner.name))).toEqual(["alice"]);
    d.h.fixture.identity("test-user");
    expect(await d.now()).toBe(d.text);
  });

  it("prints the shape of an item under the name asked for", async () => {
    const d = await orders();
    expect(await routeEntry({ to: PERSONAL_DIRECTION, template: true }, d.h.context)).toMatchObject({ state: "template", destination: { list: PERSONAL_DIRECTION }, template: expect.stringMatching(/^### /u), outcome: { template: expect.stringMatching(/^## /u) } });
    expect(await routeEntry({ to: PERSONAL_DIRECTION, template: true, content: "### New\n" }, d.h.context)).toMatchObject({ code: "invalid-input", reason: expect.stringContaining(PERSONAL_DIRECTION) });
    const twice = await routeEntry({ to: PERSONAL_DIRECTION, content: "### One\n\n### Two\n" }, d.h.context);
    expect(twice).toMatchObject({ code: "invalid-input", remedy: { text: expect.stringContaining(`\`arc route --template --to ${PERSONAL_DIRECTION}\``) } });
  });
});

describe("a direction document that kept changing", () => {
  it.each([[DIRECTION, "The project's direction document kept changing"], [PERSONAL_DIRECTION, "Your own direction document kept changing"]] as const)("is named for %s", async (list, said) => {
    const d = await orders(), reference = list === DIRECTION ? d.h.fixture.reference("project-vector/direction") : ownReference("test-user");
    const race = raceWrites(d.h.context.store, { on: "every", rival: attempt => saveList(d.h.context.store, reference, text => `Change ${String(attempt)}.\n\n${text}`) });
    expect(await routeEntry({ to: list, content: "### New\n" }, { ...d.h.context, store: race.store })).toMatchObject({ state: "refused", code: "version-conflict", reason: expect.stringContaining(said) });
  });
});

it("says that a person's own order is filling up, with the commands that make room in it", async () => {
  const d = await orders();
  await saveList(d.h.context.store, ownReference("test-user"), text => text.replace("Text of 4.", "x".repeat(FILLING_LINE)));
  const added = await routeEntry({ to: PERSONAL_DIRECTION, content: "### New\n" }, d.h.context);
  expect(added).toMatchObject({ state: "routed", warnings: [{ code: "list-filling", reason: expect.stringMatching(/^Your own direction document is \d+% full: .*`arc direction --personal` shows its items, `arc direction tidy` removes .*`arc entry remove --from personal-direction` removes any other\.$/u) }] });
});

describe("the entry that stays in place of another", () => {
  it.each([["an item of the person's own order", PERSONAL_DIRECTION, idOf("1")], ["an entry of the personal inbox", "personal", mine]])("is never %s for an item of the project's, which then goes as folded in the person's own words", async (_, list, id) => {
    const d = await orders(), kept = list === "personal" ? await keeping(d.h.context, "personal", mine) : { kept: `${list}:${id}`, keptVersion: await d.version("1") };
    for (const as of ["duplicate", "folded"] as const) {
      const left = leftIn(await removeEntries([await d.removalOf("5", { as, reason: "Mine has it", ...kept }, DIRECTION)], d.h.context));
      expect(left).toMatchObject({ code: "kept-private", remedy: { text: expect.stringMatching(/--from project-direction .*--as folded --reason.*own words.*duplicate/u) } });
      expect(left.reason).toContain(list === "personal" ? "your personal inbox" : "your own direction");
      expect(`${left.reason} ${left.remedy.text}`).not.toContain(id);
    }
    expect([await d.shared(), d.batches]).toEqual([d.project, []]);
    expect(await removeEntries([await d.removalOf("5", { as: "folded", reason: "Planned elsewhere" }, DIRECTION)], d.h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(JSON.stringify(d.batches.map(({ provenance }) => provenance))).not.toMatch(/user-vector|personal/u);
  });

  it("can be any that its owner sees for an item of a person's own order", async () => {
    const d = await orders();
    expect(await removeEntries([await d.removalOf("1", { as: "duplicate", reason: "The project has it", kept: `${DIRECTION}:${idOf("5")}`, keptVersion: await d.version("5", DIRECTION) })], d.h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await removeEntries([await d.removalOf("2", { as: "duplicate", reason: "My inbox has it", ...await keeping(d.h.context, "personal", mine) })], d.h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await removeEntries([await d.removalOf("3", { as: "folded", reason: "Part of 4", kept: `${PERSONAL_DIRECTION}:${idOf("4")}`, keptVersion: await d.version("4") })], d.h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect((await recordedRemovals(d.h.context, idOf("1"), idOf("2"), idOf("3"))).map(({ from, kept }) => [from, kept?.list]).sort()).toEqual([DIRECTION, "personal", PERSONAL_DIRECTION].map(list => [{ list: PERSONAL_DIRECTION, identity: "test-user" }, list]).sort());
    expect(kindsWritten(d.batches)).toEqual([["user-vector/direction"], ["user-vector/direction"], ["user-vector/direction"]]);
  });

  it.each(["personal", "project"])("is never an item of a person's own order for an entry of the %s inbox", async list => {
    const d = await orders(), id = list === "personal" ? mine : inbox;
    expect(leftIn(await removeListed(d.h.context, list, id, { as: "duplicate", reason: "My order has it", kept: `${PERSONAL_DIRECTION}:${idOf("1")}`, keptVersion: await d.version("1") })))
      .toMatchObject({ code: "kept-direction", remedy: { text: expect.stringMatching(new RegExp(`\`arc entry remove ${id} --from ${list} .*--as folded`, "u")) } });
    expect(d.batches).toEqual([]);
  });
});

describe("a removal from a person's own order, looked for later", () => {
  it("is found for its owner under the document's name, and no other search shows it", async () => {
    const d = await orders();
    await removeEntries([await d.removalOf("1", { as: "done", reason: "It shipped" })], d.h.context);
    const expected = { id: idOf("1"), title: "Entry 1", from: { list: PERSONAL_DIRECTION, identity: "test-user" }, kind: "done", reason: "It shipped" };
    expect(await findEntryRemovals({ ids: [idOf("1")] }, d.h.context)).toMatchObject({ removals: [expected], notFound: [] });
    expect(await findEntryRemovals({ ids: [], since: "1969-12-31" }, d.h.context)).toMatchObject({ removals: [expected] });
    expect(await searchRecentRemovals({ reviewAfterDays: 40_000 }, d.h.context)).toMatchObject({ status: "ok", result: { removals: [] } });
    d.h.fixture.identity("alice");
    expect(await findEntryRemovals({ ids: [idOf("1")] }, d.h.context)).toMatchObject({ removals: [], notFound: [idOf("1")] });
  });
});

describe("a command that does not take a direction document", () => {
  it.each(BOTH_DOCUMENTS)("says which command shows %s", async (list, shows) => {
    const d = await orders(), name = list === DIRECTION ? "5" : "1", version = await d.version(name, list);
    const split = await splitEntry({ id: idOf(name), list, expectedVersion: version, parts: "### One\n\n### Two\n" }, d.h.context);
    expect(split).toMatchObject({ state: "refused", code: "unsupported", remedy: { text: expect.stringMatching(new RegExp(`\`${shows}\`.*\`arc route --to ${list}\`.*\`arc entry edit --in ${list}\`.*\`arc entry remove --from ${list}\``, "u")) } });
    const moved = await routeEntry({ entryId: inbox, from: "project", expectedVersion: "v1:0000000000000000", to: list, section: "Inbox" }, d.h.context);
    expect(moved).toMatchObject({ state: "refused", code: "unsupported", remedy: { text: expect.stringContaining(`\`arc route --to ${list}\``) } });
  });

  it("says how an item goes from one order to the other, which no move does", async () => {
    const d = await orders(), version = await d.version("1");
    expect(await routeEntry({ entryId: idOf("1"), from: PERSONAL_DIRECTION, expectedVersion: version, to: DIRECTION }, d.h.context)).toMatchObject({ state: "refused", code: "unsupported",
      reason: expect.stringMatching(/from personal-direction to project-direction/u),
      remedy: { text: expect.stringMatching(new RegExp(`\`arc route --to ${DIRECTION}\`.*\`arc entry remove ${idOf("1")} --from ${PERSONAL_DIRECTION} --expected-version ${version} --as folded --reason <text>\``, "u")) } });
    expect(await routeEntry({ entryId: idOf("1"), from: PERSONAL_DIRECTION, expectedVersion: version, to: PERSONAL_DIRECTION }, d.h.context)).toMatchObject({ reason: expect.stringContaining(`within ${PERSONAL_DIRECTION}`), remedy: { text: expect.stringContaining(`\`arc entry edit ${idOf("1")} --in ${PERSONAL_DIRECTION}`) } });
    expect(d.batches).toEqual([]);
  });
});
