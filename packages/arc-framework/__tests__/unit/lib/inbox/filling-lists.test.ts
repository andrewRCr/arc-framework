/** every entry command says which of the lists it wrote is over 80% of the size cap, and one that wrote nothing says nothing */
import { describe, expect, it } from "vitest";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { prepareErrandReturn } from "../../../../src/lib/inbox/errand-return.js";
import { routeEntries, routeEntry } from "../../../../src/lib/inbox/route.js";
import { splitEntry } from "../../../../src/lib/inbox/split.js";
import { fillingListWarnings } from "../../../../src/lib/store/filling-lists.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../../src/lib/store/limits.js";
import { editListed, editOf } from "../../../helpers/entry-in-place.js";
import { removeListed } from "../../../helpers/entry-removal.js";
import { FILLING_LINE, fillingIn, fillTo, storedBytes } from "../../../helpers/filling-lists.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listedEntry, moveOf, moveRequest } from "../../../helpers/inbox-route.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { success } from "../../../helpers/store/suite-tools.js";

const one = "11111111", two = "22222222", three = "33333333", four = "44444444", five = "55555555";
const NEW = "### **Captured**\n\nA new concern.\n", PARTS = "### **First**\n\nFirst text.\n\n### **Second**\n\nSecond text.\n";
const over = Math.floor(PROJECTED_RECORD_MAX_BYTES * 0.9);

