/** several moves in one request land in one write, and an entry that cannot move is left without stopping the rest */
import { describe, expect, it } from "vitest";
import { listErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { routeEntries, routeEntry, RouteResultSchema } from "../../../../src/lib/inbox/route.js";
import type { MoveRequest } from "../../../../src/lib/inbox/route-place.js";
import { readMoveRequests } from "../../../../src/lib/inbox/route-request.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { parseRoutingReceipt, writeRoutingReceipt, type RoutingReceipt } from "../../../../src/lib/store/kinds/routing-receipt.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { setQueue } from "../../../helpers/inbox-queue.js";
import { listed, listedEntry, moveOf, saveLateEdit, saveList, settledEntries } from "../../../helpers/inbox-route.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";

type Harness = ReturnType<typeof createInboxHarness>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444";
const slugOf = ({ reference }: StoreRecord): string => reference.owner.name;
const ids = async (context: InboxContext, list: string): Promise<string[]> => (await listed(context, list)).map(({ id }) => id);
const outcomes = (result: Parameters<typeof settledEntries>[0]) => settledEntries(result).map(entry => entry.outcome === "left" ? entry.code : entry.outcome);

/** two personal entries, one in the project inbox, one on a design unit's list, and a store that keeps each batch */
async function lists() {
  const h = createInboxHarness(), batches: BatchInput[] = [];
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  const unit = slugOf(await h.workUnit("target", "test-user", "active", entry(four, "Four")));
  const store: Store = new Proxy(h.fixture.store, { get(target, key) {
    if (key === "batch") return (input: BatchInput) => { batches.push(input); return target.batch(input); };
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } });
  return { h, personal, project, unit, batches, context: { ...h.context, store } };
}

async function receipts({ context }: Harness): Promise<RoutingReceipt[]> {
  const found: RoutingReceipt[] = [];
  for (const input of [{ family: "personal", kind: "personal/routing-receipt" }, { family: "project-inbox", kind: "project-inbox/routing-receipt" }] as const) {
    const listing = success(await context.store.list(input));
    if (listing.status === "complete") found.push(...listing.records.map(({ content }) => {
      const parsed = parseRoutingReceipt(content);
      if (!parsed.success) throw new Error(parsed.error);
      return parsed.data;
    }));
  }
  return found;
}

/** move an entry out of an inbox, then save an edit made from the copy read before */
async function comeBack(h: Harness, saved: StoreRecord, list: string, id: string, to: string): Promise<void> {
  expect(await routeEntries([await moveOf(h.context, list, id, to)], h.context)).toMatchObject({ entries: [{ outcome: "routed" }] });
  await saveLateEdit(h.context.store, saved, content => content.replace(/Prose/u, `Late edit in ${list}`));
}

describe("a set of moves", () => {
  it("lands in one write, each list changed once, and names each entry with its place and version", async () => {
    const { h, unit, batches, context } = await lists();
    const moves = [await moveOf(context, "personal", one, "project", { options: { kind: "Fix", opening: "Settle this first.", decided: true } }),
      await moveOf(context, "personal", two, "project"), await moveOf(context, unit, four, "personal", { section: "Errand" })];
    const result = await routeEntries(moves, context);
    const [first, second] = [await listedEntry(h.context, "project", one), await listedEntry(h.context, "project", two)];
    expect(result).toEqual({ schemaVersion: 1, mode: "route", state: "settled", entries: [
      { id: one, list: "personal", outcome: "routed", entryId: one, version: first.version, destination: { list: "project", section: "Inbox" } },
      { id: two, list: "personal", outcome: "routed", entryId: two, version: second.version, destination: { list: "project", section: "Inbox" } },
      { id: four, list: unit, outcome: "routed", entryId: four, version: (await listedEntry(h.context, "personal", four)).version, destination: { list: "personal", section: "Errand", identity: "test-user" } }] });
    assertSchemaAccepts(RouteResultSchema, result);
    expect(first).toMatchObject({ fields: { Kind: "Fix", Reviewed: "2026-02-01" }, raw: expect.stringContaining("Settle this first.\n\nProse") });
    expect(batches).toHaveLength(1);
    expect(batches[0]?.writes.filter(({ reference }) => !reference.kind.endsWith("routing-receipt")).map(({ reference }) => reference.kind).sort())
      .toEqual(["personal/inbox", "project-inbox/inbox", "work-item/inbound"]);
  });

  it("leaves every list as the same moves made one by one do, with one list as source and destination", async () => {
    const plan = (unit: string): [string, string, string, Partial<MoveRequest>][] => [["personal", one, "project", { options: { area: "Storage" } }], ["project", three, "personal", { section: "Errand" }],
      ["personal", two, unit, {}], [unit, four, "project", {}], ["project", "55555555", "project", { options: { kind: "Fix" } }], ["personal", "66666666", "personal", { section: "Work Unit" }]];
    const built = async () => {
      const set = await lists();
      await saveList(set.h.context.store, set.project.reference, text => `${text.replace("## Inbox", "## Inbox\n\n<!-- a note -->")}\n${entry("55555555", "Five")}\n\n---\n\nAfter.\n`);
      await saveList(set.h.context.store, set.personal.reference, text => `${text}\n## Errand\n\n${entry("66666666", "Six")}\n\n\n`);
      return set;
    };
    const together = await built(), apart = await built(), requests: MoveRequest[] = [];
    for (const [list, id, to, rest] of plan(together.unit)) requests.push(await moveOf(together.h.context, list, id, to, rest));
    expect(outcomes(await routeEntries(requests, together.context))).toEqual(requests.map(() => "routed"));
    for (const [list, id, to, { section, options }] of plan(apart.unit)) {
      const { version } = await listedEntry(apart.h.context, list, id);
      expect(await routeEntry({ entryId: id, from: list, expectedVersion: version, to, ...(section === undefined ? {} : { section }), ...(options === undefined ? {} : { options }) }, apart.context)).toMatchObject({ state: "routed" });
    }
    for (const list of ["personal", "project", together.unit]) expect((await listed(together.h.context, list)).map(({ raw, section }) => ({ raw, section }))).toEqual((await listed(apart.h.context, list)).map(({ raw, section }) => ({ raw, section })));
    for (const which of ["personal", "project"] as const) expect(success(await together.h.context.store.read({ reference: together[which].reference })).content)
      .toBe(success(await apart.h.context.store.read({ reference: apart[which].reference })).content);
    const said = async (h: Harness) => (await receipts(h)).map(({ entryId, source, destination }) => JSON.stringify([entryId, source?.section, destination.section])).sort();
    expect(await said(together.h)).toEqual(await said(apart.h));
  });

  it("moves the others when one entry changed, and names that one with the version found", async () => {
    const { h, unit, context } = await lists(), moves = [await moveOf(context, "personal", one, "project"), await moveOf(context, "personal", two, unit)];
    await saveList(h.context.store, h.fixture.reference("personal/inbox"), text => text.replace("**One**", "**Changed**"));
    const { version } = await listedEntry(h.context, "personal", one), result = await routeEntries(moves, context);
    expect(settledEntries(result)).toEqual([{ id: one, list: "personal", outcome: "left", code: "changed-entry", foundVersion: version, reason: expect.stringContaining(version), remedy: { text: expect.stringContaining("arc inbox personal") } },
      expect.objectContaining({ id: two, outcome: "routed" })]);
    assertSchemaAccepts(RouteResultSchema, result);
    expect([await ids(h.context, "personal"), await ids(h.context, "project"), await ids(h.context, unit)]).toEqual([[one], [three], [four, two]]);
    expect((await receipts(h)).map(({ entryId }) => entryId), "an entry that was left has no receipt").toEqual([two]);
    expect(await routeEntries([{ ...moves[0]!, expectedVersion: version }], context), "at that version it moves").toMatchObject({ entries: [{ outcome: "routed" }] });
  });

  it("refuses a request that names one entry twice, by one name of its list or by two, and writes nothing", async () => {
    const { h, unit, context, batches } = await lists(), primary = success(await h.context.store.lookup({ kind: "slug", slug: h.fixture.reference("work-item/meta", "target").owner.name }));
    const uid = primary.reference.owner.type === "work-item" ? primary.reference.owner.uid ?? "" : "", move = await moveOf(context, unit, four, "project");
    for (const again of [{ ...move, to: "personal", section: "Errand" }, { ...move, list: uid }]) {
      expect(await routeEntries([await moveOf(context, "personal", one, "project"), move, again], context)).toMatchObject({ state: "refused", code: "invalid-input",
        reason: expect.stringMatching(/names entry \S+:44444444 twice. Nothing was written/u), remedy: { text: expect.stringContaining("Name each entry once") } });
    }
    expect(batches).toEqual([]);
  });

  it("writes nothing when nothing is left to move", async () => {
    const { context, unit, batches } = await lists(), gone = { list: "project", id: "99999999", expectedVersion: "v1:0123456789abcdef", to: unit, options: {} };
    expect(outcomes(await routeEntries([gone, { ...gone, id: "88888888" }], context))).toEqual(["entry-gone", "entry-gone"]);
    expect(batches).toEqual([]);
  });

  it("counts a repeat of itself as done, but leaves an entry that lacks what is asked for now", async () => {
    const { h, unit, context, batches } = await lists(), moves = [await moveOf(context, "personal", one, "project"), await moveOf(context, "personal", two, unit)];
    const placed = settledEntries(await routeEntries(moves, context));
    expect(settledEntries(await routeEntries(moves, context))).toEqual(placed.map(entry => ({ ...entry, outcome: "already-home" })));
    expect(batches).toHaveLength(1);
    const asked = [moves[0]!, { ...moves[1]!, options: { shapes: "the rule" } }, await moveOf(context, "project", three, unit)];
    expect(settledEntries(await routeEntries(asked, context))).toMatchObject([{ outcome: "already-home" }, { outcome: "left", code: "entry-gone", home: { section: "Inbound" } }, { outcome: "routed" }]);
    expect(await ids(h.context, unit)).toEqual([four, two, three]);
  });
});

describe("a repeat beside a move of the same entry from where it went", () => {
  it.each([["before", [0, 1]], ["after", [1, 0]]] as const)("is left with the entry's home once that move takes the entry on, listed %s it", async (_where, order) => {
    const { h, unit, context } = await lists(), first = await moveOf(context, "personal", one, "project");
    expect(outcomes(await routeEntries([first], context))).toEqual(["routed"]);
    const moves = [first, await moveOf(context, "project", one, unit)], result = settledEntries(await routeEntries(order.map(index => moves[index]!), context));
    expect(order.map((_index, at) => result[order.indexOf(at as 0 | 1)])).toMatchObject([{ list: "personal", outcome: "left", code: "entry-gone", home: { list: "project" } }, { list: "project", outcome: "routed" }]);
    expect([await ids(h.context, "project"), await ids(h.context, unit)]).toEqual([[three], [four, one]]);
  });

  it("is judged by the entry as that move leaves it", async () => {
    const { h, context } = await lists(), first = await moveOf(context, "personal", one, "project", { options: { kind: "Fix" } });
    expect(outcomes(await routeEntries([first], context))).toEqual(["routed"]);
    const again = await moveOf(context, "project", one, "project", { options: { area: "Storage" } });
    const [, repeated] = settledEntries(await routeEntries([again, first], context));
    expect(repeated).toMatchObject({ outcome: "already-home", version: (await listedEntry(h.context, "project", one)).version });
    const changed = await moveOf(context, "project", one, "project", { options: { kind: "Improve" } });
    expect(outcomes(await routeEntries([changed, first], context))).toEqual(["routed", "entry-gone"]);
  });
});

describe("an entry that leaves only itself", () => {
  it("is one whose list, value or place the request gets wrong", async () => {
    const { h, unit, context } = await lists(), move = await moveOf(context, "personal", one, "project");
    const wrong: [Partial<MoveRequest>, string][] = [[{ to: "nowhere" }, "not-found"], [{ list: "nowhere" }, "not-found"], [{ to: "personal" }, "invalid-input"], [{ section: "Inbox" }, "invalid-input"],
      [{ options: { opening: "<!-- open" } }, "invalid-text"], [{ homeVersion: "v1:0123456789abcdef" }, "invalid-input"], [{ options: { shapes: "the rule" } }, "invalid-input"]];
    for (const [change, code] of wrong) {
      expect(outcomes(await routeEntries([{ ...move, ...change }, { ...move, id: "99999999" }], context)), JSON.stringify(change)).toEqual([code, "entry-gone"]);
    }
    expect(outcomes(await routeEntries([{ ...move, to: "nowhere" }, await moveOf(context, "personal", two, unit)], context))).toEqual(["not-found", "routed"]);
    expect(await ids(h.context, "personal")).toEqual([one]);
  });

  it("is a personal one in the queue, or any personal one while the queue cannot be read", async () => {
    const { h, unit, context } = await lists(), queue = await listErrandQueue(context);
    if (queue.state === "refused") throw new Error(queue.reason);
    expect(await setQueue(context, [{ inbox: "personal", id: one }], { expectedVersion: queue.version })).toMatchObject({ state: "set" });
    const moves = [await moveOf(context, "personal", one, "project"), await moveOf(context, "personal", two, "project")];
    expect(outcomes(await routeEntries(moves, context))).toEqual(["entry-queued", "routed"]);
    await saveList(h.context.store, h.fixture.reference("personal/errand-queue"), text => text.replace(/_Rank:_ `[^`]+`/u, "_Rank:_ `!`"));
    expect(outcomes(await routeEntries([moves[0]!, await moveOf(context, "project", two, unit)], context))).toEqual(["record-malformed", "routed"]);
  });

  it("is one that its destination would hide, or whose own text would hide what follows", async () => {
    const { h, project, unit, context, batches } = await lists();
    await saveList(h.context.store, project.reference, text => text.replace("Prose", "Prose <!-- open"));
    const moves = [await moveOf(context, "personal", one, "project"), await moveOf(context, "project", three, "personal", { section: "Errand" }), await moveOf(context, "personal", two, unit)];
    const left = settledEntries(await routeEntries(moves, context));
    expect(left).toMatchObject([{ outcome: "left", code: "invalid-text", reason: expect.stringContaining(`project:${three} (Three)`) }, { outcome: "left", code: "invalid-text", reason: expect.stringContaining(three) }, { outcome: "routed" }]);
    expect(batches[0]?.writes.map(({ reference }) => reference.kind).sort(), "neither has a part in the write").toEqual(["personal/inbox", "personal/routing-receipt", "work-item/inbound"]);
    expect([await ids(h.context, "personal"), (await receipts(h)).map(({ entryId }) => entryId)]).toEqual([[one], [two]]);
  });
});

describe("entries that share an ID", () => {
  /** the same ID in both inboxes and on two lists */
  async function shared() {
    const set = await lists(), { h } = set;
    await saveList(h.context.store, set.project.reference, text => `${text}\n${entry(one, "Other one")}\n`);
    return { ...set, next: slugOf(await h.workUnit("next")), third: slugOf(await h.workUnit("third", "test-user", "active", entry(one, "Third one"))) };
  }

  it.each([[0, 1, 2, 3], [3, 2, 1, 0]])("are all left when they would join one list, and the rest move (order %i %i %i %i)", async (...order) => {
    const { h, next, third, context, batches } = await shared();
    const moves = [await moveOf(context, "personal", one, next), await moveOf(context, "personal", two, next), await moveOf(context, "project", one, next), await moveOf(context, third, one, next)];
    const result = settledEntries(await routeEntries(order.map(index => moves[index]!), context));
    const of = (list: string) => result.find(entry => entry.list === list && entry.id === one);
    for (const [list, title] of [["personal", "One"], ["project", "Other one"], [third, "Third one"]] as const) {
      expect(of(list)).toMatchObject({ outcome: "left", code: "id-clash", reason: expect.stringMatching(new RegExp(`\\(${title}\\) clashes with .*, which the same request moves there from `, "u")) });
      expect(of(list), "an entry does not clash with itself").toMatchObject({ reason: expect.not.stringContaining(`from ${list},`) });
    }
    expect([await ids(h.context, next), await ids(h.context, "personal"), await ids(h.context, "project"), await ids(h.context, third)]).toEqual([[two], [one], [three, one], [one]]);
    expect(batches[0]?.writes.map(({ reference }) => reference.kind).sort()).toEqual(["personal/inbox", "personal/routing-receipt", "work-item/inbound"]);
  });

  it("do not clash when the other one is left for a reason of its own", async () => {
    const { h, next, context } = await shared(), stale = await moveOf(context, "personal", one, next);
    const result = await routeEntries([{ ...stale, expectedVersion: "v1:0123456789abcdef" }, await moveOf(context, "project", one, next)], context);
    expect(outcomes(result)).toEqual(["changed-entry", "routed"]);
    expect(await listed(h.context, next)).toMatchObject([{ id: one, title: "Other one" }]);
  });

  it("can follow one another: one moves in once an earlier move has taken the other out, and not before", async () => {
    const { h, next, context } = await shared(), out = await moveOf(context, "project", one, next), into = await moveOf(context, "personal", one, "project");
    expect(settledEntries(await routeEntries([into, { ...out, id: "99999999" }], context))).toMatchObject([{ code: "id-clash", reason: expect.stringContaining("clashes with Other one in project") }, {}]);
    expect(outcomes(await routeEntries([out, into], context))).toEqual(["routed", "routed"]);
    expect([await listed(h.context, next), await listed(h.context, "project")]).toMatchObject([[{ id: one, title: "Other one" }], [{ id: three }, { id: one, title: "One" }]]);
    const at = async (from: string) => Date.parse((await receipts(h)).find(({ source }) => source?.list === from)?.time ?? "");
    expect(await at("personal"), "the receipt that brings one in is later than the one that took the other out").toBeGreaterThan(await at("project"));
    expect((await listed(h.context, "project"))[1]).not.toHaveProperty("survivor");
  });
});

describe("a late edit in a set", () => {
  it("replaces the copy at the version given, and a move after it finds that copy changed", async () => {
    const { h, personal, unit, context } = await lists();
    await comeBack(h, personal, "personal", one, unit);
    const copy = await listedEntry(h.context, unit, one), carry = await moveOf(context, "personal", one, unit, { homeVersion: copy.version }), onward = await moveOf(context, unit, one, "project");
    const result = settledEntries(await routeEntries([carry, onward], context)), after = await listedEntry(h.context, unit, one);
    expect(result).toMatchObject([{ outcome: "routed", carried: "replaced", entryId: one, version: after.version }, { outcome: "left", code: "changed-entry", foundVersion: after.version }]);
    expect(after.raw).toContain("Late edit in personal");
    expect(await ids(h.context, "project")).toEqual([three]);
  });

  it("is kept as a new entry once an earlier move has taken the copy away", async () => {
    const { h, personal, unit, context } = await lists();
    await comeBack(h, personal, "personal", one, unit);
    const carry = await moveOf(context, "personal", one, unit, { homeVersion: (await listedEntry(h.context, unit, one)).version });
    const [, left] = settledEntries(await routeEntries([await moveOf(context, unit, one, "project"), carry], context));
    expect(left).toMatchObject({ outcome: "left", code: "entry-moved", remedy: { text: expect.stringContaining("add this entry's text as a new entry") } });
    expect(left).not.toHaveProperty("foundVersion");
    expect((await listedEntry(h.context, "project", one)).raw).not.toContain("Late edit");
  });

  it("is compared again when an earlier one has replaced the same copy", async () => {
    const { h, personal, project, unit, context } = await lists();
    await comeBack(h, personal, "personal", one, unit);
    await saveList(h.context.store, project.reference, text => `${text}\n${entry(one, "One", "Late edit in project")}\n`);
    await receiptFromProject(h);
    const copy = await listedEntry(h.context, unit, one), carry = await moveOf(context, "personal", one, unit, { homeVersion: copy.version });
    const second = await moveOf(context, "project", one, unit, { homeVersion: copy.version });
    const [first, left] = settledEntries(await routeEntries([carry, second], context)), after = await listedEntry(h.context, unit, one);
    expect([first, left]).toMatchObject([{ outcome: "routed", version: after.version }, { outcome: "left", code: "changed-entry", foundVersion: after.version, remedy: { text: expect.stringContaining("--home-version") } }]);
    expect(after.raw).toContain("Late edit in personal");
    expect(settledEntries(await routeEntries([{ ...second, homeVersion: after.version }], context))).toMatchObject([{ outcome: "routed", carried: "replaced" }]);
  });

  it("joins the copy in an open Errand under an ID of its own, beside every other entry of the set", async () => {
    const { h, personal, context } = await lists(), errand = slugOf(await h.errand("fix"));
    await comeBack(h, personal, "personal", one, errand);
    const result = settledEntries(await routeEntries([await moveOf(context, "personal", one, errand), await moveOf(context, "personal", two, errand)], context));
    const held = await listed(h.context, errand), cited = held.find(({ fields }) => fields.Cites === one);
    expect(result).toMatchObject([{ id: one, outcome: "routed", carried: "cited", entryId: cited?.id, version: cited?.version }, { id: two, outcome: "routed", entryId: two }]);
    expect(held.map(({ id }) => id)).toEqual([one, cited?.id, two]);
  });
});

describe("a repeat of a move that joined an edit to the original", () => {
  /** an entry in an open Errand, moved there with a label, beside an edit of it that was carried there afterwards */
  async function carried() {
    const set = await lists(), { h, personal, context } = set, errand = slugOf(await h.errand("fix"));
    expect(outcomes(await routeEntries([await moveOf(context, "personal", one, errand, { options: { kind: "Fix" } })], context))).toEqual(["routed"]);
    const carry = async (prose: string, options: MoveRequest["options"] = {}) => {
      await saveLateEdit(h.context.store, personal, content => content.replace("Prose", prose));
      const move = await moveOf(context, "personal", one, errand, { options }), [joined] = settledEntries(await routeEntries([move], context));
      if (joined?.outcome !== "routed" || joined.carried !== "cited") throw new Error("Expected the edit beside the original");
      return { move, joined };
    };
    return { ...set, errand, carry, first: await carry("Late edit") };
  }

  it("names that edit, and not the original, also once the original has gone on", async () => {
    const { context, errand, first: { move, joined }, batches } = await carried(), written = batches.length;
    const { entryId, version, destination } = joined, repeated = { id: one, list: "personal", outcome: "already-home", entryId, version, destination };
    expect(settledEntries(await routeEntries([move], context))).toEqual([repeated]);
    expect(batches).toHaveLength(written);
    expect(outcomes(await routeEntries([await moveOf(context, errand, one, "project")], context))).toEqual(["routed"]);
    expect(settledEntries(await routeEntries([move], context))).toEqual([repeated]);
  });

  it("is left when only the original has what it asks for", async () => {
    const { h, context, errand, first: { move } } = await carried();
    expect((await listedEntry(h.context, errand, one)).fields.Kind).toBe("Fix");
    expect(settledEntries(await routeEntries([{ ...move, options: { kind: "Fix" } }], context))).toMatchObject([{ outcome: "left", code: "entry-gone", home: { section: "Description" } }]);
  });

  it("is left when it fits several such edits, with the list to read, and names the one that alone fits", async () => {
    const { h, context, errand, carry, first: { move } } = await carried(), second = await carry("Later edit", { area: "Storage" });
    const [left] = settledEntries(await routeEntries([move], context)), edits = (await listed(h.context, errand)).filter(({ fields }) => fields.Cites === one).map(({ id }) => id);
    expect(edits).toHaveLength(2);
    expect(left).toMatchObject({ outcome: "left", code: "entry-gone", home: { section: "Description" }, remedy: { text: expect.stringContaining(`\`arc inbox ${errand}\``) } });
    for (const id of edits) expect(left).toMatchObject({ reason: expect.stringContaining(id) });
    expect(settledEntries(await routeEntries([second.move], context))).toMatchObject([{ outcome: "already-home", entryId: second.joined.entryId }]);
  });
});

