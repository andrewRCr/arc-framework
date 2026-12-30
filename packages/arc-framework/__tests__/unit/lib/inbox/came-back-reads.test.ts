/** what a command reads to say where an entry had gone: open work alone, whether or not that home has ended */
import { describe, expect, it } from "vitest";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { setErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { removeEntries } from "../../../../src/lib/inbox/remove.js";
import { routeEntries } from "../../../../src/lib/inbox/route.js";
import { splitEntry } from "../../../../src/lib/inbox/split.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listedEntry, moveOf, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";
import { countReads } from "../../../helpers/inbox-triage.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";

type Harness = ReturnType<typeof createInboxHarness>;
/** one request about `personal:11111111`, at the version it was listed at before it left */
type Command = (context: InboxContext, seen: { version: string; other: string }) => Promise<unknown>;
const one = "11111111", two = "22222222";

const commands: Record<"a move" | "an edit" | "a split" | "a queue set", Command> = {
  "a move": (context, { version }) => routeEntries([{ list: "personal", id: one, expectedVersion: version, to: "project", options: {} }], context),
  "an edit": (context, { version }) => editEntries([{ in: "personal", id: one, expectedVersion: version, kind: "Fix" }], context),
  "a split": (context, { version }) => splitEntry({ list: "personal", id: one, expectedVersion: version, parts: "### **First**\n\nProse\n\n### **Second**\n\nProse" }, context),
  "a queue set": (context, { version }) => setErrandQueue({ schemaVersion: 1, expectedVersion: null, members: [{ inbox: "personal", id: one, expectedVersion: version }] }, context),
};
const removals: Record<"a removal" | "a removal that another entry covers", Command> = {
  "a removal": (context, { version }) => removeEntries([{ id: one, from: "personal", expectedVersion: version, as: "declined", reason: "Not worth it" }], context),
  "a removal that another entry covers": (context, { version, other }) => removeEntries([{ id: two, from: "personal", expectedVersion: other, as: "duplicate", reason: "The same concern", kept: `personal:${one}`, keptVersion: version }], context),
};

/** a store that notes each read, and counts the records of finished work that its answers hold */
function countFinished(store: Store): { store: Store; reads: string[]; finished: () => number } {
  const counted = countReads(store);
  let finished = 0;
  const count = (records: readonly StoreRecord[]): void => { finished += records.filter(({ placement }) => placement?.kind === "completed").length; };
  const watched = new Proxy(counted.store, { get(target, key) {
    if (key === "list") return async (input: Parameters<Store["list"]>[0]) => {
      const listed = await target.list(input);
      if (listed.status === "ok" && listed.result.status === "complete") count(listed.result.records);
      return listed;
    };
    if (key === "read") return async (input: Parameters<Store["read"]>[0]) => {
      const read = await target.read(input);
      if (read.status === "ok") count([read.result]);
      return read;
    };
    return Reflect.get(target, key, target) as unknown;
  } });
  return { store: watched, reads: counted.reads, finished: () => finished };
}

/** an entry that went from the personal inbox to a design unit, beside so many units that have finished */
async function moved(others: number) {
  const h = createInboxHarness(), saved = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`); await h.inbox("project", "");
  const unit = await h.workUnit("target"), other = (await listedEntry(h.context, "personal", two)).version;
  for (let index = 0; index < others; index += 1) await h.workUnit(`finished-${index}`, "test-user", "completed");
  const move = await moveOf(h.context, "personal", one, unit.reference.owner.name);
  expect(await routeEntries([move], h.context)).toMatchObject({ entries: [{ outcome: "routed" }] });
  return { h, saved, unit, seen: { version: move.expectedVersion, other } };
}

async function finish(h: Harness, unit: StoreRecord): Promise<void> {
  await saveList(h.context.store, recordReferences["work-item/inbound"](unit.reference.owner), () => "## Inbound\n");
  const open = success(await h.context.store.read({ reference: unit.reference }));
  success(await h.context.store.write({ ...recordPut(open, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") },
    content: makeMetaFixture(unit.reference.owner.name, { state: "Shipped", owner: "test-user" }) }), provenance: testProvenance }));
}

describe("an entry that came back from a design unit that has finished", () => {
  it.each(Object.entries(commands))("costs %s no more as more work finishes", async (_name, run) => {
    const costs = [];
    for (const others of [0, 3]) {
      const { h, saved, unit } = await moved(others);
      await saveLateEdit(h.context.store, saved, content => content.replace("Prose", "Late edit"));
      await finish(h, unit);
      const { version } = await listedEntry(h.context, "personal", one), counted = countFinished(h.context.store);
      const result = await run({ ...h.context, store: counted.store }, { version, other: "" });
      expect(JSON.stringify(result), "it is an entry like any other").toMatch(/"(?:routed|edited|split|set)"/u);
      costs.push({ reads: counted.reads, finished: counted.finished() });
    }
    expect(costs[1]).toEqual(costs[0]);
    expect(costs[0]?.finished).toBe(0);
  });
});

describe("an entry that has gone to a design unit", () => {
  const all = Object.entries({ ...commands, ...removals });

  it.each(all)("is named there by %s without a look at finished work while the unit is open", async (_name, run) => {
    const { h, unit, seen } = await moved(3), counted = countFinished(h.context.store);
    expect(JSON.stringify(await run({ ...h.context, store: counted.store }, seen))).toContain(`it moved to ${unit.reference.owner.name}.`);
    expect(counted.finished()).toBe(0);
  });

  it.each(all)("is named by %s through its ID once the unit has finished, at a cost that stays the same as more work finishes", async (name, run) => {
    const costs = [];
    for (const others of [0, 3]) {
      const { h, unit, seen } = await moved(others);
      await finish(h, unit);
      const { owner } = unit.reference, uid = owner.type === "work-item" ? owner.uid ?? "" : "", counted = countFinished(h.context.store);
      const said = JSON.stringify(await run({ ...h.context, store: counted.store }, seen));
      expect(said).toContain(`it moved to ${uid}.`);
      // the queue and an entry that stays have remedies of their own
      if (!/queue|covers/u.test(name)) {
        expect(said).toContain(`${uid} has ended. \`arc entry removals ${one}\` says why if the entry was removed`);
        // work that was abandoned or split has no list to read
        expect(said).not.toContain(`arc inbox ${uid}`);
      }
      costs.push({ reads: counted.reads, finished: counted.finished() });
    }
    expect(costs[1]).toEqual(costs[0]);
    expect(costs[0]?.finished).toBe(0);
  });
});
