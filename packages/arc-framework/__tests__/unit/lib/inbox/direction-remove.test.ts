/** an item leaves the project's order with a kind and a reason, takes nothing else along, and can be found later */
import { describe, expect, it } from "vitest";
import { findEntryRemovals, searchRecentRemovals } from "../../../../src/lib/inbox/past-removals.js";
import { readEntryRemovals, removeEntries, type EntryRemovalRequest } from "../../../../src/lib/inbox/remove.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { CONFIRMED, DIRECTION, directionItem, directionNow, directionText, idOf, itemText, orderIn, seedDirection, TOP_TEXT } from "../../../helpers/direction-commands.js";
import { leftIn } from "../../../helpers/entry-in-place.js";
import { keeping, recordedRemovals, removeListed, type AskedRemoval } from "../../../helpers/entry-removal.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed } from "../../../helpers/inbox-route.js";

const inbox = "12345678";

async function direction(order: string, change: (text: string) => string = text => text) {
  const h = createInboxHarness(), text = change(directionText(order)), batches: BatchInput[] = [];
  await seedDirection(h, text);
  await h.inbox("project", entry(inbox, "Concern"));
  const batch = h.context.store.batch.bind(h.context.store);
  h.context.store.batch = input => { batches.push(input); return batch(input); };
  const removalOf = async (name: string, asked: AskedRemoval = {}): Promise<EntryRemovalRequest> => ({ id: idOf(name), from: DIRECTION, expectedVersion: (await directionItem(h.context, name)).version, as: "declined", reason: "Not wanted now", ...asked });
  const staying = async (name: string) => ({ kept: `${DIRECTION}:${idOf(name)}`, keptVersion: (await directionItem(h.context, name)).version });
  return { h, text, batches, removalOf, staying, remove: async (name: string, asked?: AskedRemoval) => removeEntries([await removalOf(name, asked)], h.context), now: () => directionNow(h), order: async () => orderIn(await directionNow(h)) };
}

describe("an entry that is removed", () => {
  it("leaves with its kind and its reason, and every other byte stays", async () => {
    const d = await direction("a 1 2 | last 3");
    expect(await d.remove("1", { as: "done", reason: "It shipped" })).toEqual({ schemaVersion: 1, mode: "entry-remove", state: "settled", entries: [{ id: idOf("1"), list: DIRECTION, outcome: "removed" }] });
    expect(await d.now()).toBe(d.text.replace(`${itemText("1")}\n\n`, ""));
    expect(d.batches).toMatchObject([{ writes: [{ action: "put" }], provenance: { verb: "entry-remove", lifecycleAction: "remove",
      removals: [{ list: { kind: "project-vector/direction" }, id: idOf("1"), title: "Entry 1", kind: "done", reason: "It shipped", removedBy: "test-user" }] } }]);
  });

  it.each([{ from: "a 1 | last 2", name: "2", to: "a 1" }, { from: "top 1 | a", name: "1", to: "a" }, { from: "last 1", name: "1", to: "" }])("leaves $from without $name", async ({ from, name, to }) => {
    const d = await direction(from);
    expect(await d.remove(name)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await d.order()).toBe(to);
    expect((await d.now()).startsWith(`${TOP_TEXT}\n`)).toBe(true);
    if (from.includes("last")) expect((await d.now()).endsWith("\n\n## No outcome\n")).toBe(true);
  });
});

describe("an outcome that is removed", () => {
  it.each([
    { from: "a 1 2 | b 3 | last 4", to: "b 3 | last 4 1 2", count: 2 },
    { from: "b 3 | a 2 1 | last", to: "b 3 | last 2 1", count: 2 },
    { from: "a 1 2 | b 3", to: "b 3 | last 1 2", count: 2 },
    { from: "top 3 | a 1", to: "top 3 | last 1", count: 1 },
    { from: "a | b 3", to: "b 3", count: 0 },
  ])("leaves $from with its entries last, in order, and says how many moved", async ({ from, to, count }) => {
    const d = await direction(from), before = await directionItem(d.h.context, from.includes("1") ? "1" : "3");
    expect(await d.remove("a", { as: "done", reason: "Reached" })).toEqual({ schemaVersion: 1, mode: "entry-remove", state: "settled", entries: [{ id: idOf("a"), list: DIRECTION, outcome: "removed", entriesMoved: count }] });
    expect(await d.order()).toBe(to);
    expect(await directionItem(d.h.context, from.includes("1") ? "1" : "3")).toMatchObject({ raw: before.raw, version: before.version });
    expect(d.batches).toHaveLength(1);
    expect(d.batches[0]?.provenance.removals).toMatchObject([{ id: idOf("a"), title: "Outcome a", kind: "done" }]);
    expect(await d.now()).toContain(`\n\n${CONFIRMED}\n\n`);
  });

  it("sets each entry that it leaves behind apart by one blank line, and keeps every other byte", async () => {
    const d = await direction("a 1 2 | b 3 | last 4", text => text.replaceAll("\n\n###", "\n\n\n###"));
    await d.remove("a");
    const [b, first, second, third, fourth] = ["b", "1", "2", "3", "4"].map(name => itemText(name));
    expect(await d.now()).toBe(`${TOP_TEXT}\n\n${b}\n\n\n${third}\n\n## No outcome\n\n\n${fourth}\n\n${first}\n\n${second}\n`);
  });

  it.each([["the outcome", "a", "1"], ["the entry", "1", "a"]])("counts only the entries that stay when one goes too and %s is named first", async (_name, first, second) => {
    const d = await direction("a 1 2 | b"), result = await removeEntries([await d.removalOf(first), await d.removalOf(second)], d.h.context);
    expect(result).toMatchObject({ entries: [first, second].map(name => name === "a" ? { id: idOf("a"), outcome: "removed", entriesMoved: 1 } : { id: idOf("1"), outcome: "removed" }) });
    expect(await d.order()).toBe("b | last 2");
    expect((await recordedRemovals(d.h.context, idOf("a"), idOf("1"))).map(({ id }) => id).sort()).toEqual([idOf("1"), idOf("a")]);
  });

  it("goes together with another, each with its own entries in turn", async () => {
    const d = await direction("a 1 | b 2 3 | last 4");
    expect(await removeEntries([await d.removalOf("b"), await d.removalOf("a")], d.h.context)).toMatchObject({ entries: [{ entriesMoved: 2 }, { entriesMoved: 1 }] });
    expect(await d.order()).toBe("last 4 2 3 1");
  });
});

