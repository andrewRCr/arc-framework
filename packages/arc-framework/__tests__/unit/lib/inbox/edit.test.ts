/** labels, an opening and a decision land on an entry where it is, for whoever may edit its list's file */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLEARABLE_FIELDS, editEntries, readEntryEdits } from "../../../../src/lib/inbox/edit.js";
import { readListEditRights } from "../../../../src/lib/inbox/edit-rights.js";
import { resolveEntryList } from "../../../../src/lib/inbox/lists.js";
import { listErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { routeEntries, routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { editListed, editOf, leftIn, type AskedEdit } from "../../../helpers/entry-in-place.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { setQueue } from "../../../helpers/inbox-queue.js";
import { listed, listedEntry, moveOf, moveRequest, printedRoute, saveLateEdit, saveList, settledEntries } from "../../../helpers/inbox-route.js";

const one = "11111111", two = "22222222", three = "33333333";
// 7:46 pm on 2026-12-03 in US Central, already 2026-12-04 in UTC
const evening = new Date("2026-12-04T01:46:00Z"), previousTimeZone = process.env.TZ;
beforeAll(() => { process.env.TZ = "America/Chicago"; });
afterAll(() => { if (previousTimeZone === undefined) delete process.env.TZ; else process.env.TZ = previousTimeZone; });

async function inboxes() {
  const h = createInboxHarness(); h.context.now = () => evening;
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal, project };
}
type Harness = ReturnType<typeof createInboxHarness>;
const as = (h: Harness, identity: string): InboxContext => { h.fixture.identity(identity); return { ...h.context, identity }; };
const content = async (h: Harness, reference: Parameters<Harness["context"]["store"]["read"]>[0]["reference"]) => success(await h.context.store.read({ reference })).content;

describe("a change of labels", () => {
  it("writes each label on the entry where it is, and gives its new version", async () => {
    const { h } = await inboxes();
    const result = await editListed(h.context, "project", three, { kind: "Fix", area: "Storage", waitsOn: "`2027-01-15`, then a release" });
    const after = await listedEntry(h.context, "project", three);
    expect(after.fields).toMatchObject({ Kind: "Fix", Area: "Storage", "Waits on": "`2027-01-15`, then a release" });
    expect(result).toEqual({ schemaVersion: 1, mode: "entry-edit", state: "settled", entries: [{ id: three, list: "project", outcome: "edited", version: after.version }] });
  });

  it("leaves the day a person last answered alone, and a decision dates it on the local calendar", async () => {
    const { h, personal } = await inboxes();
    await saveList(h.context.store, personal.reference, text => text.replace("- _Id:_ `11111111`", "- _Reviewed:_ `2026-01-20`\n- _Id:_ `11111111`"));
    await editListed(h.context, "personal", one, { kind: "Fix", shapes: "the rule", opening: "Settle this first." });
    await editListed(h.context, "personal", two, { kind: "Fix" });
    expect((await listedEntry(h.context, "personal", one)).fields).toMatchObject({ Kind: "Fix", Reviewed: "2026-01-20", Created: "2026-01-01" });
    expect((await listedEntry(h.context, "personal", two)).fields).not.toHaveProperty("Reviewed");
    await editListed(h.context, "personal", one, { decided: true });
    expect((await listedEntry(h.context, "personal", one)).fields).toMatchObject({ Kind: "Fix", Reviewed: "2026-12-03", Created: "2026-01-01" });
  });

  it.each(["\n", "\r\n"])("keeps every other line's bytes, and writes no receipt (line end %j)", async newline => {
    const { h, project } = await inboxes(), odd = `### \`[ ]\` **Three** <!-- kept -->
_Created:_ \`2026-01-01\`
- _Captured by:_
  \`alice\`
- _Kind:_ \`Improve\`
- _Id:_ \`${three}\`
- _Routed from:_ personal (alice) \u00a7 Work
  Unit
- _Area:_ \`Old\`

Prose with  two spaces.

- a _Kind:_ in a sentence`.replaceAll("\n", newline), next = entry("44444444", "Four").replaceAll("\n", newline);
    await saveList(h.context.store, project.reference, () => ["## Inbox", "", odd, "", next, ""].join(newline));
    expect(await editListed(h.context, "project", three, { kind: "Fix", waitsOn: "a release", opening: "Settle this first." })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await content(h, project.reference)).toBe(["## Inbox", "", odd.replace("Improve", "Fix").replace(`- _Id:_`, `- _Waits on:_ a release${newline}- _Id:_`)
      .replace(`Old\`${newline}${newline}`, `Old\`${newline}${newline}Settle this first.${newline}${newline}`), "", next, ""].join(newline));
    expect(success(await h.context.store.list({ family: "project-inbox", kind: "project-inbox/routing-receipt" })).status).toBe("absent");
  });

  it("gives the version the entry is listed at when a comment ends it, which its list keeps outside it", async () => {
    const { h, project } = await inboxes();
    await saveList(h.context.store, project.reference, text => text.replace("\n\nProse", ""));
    const result = await editListed(h.context, "project", three, { opening: "Settle this. <!-- soon -->" }), { version } = await listedEntry(h.context, "project", three);
    expect(result).toMatchObject({ entries: [{ outcome: "edited", version }] });
  });

  it("reports an edit that changes nothing, and writes nothing", async () => {
    const { h, project } = await inboxes();
    await editListed(h.context, "project", three, { kind: "Fix", decided: true });
    const before = success(await h.context.store.read({ reference: project.reference })), { version } = await listedEntry(h.context, "project", three);
    expect(await editListed(h.context, "project", three, { kind: "Fix", decided: true, clear: ["Area"] })).toMatchObject({ entries: [{ outcome: "unchanged", version }] });
    expect(success(await h.context.store.read({ reference: project.reference })).version).toBe(before.version);
  });

  it("changes an entry that waits in its person's own queue, which still holds it", async () => {
    const { h } = await inboxes();
    expect(await setQueue(h.context, [{ inbox: "personal", id: one }])).toMatchObject({ state: "set" });
    expect(await editListed(h.context, "personal", one, { kind: "Fix" })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: one }] });
  });
});

