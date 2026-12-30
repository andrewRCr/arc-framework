/** an entry leaves one list with a kind and a reason, for whoever may take it out, and its removal can be found later */
import { describe, expect, it } from "vitest";
import { findEntryRemovals } from "../../../../src/lib/inbox/past-removals.js";
import { readEntryRemoval, readEntryRemovals, removeEntries } from "../../../../src/lib/inbox/remove.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { leftIn } from "../../../helpers/entry-in-place.js";
import { keeping, recordedRemovals, removalOf, removeListed } from "../../../helpers/entry-removal.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed, listedEntry, moveRequest, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { success } from "../../../helpers/store/suite-tools.js";

type Harness = ReturnType<typeof createInboxHarness>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444", version = "v1:0123456789abcdef";
const nameOf = ({ reference }: StoreRecord): string => reference.owner.name;
const uidOf = ({ reference: { owner } }: StoreRecord): string => { if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a UID"); return owner.uid; };
const ids = async (context: InboxContext, list: string): Promise<string[]> => (await listed(context, list)).map(({ id }) => id);
const as = (h: Harness, identity: string): InboxContext => { h.fixture.identity(identity); return { ...h.context, identity }; };
const same = { as: "duplicate", reason: "The same concern" } as const;

async function inboxes() {
  const h = createInboxHarness();
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal: personal.reference, project: project.reference };
}

/** every batch a context's commands write */
function writesOf(context: InboxContext): BatchInput[] {
  const batches: BatchInput[] = [], batch = context.store.batch.bind(context.store);
  context.store.batch = input => { batches.push(input); return batch(input); };
  return batches;
}

describe("a removal's record", () => {
  it("gives the kind, the reason, the people and the entry that stays to whoever asks for the ID later", async () => {
    const { h, project } = await inboxes(), unit = await h.workUnit("target", "test-user", "active", entry(four, "Four"));
    await saveList(h.context.store, project, text => text.replace(`- _Id:_ \`${three}\``, `- _Captured by:_ \`alice\`\n- _Id:_ \`${three}\``));
    expect(await removeListed(h.context, "project", three, { ...same, ...await keeping(h.context, nameOf(unit), four) }))
      .toEqual({ schemaVersion: 1, mode: "entry-remove", state: "settled", entries: [{ id: three, list: "project", outcome: "removed" }] });
    expect([await ids(h.context, "project"), await ids(h.context, nameOf(unit))]).toEqual([[], [four]]);
    expect(await recordedRemovals(h.context, three)).toMatchObject([{ id: three, title: "Three", from: { list: "project" }, kind: "duplicate", reason: "The same concern",
      capturedBy: "alice", removedBy: "test-user", kept: { list: nameOf(unit), uid: uidOf(unit), id: four } }]);
  });

  it("names no entry that stays, and no capturer, where neither is known", async () => {
    const { h } = await inboxes(), batches = writesOf(h.context);
    await removeListed(h.context, "personal", one, { as: "folded", reason: "Now in the draft of other-unit" });
    expect(batches).toHaveLength(1);
    expect(batches[0]?.provenance).toEqual({ verb: "entry-remove", lifecycleAction: "remove", removals: [expect.objectContaining({ id: one, kind: "folded", reason: "Now in the draft of other-unit" })] });
    const [record] = batches[0]?.provenance.removals ?? [];
    expect(Object.keys(record ?? {}).sort()).toEqual(["id", "kind", "list", "reason", "removedBy", "title"]);
  });

  it("goes on a write to the personal inbox alone, whatever list the entry that stays is in", async () => {
    const { h } = await inboxes(), kept = await keeping(h.context, "project", three), batches = writesOf(h.context);
    await removeListed(h.context, "personal", one, { ...same, ...kept });
    expect(batches.map(({ writes }) => writes.map(({ reference }) => reference.kind))).toEqual([["personal/inbox"]]);
    expect((await findEntryRemovals({ ids: [one] }, as(h, "bob")))).toMatchObject({ removals: [], notFound: [one] });
  });
});

