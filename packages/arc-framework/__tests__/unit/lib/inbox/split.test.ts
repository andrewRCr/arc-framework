/** an entry's parts take its place together, with its ID on one of them and its dates on all */
import { describe, expect, it } from "vitest";
import { splitEntry, type EntrySplit, type EntrySplitResult } from "../../../../src/lib/inbox/split.js";
import { listErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { setQueue } from "../../../helpers/inbox-queue.js";
import { listed, listedEntry, moveRequest, printedRoute, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";
import { success } from "../../../helpers/store/suite-tools.js";

const one = "11111111", two = "22222222", three = "33333333", PARTS = "### **First**\n\nFirst text.\n\n### **Second**\n\nSecond text.\n";
type Harness = ReturnType<typeof createInboxHarness>;

const splitOf = async (context: InboxContext, list: string, id: string, parts = PARTS): Promise<EntrySplit> => ({ list, id, expectedVersion: (await listedEntry(context, list, id)).version, parts });
const as = (h: Harness, identity: string): InboxContext => { h.fixture.identity(identity); return { ...h.context, identity }; };
function partsOf(result: EntrySplitResult) {
  expect(result).toMatchObject({ state: "split" });
  if (result.state !== "split") throw new Error("Expected a split");
  return result.entries;
}
async function project(content?: string) {
  const h = createInboxHarness(), saved = await h.inbox("project", `${entry(one, "One")}\n\n${entry(two, "Two")}\n\n${entry(three, "Three")}`);
  if (content !== undefined) await saveList(h.context.store, saved.reference, () => content);
  return { h, saved, content: async () => success(await h.context.store.read({ reference: saved.reference })).content };
}

describe("a split", () => {
  it("puts every part in the entry's place in one write, and gives each one's ID, title and version", async () => {
    const { h, content } = await project(), before = await content(), batches: BatchInput[] = [];
    const store = new Proxy(h.context.store, { get: (target, key) => key === "batch" ? (input: BatchInput) => { batches.push(input); return target.batch(input); } : Reflect.get(target, key, target) as unknown });
    const parts = partsOf(await splitEntry(await splitOf(h.context, "project", two), { ...h.context, store })), rows = await listed(h.context, "project");
    expect(batches).toHaveLength(1);
    expect(rows.map(({ title }) => title)).toEqual(["One", "First", "Second", "Three"]);
    expect(parts).toEqual(rows.slice(1, 3).map(({ id, title, version }) => ({ id, title, version })));
    const written = (title: string, id: string, text: string): string => `### **${title}**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n\n${text}`;
    expect(await content()).toBe(before.replace(entry(two, "Two"), `${written("First", two, "First text.")}\n\n${written("Second", parts[1]?.id ?? "", "Second text.")}`));
  });

  it.each([
    { name: "the first part when none carries it", parts: PARTS, keeps: 0 },
    { name: "the part that carries it", parts: PARTS.replace("**Second**\n", `**Second**\n- _Id:_ \`${two}\`\n`), keeps: 1 },
    { name: "that part when another brings an ID already in the list", parts: PARTS.replace("**Second**\n", `**Second**\n- _Id:_ \`${two}\`\n`).replace("**First**\n", `**First**\n- _Id:_ \`${one}\`\n`), keeps: 1 },
    { name: "the first when a part brings an ID of its own", parts: PARTS.replace("**Second**\n", "**Second**\n- _Id:_ `99999999`\n"), keeps: 0 },
  ])("keeps the entry's ID on $name, and draws new ones for the rest", async ({ parts, keeps }) => {
    const { h } = await project(), ids = partsOf(await splitEntry(await splitOf(h.context, "project", two, parts), h.context)).map(({ id }) => id);
    expect(ids[keeps]).toBe(two);
    expect([one, two, three, "99999999"]).not.toContain(ids[1 - keeps]);
    expect(new Set((await listed(h.context, "project")).map(({ id }) => id)).size).toBe(4);
  });

  it("never draws an ID that the list or another part has", async () => {
    const { h } = await project(), draws = [one, three, "44444444", "44444444", "55555555"].map(id => Number.parseInt(id, 16) / 0x100000000);
    const parts = `${PARTS}\n### **Third**\n\nThird text.\n`;
    expect(partsOf(await splitEntry(await splitOf(h.context, "project", two, parts), { ...h.context, random: () => draws.shift() ?? 0 })).map(({ id }) => id)).toEqual([two, "44444444", "55555555"]);
  });

  it.each(["\n", "\r\n"])("keeps the entry's dates, capturer and origin on every part, over what a part says (line end %j)", async newline => {
    const fields = "- _Created:_ `2026-01-01`\n- _Captured by:_ `alice`\n- _Reviewed:_ `2026-01-20`\n", origin = "- _Routed from:_ personal (alice) \u00a7 Work Unit\n";
    const before = `## Inbox\n\n${entry(one, "One")}\n\n### Two\n\n${fields}- _Kind:_ \`Fix\`\n- _Id:_ \`${two}\`\n${origin}\nProse\n\n${entry(three, "Three")}\n`.replaceAll("\n", newline);
    const { h, content } = await project(before);
    const parts = "### First\n\n- _Created:_ `2025-05-05`\n- _Captured by:_ `bob`\n- _Reviewed:_ `2027-01-01`\n- _Area:_ `Storage`\n- _Routed from:_ nowhere\n\nFirst text.\n\n### Second\n\nSecond text.\n";
    const [, second] = partsOf(await splitEntry(await splitOf(h.context, "project", two, parts), h.context));
    const rows = await listed(h.context, "project");
    expect(rows.slice(1, 3).map(row => row.fields)).toEqual([{ Id: two, Created: "2026-01-01", "Captured by": "alice", Reviewed: "2026-01-20", Area: "Storage" }, { Id: second?.id, Created: "2026-01-01", "Captured by": "alice", Reviewed: "2026-01-20" }]);
    for (const { raw } of rows.slice(1, 3)) expect(raw).toContain(origin.replaceAll("\n", newline));
    expect(await content()).not.toContain("nowhere");
    expect((await content()).replaceAll(newline, "")).not.toMatch(/[\r\n]/u);
    expect((await content()).startsWith(before.slice(0, before.indexOf("### Two"))) && (await content()).endsWith(before.slice(before.indexOf(entry(three, "Three").split("\n")[0] ?? "")))).toBe(true);
  });

  it("gives no part a date or capturer that the entry does not have", async () => {
    const { h } = await project(`## Inbox\n\n### Two\n- _Id:_ \`${two}\`\n\nProse\n`);
    await splitEntry(await splitOf(h.context, "project", two, PARTS.replace("**First**\n", "**First**\n- _Created:_ `2025-05-05`\n- _Captured by:_ `bob`\n- _Reviewed:_ `2027-01-01`\n")), h.context);
    expect((await listed(h.context, "project")).map(({ fields }) => Object.keys(fields))).toEqual([["Id"], ["Id"]]);
  });

  it.each(["\r", "\u2028", "\u2029"])("gives no part a field that follows %j inside a line", async at => {
    const { h } = await project(), text = `First text.${at}- _Reviewed:_ \`2027-01-01\``;
    partsOf(await splitEntry(await splitOf(h.context, "project", two, PARTS.replace("First text.", text)), h.context));
    const part = (await listed(h.context, "project")).find(({ title }) => title === "First");
    expect(part).toMatchObject({ raw: expect.stringContaining(text) });
    expect(Object.keys(part?.fields ?? {}).sort()).toEqual(["Created", "Id"]);
  });

  it.each([{ was: "is not held", held: "", keeps: [false, false] }, { was: "is held", held: "- _Hold:_ `true`\n", keeps: [true, false] }])("holds no part that was not held before, when the entry $was", async ({ held, keeps }) => {
    const h = createInboxHarness(); await h.inbox("personal", entry(one, "One").replace("- _Id:_", `${held}- _Id:_`));
    partsOf(await splitEntry(await splitOf(h.context, "personal", one, PARTS.replaceAll("**\n\n", "**\n\n- _Hold:_ `true`\n\n")), h.context));
    expect((await listed(h.context, "personal")).map(row => row.held)).toEqual(keeps);
  });

  it("keeps the comments beside the parts, and leaves a queued entry's ID in the queue", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(one, "One"));
    expect(await setQueue(h.context, [{ inbox: "personal", id: one }])).toMatchObject({ state: "set" });
    const parts = PARTS.replace("\n\n### **Second**", "\n\n<!-- between -->\n\n### **Second**");
    partsOf(await splitEntry(await splitOf(h.context, "personal", one, parts), h.context));
    expect((await h.context.store.read({ reference: h.fixture.reference("personal/inbox") }))).toMatchObject({ result: { content: expect.stringContaining("First text.\n\n<!-- between -->\n\n### **Second**") } });
    expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: one }] });
  });
});