/** two entries in each inbox and one on a design unit's list; the first of each list is there to be lengthened */
async function lists() {
  const h = createInboxHarness();
  const personal = (await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`)).reference;
  const project = (await h.inbox("project", `${entry(three, "Three")}\n\n${entry(four, "Four")}`)).reference;
  const { owner } = (await h.workUnit("target", "test-user", "active", entry(five, "Five"))).reference;
  return { h, context: h.context, store: h.context.store, personal, project, unit: owner.name, inbound: recordReferences["work-item/inbound"](owner) };
}

describe("a write that leaves a list over 80% of the cap", () => {
  it("is reported by the capture that passes that line, and by none before it", async () => {
    const { context, store, project } = await lists(), capture = () => routeEntry({ to: "project", content: NEW }, context);
    expect(await capture()).not.toHaveProperty("warnings");
    await fillTo(store, project, FILLING_LINE);
    const result = await capture();
    expect(result).toMatchObject({ state: "routed" });
    expect(fillingIn(result)).toEqual([{ list: "project", bytes: await storedBytes(store, project) }]);
  });

  it("is reported by a move for the list it fills, and for each of its two lists that is over", async () => {
    const { context, store, personal, inbound, unit } = await lists();
    await fillTo(store, inbound, FILLING_LINE);
    expect(fillingIn(await routeEntry(await moveRequest(context, "project", four, unit), context))).toEqual([{ list: unit, bytes: await storedBytes(store, inbound) }]);
    await fillTo(store, personal, over);
    const both = fillingIn(await routeEntry(await moveRequest(context, "personal", two, unit), context));
    expect(both).toHaveLength(2);
    expect(both).toEqual(expect.arrayContaining([{ list: "personal", bytes: await storedBytes(store, personal) }, { list: unit, bytes: await storedBytes(store, inbound) }]));
  });

  it("is reported once by a set of moves, for the entries that landed beside one that was left", async () => {
    const { context, store, project, unit } = await lists();
    await fillTo(store, project, FILLING_LINE);
    const moves = [await moveOf(context, "personal", one, "project"), await moveOf(context, "personal", two, "project"), { ...await moveOf(context, "project", four, unit), expectedVersion: "v1:0000000000000000" }];
    const result = await routeEntries(moves, context);
    expect(result).toMatchObject({ entries: [{ outcome: "routed" }, { outcome: "routed" }, { outcome: "left" }] });
    expect(fillingIn(result)).toEqual([{ list: "project", bytes: await storedBytes(store, project) }]);
  });

  it("is reported by an edit, unless the edit changed nothing", async () => {
    const { context, store, personal } = await lists();
    await fillTo(store, personal, FILLING_LINE);
    expect(fillingIn(await editListed(context, "personal", two, { area: "inbox" }))).toEqual([{ list: "personal", bytes: await storedBytes(store, personal) }]);
    const again = await editListed(context, "personal", two, { area: "inbox" });
    expect(again).toMatchObject({ entries: [{ outcome: "unchanged" }] });
    expect(again).not.toHaveProperty("warnings");
  });

  it("is reported by a split", async () => {
    const { context, store, project } = await lists();
    await fillTo(store, project, FILLING_LINE);
    const result = await splitEntry({ list: "project", id: four, expectedVersion: (await listedEntry(context, "project", four)).version, parts: PARTS }, context);
    expect(result).toMatchObject({ state: "split", entries: [{ title: "First" }, { title: "Second" }] });
    expect(fillingIn(result)).toEqual([{ list: "project", bytes: await storedBytes(store, project) }]);
  });

  it("is reported by a removal that leaves the list still over, and not by one that brings it back under", async () => {
    const { context, store, project } = await lists();
    await fillTo(store, project, over);
    expect(fillingIn(await removeListed(context, "project", four))).toEqual([{ list: "project", bytes: await storedBytes(store, project) }]);
    expect(await removeListed(context, "project", three)).not.toHaveProperty("warnings");
  });

  it("can be told from the batch that returns an abandoned Errand's entries", async () => {
    const { h, context, store, personal } = await lists(), errand = await h.errand("fix", entry("66666666", "Returned"));
    await fillTo(store, personal, FILLING_LINE);
    const plan = await prepareErrandReturn(errand.reference.owner.name, context);
    if (plan.status === "refused") throw new Error(plan.refusal.condition);
    const landed = success(await store.batch({ writes: plan.result.writes, provenance: { verb: "errand-abandon", lifecycleAction: "abandon" } }));
    expect(fillingIn({ warnings: fillingListWarnings(landed) })).toEqual([{ list: "personal", bytes: await storedBytes(store, personal) }]);
  });
});

it("says nothing about a full list when it wrote nothing", async () => {
  const { context, store, project } = await lists(), stale = { expectedVersion: "v1:0000000000000000" };
  await fillTo(store, project, over);
  const results = [await routeEntry({ to: "project", content: "no entry" }, context),
    await routeEntry({ ...await moveRequest(context, "project", four, "personal"), ...stale }, context),
    await routeEntries([{ ...await moveOf(context, "project", four, "personal"), ...stale }], context),
    await editEntries([{ ...await editOf(context, "project", four, { area: "inbox" }), ...stale }], context),
    await splitEntry({ list: "project", id: four, ...stale, parts: PARTS }, context)];
  expect(results).toMatchObject([{ state: "refused" }, { state: "refused" }, { entries: [{ outcome: "left" }] }, { entries: [{ outcome: "left" }] }, { state: "refused" }]);
  for (const result of results) expect(result).not.toHaveProperty("warnings");
});

it("costs a full list's write no more reads than any other", async () => {
  const reads = async (bytes: number) => {
    const { context, store, project } = await lists();
    await fillTo(store, project, bytes);
    const counting = createCountingStore(store), counted = { ...context, store: counting.store };
    const move = await moveRequest(context, "personal", two, "project");
    let sent = 0;
    const batch = store.batch.bind(store);
    counted.store = new Proxy(counting.store, { get: (target, key) => key === "batch" ? async (input: Parameters<typeof batch>[0]) => {
      const result = await batch(input);
      sent = counting.observations().length;
      return result;
    } : Reflect.get(target, key, target) as unknown });
    const result = await routeEntry(move, counted);
    return { filling: fillingIn(result).length, before: sent, after: counting.observations().length - sent };
  };
  const small = await reads(2000), full = await reads(over);
  expect(small).toEqual({ filling: 0, before: expect.any(Number), after: 0 });
  expect(full).toEqual({ filling: 1, before: small.before, after: 0 });
});