describe("a field an edit clears", () => {
  it.each(CLEARABLE_FIELDS)("drops %s and nothing else", async field => {
    const { h, personal } = await inboxes(), value = { Hold: "`true`", Remind: "`true`", WU_Target: "`some-unit`", "Waits on": "a release" }[field as string] ?? "`Fix`";
    const before = await content(h, personal.reference);
    await saveList(h.context.store, personal.reference, text => text.replace("- _Id:_ `11111111`", `- _${field}:_ ${value}\n- _Id:_ \`11111111\``));
    expect((await listedEntry(h.context, "personal", one)).fields).toHaveProperty([field]);
    expect(await editListed(h.context, "personal", one, { clear: [field] })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await content(h, personal.reference)).toBe(before);
  });

  it("drops Hold in each spelling its reader accepts", async () => {
    const { h, personal } = await inboxes(), before = await content(h, personal.reference);
    for (const spelling of ["_Hold:_ `true`", "- _Hold:_\n  `true`"]) {
      await saveList(h.context.store, personal.reference, text => text.replace("- _Id:_ `11111111`", `${spelling}\n- _Id:_ \`11111111\``));
      expect(await listedEntry(h.context, "personal", one)).toMatchObject({ held: true });
      await editListed(h.context, "personal", one, { clear: ["Hold"] });
      expect(await content(h, personal.reference)).toBe(before);
    }
  });

  it.each(["Id", "Created", "Captured by", "Reviewed", "Cites", "hold"])("is never %s, and the refusal names those it may be", async field => {
    const { h } = await inboxes(), before = await listed(h.context, "personal");
    expect(leftIn(await editListed(h.context, "personal", one, { clear: [field] }))).toMatchObject({ code: "invalid-input", reason: expect.stringContaining(field),
      remedy: { text: "Clear only a field a person sets (Kind, Area, Waits on, Shapes, Remind, WU_Target), or the retired Hold of an older entry." } });
    expect(await listed(h.context, "personal")).toEqual(before);
  });
});