describe("the item that stays in place of another", () => {
  it("is one of the same document, also under the outcome that goes", async () => {
    const d = await direction("a 1 2");
    expect(await d.remove("a", { as: "folded", reason: "Entry 1 says it", ...await d.staying("1") })).toMatchObject({ entries: [{ outcome: "removed", entriesMoved: 2 }] });
    expect(await d.remove("2", { as: "duplicate", reason: "The same work", ...await d.staying("1") })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await recordedRemovals(d.h.context, idOf("2"))).toMatchObject([{ from: { list: DIRECTION }, kind: "duplicate", kept: { list: DIRECTION, id: idOf("1") } }]);
  });

  it("is an entry of another list that those who read the order can see", async () => {
    const d = await direction("a 1 2"), unit = await d.h.workUnit("target", "alice", "active", entry("44444444", "Four")), { name } = unit.reference.owner;
    expect(await d.remove("1", { as: "folded", reason: "In the inbox", ...await keeping(d.h.context, "project", inbox) })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await d.remove("2", { as: "duplicate", reason: "The unit has it", ...await keeping(d.h.context, name, "44444444") })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await recordedRemovals(d.h.context, idOf("1"))).toMatchObject([{ from: { list: DIRECTION }, kept: { list: "project", id: inbox } }]);
    expect(await recordedRemovals(d.h.context, idOf("2"))).toMatchObject([{ from: { list: DIRECTION }, kept: { list: name, id: "44444444" } }]);
  });

  it("is left in place with the other when it is gone, changed, or named for removal too", async () => {
    const d = await direction("a 1 2 3"), kept = await d.staying("1"), same = { as: "duplicate", reason: "The same work" } as const;
    expect(leftIn(await d.remove("2", { ...same, kept: `${DIRECTION}:${idOf("9")}`, keptVersion: kept.keptVersion }))).toMatchObject({ code: "kept-gone", reason: expect.stringContaining(`${DIRECTION}:${idOf("9")}`) });
    expect(leftIn(await d.remove("2", { ...same, ...kept, keptVersion: "v1:0000000000000000" }))).toMatchObject({ code: "changed-entry", foundVersion: kept.keptVersion, remedy: { text: expect.stringContaining("--kept-version") } });
    expect(await removeEntries([await d.removalOf("2", { ...same, ...kept }), await d.removalOf("1")], d.h.context)).toMatchObject({ entries: [{ outcome: "left", code: "kept-gone" }, { outcome: "removed" }] });
    expect(await d.order()).toBe("a 2 3");
  });

  it("is never one of a personal inbox, which only its owner sees, and the item then goes as folded in the person's own words", async () => {
    const d = await direction("a 1");
    await d.h.inbox("personal", entry("55555555", "Mine"));
    const kept = await keeping(d.h.context, "personal", "55555555"), left = leftIn(await d.remove("1", { as: "duplicate", reason: "Mine has it", ...kept }));
    expect(left).toMatchObject({ code: "kept-private", remedy: { text: expect.stringMatching(/--as folded --reason.*own words.*duplicate/u) } });
    expect(left.remedy.text).not.toMatch(/55555555|arc route/u);
    expect(await d.now()).toBe(d.text);
    expect(await d.remove("1", { as: "folded", reason: "Part of what I plan for myself" })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(JSON.stringify(d.batches.map(({ provenance }) => provenance))).not.toMatch(/personal|55555555/u);
  });
});

describe("a removal from any other list", () => {
  it.each(["personal", "project", "unit"])("names no item of the order as the one that stays, from %s, and then goes as folded in the person's own words", async from => {
    const d = await direction("a 1"), { h } = d;
    await h.inbox("personal", entry(inbox));
    const list = from === "unit" ? (await h.workUnit("target", "test-user", "active", entry(inbox))).reference.owner.name : from, before = await listed(h.context, list);
    for (const as of ["duplicate", "folded"] as const) {
      const left = leftIn(await removeListed(h.context, list, inbox, { as, reason: "The order has it", ...await d.staying("1") }));
      expect(left).toMatchObject({ code: "kept-direction", reason: expect.stringContaining(`${DIRECTION}:${idOf("1")}`), remedy: { text: expect.stringMatching(/--as folded --reason.*own words.*duplicate/u) } });
      expect(left.remedy.text).toContain(`arc entry remove ${inbox} --from ${list} --expected-version ${before[0]?.version ?? ""}`);
    }
    expect([await listed(h.context, list), d.batches]).toEqual([before, []]);
    expect(await removeListed(h.context, list, inbox, { as: "folded", reason: "Now an entry of the project's order" })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(JSON.stringify(d.batches[0]?.provenance)).not.toContain("project-vector");
  });
});

describe("an item that is left in place", () => {
  it("is one that changed or that is gone, and the reason names the command that shows the order", async () => {
    const d = await direction("a 1"), { version } = await directionItem(d.h.context, "1");
    expect(leftIn(await d.remove("1", {}).then(async () => removeEntries([{ id: idOf("1"), from: DIRECTION, expectedVersion: version, as: "done", reason: "Again" }], d.h.context))))
      .toMatchObject({ code: "entry-gone", remedy: { text: expect.stringMatching(/`arc direction`.*`arc entry removals 11111111`/u) } });
    expect(leftIn(await removeEntries([{ id: idOf("a"), from: DIRECTION, expectedVersion: version, as: "done", reason: "Reached" }], d.h.context)))
      .toMatchObject({ code: "changed-entry", foundVersion: (await directionItem(d.h.context, "a")).version, remedy: { text: expect.stringContaining("`arc direction`") } });
    expect(await d.order()).toBe("a");
  });

  it("is every one of a document that never closes a comment, because items can hide below it", async () => {
    const d = await direction("a 1 | last 2", text => text.replace("Text of 2.", "Text of 2. <!-- open")), asked = { id: idOf("1"), from: DIRECTION, expectedVersion: "v1:0000000000000000", as: "done", reason: "Reached" } as const;
    expect(leftIn(await removeEntries([asked], d.h.context))).toMatchObject({ code: "record-malformed", reason: expect.stringMatching(/22222222 \(No outcome\) opens a comment/u) });
    expect(await d.now()).toBe(d.text);
  });

  it("is each of a request that names two lists", async () => {
    const d = await direction("a 1"), other = await removalRequest(d.h.context);
    expect(await removeEntries([await d.removalOf("1"), other], d.h.context)).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining(DIRECTION) });
    expect(d.batches).toEqual([]);
  });
});

