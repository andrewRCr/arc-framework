/** What an entry carries with it through a move, a return and a late edit. */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { prepareErrandReturn } from "../../../../src/lib/inbox/errand-return.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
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

const lists = ["personal", "project", "unit", "other unit", "errand", "other errand"] as const;
/** seed one list with the entry and return the list's selector */
async function seeded(h: Harness, list: (typeof lists)[number], entries: string): Promise<string> {
  if (list === "personal" || list === "project") { await h.inbox(list, entries); return list; }
  const suffix = list.replace(" ", "-");
  const primary = list.endsWith("unit") ? await h.workUnit(suffix, "test-user", "active", entries) : await h.errand(suffix, entries);
  return primary.reference.owner.name;
}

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
    const racing = Object.create(h.context.store) as typeof h.context.store;
    racing.batch = async input => {
      success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, provenance: { verb: "edit", lifecycleAction: "edit" },
        content: saved.content.replace(labelLines, lines).replace("2026-01-01", "2026-01-15").replace("Prose", "Edited prose") }));
      return h.context.store.batch(input);
    };
    const request = { entryId: row.id, from: "personal", to };
    expect(await routeEntry({ ...request, expectedVersion: row.version }, { ...h.context, store: racing })).toMatchObject({ state: "routed" });
    const result = await routeEntry({ ...request, expectedVersion: (await onlyRow(h, "personal")).version }, h.context);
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
