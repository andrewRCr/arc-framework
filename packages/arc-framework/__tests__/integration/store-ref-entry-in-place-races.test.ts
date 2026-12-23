/** an entry changes where it is only while it is as its decider saw it, and an unrelated change never stops that */
import { rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { appendEntry } from "../../src/lib/inbox/entry-text.js";
import { editEntries } from "../../src/lib/inbox/edit.js";
import { splitEntry } from "../../src/lib/inbox/split.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../src/lib/store/limits.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { editListed, editOf, inCheckout, leftIn } from "../helpers/entry-in-place.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, saveList } from "../helpers/inbox-route.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444";

async function inboxes() {
  const h = await createInboxRaceHarness();
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal: personal.reference, project: project.reference };
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}

describe("a change after an edit's check", () => {
  it("leaves an entry that another session changed, with the version found, and lands at that version", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, project } = await inboxes(), edit = await editOf(h.context, "project", three, { kind: "Fix" });
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, project, text => text.replace("Prose", "Other prose")) });
      const result = await editEntries([edit], context);
      return { writes, assertRefused: async () => {
        const { version, raw } = await listedEntry(h.context, "project", three), left = leftIn(result);
        expect(left).toMatchObject({ code: "changed-entry", foundVersion: version });
        expect(raw).toContain("Other prose");
        expect(raw).not.toContain("Kind");
        expect(await editEntries([{ ...edit, expectedVersion: left.foundVersion ?? "" }], h.context)).toMatchObject({ entries: [{ outcome: "edited" }] });
      } };
    });
  });

  it("refuses a merge into an entry that changed after the two were compared, and removes neither", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, personal } = await inboxes(), edit = await editOf(h.context, "personal", one, { text: "What both entries said." });
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, personal, text => text.replace("Prose", "Other prose")) });
      const result = await editEntries([edit], context);
      return { writes, assertRefused: async () => {
        const rows = await listed(h.context, "personal");
        expect(leftIn(result)).toMatchObject({ code: "changed-entry", foundVersion: rows[0]?.version });
        expect(rows).toMatchObject([{ id: one, raw: expect.stringContaining("Other prose") }, { id: two, raw: expect.stringContaining("Prose") }]);
      } };
    });
  });

  it("goes again and lands over an unrelated capture, keeping both", async () => {
    const { h, project } = await inboxes(), edit = await editOf(h.context, "project", three, { kind: "Fix" });
    const { context, writes } = raced(h, { rival: () => saveList(h.other, project, text => appendEntry(text, "Inbox", entry(four, "Capture"))) });
    expect(await editEntries([edit], context)).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await listed(h.context, "project")).toMatchObject([{ id: three, fields: { Kind: "Fix" } }, { id: four, title: "Capture" }]);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["project-inbox/inbox"]) }]);
  });

  it("leaves an entry on a design unit's list whose owner is no longer the caller", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), unit = await h.workUnit("target", "test-user", "active", entry(four, "Four")), name = unit.reference.owner.name;
      const { context, writes } = raced(h, { observations, rival: async () => success(await h.other.write({ ...recordPut(unit as StoreRecord, {
        content: makeMetaFixture(name, { state: "Active", owner: "alice" }) }), provenance: testProvenance })) });
      const result = await editEntries([await editOf(h.context, name, four, { decided: true })], context);
      return { writes, assertRefused: async () => {
        expect(leftIn(result)).toMatchObject({ code: "owner-required", reason: expect.stringContaining("alice") });
        expect((await listedEntry(h.context, name, four)).fields).not.toHaveProperty("Reviewed");
      } };
    });
  });

  it("lands the entries of a set that still stand when one of them changed", async () => {
    const { h, personal } = await inboxes(), edits = [await editOf(h.context, "personal", one, { kind: "Fix" }), await editOf(h.context, "personal", two, { kind: "Fix" }), await editOf(h.context, "project", three, { kind: "Fix" })];
    const { context, writes } = raced(h, { rival: () => saveList(h.other, personal, text => text.replace("**Two**", "**Changed**")) });
    expect(await editEntries(edits, context)).toMatchObject({ entries: [{ outcome: "edited" }, { outcome: "left", code: "changed-entry" }, { outcome: "edited" }] });
    expect((await listed(h.context, "personal")).map(({ title, fields }) => [title, fields.Kind])).toEqual([["One", "Fix"], ["Changed", undefined]]);
    expect(writes).toMatchObject([{ landed: false }, { landed: true, merged: [] }]);
  });
});