describe("parts that cannot all land", () => {
  it.each([
    { name: "one leaves a comment open", parts: PARTS.replace("First text.", "First <!-- text."), says: "<!-- text." },
    { name: "the last leaves a comment open in backticks", parts: PARTS.replace("Second text.", "Second `<!--` text."), says: "<!--` text." },
    { name: "one has a field that cannot be read", parts: PARTS.replace("**Second**\n", "**Second**\n- _Created:_ `yesterday`\n"), says: "yesterday" },
    { name: "two carry the entry's ID", parts: PARTS.replaceAll("**\n\n", `**\n- _Id:_ \`${two}\`\n\n`), says: "First, Second" },
    { name: "there is only one", parts: "### **First**\n\nFirst text.\n", says: "has one" },
    { name: "there is none", parts: "", says: "has none" },
    { name: "a line stands before the first", parts: `Some context.\n\n${PARTS}`, says: "Some context." },
    { name: "a line names another section", parts: PARTS.replace("### **Second**", "## Errand\n\n### **Second**"), says: "## Errand" },
    { name: "a line ends the section", parts: PARTS.replace("### **Second**", "---\n\n### **Second**"), says: "---" },
  ])("are all refused when $name", async ({ parts, says }) => {
    const { h, content } = await project(), before = await content();
    expect(await splitEntry(await splitOf(h.context, "project", two, parts), h.context)).toMatchObject({ mode: "entry-split", state: "refused", code: "invalid-text", reason: expect.stringContaining(says) });
    expect(await content()).toBe(before);
    const untouched = (await listed(h.context, "project")).filter(row => row.id !== two);
    expect(partsOf(await splitEntry(await splitOf(h.context, "project", two), h.context)).map(row => row.title))
      .toEqual(["First", "Second"]);
    const after = await listed(h.context, "project");
    expect(after.map(row => row.title)).toEqual(["One", "First", "Second", "Three"]);
    expect(after.filter(row => row.id === one || row.id === three).map(({ id, raw, version }) => ({ id, raw, version })))
      .toEqual(untouched.map(({ id, raw, version }) => ({ id, raw, version })));
  });

  it("are refused while the entry's own open comment hides others, and take its place once that comment is closed", async () => {
    const { h, saved, content } = await project(`## Inbox\n\n${entry(one, "One", "Prose <!-- never closed")}\n\n${entry(two, "Two")}\n`), before = await content();
    expect(await splitEntry(await splitOf(h.context, "project", one), h.context)).toMatchObject({ state: "refused", code: "invalid-text", reason: expect.stringContaining(`project:${one} opens a comment and never closes it`) });
    expect(await content()).toBe(before);
    await saveList(h.context.store, saved.reference, text => text.replace("never closed", "now closed -->"));
    partsOf(await splitEntry(await splitOf(h.context, "project", one), h.context));
    expect((await listed(h.context, "project")).map(({ title }) => title)).toEqual(["First", "Second", "Two"]);
  });

  it("are refused in a personal inbox when a heading is not a personal one", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(one, "One"));
    expect(await splitEntry(await splitOf(h.context, "personal", one, "### First\n\nText\n\n### **Second**\n\nText\n"), h.context)).toMatchObject({ state: "refused", code: "invalid-text", reason: expect.stringContaining("missing bold title: ### First") });
  });

  it("are refused while the entry is not one to change, which the reason says", async () => {
    const { h, saved, content } = await project(), unit = (await h.workUnit("target")).reference.owner.name, split = await splitOf(h.context, "project", two);
    const before = await content();
    expect(await splitEntry({ ...split, expectedVersion: `v1:${"0".repeat(16)}` }, h.context)).toMatchObject({ state: "refused", code: "changed-entry", foundVersion: split.expectedVersion });
    expect(await content()).toBe(before);
    expect(await routeEntry(await moveRequest(h.context, "project", two, unit), h.context)).toMatchObject({ state: "routed" });
    expect(await splitEntry(split, h.context)).toMatchObject({ state: "refused", code: "entry-gone", home: { section: "Inbound" } });
    await saveLateEdit(h.context.store, saved, text => text.replace("**Two**", "**Late**"));
    expect(await splitEntry(await splitOf(h.context, "project", two), h.context)).toMatchObject({ state: "refused", code: "entry-moved" });
  });
});

