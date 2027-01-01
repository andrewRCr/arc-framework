/** an item given on standard input goes where its command says in the project's order, and everything else keeps its bytes */
import { describe, expect, it } from "vitest";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry, type RouteEntryInput, type RouteResult } from "../../../../src/lib/inbox/route.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { ENTRY_FIELD_GRAMMAR } from "../../../../src/lib/store/kinds/entry-fields.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed, moveRequest } from "../../../helpers/inbox-route.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { CONFIRMED, DIRECTION, directionItem, directionNow, directionText, idOf, itemText, orderIn, seedDirection, TOP_TEXT } from "../../../helpers/direction-commands.js";
import { seed } from "../../../helpers/store/suite-tools.js";

const ENTRY = "### New\n\n- _Why here:_ It is next.\n- _Work:_ `one-unit`, `two-unit`\n\nMore about it.\n";
const OUTCOME = "## New\n\n- _Why here:_ It orders the rest.\n- _By:_ `2026-06-30`\n- _Done when:_ the docs are read\n";
type Harness = ReturnType<typeof createInboxHarness>;

async function direction(order: string) {
  const h = createInboxHarness(), text = directionText(order);
  await seedDirection(h, text);
  return { h, text, add: (content: string, place: RouteEntryInput["place"] = {}) => routeEntry({ to: DIRECTION, content, place }, h.context) };
}
const refusalOf = (result: RouteResult) => {
  if (result.state !== "refused") throw new Error(`Expected a refusal, not ${result.state}`);
  return result;
};
const addedId = (result: RouteResult): string => {
  if (result.state !== "routed") throw new Error(JSON.stringify(result));
  return result.entryId;
};

describe("the place of a new entry", () => {
  it.each([
    { name: "with no place, at the end of the last list", place: {}, from: "a 1 | last 2 3", to: "a 1 | last 2 3 New" },
    { name: "with --under none, there too", place: { under: "none" }, from: "a 1 | last 2", to: "a 1 | last 2 New" },
    { name: "with no place, in a last list that is empty", place: {}, from: "a 1 | last", to: "a 1 | last New" },
    { name: "with no place, in a last list that the document lacks", place: {}, from: "top 2 | a 1", to: "top 2 | a 1 | last New" },
    { name: "in front of an entry", place: { before: idOf("2") }, from: "a 1 2 3", to: "a 1 New 2 3" },
    { name: "behind an entry", place: { after: idOf("2") }, from: "a 1 2 3", to: "a 1 2 New 3" },
    { name: "behind the last entry of an outcome", place: { after: idOf("2") }, from: "a 1 2 | b 3", to: "a 1 2 New | b 3" },
    { name: "beside an entry of the last list", place: { before: idOf("2") }, from: "a 1 | last 2", to: "a 1 | last New 2" },
    { name: "beside an entry above every outcome", place: { after: idOf("1") }, from: "top 1 | a 2", to: "top 1 New | a 2" },
    { name: "last under an outcome", place: { under: idOf("a") }, from: "a 1 2 | b 3", to: "a 1 2 New | b 3" },
    { name: "under an outcome that has none", place: { under: idOf("a") }, from: "a | b 3", to: "a New | b 3" },
  ])("is $name", async ({ place, from, to }) => {
    const { h, add } = await direction(from);
    expect(await add(ENTRY, place)).toMatchObject({ state: "routed", destination: { list: DIRECTION } });
    expect(orderIn(await directionNow(h))).toBe(to);
  });

  it("holds the entry as it was given, with an ID, one blank line on each side and every other byte as it was", async () => {
    const { h, text, add } = await direction("a 1 2 | last 3"), id = addedId(await add(ENTRY, { after: idOf("1") }));
    const written = ENTRY.trimEnd().replace("`two-unit`", `\`two-unit\`\n- _Id:_ \`${id}\``);
    expect(await directionNow(h)).toBe(text.replace(`${itemText("1")}\n\n`, `${itemText("1")}\n\n${written}\n\n`));
    expect((await directionItem(h.context, id)).fields).toEqual({ Id: id, "Why here": "It is next.", Work: "`one-unit`, `two-unit`" });
  });

  it("keeps blank lines that somebody else left, and the line ends of the document", async () => {
    const { h } = await direction("a 1 2"), odd = directionText("a 1 2 | last 3").replaceAll("\n\n### Entry", "\n\n\n\n### Entry").replaceAll("\n", "\r\n");
    const other = createInboxHarness();
    await seedDirection(other, odd);
    const id = addedId(await routeEntry({ to: DIRECTION, content: ENTRY, place: { before: idOf("2") } }, other.context));
    const written = ENTRY.trimEnd().replace("`two-unit`", `\`two-unit\`\n- _Id:_ \`${id}\``).replaceAll("\n", "\r\n");
    expect(await directionNow(other)).toBe(odd.replace("\r\n\r\n\r\n\r\n### Entry 2", `\r\n\r\n${written}\r\n\r\n### Entry 2`));
    expect(await directionNow(h)).toContain(CONFIRMED);
  });

  it("writes the last list at the end, wherever its heading stands", async () => {
    const h = createInboxHarness();
    await seedDirection(h, `${TOP_TEXT}\n\n## No outcome\n\n${itemText("1")}\n\n${itemText("a")}\n\n${itemText("2")}\n`);
    expect(await routeEntry({ to: DIRECTION, content: ENTRY }, h.context)).toMatchObject({ state: "routed" });
    expect(orderIn(await directionNow(h))).toBe("a 2 | last 1 New");
  });
});

