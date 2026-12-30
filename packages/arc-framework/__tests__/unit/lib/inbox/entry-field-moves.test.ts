/** What an entry carries with it through a move, a return and a late edit. */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { carryRequest, listed, listedEntry, moveOf, moveRequest, saveLateEdit, settledEntries } from "../../../helpers/inbox-route.js";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { prepareErrandReturn } from "../../../../src/lib/inbox/errand-return.js";
import { routeEntries, routeEntry } from "../../../../src/lib/inbox/route.js";
import { success } from "../../../helpers/store/suite-tools.js";
import type { InboxRow } from "../../../../src/lib/inbox/types.js";

type Harness = ReturnType<typeof createInboxHarness>;
const labels = { Kind: "Fix", Area: "Storage and sync", "Waits on": "`other-unit`, and then the release", "Captured by": "someone-else", Reviewed: "2026-01-20" };
const labelLines = "- _Kind:_ `Fix`\n- _Area:_ `Storage and sync`\n- _Waits on:_ `other-unit`, and then the release\n- _Captured by:_ `someone-else`\n- _Reviewed:_ `2026-01-20`\n";

function labelled(lines = labelLines): string { return entry().replace("- _Id:_", `${lines}- _Id:_`); }
async function onlyRow(h: Harness, list: string): Promise<InboxRow> {
  const listed = await listInbox({ list }, h.context);
  if (listed.state === "refused" || listed.entries[0] === undefined) throw new Error(`Expected one entry in ${list}`);
  expect(listed.entries).toHaveLength(1);
  return listed.entries[0];
}
async function move(h: Harness, from: string, to: string): Promise<InboxRow> {
  const row = await onlyRow(h, from);
  expect(await routeEntry({ entryId: row.id, from, expectedVersion: row.version, to, ...(to === "personal" ? { section: "Work Unit" } : {}) }, h.context)).toMatchObject({ state: "routed" });
  return onlyRow(h, to);
}

describe("labels on a move", () => {
  it("stay on every list that keeps them", async () => {
    const h = createInboxHarness(); await h.inbox("personal", labelled());
    const errand = await h.errand();
    let from = "personal";
    for (const to of ["project", errand.reference.owner.name, "personal"]) {
      expect((await move(h, from, to)).fields).toMatchObject(labels);
      from = to;
    }
  });
  it("leave the text as well as the fields when a list keeps no labels", async () => {
    const h = createInboxHarness(); await h.inbox("project", labelled());
    const target = await h.workUnit();
    const row = await move(h, "project", target.reference.owner.name);
    expect(row.fields).toMatchObject({ "Captured by": "someone-else", Reviewed: "2026-01-20" });
    expect(row.raw).not.toMatch(/_(?:Kind|Area|Waits on):_|Storage and sync|other-unit/u);
  });
  it.each([
    { form: "one name", line: "`other-unit`", value: "`other-unit`" },
    { form: "names and words", line: "`other-unit` and `2027-01-15`, whichever is later", value: "`other-unit` and `2027-01-15`, whichever is later" },
    { form: "nothing in backticks", line: "the next release", value: "the next release" },
    { form: "a second line", line: "`other-unit` and then\n  `12ab34cd`", value: "`other-unit` and then `12ab34cd`" },
  ])("move a wait with $form whole, and drop it whole", async ({ line, value }) => {
    const h = createInboxHarness(); await h.inbox("personal", labelled(`- _Waits on:_ ${line}\n`));
    const target = await h.workUnit();
    const landed = await move(h, "personal", "project");
    expect(landed.fields["Waits on"]).toBe(value);
    expect(landed.raw).toContain(`- _Waits on:_ ${value}\n`);
    expect((await move(h, "project", target.reference.owner.name)).raw).not.toMatch(/Waits|other-unit|12ab34cd|release/u);
  });
});

it("keeps in an entry's text the lines that only another sort of list reads as fields, on every move", async () => {
  const lines = "- _Why here:_ it comes first,\n  and `soon`\n- _Work:_ `one`\n- _By:_ `2027-02-28`\n- _By:_ never\n- _Done when:_\n- _Order confirmed:_ `unconfirmed`";
  const h = createInboxHarness(); await h.inbox("personal", entry().replace("Prose", lines));
  const unit = await h.workUnit(), errand = await h.errand();
  let from = "personal";
  for (const to of ["project", errand.reference.owner.name, "personal", unit.reference.owner.name]) {
    const { raw } = await move(h, from, to);
    expect(raw.endsWith(`\n\n${lines}`)).toBe(true);
    from = to;
  }
});