describe("a request", () => {
  type Asked = Partial<Record<"as" | "reason" | "kept" | "keptVersion", unknown>>;
  const request = (fields: Asked): string => JSON.stringify({ schemaVersion: 1, entries: [
    { id: one, from: "personal", expectedVersion: version, as: "declined", reason: "Not worth it" }, { id: two, from: "personal", expectedVersion: version, as: "declined", reason: "Not worth it", ...fields }] });

  it.each<[string, Asked, string]>([
    ["a reason over 300 characters", { reason: "x".repeat(301) }, "reason: Expected a reason of at most 300 characters"],
    ["a reason of two lines", { reason: "One\nTwo" }, "reason: Expected a reason on one line"],
    ["a blank reason", { reason: " " }, "reason: Expected a reason"],
    ["no reason", { reason: undefined }, "reason: "],
    ["a kind that is none", { as: "stale" }, "as: "],
    ["a duplicate with no entry that stays", { as: "duplicate" }, "kept: A removal as duplicate names the entry that stays"],
    ["a duplicate whose entry that stays has no version", { as: "duplicate", kept: `project:${three}` }, "keptVersion: The entry that stays is named with the version"],
    ["a fold whose entry that stays has no version", { as: "folded", kept: `project:${three}` }, "keptVersion: The entry that stays is named with the version"],
    ["a fold with only the version", { as: "folded", keptVersion: version }, "kept: A removal as folded gives the version of the entry that stays"],
    ["an entry that stays beside a kind that has none", { as: "done", kept: `project:${three}`, keptVersion: version }, "kept: A removal as done names no entry that stays"],
    ["an entry that stays without its list", { as: "duplicate", kept: three, keptVersion: version }, "kept: Expected the entry that stays as <list>:<id>"],
  ])("with %s is refused before anything is read, and says which entry is at fault", (_what, fields, says) => {
    expect(readEntryRemovals(request(fields))).toMatchObject({ status: "refused", refusal: { code: "invalid-input", condition: expect.stringContaining(`entries.1.${says}`), remedy: { text: expect.stringContaining("Nothing was written") } } });
    expect(readEntryRemoval({ id: two, from: "personal", expectedVersion: version, as: "declined", reason: "Not worth it", ...fields })).toMatchObject({ status: "refused", refusal: { condition: expect.stringContaining(says) } });
  });

  it("takes a reason of 300 characters, and a fold that names no entry", () => {
    expect(readEntryRemovals(request({ as: "folded", reason: "x".repeat(300) }))).toMatchObject({ status: "ok", result: [{ id: one }, { id: two, as: "folded" }] });
  });

  it("that names two lists is refused, and one that gives one list by its name and its UID is not", async () => {
    const { h } = await inboxes(), unit = await h.workUnit("target", "test-user", "active", `${entry(one, "Four")}\n\n${entry(two, "Five")}`), before = success(await h.context.store.version());
    const across = [await removalOf(h.context, "personal", one), await removalOf(h.context, "project", three)];
    expect(await removeEntries(across, h.context)).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringMatching(/personal and project/u), remedy: { text: expect.stringContaining("one list at a time") } });
    expect(success(await h.context.store.version())).toBe(before);
    expect(await removeEntries([await removalOf(h.context, nameOf(unit), one), await removalOf(h.context, uidOf(unit), two)], h.context))
      .toMatchObject({ entries: [{ list: nameOf(unit), outcome: "removed" }, { list: uidOf(unit), outcome: "removed" }] });
    expect(await ids(h.context, nameOf(unit))).toEqual([]);
  });

  it("that names one entry twice, or a list that is not there, is refused", async () => {
    const { h } = await inboxes(), removal = await removalOf(h.context, "personal", one);
    expect(await removeEntries([removal, { ...removal, as: "done" }], h.context)).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining("twice") });
    expect(await removeEntries([{ ...removal, from: "no-such-unit" }], h.context)).toMatchObject({ state: "refused", code: "not-found" });
    expect(await removeEntries([removal], { ...h.context, identity: "" })).toMatchObject({ state: "refused", code: "identity-missing" });
    expect(await ids(h.context, "personal")).toEqual([one, two]);
  });
});