describe("a change an entry cannot take", () => {
  it.each<{ name: string; list: "personal" | "project"; asked: AskedEdit; code: string }>([
    { name: "asks for nothing", list: "personal", asked: {}, code: "invalid-input" },
    { name: "sets and clears one field", list: "personal", asked: { kind: "Fix", clear: ["Kind"] }, code: "invalid-input" },
    { name: "gives a label its list does not keep", list: "project", asked: { shapes: "the rule" }, code: "invalid-input" },
    { name: "leaves a comment open in a wait", list: "project", asked: { waitsOn: "`<!--`" }, code: "invalid-text" },
    { name: "leaves a comment open in an opening", list: "personal", asked: { opening: "Settle <!-- this." }, code: "invalid-text" },
    { name: "opens with a heading", list: "personal", asked: { opening: "### **Other**" }, code: "invalid-input" },
  ])("is left as it was when the edit $name", async ({ list, asked, code }) => {
    const { h } = await inboxes(), before = await listed(h.context, list);
    expect(leftIn(await editListed(h.context, list, list === "personal" ? one : three, asked))).toMatchObject({ code });
    expect(await listed(h.context, list)).toEqual(before);
  });

  it("is left when it came back from a place it had moved to, which the remedy names", async () => {
    const { h, project } = await inboxes(), unit = (await h.workUnit("target")).reference.owner.name;
    expect(await routeEntry(await moveRequest(h.context, "project", three, unit), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, project, text => text.replace("Prose", "Late edit"));
    const left = leftIn(await editListed(h.context, "project", three, { kind: "Fix" }));
    expect(left).toMatchObject({ code: "entry-moved", reason: expect.stringContaining(unit) });
    expect(await routeEntry(printedRoute(left.remedy.text), h.context)).toMatchObject({ state: "routed", carried: "replaced" });
  });
});

describe("who may change an entry where it is", () => {
  async function lists() {
    const { h } = await inboxes();
    const names = {
      project: "project", personal: "personal",
      active: (await h.workUnit("active", "alice", "active", entry("44444444", "Four"))).reference.owner.name,
      backlog: (await h.workUnit("backlog", "alice", "backlog", entry("55555555", "Five"), "Planning")).reference.owner.name,
      errand: (await h.errand("errand", entry("66666666", "Six"))).reference.owner.name,
    };
    return { h, names };
  }

  it.each([
    { list: "project", id: three, identity: "bob" }, { list: "personal", id: one, identity: "test-user" },
    { list: "active", id: "44444444", identity: "alice" }, { list: "backlog", id: "55555555", identity: "alice" },
    { list: "errand", id: "66666666", identity: "test-user" },
  ] as const)("lets $identity edit an entry on the $list list", async ({ list, id, identity }) => {
    const { h, names } = await lists(), context = as(h, identity);
    expect(await editListed(context, names[list], id, { decided: true })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect((await listedEntry(context, names[list], id)).fields.Reviewed).toBe("2026-12-03");
  });

  it.each([
    { list: "active", id: "44444444", identity: "bob", owner: "alice", movable: false },
    { list: "backlog", id: "55555555", identity: "bob", owner: "alice", movable: true },
    { list: "errand", id: "66666666", identity: "bob", owner: "test-user", movable: false },
  ] as const)("leaves an entry on the $list list to its owner, and says whether $identity may move it out first", async ({ list, id, identity, owner, movable }) => {
    const { h, names } = await lists(), context = as(h, identity), before = await listed(context, names[list]);
    const left = leftIn(await editListed(context, names[list], id, { decided: true }));
    expect(left).toMatchObject({ code: "owner-required", reason: expect.stringContaining(owner), remedy: { text: expect.stringContaining(`Ask ${owner}`) } });
    expect(await listed(context, names[list])).toEqual(before);
    if (movable) {
      expect(await routeEntry({ ...printedRoute(left.remedy.text), to: "project" }, context)).toMatchObject({ state: "routed" });
      expect(await editListed(context, "project", id, { decided: true }), "moved out, it changes").toMatchObject({ entries: [{ outcome: "edited" }] });
    } else {
      expect(left.remedy.text).not.toContain("arc route");
      expect(await editListed(as(h, owner), names[list], id, { decided: true }), "its owner changes it").toMatchObject({ entries: [{ outcome: "edited" }] });
    }
  });

  it.each([
    { list: "active", id: "44444444", owner: "alice" }, { list: "backlog", id: "55555555", owner: "alice" }, { list: "errand", id: "66666666", owner: "test-user" },
  ] as const)("leaves an entry that a move would keep on the $list list just as an edit does, and lets its owner change it so", async ({ list, id, owner }) => {
    const { h, names } = await lists(), context = as(h, "bob"), before = await listed(context, names[list]);
    const resolved = await resolveEntryList(names[list], context), unit = resolved.status === "ok" ? resolved.result.primary?.reference.owner : undefined;
    if (unit?.type !== "work-item" || unit.uid === undefined) throw new Error("Expected a UID");
    const left = leftIn(await editListed(context, names[list], id, { decided: true }));
    for (const to of [names[list], unit.uid]) {
      const move = await moveOf(context, names[list], id, to, { options: { decided: true, opening: "Settle this first." } });
      expect(settledEntries(await routeEntries([move], context))).toEqual([left]);
    }
    expect(await listed(context, names[list])).toEqual(before);
    const own = as(h, owner);
    expect(await routeEntries([await moveOf(own, names[list], id, unit.uid, { options: { decided: true } })], own)).toMatchObject({ entries: [{ outcome: "routed" }] });
    expect((await listedEntry(own, names[list], id)).fields.Reviewed).toBe("2026-12-03");
  });

  it("lets anyone move an entry within the project inbox", async () => {
    const { h } = await lists(), context = as(h, "bob");
    expect(await routeEntries([await moveOf(context, "project", three, "project", { options: { kind: "Fix" } })], context)).toMatchObject({ entries: [{ outcome: "routed" }] });
    expect((await listedEntry(context, "project", three)).fields.Kind).toBe("Fix");
  });

  it("keeps each person to their own personal inbox", async () => {
    const { h, personal } = await inboxes(), edit = await editOf(h.context, "personal", one, { kind: "Fix" }), before = await content(h, personal.reference);
    const list = await resolveEntryList("personal", h.context);
    if (list.status === "refused") throw new Error(list.refusal.condition);
    expect(await readListEditRights(list.result, SlugSchema.parse("bob"), h.context)).toEqual({ status: "ok", result: { kind: "protected", owner: "test-user" } });
    // the selector names the caller's own inbox, so another person's entry is not found by it
    expect(leftIn(await editEntries([edit], as(h, "bob")))).toMatchObject({ code: "entry-gone" });
    h.fixture.identity("test-user");
    expect(await content(h, personal.reference)).toBe(before);
  });

  it("refuses without an identity, before anything is read", async () => {
    const { h } = await inboxes(), edit = await editOf(h.context, "project", three, { kind: "Fix" });
    expect(await editEntries([edit], { ...h.context, identity: "" })).toMatchObject({ state: "refused", code: "identity-missing" });
  });
});

describe("a set of edits", () => {
  it("leaves only the entries that fail, names each, and lands the rest in one write", async () => {
    const { h } = await inboxes(), fails = { ...await editOf(h.context, "personal", two, { kind: "Fix" }), expectedVersion: `v1:${"0".repeat(16)}` };
    const found = (await listedEntry(h.context, "personal", two)).version, batches: number[] = [];
    const store = new Proxy(h.context.store, { get: (target, key) => key === "batch" ? (input: BatchInput) => { batches.push(input.writes.length); return target.batch(input); } : Reflect.get(target, key, target) as unknown });
    const result = await editEntries([await editOf(h.context, "personal", one, { kind: "Fix" }), fails, await editOf(h.context, "project", three, { area: "Storage" }),
      { id: one, in: "no-such-unit", expectedVersion: found, kind: "Fix" }, { id: three, in: "personal", expectedVersion: found, kind: "`Fix`" }], { ...h.context, store });
    expect(result).toMatchObject({ state: "settled", entries: [
      { id: one, list: "personal", outcome: "edited", version: (await listedEntry(h.context, "personal", one)).version },
      { id: two, list: "personal", outcome: "left", code: "changed-entry", foundVersion: found, remedy: { text: expect.stringContaining("arc inbox personal") } },
      { id: three, list: "project", outcome: "edited", version: (await listedEntry(h.context, "project", three)).version },
      { id: one, list: "no-such-unit", outcome: "left", code: "not-found" },
      { id: three, list: "personal", outcome: "left", code: "invalid-input" }] });
    expect(batches, "both lists in one batch").toEqual([2]);
    expect((await listed(h.context, "personal")).map(({ fields }) => fields.Kind)).toEqual(["Fix", undefined]);
  });

  it("changes several entries of one list together, however its list is named", async () => {
    const { h } = await inboxes(), unit = (await h.workUnit("target", "test-user", "active", `${entry(one, "One")}\n\n${entry(two, "Two")}`)).reference.owner;
    if (unit.type !== "work-item" || unit.uid === undefined) throw new Error("Expected a unit with a UID");
    const result = await editEntries([await editOf(h.context, unit.name, one, { shapes: "the rule" }), await editOf(h.context, unit.uid, two, { decided: true })], h.context);
    expect(result).toMatchObject({ entries: [{ outcome: "edited", list: unit.name }, { outcome: "edited", list: unit.uid }] });
    expect((await listed(h.context, unit.name)).map(({ fields }) => [fields.Shapes, fields.Reviewed])).toEqual([["the rule", undefined], [undefined, "2026-12-03"]]);
  });

  it("refuses a request that names one entry twice, by one name of its list or two, and writes nothing", async () => {
    const { h } = await inboxes(), unit = (await h.workUnit("target", "test-user", "active", entry("44444444", "Four"))).reference.owner;
    if (unit.type !== "work-item" || unit.uid === undefined) throw new Error("Expected a unit with a UID");
    const first = await editOf(h.context, unit.name, "44444444", { shapes: "the rule" }), other = await editOf(h.context, "personal", one, { kind: "Fix" });
    const before = [await listed(h.context, unit.name), await listed(h.context, "personal")];
    for (const again of [unit.name, unit.uid]) {
      const second = { ...first, in: again, shapes: undefined, decided: true };
      expect(await editEntries([other, first, second], h.context)).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining("twice") });
      expect([await listed(h.context, unit.name), await listed(h.context, "personal")]).toEqual(before);
    }
    expect(await editEntries([other, { ...first, in: "personal" }], h.context), "one ID in two lists is two entries").toMatchObject({ entries: [{ outcome: "edited" }, { code: "entry-gone" }] });
  });

  it("reads the receipts once, however many entries it names", async () => {
    const { h } = await inboxes(), counted = createCountingStore(h.context.store), gone = `v1:${"0".repeat(16)}`;
    const edits = [await editOf(h.context, "personal", one, { kind: "Fix" }), await editOf(h.context, "personal", two, { kind: "Fix" }), await editOf(h.context, "project", three, { kind: "Fix" }),
      { id: "77777777", in: "personal", expectedVersion: gone, kind: "Fix" }, { id: "88888888", in: "project", expectedVersion: gone, kind: "Fix" }];
    expect(await editEntries(edits, { ...h.context, store: counted.store })).toMatchObject({ entries: [{ outcome: "edited" }, { outcome: "edited" }, { outcome: "edited" }, { code: "entry-gone" }, { code: "entry-gone" }] });
    expect(counted.observations().filter(({ operation, input }) => operation === "list" && (input as { kind?: string }).kind === "personal/routing-receipt")).toHaveLength(1);
  });

  it.each([["text that is not JSON", "{", "not JSON"], ["no entry", '{"schemaVersion":1,"entries":[]}', "entries"], ["an unknown field", `{"schemaVersion":1,"entries":[{"id":"${one}","in":"personal","expectedVersion":"v1:${"0".repeat(16)}","kinds":"Fix"}]}`, "kinds"],
    ["an entry without its version", `{"schemaVersion":1,"entries":[{"id":"${one}","in":"personal","kind":"Fix"}]}`, "entries.0.expectedVersion"]])("is refused with %s, and the refusal says where", (_name, request, where) => {
    expect(readEntryEdits(request)).toMatchObject({ status: "refused", refusal: { code: "invalid-input", condition: expect.stringContaining(where), remedy: { text: expect.stringContaining("expectedVersion") } } });
  });
});