const lists = ["personal", "project", "unit", "other unit", "errand", "other errand"] as const;
/** seed one list with the entry and return the list's selector */
async function seeded(h: Harness, list: (typeof lists)[number], entries: string): Promise<string> {
  if (list === "personal" || list === "project") { await h.inbox(list, entries); return list; }
  const suffix = list.replace(" ", "-");
  const primary = list.endsWith("unit") ? await h.workUnit(suffix, "test-user", "active", entries) : await h.errand(suffix, entries);
  return primary.reference.owner.name;
}

describe("a field that only the destination reads, with a value it refuses", () => {
  const other = "87654321";
  it.each([
    { from: "project", to: "personal", field: "Remind", line: "- _Remind:_ `false`", takes: "Remind takes `true`" },
    { from: "project", to: "errand", field: "Hold", line: "_Hold:_ `no`", takes: "Hold takes no value" },
    { from: "unit", to: "personal", field: "WU_Target", line: "- `WU_Target: Not A Slug`", takes: "WU_Target takes a design-unit slug" },
    { from: "unit", to: "project", field: "Kind", line: "- _Kind:_ ` `", takes: "Kind takes one line" },
  ] as const)("leaves the entry in $from with the line of its $field, moves the others to $to, and moves it once that is cleared", async ({ from, to, field, line, takes }) => {
    const h = createInboxHarness(), source = await seeded(h, from, `${labelled(`${line}\n`)}\n\n${entry(other, "Other")}`), destination = await seeded(h, to, "");
    const section = to === "personal" ? { section: "Errand" } : {}, before = await listedEntry(h.context, source, "12345678");
    const alone = await routeEntry(await moveRequest(h.context, source, "12345678", destination, section), h.context);
    expect(alone).toMatchObject({ state: "refused", code: "invalid-text", reason: expect.stringContaining(`${source}:12345678`), remedy: { text: expect.stringContaining(`--expected-version ${before.version} --clear ${field}`) } });
    for (const part of [destination, `"${line}"`, takes]) expect(alone).toMatchObject({ reason: expect.stringContaining(part) });
    const moves = [await moveOf(h.context, source, "12345678", destination, section), await moveOf(h.context, source, other, destination, section)];
    expect(settledEntries(await routeEntries(moves, h.context))).toMatchObject([{ outcome: "left", code: "invalid-text" }, { outcome: "routed" }]);
    expect([await listed(h.context, source), (await listed(h.context, destination)).map(({ id }) => id)]).toMatchObject([[{ id: "12345678", version: before.version }], [other]]);
    expect(await editEntries([{ in: source, id: "12345678", expectedVersion: before.version, clear: [field] }], h.context)).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await routeEntry(await moveRequest(h.context, source, "12345678", destination, section), h.context)).toMatchObject({ state: "routed" });
  });

  it("stops an edit that joins the original in an Errand, and not one that replaces a copy, which keeps its own fields", async () => {
    for (const to of ["errand", "personal"] as const) {
      const h = createInboxHarness(), saved = await h.inbox("project", entry()), destination = await seeded(h, to, ""), section = to === "personal" ? { section: "Errand" } : {};
      expect(await routeEntry(await moveRequest(h.context, "project", "12345678", destination, section), h.context)).toMatchObject({ state: "routed" });
      await saveLateEdit(h.context.store, saved, text => text.replace("- _Id:_", "- _Remind:_ `false`\n- _Id:_"));
      const move = await moveRequest(h.context, "project", "12345678", destination, section);
      expect(await routeEntry(to === "errand" ? move : await carryRequest(h.context, { ...move, entryId: "12345678" }), h.context))
        .toMatchObject(to === "errand" ? { state: "refused", code: "invalid-text", reason: expect.stringContaining("Remind") } : { state: "routed", carried: "replaced" });
    }
  });
});