async function removalRequest(context: Parameters<typeof keeping>[0]): Promise<EntryRemovalRequest> {
  const { keptVersion } = await keeping(context, "project", inbox);
  return { id: inbox, from: "project", expectedVersion: keptVersion, as: "declined", reason: "No" };
}

describe("a removal from the order, looked for later", () => {
  it("is found by its ID and since a date under the document's name in commands, and the inbox's own searches leave it out", async () => {
    const d = await direction("a 1 2"), { h } = d;
    await d.remove("1", { as: "duplicate", reason: "The same work", ...await d.staying("2") });
    await removeEntries([await removalRequest(h.context)], h.context);
    const expected = { id: idOf("1"), title: "Entry 1", from: { list: DIRECTION }, kind: "duplicate", reason: "The same work", removedBy: "test-user", kept: { list: DIRECTION, id: idOf("2") } };
    const byId = await findEntryRemovals({ ids: [idOf("1")] }, h.context), since = await findEntryRemovals({ ids: [], since: "1969-12-31" }, h.context);
    expect(byId).toMatchObject({ state: "searched", removals: [expected], notFound: [], unread: [] });
    expect(since).toMatchObject({ removals: expect.arrayContaining([expect.objectContaining(expected), expect.objectContaining({ id: inbox })]) });
    const recent = await searchRecentRemovals({ reviewAfterDays: 40_000 }, h.context);
    expect(recent).toMatchObject({ status: "ok", result: { removals: [{ id: inbox }] } });
  });

  it("is asked for in a request file as any other is", () => {
    const removal = { id: idOf("1"), from: DIRECTION, expectedVersion: "v1:0123456789abcdef", as: "folded", reason: "Now one entry", kept: `${DIRECTION}:${idOf("2")}`, keptVersion: "v1:0123456789abcdef" };
    expect(readEntryRemovals(JSON.stringify({ schemaVersion: 1, entries: [removal] }))).toEqual({ status: "ok", result: [removal] });
    expect(readEntryRemovals("{}")).toMatchObject({ status: "refused", refusal: { remedy: { text: expect.stringContaining("`arc direction --json`") } } });
  });
});
