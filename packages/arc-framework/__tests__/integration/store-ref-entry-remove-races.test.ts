/** a removal takes an entry away only while it, and the entry that stays in its place, are as its decider saw them */
import { rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { editEntries } from "../../src/lib/inbox/edit.js";
import { appendEntry, withoutEntry } from "../../src/lib/inbox/entry-text.js";
import { prepareErrandAdoption } from "../../src/lib/inbox/errand-adoption.js";
import { prepareErrandReturn } from "../../src/lib/inbox/errand-return.js";
import { removePartialOrigin } from "../../src/lib/inbox/partial-origin.js";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { removeEntries } from "../../src/lib/inbox/remove.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, sameReference } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import type { Store } from "../../src/lib/store/contract.js";
import { editOf, inCheckout, leftIn } from "../helpers/entry-in-place.js";
import { keeping, recordedRemovals, removalOf, removeListed } from "../helpers/entry-removal.js";
import { entry } from "../helpers/inbox-harness.js";
import { personal, setQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, moveRequest, saveList } from "../helpers/inbox-route.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444";
const nameOf = ({ reference }: StoreRecord): string => reference.owner.name;
const ids = async (context: InboxContext, list: string): Promise<string[]> => (await listed(context, list)).map(({ id }) => id);
const other = (h: Harness): InboxContext => ({ ...h.context, store: h.other });
const same = { as: "duplicate", reason: "The same concern" } as const;

async function inboxes() {
  const h = await createInboxRaceHarness();
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal: personal.reference, project: project.reference };
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}

/** start an Errand on an entry, as `arc errand open` does once its branch and checkout stand */
async function start(context: InboxContext, errand: StoreRecord, from: string): Promise<void> {
  const plan = await prepareErrandAdoption({ slug: nameOf(errand), from }, context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
}

/** end an open Errand: a close leaves its description, and an abandon first sends what it holds back */
async function end(store: Store, errand: StoreRecord, how: "closed" | "abandoned", context: InboxContext): Promise<void> {
  const back = how === "closed" ? null : await prepareErrandReturn(nameOf(errand), { ...context, store });
  if (back?.status === "refused") throw new Error(back.refusal.condition);
  const current = success(await store.read({ reference: errand.reference }));
  const ended = recordPut(current, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } });
  success(await store.batch({ writes: [ended, ...(back?.result.writes ?? []).filter(({ reference }) => !sameReference(reference, errand.reference))],
    provenance: { verb: "errand-abandon", lifecycleAction: "retire" } }));
}