/** record that the shared ID went from the project inbox to the design unit too */
async function receiptFromProject(h: Harness): Promise<void> {
  const { reference } = success(await h.context.store.lookup({ kind: "slug", slug: h.fixture.reference("work-item/meta", "target").owner.name }));
  await saveReceipt(h, "project", "from-project", { entryId: one, source: { list: "project", section: "Inbox" },
    destination: { list: reference.owner.type === "work-item" ? reference.owner.uid ?? "" : "", section: "Inbound" }, time: "2026-02-02T00:00:00.000Z" });
}

/** save a receipt beside one inbox, under a key the test can look for */
async function saveReceipt(h: Harness, group: "personal" | "project", key: string, receipt: RoutingReceipt): Promise<void> {
  const listing = success(await h.context.store.list({ family: "project-inbox", kind: "project-inbox/inbox" }));
  if (listing.status !== "complete" || listing.records[0] === undefined) throw new Error("Expected a project inbox");
  success(await h.context.store.write({ action: "put", expected: null, provenance: testProvenance, content: writeRoutingReceipt(receipt),
    reference: group === "personal" ? recordReferences["personal/routing-receipt"](h.fixture.reference("personal/inbox").owner, key)
      : recordReferences["project-inbox/routing-receipt"](listing.records[0].reference.owner, key) }));
}