describe("the place of a new outcome", () => {
  it.each([
    { name: "after the last one, in front of the last list", place: {}, from: "a 1 | b 2 | last 3", to: "a 1 | b 2 | New | last 3" },
    { name: "first of all, in a document without one", place: {}, from: "top 1 | last 3", to: "top 1 | New | last 3" },
    { name: "in front of an outcome", place: { before: idOf("b") }, from: "a 1 | b 2", to: "a 1 | New | b 2" },
    { name: "behind an outcome and its entries", place: { after: idOf("a") }, from: "a 1 | b 2", to: "a 1 | New | b 2" },
  ])("is $name", async ({ place, from, to }) => {
    const { h, add } = await direction(from), id = addedId(await add(OUTCOME, place));
    expect(orderIn(await directionNow(h))).toBe(to);
    expect((await directionItem(h.context, id)).fields).toEqual({ Id: id, "Why here": "It orders the rest.", By: "2026-06-30", "Done when": "the docs are read" });
  });
});

describe("a document's first item", () => {
  it.each([["an entry", ENTRY, "last New"], ["an outcome", OUTCOME, "New"]])("starts the document with its title and note, and no confirmed order, when it is %s", async (_kind, content, order) => {
    const h = createInboxHarness();
    expect(await routeEntry({ to: DIRECTION, content }, h.context)).toMatchObject({ state: "routed", destination: { list: DIRECTION } });
    const text = await directionNow(h);
    expect(text).toMatch(/^# Direction: the project's order\n\n_What this project wants, in order, .*\._\n\n## /su);
    expect(text).not.toContain("Order confirmed");
    expect(orderIn(text)).toBe(order);
  });

  it("goes below what an emptied document still says", async () => {
    const h = createInboxHarness();
    await seedDirection(h, `${TOP_TEXT}\n`);
    expect(await routeEntry({ to: DIRECTION, content: OUTCOME }, h.context)).toMatchObject({ state: "routed" });
    expect((await directionNow(h)).startsWith(`${TOP_TEXT}\n\n## New\n`)).toBe(true);
  });
});

it.each([["an entry", ENTRY, {}], ["an entry with a place", ENTRY, { before: idOf("1") }], ["an outcome", OUTCOME, { before: idOf("a") }]])("leaves the line that says when the order was confirmed as it was, for %s", async (_name, content, place) => {
  const { h, add } = await direction("a 1 | last 2");
  expect(await add(content, place)).toMatchObject({ state: "routed" });
  expect((await directionNow(h)).startsWith(`${TOP_TEXT}\n\n## `)).toBe(true);
});

describe("a place that is refused", () => {
  it.each([
    { name: "an entry in front of an outcome", content: ENTRY, place: { before: idOf("a") }, reason: /aaaaaaaa.*outcome/u },
    { name: "an entry behind an outcome", content: ENTRY, place: { after: idOf("a") }, reason: /aaaaaaaa.*outcome/u },
    { name: "an outcome beside an entry", content: OUTCOME, place: { after: idOf("1") }, reason: /11111111.*entry/u },
    { name: "an outcome under an outcome", content: OUTCOME, place: { under: idOf("a") }, reason: /outcome/u },
    { name: "an outcome in the last list", content: OUTCOME, place: { under: "none" }, reason: /outcome/u },
    { name: "an entry under an entry", content: ENTRY, place: { under: idOf("1") }, reason: /11111111.*entry/u },
    { name: "two places at once", content: ENTRY, place: { before: idOf("1"), under: idOf("a") }, reason: /--before and --under/u },
    { name: "a neighbor that is no ID", content: ENTRY, place: { before: "first" }, reason: /first/u },
  ])("is $name", async ({ content, place, reason }) => {
    const { h, text, add } = await direction("a 1");
    expect(refusalOf(await add(content, place))).toMatchObject({ code: "invalid-input", reason: expect.stringMatching(reason) });
    expect(await directionNow(h)).toBe(text);
  });

  it("is one beside an item that the document does not hold, and the same item then lands beside one that it does", async () => {
    const { h, text, add } = await direction("a 1");
    for (const place of [{ before: idOf("9") }, { after: idOf("9") }, { under: idOf("9") }]) {
      const refused = refusalOf(await add(ENTRY, place));
      expect(refused).toMatchObject({ code: "place-gone", reason: expect.stringContaining(`${DIRECTION}:99999999`), remedy: { text: expect.stringContaining("`arc direction`") } });
    }
    expect(await directionNow(h)).toBe(text);
    expect(await add(ENTRY, { before: idOf("1") })).toMatchObject({ state: "routed" });
    expect(orderIn(await directionNow(h))).toBe("a New 1");
  });

  it("is any place in a list whose entries have no order to keep", async () => {
    const { h } = await direction("a 1"), unit = (await h.workUnit()).reference.owner.name;
    await h.inbox("project", "");
    for (const to of ["project", unit]) {
      expect(refusalOf(await routeEntry({ to, content: "### **New**\n\nProse", place: { under: "none" } }, h.context))).toMatchObject({ code: "invalid-input", reason: expect.stringContaining(to), remedy: { text: expect.stringContaining("--under") } });
      expect(await listed(h.context, to)).toEqual([]);
    }
  });
});

describe("standard input that is refused", () => {
  it.each([
    { name: "two entries", content: `${ENTRY}\n${ENTRY}`, code: "invalid-input" },
    { name: "an outcome with an entry", content: `${OUTCOME}\n${ENTRY}`, code: "invalid-input" },
    { name: "no heading", content: "Only a sentence.\n", code: "invalid-input" },
    { name: "the last list's heading alone", content: "## No outcome\n", code: "invalid-input" },
    { name: "the last list's heading above an entry", content: `## No outcome\n\n${ENTRY}`, code: "invalid-text" },
    { name: "a line above the heading", content: `Stray.\n\n${ENTRY}`, code: "invalid-text" },
    { name: "a comment that is never closed", content: `${ENTRY}\n<!-- open\n`, code: "invalid-input", reason: /New.*comment/u },
    { name: "a value that does not fit its field", content: OUTCOME.replace("`2026-06-30`", "June"), code: "invalid-input", reason: /New.*By.*June/u },
  ])("holds $name", async ({ content, code, reason = /./u }) => {
    const { h, text, add } = await direction("a 1");
    expect(refusalOf(await add(content))).toMatchObject({ code, reason: expect.stringMatching(reason), remedy: { text: expect.stringMatching(/\S/u) } });
    expect(await directionNow(h)).toBe(text);
  });

  it("refuses a comment above the heading and keeps it when moved under the heading", async () => {
    const { h, text, add } = await direction("a 1"), comment = "<!-- Keep this rationale. -->";
    expect(await add(`${comment}\n\n${ENTRY}`)).toMatchObject({ state: "refused", code: "invalid-text",
      remedy: { text: expect.stringContaining("put them under the item's heading") } });
    expect(await directionNow(h)).toBe(text);
    expect(await add(`${ENTRY}\n${comment}\n`)).toMatchObject({ state: "routed" });
    expect(await directionNow(h)).toContain(comment);
  });

  it("gives an item that brings an ID one of its own", async () => {
    const { h, add } = await direction("a 1"), id = addedId(await add(`${itemText("1")}\n`));
    expect(id).not.toBe(idOf("1"));
    expect(orderIn(await directionNow(h))).toBe("a 1 | last Entry 1");
  });

  it("takes no new item, wherever it is to go, while an item of the document never closes its comment", async () => {
    const h = createInboxHarness(), text = directionText("a 1 | last 2").replace("Text of 2.", "Text of 2. <!-- open");
    await seedDirection(h, text);
    for (const place of [undefined, { before: idOf("1") }]) expect(refusalOf(await routeEntry({ to: DIRECTION, content: ENTRY, place }, h.context))).toMatchObject({ code: "record-malformed", reason: expect.stringMatching(/22222222 \(No outcome\) opens a comment/u) });
    expect(await directionNow(h)).toBe(text);
  });
});

describe("what this list and the others refuse of each other", () => {
  it("is every option for a label, an opening, a decision or a section, naming the list", async () => {
    const { h, text } = await direction("a 1");
    for (const rest of [{ options: { kind: "Fix" } }, { options: { waitsOn: "a release" } }, { options: { opening: "First." } }, { options: { decided: true } }, { section: "Inbox" }]) {
      expect(refusalOf(await routeEntry({ to: DIRECTION, content: ENTRY, ...rest }, h.context))).toMatchObject({ code: "invalid-input", reason: expect.stringContaining(DIRECTION) });
    }
    expect(await directionNow(h)).toBe(text);
  });

  it("is a move into the document, a move out of it and a listing, each naming what to use", async () => {
    const { h, text } = await direction("a 1"), { version } = await directionItem(h.context, "1");
    await h.inbox("project", entry("12345678"));
    const into = await moveRequest(h.context, "project", "12345678", DIRECTION);
    for (const [move, add] of [[into, DIRECTION], [{ entryId: idOf("1"), from: DIRECTION, expectedVersion: version, to: "project" }, "project"]] as const) {
      expect(refusalOf(await routeEntry(move, h.context))).toMatchObject({ code: "unsupported", reason: expect.stringContaining(DIRECTION), remedy: { text: expect.stringContaining(`\`arc route --to ${add}\``) } });
    }
    expect(await listInbox({ list: DIRECTION }, h.context)).toMatchObject({ state: "refused", code: "unsupported", remedy: { text: expect.stringContaining("`arc direction`") } });
    expect([await directionNow(h), (await listed(h.context, "project")).length]).toEqual([text, 1]);
  });
});

it("reaches a design unit named project-direction by its UID, and the document by the name", async () => {
  const { h, add } = await direction("a 1"), owner = OwnerIdentitySchema.parse({ type: "work-item", name: DIRECTION });
  const unit = await seed(h.fixture, recordReferences["work-item/meta"](owner), makeMetaFixture(DIRECTION, { owner: "test-user", state: "Active" }));
  const uid = "uid" in unit.reference.owner ? unit.reference.owner.uid ?? "" : "";
  expect(await add(ENTRY)).toMatchObject({ state: "routed", destination: { list: DIRECTION } });
  expect(orderIn(await directionNow(h))).toBe("a 1 | last New");
  expect(await listed(h.context, uid)).toEqual([]);
  expect(await routeEntry({ to: uid, content: "### **For the unit**\n\nProse" }, h.context)).toMatchObject({ state: "routed", destination: { list: uid } });
  expect(await listed(h.context, uid)).toMatchObject([{ title: "For the unit" }]);
});

it("keeps a field that only the other sort of item has a use for, as somebody wrote it", async () => {
  const h = createInboxHarness();
  await seedDirection(h, directionText("a 1"));
  const added = await routeEntry({ to: DIRECTION, content: "## New\n\n- _Work:_ `one-unit`\n" }, h.context);
  expect(added).toMatchObject({ state: "routed" });
  expect(await directionNow(h)).toMatch(/## New\n\n- _Work:_ `one-unit`\n/u);
});

describe("the template", () => {
  async function template(h: Harness) {
    const result = await routeEntry({ to: DIRECTION, template: true }, h.context);
    if (result.state !== "template" || result.outcome === undefined) throw new Error(JSON.stringify(result));
    return { entry: { template: result.template, fields: result.fields }, outcome: result.outcome, destination: result.destination };
  }
  const fill = (text: string) => text.replace(/<([^>]*)>/gu, (_all, asks: string) => asks.includes("YYYY") ? "2026-06-30" : asks.includes("design unit") ? "one-unit" : "Filled in");

  it("shows an entry and an outcome with the fields each takes, and each is added once it is filled in", async () => {
    const h = createInboxHarness(), printed = await template(h);
    expect(printed.destination).toEqual({ list: DIRECTION });
    expect(printed.entry.fields).toEqual([{ field: "Id", use: "stamped", grammar: ENTRY_FIELD_GRAMMAR.Id },
      ...(["Work", "Why here"] as const).map(field => ({ field, use: "optional", grammar: ENTRY_FIELD_GRAMMAR[field] }))]);
    expect(printed.outcome.fields.map(({ field }) => field)).toEqual(["Id", "Why here", "By", "Done when"]);
    for (const { template: text, fields } of [printed.outcome, printed.entry]) {
      const id = addedId(await routeEntry({ to: DIRECTION, content: fill(text) }, h.context));
      expect(Object.keys((await directionItem(h.context, id)).fields).sort()).toEqual(fields.map(({ field }) => field).sort());
    }
    expect(orderIn(await directionNow(h))).toBe("Filled in | last Filled in");
  });

  it("is printed alone, and writes nothing", async () => {
    const { h, text } = await direction("a 1");
    await template(h);
    for (const rest of [{ content: ENTRY }, { place: { under: "none" } }, { options: { kind: "Fix" } }, { section: "Inbox" }]) {
      expect(refusalOf(await routeEntry({ to: DIRECTION, template: true, ...rest }, h.context))).toMatchObject({ code: "invalid-input" });
    }
    expect(await directionNow(h)).toBe(text);
  });
});