describe("a change to the entry after a removal's check", () => {
  it("leaves an entry that another session changed, with the version found, and removes it at that version", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, project } = await inboxes(), removal = await removalOf(h.context, "project", three);
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, project, text => text.replace("Prose", "Other prose")) });
      const result = await removeEntries([removal], context);
      return { writes, assertRefused: async () => {
        const { version, raw } = await listedEntry(h.context, "project", three), left = leftIn(result);
        expect(left).toMatchObject({ code: "changed-entry", foundVersion: version });
        expect(raw).toContain("Other prose");
        expect(await recordedRemovals(h.context, three)).toEqual([]);
        expect(await removeEntries([{ ...removal, expectedVersion: left.foundVersion ?? "" }], h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
        expect(await ids(h.context, "project")).toEqual([]);
      } };
    });
  });

  it("leaves an entry on the list of a design unit that someone else has started", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), unit = await h.workUnit("backlogged", "alice", "backlog", entry(four, "Four"), "Planning");
      const { context, writes } = raced(h, { observations, rival: async () => success(await h.other.write({ ...recordPut(unit, { placement: { kind: "active" },
        content: makeMetaFixture(nameOf(unit), { state: "Planning", owner: "alice", currentWorkflow: "draft-design" }) }), provenance: testProvenance })) });
      const result = await removeEntries([await removalOf(h.context, nameOf(unit), four)], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "owner-required", reason: expect.stringContaining("alice"),
          remedy: { text: expect.stringContaining("Ask alice to remove the entry") } });
        expect(await ids(h.context, nameOf(unit))).toEqual([four]);
        const personal = await listed(h.context, "personal"), project = await listed(h.context, "project");
        const queue = await listErrandQueue(h.context);
        h.fixture.identity("alice");
        const owner = { ...h.context, identity: "alice" };
        expect(await removeEntries([await removalOf(owner, nameOf(unit), four)], owner)).toMatchObject({
          state: "settled", entries: [{ id: four, outcome: "removed" }],
        });
        expect(await ids(owner, nameOf(unit))).toEqual([]);
        h.fixture.identity(h.context.identity);
        expect(await listed(h.context, "personal")).toEqual(personal);
        expect(await listed(h.context, "project")).toEqual(project);
        expect(await listErrandQueue(h.context)).toEqual(queue);
      } };
    });
  });

  it("leaves a folded entry that another session sent on, and gives its new home", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), unit = await h.workUnit("target"), move = await moveRequest(h.context, "personal", one, nameOf(unit));
      const { context, writes } = raced(h, { observations, rival: async () => expect(await routeEntry(move, other(h))).toMatchObject({ state: "routed" }) });
      const result = await removeEntries([await removalOf(h.context, "personal", one, { as: "folded", reason: "Now in the specification of other-unit" })], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "entry-gone", home: { section: "Inbound" }, reason: expect.stringContaining(nameOf(unit)) });
        expect([await ids(h.context, "personal"), await ids(h.context, nameOf(unit))]).toEqual([[two], [one]]);
      } };
    });
  });

  it("leaves the other entry of a merge once someone has started it, and names the Errand", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), errand = await h.errand("fix");
      const removal = await removalOf(h.context, "personal", one, { ...same, ...await keeping(h.context, "personal", two) });
      const { context, writes } = raced(h, { observations, rival: () => start(other(h), errand, `personal:${one}`) });
      const result = await removeEntries([removal], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "entry-held", errand: nameOf(errand) });
        expect([await ids(h.context, "personal"), await ids(h.context, nameOf(errand))]).toEqual([[two], [one]]);
      } };
    });
  });

  it("leaves a personal entry that another session queued, and removes it once it is off the queue", async () => {
    const queue = async (context: InboxContext, members: readonly string[]) => {
      expect(await setQueue(context, personal(...members))).toMatchObject({ state: "set" });
    };
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), removal = await removalOf(h.context, "personal", one);
      const { context, writes } = raced(h, { observations, rival: () => queue(other(h), [two, one]) });
      const result = await removeEntries([removal], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "entry-queued" });
        expect([await ids(h.context, "personal"), await listErrandQueue(h.context)]).toMatchObject([[one, two], { members: [{ id: two }, { id: one }] }]);
        await queue(h.context, [two]);
        expect(await removeEntries([removal], h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
        expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: two }] });
      } };
    });
  });
});

describe("a change to the entry that stays, after a removal's check", () => {
  it.each([["one list", "personal", one, two], ["two lists", "target", four, three]] as const)("lets only the first of two sessions land that each keep the entry the other removes, in %s", async (_where, from, kept, id) => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), unit = nameOf(await h.workUnit("target", "test-user", "active", entry(four, "Four")));
      const [home, list] = from === "personal" ? [from, from] : [unit, "project"];
      const mine = await removalOf(h.context, home, kept, { ...same, ...await keeping(h.context, list, id) });
      const theirs = await removalOf(h.context, list, id, { ...same, ...await keeping(h.context, home, kept) });
      const { context, writes } = raced(h, { observations, rival: async () => expect(await removeEntries([theirs], other(h))).toMatchObject({ entries: [{ outcome: "removed" }] }) });
      const result = await removeEntries([mine], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "kept-gone", reason: expect.stringContaining(`${list}:${id}`) });
        expect(await ids(h.context, home)).toContain(kept);
        expect(await ids(h.context, list)).not.toContain(id);
      } };
    });
  });

  it("leaves the entry when the one that stays changed after the two were compared, and lands at the version found", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, project } = await inboxes(), removal = await removalOf(h.context, "personal", one, { ...same, ...await keeping(h.context, "project", three) });
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, project, text => text.replace("Prose", "Other prose")) });
      const result = await removeEntries([removal], context);
      return { writes, assertRefused: async () => {
        const { version } = await listedEntry(h.context, "project", three), left = leftIn(result);
        expect(left).toMatchObject({ id: one, code: "changed-entry", foundVersion: version, reason: expect.stringContaining(`project:${three}`), remedy: { text: expect.stringContaining("--kept-version") } });
        expect(await ids(h.context, "personal")).toEqual([one, two]);
        expect(await removeEntries([{ ...removal, keptVersion: version }], h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
      } };
    });
  });

  it("lands a merge at the version that the edit of the entry that stays gave", async () => {
    const { h } = await inboxes(), removal = await removalOf(h.context, "personal", one, { ...same, ...await keeping(h.context, "project", three) });
    const edited = await editEntries([await editOf(h.context, "project", three, { text: "What both entries said." })], h.context);
    if (edited.state === "refused" || edited.entries[0]?.outcome !== "edited") throw new Error("Expected the edit to land");
    expect(leftIn(await removeEntries([removal], h.context)), "the version from before the edit is out of date").toMatchObject({ code: "changed-entry", foundVersion: edited.entries[0].version });
    expect(await removeEntries([{ ...removal, keptVersion: edited.entries[0].version }], h.context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect([await ids(h.context, "personal"), await listed(h.context, "project")]).toMatchObject([[two], [{ id: three, raw: expect.stringContaining("What both entries said.") }]]);
  });

  async function keptInErrand() {
    const { h } = await inboxes(), errand = await h.errand("fix");
    await start(h.context, errand, `project:${three}`);
    return { h, errand, removal: await removalOf(h.context, "personal", one, { ...same, ...await keeping(h.context, nameOf(errand), three) }) };
  }

  it("lands when the Errand that holds the entry that stays closes meanwhile", async () => {
    const { h, errand, removal } = await keptInErrand();
    const { context, writes } = raced(h, { rival: () => end(h.other, errand, "closed", h.context) });
    expect(await removeEntries([removal], context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(writes.at(-1)).toMatchObject({ landed: true, merged: [] });
    expect([await ids(h.context, "personal"), await ids(h.context, nameOf(errand))]).toEqual([[two], [three]]);
  });

  it("leaves the entry when that Errand is abandoned meanwhile, and says where the other one went", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, errand, removal } = await keptInErrand();
      const { context, writes } = raced(h, { observations, rival: () => end(h.other, errand, "abandoned", h.context) });
      const result = await removeEntries([removal], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "kept-gone", home: { list: "project" }, reason: expect.stringContaining(three) });
        expect([await ids(h.context, "personal"), await ids(h.context, "project")]).toEqual([[one, two], [three]]);
        expect(await removeEntries([{ ...removal, ...await keeping(h.context, "project", three) }], h.context), "named where it is now").toMatchObject({ entries: [{ outcome: "removed" }] });
      } };
    });
  });
});