describe("two wait lines on one entry", () => {
  const both = "- _Waits on:_ `other-unit`\n- _Kind:_ `Fix`\n- _Waits on:_ the next\n  release\n", value = "`other-unit`; the next release";
  it("stay as one line on a move", async () => {
    const h = createInboxHarness(); await h.inbox("personal", labelled(both)); await h.inbox("project", "");
    const moved = await move(h, "personal", "project");
    expect(moved.fields["Waits on"]).toBe(value);
    expect(moved.raw.match(/_Waits on:_.*/gu)).toEqual([`_Waits on:_ ${value}`]);
  });
  it("stay as they are through an edit of another field, and give way together to a new wait", async () => {
    const h = createInboxHarness(); await h.inbox("project", labelled(both));
    const edit = async (asked: { kind: string } | { waitsOn: string }) => {
      const { id, version } = await onlyRow(h, "project");
      expect(await editEntries([{ in: "project", id, expectedVersion: version, ...asked }], h.context)).toMatchObject({ entries: [{ outcome: "edited" }] });
      return onlyRow(h, "project");
    };
    const kept = await edit({ kind: "Improve" });
    expect(kept.fields).toMatchObject({ Kind: "Improve", "Waits on": value });
    expect(kept.raw).toContain("- _Waits on:_ the next\n  release\n");
    expect((await edit({ waitsOn: "`2027-01-15`" })).raw.match(/_Waits on:_.*/gu)).toEqual(["_Waits on:_ `2027-01-15`"]);
  });
});

describe("the dates and the capturer on a move", () => {
  const history = { Created: "2026-01-01", "Captured by": "someone-else", Reviewed: "2026-01-20" };
  const historyLines = "- _Captured by:_ `someone-else`\n- _Reviewed:_ `2026-01-20`\n";
  it.each(lists.flatMap(from => lists.filter(to => to !== from).map(to => ({ from, to }))))("stay from $from to $to", async ({ from, to }) => {
    const h = createInboxHarness(), source = await seeded(h, from, labelled(historyLines)), destination = await seeded(h, to, "");
    expect((await move(h, source, destination)).fields).toMatchObject(history);
  });
  it.each(lists.filter(to => to !== "personal"))("name the inbox's person when an entry leaves a personal inbox for %s", async (to) => {
    const h = createInboxHarness(), source = await seeded(h, "personal", entry()), destination = await seeded(h, to, "");
    expect((await move(h, source, destination)).fields).toMatchObject({ Created: "2026-01-01", "Captured by": "test-user" });
  });
  it("name nobody for an entry of unknown origin, or one that stays in its personal inbox", async () => {
    const h = createInboxHarness(); await h.inbox("project", entry()); await h.inbox("personal", "");
    for (const from of ["project", "personal"]) expect((await move(h, from, "personal")).fields).not.toHaveProperty("Captured by");
  });
  it.each(lists)("date an entry that has no date on its way to %s", async (to) => {
    const h = createInboxHarness(), from = to === "project" ? "personal" : "project";
    const source = await seeded(h, from, entry().replace("- _Created:_ `2026-01-01`\n", "")), destination = await seeded(h, to, "");
    expect((await move(h, source, destination)).fields).toMatchObject({ Created: "2026-02-01" });
  });
});

describe("an added entry", () => {
  async function added(to: (typeof lists)[number], content: string): Promise<InboxRow> {
    const h = createInboxHarness(), destination = await seeded(h, to, "");
    expect(await routeEntry({ to: destination, content, ...(to === "personal" ? { section: "Work Unit" } : {}) }, h.context)).toMatchObject({ state: "routed" });
    return onlyRow(h, destination);
  }
  it.each(["project", "unit", "errand"] as const)("names whoever adds it and its day in %s", async (to) => {
    expect((await added(to, "### **Concern**\n\nProse")).fields).toMatchObject({ Created: "2026-02-01", "Captured by": "test-user" });
  });
  it("gains only its day in a personal inbox", async () => {
    const row = await added("personal", "### **Concern**\n\nProse");
    expect(row.fields).toEqual({ Id: row.id, Created: "2026-02-01" });
  });
  it("names whoever starts an Errand from typed text", async () => {
    const h = createInboxHarness();
    const plan = await prepareErrandAdoption({ slug: "typed-concern", intent: "Concern" }, h.context);
    if (plan.status !== "ok") throw new Error(plan.refusal.condition);
    expect(plan.result.writes).toContainEqual(expect.objectContaining({ content: expect.stringContaining("- _Captured by:_ `test-user`") }));
  });
});