describe("a change after a split's check", () => {
  const parts = "### **First**\n\nFirst text.\n\n### **Second**\n\nSecond text.\n";
  const splitOf = async (h: Harness, id: string) => ({ list: "personal", id, expectedVersion: (await listedEntry(h.context, "personal", id)).version, parts });

  it("refuses an entry that another session changed, with the version found, and writes no part", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, personal } = await inboxes(), split = await splitOf(h, one);
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, personal, text => text.replace("Prose", "Other prose")) });
      const result = await splitEntry(split, context);
      return { writes, assertRefused: async () => {
        const rows = await listed(h.context, "personal"), foundVersion = rows[0]?.version ?? "";
        expect(result).toMatchObject({ state: "refused", code: "changed-entry", foundVersion });
        expect(rows).toMatchObject([{ id: one, title: "One", raw: expect.stringContaining("Other prose") }, { id: two }]);
        expect(await splitEntry({ ...split, expectedVersion: foundVersion }, h.context), "at that version, it is split").toMatchObject({ state: "split" });
      } };
    });
  });

  it("goes again and lands over an unrelated capture", async () => {
    const { h, personal } = await inboxes(), split = await splitOf(h, one);
    const { context, writes } = raced(h, { rival: () => saveList(h.other, personal, text => appendEntry(text, "Work Unit", entry(four, "Capture"))) });
    expect(await splitEntry(split, context)).toMatchObject({ state: "split", list: "personal", entries: [{ id: one, title: "First" }, { title: "Second" }] });
    expect((await listed(h.context, "personal")).map(({ title }) => title)).toEqual(["First", "Second", "Two", "Capture"]);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["personal/inbox"]) }]);
  });

  it("refuses an entry that a partial Errand holds in this clone, and splits it once that Errand is gone", async () => {
    const { h } = await inboxes(), root = h.fixture.root, context = inCheckout(h.context, root), split = await splitOf(h, one), before = await listed(h.context, "personal");
    await writeWorktreeMarker(root, partialErrandMarker("small-fix", { originEntry: `personal:${one}`, originEntryVersion: split.expectedVersion }));
    expect(await splitEntry(split, context)).toMatchObject({ state: "refused", code: "entry-in-flight", errand: "small-fix" });
    expect(await listed(h.context, "personal")).toEqual(before);
    await writeFile(resolveWorktreeMarkerPath(root), "{ not JSON");
    expect(await splitEntry(split, context), "an unreadable marker is a warning").toMatchObject({ state: "split", warnings: [{ code: "partial-errand-unread" }] });
  });
});

it("writes nothing when a set would take one of its lists past the size cap", async () => {
  const { h, project } = await inboxes();
  await saveList(h.other, project, text => text.replace("Prose", "x".repeat(PROJECTED_RECORD_MAX_BYTES - text.length)));
  const before = [await listed(h.context, "personal"), await listed(h.context, "project")];
  expect(await editEntries([await editOf(h.context, "personal", one, { kind: "Fix" }), await editOf(h.context, "project", three, { kind: "Fix" })], h.context))
    .toMatchObject({ state: "refused", reason: expect.stringContaining(String(PROJECTED_RECORD_MAX_BYTES)) });
  expect([await listed(h.context, "personal"), await listed(h.context, "project")]).toEqual(before);
});

describe("an entry that a partial Errand holds in this clone", () => {
  it("is left with the Errand's name while another is edited, and is edited once that Errand is gone", async () => {
    const { h } = await inboxes(), root = h.fixture.root, context = inCheckout(h.context, root), before = await listedEntry(h.context, "personal", one);
    await writeWorktreeMarker(root, partialErrandMarker("small-fix", { originEntry: `personal:${one}`, originEntryVersion: before.version }));
    const edits = [await editOf(h.context, "personal", one, { decided: true }), await editOf(h.context, "personal", two, { decided: true })];
    expect(await editEntries(edits, context)).toEqual({ schemaVersion: 1, mode: "entry-edit", state: "settled", entries: [
      expect.objectContaining({ outcome: "left", code: "entry-in-flight", errand: "small-fix" }), expect.objectContaining({ outcome: "edited" })] });
    expect(await listedEntry(h.context, "personal", one)).toMatchObject({ raw: before.raw });
    await rm(resolveWorktreeMarkerPath(root));
    expect(await editListed(context, "personal", one, { decided: true })).toMatchObject({ entries: [{ outcome: "edited" }] });
  });

  it("is edited with a warning beside the result when the marker cannot be read", async () => {
    const { h } = await inboxes(), root = h.fixture.root;
    await writeWorktreeMarker(root, partialErrandMarker("small-fix"));
    await writeFile(resolveWorktreeMarkerPath(root), "{ not JSON");
    expect(await editListed(inCheckout(h.context, root), "personal", one, { decided: true })).toMatchObject({ entries: [{ outcome: "edited" }],
      warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining(resolveWorktreeMarkerPath(root)) }] });
  });
});