describe("the entry that stays", () => {
  it("cannot be one that the same request removes, by either selector of its list", async () => {
    const { h } = await inboxes(), unit = await h.workUnit("target", "test-user", "active", `${entry(one, "Four")}\n\n${entry(two, "Five")}\n\n${entry(three, "Six")}`), name = nameOf(unit);
    const set = [await removalOf(h.context, name, one, { ...same, ...await keeping(h.context, uidOf(unit), two) }),
      await removalOf(h.context, name, two, { ...same, ...await keeping(h.context, name, one) }), await removalOf(h.context, name, three)];
    expect(await removeEntries(set, h.context)).toMatchObject({ state: "settled", entries: [
      { id: one, outcome: "left", code: "kept-gone", reason: expect.stringContaining(two) }, { id: two, outcome: "left", code: "kept-gone", reason: expect.stringContaining(one) }, { id: three, outcome: "removed" }] });
    expect(await ids(h.context, name)).toEqual([one, two]);
  });

  it("may have the same ID in another list as the one that goes", async () => {
    const { h, personal } = await inboxes(), unit = await h.workUnit("target"), before = success(await h.context.store.read({ reference: personal }));
    expect(await routeEntry(await moveRequest(h.context, "personal", one, nameOf(unit)), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, before, text => text.replace("Prose", "Late edit"));
    expect(await listedEntry(h.context, "personal", one), "an edit brought it back").toHaveProperty("survivor");
    expect(await removeListed(h.context, "personal", one, { ...same, ...await keeping(h.context, nameOf(unit), one) })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect([await ids(h.context, "personal"), await ids(h.context, nameOf(unit))]).toEqual([[two], [one]]);
  });

  it.each([["is not in its list", `project:${four}`], ["is in a list that is not there", `no-such-unit:${four}`]])("leaves the other entry when it %s", async (_why, kept) => {
    const { h } = await inboxes();
    expect(leftIn(await removeListed(h.context, "personal", one, { ...same, kept, keptVersion: version }))).toMatchObject({ id: one, code: "kept-gone", reason: expect.stringContaining("The entry that was to stay is gone"), remedy: { text: expect.stringContaining("Find what covers this entry now") } });
    expect(await ids(h.context, "personal")).toEqual([one, two]);
  });

  it("cannot be a personal one for a removal from a list that others read, until it is moved there", async () => {
    const { h } = await inboxes(), name = nameOf(await h.workUnit("target", "test-user", "active", entry(four, "Four")));
    const kept = await keeping(h.context, "personal", one), refusal = { outcome: "left", code: "kept-private", reason: expect.stringContaining(`personal:${one}`) };
    const own = await removalOf(h.context, "project", three, { ...same, ...kept });
    expect(await removeEntries([own], h.context)).toMatchObject({ entries: [{ id: three, ...refusal, remedy: { text: expect.stringContaining(`arc route ${one} --from personal`) } }] });
    expect(await removeListed(h.context, name, four, { as: "folded", reason: "Merged", ...kept })).toMatchObject({ entries: [{ id: four, ...refusal }] });
    expect([await ids(h.context, "personal"), await ids(h.context, "project"), await ids(h.context, name)]).toEqual([[one, two], [three], [four]]);
    expect(await recordedRemovals(h.context, three, four)).toEqual([]);

    expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context)).toMatchObject({ state: "routed" });
    expect(await removeListed(h.context, "project", three, { ...same, ...await keeping(h.context, "project", one) })).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect([await ids(h.context, "personal"), await ids(h.context, "project")]).toEqual([[two], [one]]);
  });

  it("is not looked for when it is a personal one, and does not hold up the other removals in its request", async () => {
    const { h, project } = await inboxes(), kept = await keeping(h.context, "personal", one);
    await saveList(h.context.store, project, text => `${text}\n${entry(four, "Four")}\n`);
    const set = [await removalOf(h.context, "project", three, { ...same, ...kept }), await removalOf(h.context, "project", four)];
    const counting = createCountingStore(h.context.store);
    expect(await removeEntries(set, { ...h.context, store: counting.store })).toMatchObject({ state: "settled", entries: [{ id: three, code: "kept-private" }, { id: four, outcome: "removed" }] });
    expect(counting.observations().filter(({ operation, input }) => operation === "read" && input.reference.kind === "personal/inbox")).toEqual([]);
  });

  it("leaves the other entry, with the reason, when its list cannot be read", async () => {
    const { h } = await inboxes(), kept = await keeping(h.context, "project", three), read = h.context.store.list.bind(h.context.store);
    const removals = [await removalOf(h.context, "personal", one, { ...same, ...kept }), await removalOf(h.context, "personal", two)];
    h.context.store.list = input => input.kind === "project-inbox/inbox" ? Promise.resolve({ status: "ok", result: { status: "unreadable", condition: "The project inbox cannot be read.", remedy: { text: "Repair it." } } }) : read(input);
    expect(await removeEntries(removals, h.context)).toMatchObject({ entries: [{ outcome: "left", code: "observation-incomplete", reason: "The project inbox cannot be read." }, { outcome: "removed" }] });
  });
});