describe("an abandoned Errand", () => {
  it.each(["personal", "project"] as const)("returns its %s entry with the dates and the capturer", async (from) => {
    const h = createInboxHarness(), errand = await h.errand();
    await h.inbox(from, labelled("- _Captured by:_ `someone-else`\n- _Reviewed:_ `2026-01-20`\n"));
    const slug = errand.reference.owner.name;
    const adoption = await prepareErrandAdoption({ slug, from: `${from}:12345678` }, h.context);
    if (adoption.status !== "ok") throw new Error(adoption.refusal.condition);
    success(await h.context.store.batch({ writes: adoption.result.writes, provenance: { verb: "errand-open", lifecycleAction: "open" } }));
    await abandon(h, slug);
    expect((await onlyRow(h, from)).fields).toMatchObject({ Created: "2026-01-01", "Captured by": "someone-else", Reviewed: "2026-01-20" });
  });
  it("returns an entry that never waited in an inbox with the dates and the capturer", async () => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    const errand = await h.errand("text", labelled("- _Captured by:_ `someone-else`\n- _Reviewed:_ `2026-01-20`\n"));
    await abandon(h, errand.reference.owner.name);
    expect((await onlyRow(h, "personal")).fields).toMatchObject({ Created: "2026-01-01", "Captured by": "someone-else", Reviewed: "2026-01-20" });
  });
});
async function abandon(h: Harness, slug: string): Promise<void> {
  h.context.now = () => new Date("2026-02-02T12:00:00Z");
  const returned = await prepareErrandReturn(slug, h.context);
  if (returned.status !== "ok") throw new Error(returned.refusal.condition);
  success(await h.context.store.batch({ writes: returned.result.writes, provenance: { verb: "errand-abandon", lifecycleAction: "abandon" } }));
}

describe("a late edit", () => {
  const edited = "- _Kind:_ `Decide`\n- _Area:_ `Review`\n- _Waits on:_ `third-unit`\n- _Captured by:_ `late-editor`\n- _Reviewed:_ `2026-01-25`\n";
  /** move an entry while its source is edited, then carry the edit that stayed behind */
  async function carried(h: Harness, to: string, lines = edited): Promise<string> {
    const saved = await h.inbox("personal", labelled()), row = await onlyRow(h, "personal");
    const request = { entryId: row.id, from: "personal", to };
    expect(await routeEntry({ ...request, expectedVersion: row.version }, h.context)).toMatchObject({ state: "routed" });
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, provenance: { verb: "edit", lifecycleAction: "edit" },
      content: saved.content.replace(labelLines, lines).replace("2026-01-01", "2026-01-15").replace("Prose", "Edited prose") }));
    const result = await routeEntry(await carryRequest(h.context, { ...request, expectedVersion: (await onlyRow(h, "personal")).version }), h.context);
    if (result.state !== "routed") throw new Error(JSON.stringify(result));
    return result.carried ?? "moved";
  }
  it("carried over an entry keeps the fields of the entry at its new home", async () => {
    const h = createInboxHarness(); await h.inbox("project", "");
    expect(await carried(h, "project")).toBe("replaced");
    const home = await onlyRow(h, "project");
    expect(home.fields).toEqual({ Id: "12345678", Created: "2026-01-01", ...labels });
    expect(home.raw).toContain("Edited prose");
    expect(home.raw).not.toMatch(/Decide|Review`|third-unit|late-editor|2026-01-(?:15|25)/u);
  });
  it("that joins as a new entry keeps its own dates and labels", async () => {
    const h = createInboxHarness(), slug = (await h.errand()).reference.owner.name;
    expect(await carried(h, slug)).toBe("cited");
    const listed = await listInbox({ list: slug }, h.context);
    expect(listed).toMatchObject({ entries: [
      { id: "12345678", fields: { Created: "2026-01-01", ...labels } },
      { fields: { Cites: "12345678", Created: "2026-01-15", Kind: "Decide", Area: "Review", "Waits on": "`third-unit`", "Captured by": "late-editor", Reviewed: "2026-01-25" } },
    ] });
  });
  it("that joins as a new entry names the inbox's person when it names nobody", async () => {
    const h = createInboxHarness(), slug = (await h.errand()).reference.owner.name;
    await carried(h, slug, "");
    expect(await listInbox({ list: slug }, h.context)).toMatchObject({ entries: [{ id: "12345678" }, { fields: { Cites: "12345678", "Captured by": "test-user" } }] });
  });
});