describe("an entry that stays, back in its list only while a removal reads its records", () => {
  /** let another session write once the first reading of a list is in, before the command can read that list again */
  function afterFirstReading(store: Store, kind: string, rival: () => Promise<unknown>): Store {
    let read = false;
    async function then<T>(asked: string | undefined, reading: Promise<T>): Promise<T> {
      const result = await reading;
      if (asked === kind && !read) { read = true; await rival(); }
      return result;
    }
    return new Proxy(store, { get(target, key) {
      if (key === "read") return (input: Parameters<Store["read"]>[0]) => then(input.reference.kind, target.read(input));
      if (key === "list") return (input: Parameters<Store["list"]>[0]) => then(input.kind, target.list(input));
      return Reflect.get(target, key, target) as unknown;
    } });
  }

  it.each(["the project inbox", "a design unit's list under two names"])("is judged from the copy that the other entry is removed from, in %s", async where => {
    const h = await createInboxRaceHarness(), entries = `${entry(one, "One")}\n\n${entry(two, "Two")}`;
    const place = where === "the project inbox" ? { list: "project", keeper: "project", reference: (await h.inbox("project", entries)).reference } : await (async () => {
      const { reference: { owner } } = await h.workUnit("target", "test-user", "active", entries);
      if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design unit with a UID");
      return { list: owner.name, keeper: owner.uid, reference: recordReferences["work-item/inbound"](owner) };
    })(), { list, reference } = place;
    const kind = reference.kind === "project-inbox/inbox" ? reference.kind : "work-item/inbound";
    const removal = await removalOf(h.context, list, one, { ...same, ...await keeping(h.context, place.keeper, two) });
    const both = success(await h.other.read({ reference })).content, alone = withoutEntry(both, kind, two);
    await saveList(h.other, reference, () => alone);
    const { writes, context } = raced(h, { rival: () => saveList(h.other, reference, () => alone) });
    const store = afterFirstReading(context.store, kind, () => saveList(h.other, reference, () => both));
    expect(leftIn(await removeEntries([removal], { ...context, store }))).toMatchObject({ id: one, code: "kept-gone" });
    expect(writes).toEqual([]);
    expect(await ids(h.context, list)).toContain(one);
  });
});