describe("who may remove", () => {
  const places = {
    "project inbox": { who: "bob", list: async () => "project" },
    "list of a backlog design unit that is someone else's": { who: "bob", list: async (h: Harness) => nameOf(await h.workUnit("target", "alice", "backlog", entry(three, "Three"), "Planning")) },
    "list of the owner's started design unit": { who: "test-user", list: async (h: Harness) => nameOf(await h.workUnit("target", "test-user", "active", entry(three, "Three"))) },
    "description of the owner's Errand": { who: "test-user", list: async (h: Harness) => nameOf(await h.errand("fix", entry(three, "Three"))) },
  } as const;

  it.each(Object.entries(places))("takes in the %s", async (_place, { who, list }) => {
    const { h } = await inboxes(), selector = await list(h);
    expect(await removeListed(as(h, who), selector, three)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await ids(h.context, selector)).toEqual([]);
  });

  it.each([["a started design unit", (h: Harness) => h.workUnit("target", "alice", "active", entry(three, "Three")), "alice"],
    ["an Errand", (h: Harness) => h.errand("fix", entry(three, "Three")), "test-user"]] as const)("leaves out everyone but the owner of %s", async (_place, seed, owner) => {
    const { h } = await inboxes(), list = nameOf(await seed(h));
    expect(leftIn(await removeListed(as(h, "bob"), list, three))).toMatchObject({ code: "owner-required", reason: expect.stringContaining(owner) });
    expect(await ids(h.context, list)).toEqual([three]);
  });
});

it("leaves the rest of its list byte for byte, and an entry whose open comment hides others", async () => {
  const { h, project } = await inboxes(), hiding = entry(one, "One", "Prose <!-- never closed"), hidden = entry(two, "Two");
  await saveList(h.context.store, project, () => `# Project Inbox\n\n## Inbox\n\nA note.\n\n${entry(three, "Three")}\n\n${entry(four, "Four")}\n\n${hiding}\n\n${hidden}\n`);
  expect(await ids(h.context, "project")).toEqual([three, four, one]);
  const removals = [await removalOf(h.context, "project", one), await removalOf(h.context, "project", three)];
  expect(await removeEntries(removals, h.context)).toMatchObject({ entries: [{ id: one, outcome: "left", code: "invalid-text", reason: expect.stringContaining("never closes it") }, { id: three, outcome: "removed" }] });
  expect(success(await h.context.store.read({ reference: project })).content).toBe(`# Project Inbox\n\n## Inbox\n\nA note.\n\n${entry(four, "Four")}\n\n${hiding}\n\n${hidden}\n`);
});

it("records each entry of a set in the one write that removes them all", async () => {
  const { h, personal } = await inboxes(), removals = [await removalOf(h.context, "personal", two, { as: "done", reason: "Fixed by #12" }), await removalOf(h.context, "personal", one)], batches = writesOf(h.context);
  expect(await removeEntries(removals, h.context)).toMatchObject({ entries: [{ id: two, outcome: "removed" }, { id: one, outcome: "removed" }] });
  expect(batches).toMatchObject([{ provenance: { removals: [{ id: two, kind: "done", reason: "Fixed by #12" }, { id: one, kind: "declined" }] } }]);
  expect(success(await h.context.store.read({ reference: personal })).content.trim()).toBe("## Work Unit");
  expect(await removeEntries(removals, h.context), "a repeat finds nothing to remove").toMatchObject({ entries: [{ outcome: "left", code: "entry-gone" }, { outcome: "left", code: "entry-gone" }] });
});

it("leaves an entry in conflict until the conflict is settled", async () => {
  const { h, project } = await inboxes(), saved = success(await h.context.store.read({ reference: project }));
  for (const side of ["Local", "Incoming"]) await saveLateEdit(h.context.store, saved, text => text.replace("Prose", side));
  const disputed = success(await h.context.store.read({ reference: project }));
  expect(disputed.conflicts.length).toBeGreaterThan(0);
  expect(leftIn(await removeListed(h.context, "project", three))).toMatchObject({ code: "entry-conflicted" });
  success(await h.context.store.write({ action: "put", reference: project, expected: disputed.version, content: disputed.content, resolves: disputed.conflicts, provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect(await removeListed(h.context, "project", three)).toMatchObject({ entries: [{ outcome: "removed" }] });
});

it("may name an entry of an Errand's description as the one that stays", async () => {
  const { h } = await inboxes(), errand = await h.errand("fix", entry(four, "Four"));
  expect(await removeListed(h.context, "project", three, { ...same, ...await keeping(h.context, nameOf(errand), four) })).toMatchObject({ entries: [{ outcome: "removed" }] });
  expect(await recordedRemovals(h.context, three)).toMatchObject([{ kept: { list: nameOf(errand), id: four } }]);
  expect(success(await h.context.store.read({ reference: recordReferences["work-item/description"](errand.reference.owner) })).content).toContain("Four");
});