describe("the records a set reads and deletes", () => {
  const DAY = 24 * 60 * 60 * 1000, gone = "aaaaaaaa";
  const plant = (h: Harness, group: "personal" | "project", key: string, entryId: string) => saveReceipt(h, group, key, { entryId, source: { list: "project", section: "Inbox" },
    destination: { list: "personal", identity: "test-user", section: "Errand" }, time: new Date(h.context.now().getTime() - 40 * DAY).toISOString() });
  const removed = (batch: BatchInput | undefined) => (batch?.writes ?? []).flatMap(({ action, reference }) => action === "remove" && "key" in reference ? [reference.key] : []).sort();

  it("reads each list, the receipts and the open work once, however many entries it names", async () => {
    const { h, unit, personal } = await lists(), many = Array.from({ length: 12 }, (_value, index) => `${index + 10}aaaaaa`);
    await saveList(h.context.store, personal.reference, text => `${text}\n${many.map(id => entry(id, `Entry ${id}`)).join("\n\n")}\n`);
    await plant(h, "project", "old", gone);
    const moves: MoveRequest[] = [await moveOf(h.context, "project", three, unit), await moveOf(h.context, unit, four, "project", { options: { waitsOn: `\`${unit}\`` } })];
    for (const id of many) moves.push(await moveOf(h.context, "personal", id, id < "15" ? "project" : unit));
    let openWork = 0;
    const counting = createCountingStore(new Proxy(h.fixture.store, { get(target, key) {
      if (key === "openWork") return () => { openWork += 1; return target.openWork?.(); };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    } }));
    expect(new Set(outcomes(await routeEntries(moves, { ...h.context, store: counting.store })))).toEqual(new Set(["routed"]));
    const reads = counting.observations().flatMap(({ operation, input }) => operation === "read" ? [input.reference.kind] : operation === "list" ? [input.kind ?? input.family] : []);
    const times = (kind: string) => reads.filter(read => read === kind).length;
    for (const kind of ["personal/inbox", "project-inbox/inbox", "work-item/inbound", "work-item/meta", "personal/errand-queue", "personal/routing-receipt", "project-inbox/routing-receipt"]) {
      expect(times(kind), kind).toBe(1);
    }
    expect(openWork).toBe(1);
  });

  it("reads the place that several late edits are carried to once", async () => {
    const { h, personal, unit } = await lists();
    await routeEntries([await moveOf(h.context, "personal", one, unit), await moveOf(h.context, "personal", two, unit)], h.context);
    await saveLateEdit(h.context.store, personal, content => content.replaceAll("Prose", "Late edit"));
    const moves: MoveRequest[] = [], counting = createCountingStore(h.fixture.store);
    for (const id of [one, two]) moves.push(await moveOf(h.context, "personal", id, unit, { homeVersion: (await listedEntry(h.context, unit, id)).version }));
    expect(settledEntries(await routeEntries(moves, { ...h.context, store: counting.store }))).toMatchObject([{ carried: "replaced" }, { carried: "replaced" }]);
    const asked = counting.observations().map(({ operation, input }) => `${operation} ${JSON.stringify(input)}`);
    expect(asked.filter(read => read.includes("work-item/inbound"))).toHaveLength(1);
    expect(asked.filter((read, index) => asked.indexOf(read) !== index), "nothing is asked twice").toEqual([]);
  });

  it("chooses the old receipts to delete by how things stand after all of its moves", async () => {
    const { h, unit, context, batches } = await lists();
    for (const group of ["personal", "project"] as const) { await plant(h, group, `${group}-gone`, gone); await plant(h, group, `${group}-leaves`, two); await plant(h, group, `${group}-stays`, three); }
    expect(outcomes(await routeEntries([await moveOf(context, "personal", one, "project"), await moveOf(context, "personal", two, unit)], context))).toEqual(["routed", "routed"]);
    expect(batches).toHaveLength(1);
    expect(removed(batches[0])).toEqual(["personal-gone", "personal-leaves", "project-gone", "project-leaves"]);
  });

  it("deletes nothing beside an inbox that only an entry it left would have changed", async () => {
    const { h, unit, context, batches } = await lists(), next = slugOf(await h.workUnit("next"));
    await plant(h, "personal", "mine", gone); await plant(h, "project", "shared", gone);
    const stale = { ...await moveOf(context, "personal", one, next), expectedVersion: "v1:0123456789abcdef" };
    expect(outcomes(await routeEntries([stale, await moveOf(context, unit, four, "project")], context))).toEqual(["changed-entry", "routed"]);
    expect(removed(batches[0])).toEqual(["shared"]);
  });
});