describe("who may split an entry", () => {
  async function lists() {
    const { h } = await project(); await h.inbox("personal", entry("44444444", "Four"));
    return { h, names: { project: "project", personal: "personal",
      active: (await h.workUnit("active", "alice", "active", entry("55555555", "Five"))).reference.owner.name,
      backlog: (await h.workUnit("backlog", "alice", "backlog", entry("66666666", "Six"), "Planning")).reference.owner.name,
      errand: (await h.errand("errand", entry("77777777", "Seven"))).reference.owner.name } };
  }
  it.each([
    { list: "project", id: two, identity: "bob" }, { list: "personal", id: "44444444", identity: "test-user" }, { list: "active", id: "55555555", identity: "alice" },
    { list: "backlog", id: "66666666", identity: "alice" }, { list: "errand", id: "77777777", identity: "test-user" },
  ] as const)("lets $identity split one on the $list list", async ({ list, id, identity }) => {
    const { h, names } = await lists(), context = as(h, identity);
    expect(partsOf(await splitEntry(await splitOf(context, names[list], id), context))).toHaveLength(2);
  });

  it.each([
    { list: "active", id: "55555555", owner: "alice", movable: false }, { list: "backlog", id: "66666666", owner: "alice", movable: true },
    { list: "errand", id: "77777777", owner: "test-user", movable: false },
  ] as const)("leaves one on the $list list to its owner", async ({ list, id, owner, movable }) => {
    const { h, names } = await lists(), context = as(h, "bob"), before = await listed(context, names[list]);
    const refused = await splitEntry(await splitOf(context, names[list], id), context);
    expect(refused).toMatchObject({ state: "refused", code: "owner-required", remedy: { text: expect.stringContaining(`Ask ${owner}`) } });
    expect(await listed(context, names[list])).toEqual(before);
    if (refused.state !== "refused" || !movable) return;
    expect(await routeEntry({ ...printedRoute(refused.remedy.text), to: "project" }, context)).toMatchObject({ state: "routed" });
    expect(partsOf(await splitEntry(await splitOf(context, "project", id), context))).toHaveLength(2);
  });

  it("lets the owner of an ended design unit split one on its list, and nobody else", async () => {
    const { h } = await lists(), ended = (await h.workUnit("ended", "alice", "completed", entry("88888888", "Eight"))).reference.owner.name;
    const split = await splitOf(h.context, ended, "88888888");
    expect(await splitEntry(split, as(h, "bob"))).toMatchObject({ state: "refused", code: "owner-required" });
    expect(partsOf(await splitEntry(split, as(h, "alice")))).toHaveLength(2);
  });

  it("finds no other person's entry in the caller's own inbox", async () => {
    const { h } = await lists(), split = await splitOf(h.context, "personal", "44444444");
    expect(await splitEntry(split, as(h, "bob"))).toMatchObject({ state: "refused", code: "entry-gone" });
  });
});