describe("an unrelated change after a removal's check", () => {
  it.each([["its list", "personal"], ["the list of the entry that stays", "project"]] as const)("goes again and lands over a capture in %s, keeping it", async (_where, list) => {
    const { h, personal, project } = await inboxes(), removal = await removalOf(h.context, "personal", one, { ...same, ...await keeping(h.context, "project", three) });
    const { context, writes } = raced(h, { rival: () => saveList(h.other, list === "personal" ? personal : project, text => appendEntry(text, list === "personal" ? "Work Unit" : "Inbox", entry(four, "Capture"))) });
    expect(await removeEntries([removal], context)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect([await ids(h.context, "personal"), await ids(h.context, "project")]).toEqual(list === "personal" ? [[two, four], [three]] : [[two], [three, four]]);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["personal/inbox", "project-inbox/inbox", "personal/errand-queue"]) }]);
    expect(await recordedRemovals(h.context, one), "recorded once").toHaveLength(1);
  });

  it("removes the entries of a set that still stand when one of them changed", async () => {
    const { h, personal } = await inboxes(), removals = [await removalOf(h.context, "personal", one), await removalOf(h.context, "personal", two)];
    const { context, writes } = raced(h, { rival: () => saveList(h.other, personal, text => text.replace("**Two**", "**Changed**")) });
    expect(await removeEntries(removals, context)).toMatchObject({ entries: [{ id: one, outcome: "removed" }, { id: two, outcome: "left", code: "changed-entry" }] });
    expect((await listed(h.context, "personal")).map(({ title }) => title)).toEqual(["Changed"]);
    expect(await recordedRemovals(h.context, one, two)).toMatchObject([{ id: one }]);
    expect(writes).toMatchObject([{ landed: false }, { landed: true, merged: [] }]);
  });
});

describe("an entry that a partial Errand holds in this clone", () => {
  async function held() {
    const { h, personal, project } = await inboxes(), root = h.fixture.root, { version } = await listedEntry(h.context, "project", three);
    await writeWorktreeMarker(root, partialErrandMarker("small-fix", { originEntry: `project:${three}`, originEntryVersion: version }));
    return { h, root, personal, project, context: inCheckout(h.context, root), binding: { errand: "small-fix", originEntry: `project:${three}`, originEntryVersion: version } };
  }

  it("is left with the Errand's name, may be the one that stays, and is removed once that Errand is gone", async () => {
    const { h, root, context } = await held();
    expect(leftIn(await removeListed(context, "project", three))).toMatchObject({ code: "entry-in-flight", errand: "small-fix" });
    expect(await removeListed(context, "personal", one, { ...same, ...await keeping(context, "project", three) })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await ids(h.context, "project")).toEqual([three]);
    await rm(resolveWorktreeMarkerPath(root));
    expect(await removeListed(context, "project", three)).toEqual({ schemaVersion: 1, mode: "entry-remove", state: "settled", entries: [{ id: three, list: "project", outcome: "removed" }] });
  });

  it("is removed with a warning beside the result when the marker cannot be read", async () => {
    const { root, context } = await held();
    await writeFile(resolveWorktreeMarkerPath(root), "{ not JSON");
    expect(await removeListed(context, "project", three)).toMatchObject({ entries: [{ outcome: "removed" }],
      warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining(resolveWorktreeMarkerPath(root)) }] });
  });

  it("is removed by that Errand's close, over an unrelated capture, as done by the Errand", async () => {
    const { h, project, binding } = await held();
    const { context, writes } = raced(h, { rival: () => saveList(h.other, project, text => appendEntry(text, "Inbox", entry(four, "Capture"))) });
    expect(await removePartialOrigin(binding, inCheckout(context, h.fixture.root))).toEqual({ status: "ok", result: { disposition: "removed", entry: { inbox: "project", id: three } } });
    expect(await ids(h.context, "project")).toEqual([four]);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
    expect(await recordedRemovals(h.context, three)).toMatchObject([{ id: three, title: "Three", from: { list: "project" }, kind: "done", reason: "small-fix", removedBy: "test-user" }]);
  });

  it("stays when it changed after the close's check", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, project, binding } = await held();
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, project, text => text.replace("Prose", "Other prose")) });
      const result = await removePartialOrigin(binding, context);
      return { writes, assertRefused: async () => {
        const { version, raw } = await listedEntry(h.context, "project", three);
        expect(result).toEqual({ status: "ok", result: { disposition: "retained", foundVersion: version } });
        expect(raw).toContain("Other prose");
        expect(await recordedRemovals(h.context, three)).toEqual([]);
      } };
    });
  });

  it("lets the Errand close when it left its inbox after the close's check", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, binding } = await held(), unit = await h.workUnit("target"), move = await moveRequest(h.context, "project", three, nameOf(unit));
      const { context, writes } = raced(h, { observations, rival: async () => expect(await routeEntry(move, other(h))).toMatchObject({ state: "routed" }) });
      const result = await removePartialOrigin(binding, context);
      return { writes, assertRefused: async () => {
        expect(result).toEqual({ status: "ok", result: { disposition: "absent" } });
        expect(await ids(h.context, nameOf(unit))).toEqual([three]);
      } };
    });
  });
});