describe("a request's JSON", () => {
  const move = { id: one, from: "personal", expectedVersion: "v1:0123456789abcdef", to: "project" };
  const read = (entries: unknown) => readMoveRequests(JSON.stringify({ schemaVersion: 1, entries }));

  it("gives each entry its options, as the single form takes them", () => {
    expect(read([{ ...move, section: "Inbox", homeVersion: "v1:fedcba9876543210", kind: "Fix", decided: true }, move])).toEqual({ status: "ok", result: [
      { list: "personal", id: one, expectedVersion: move.expectedVersion, to: "project", section: "Inbox", homeVersion: "v1:fedcba9876543210", options: { kind: "Fix", decided: true } },
      { list: "personal", id: one, expectedVersion: move.expectedVersion, to: "project", options: {} }] });
  });

  it.each([["no entry", [], "entries"], ["a new entry", [{ to: "project", text: "### **New**" }], "entries.0.id"], ["a field it does not know", [{ ...move, note: "x" }], "note"], ["a short version", [{ ...move, expectedVersion: "v1:short" }], "entries.0.expectedVersion"]])("is refused with %s", (_what, entries, names) => {
    expect(read(entries)).toMatchObject({ status: "refused", refusal: { code: "invalid-input", condition: expect.stringContaining(names), remedy: { text: expect.stringContaining("Nothing was written. Give schemaVersion: 1") } } });
  });
});
