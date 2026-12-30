/** labels, an opening and a person's decision land with the move that carries them, and only where they read back whole */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { routeEntry, type RouteEntryInput } from "../../../../src/lib/inbox/route.js";

import type { InboxContext, InboxRow } from "../../../../src/lib/inbox/types.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed, listedEntry, moveRequest, remedyOf, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";

const one = "11111111", two = "22222222", three = "33333333", OPEN = "<!-- a note";
// 7:46 pm on 2026-12-03 in US Central, already 2026-12-04 in UTC
const evening = new Date("2026-12-04T01:46:00Z"), previousTimeZone = process.env.TZ;
beforeAll(() => { process.env.TZ = "America/Chicago"; });
afterAll(() => { if (previousTimeZone === undefined) delete process.env.TZ; else process.env.TZ = previousTimeZone; });

async function inboxes() {
  const h = createInboxHarness(); h.context.now = () => evening;
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal, project, unit: (await h.workUnit("target")).reference.owner.name, lists: async () => [await listed(h.context, "personal"), await listed(h.context, "project")] };
}
const visibleText = ({ raw }: InboxRow): string => raw.slice(raw.lastIndexOf(":_ ")).split("\n").slice(1).join("\n").trim();

async function landed(context: InboxContext, to: string, options: RouteEntryInput["options"]): Promise<InboxRow> {
  expect(await routeEntry(await moveRequest(context, "personal", one, to, { options }), context)).toMatchObject({ state: "routed", entryId: one });
  return listedEntry(context, to, one);
}

describe("an option given with a move", () => {
  it.each([
    { options: { kind: "Fix" }, field: "Kind", value: "Fix" },
    { options: { area: "Storage and sync" }, field: "Area", value: "Storage and sync" },
    { options: { waitsOn: "`other-unit`, and then the release" }, field: "Waits on", value: "`other-unit`, and then the release" },
  ])("writes $field as the entry lands, and no date", async ({ options, field, value }) => {
    const { h } = await inboxes(), row = await landed(h.context, "project", options);
    expect(row.fields[field]).toBe(value);
    expect(row.fields).not.toHaveProperty("Reviewed");
  });

  it("writes what the entry shapes, where the list keeps it", async () => {
    const { h, unit } = await inboxes(), row = await landed(h.context, unit, { shapes: "the `retry` rule" });
    expect(row.fields).toMatchObject({ Shapes: "the `retry` rule" });
    expect(row.fields).not.toHaveProperty("Reviewed");
  });

  it("puts an opening before the entry's text, after its fields and the list it left", async () => {
    const { h, unit } = await inboxes(), row = await landed(h.context, unit, { opening: "Settle this first." });
    expect(row.raw).toMatch(/- _Id:_ `11111111`\n- _Routed from:_ personal[^\n]*\n\nSettle this first\.\n\n/u);
    expect(row.raw).toContain("Prose");
    expect(row.fields).not.toHaveProperty("Reviewed");
  });

  it.each(["\u2028", "\u2029"])("sets no field from an opening that has one after %j", async at => {
    const { h } = await inboxes(), opening = `Settle this.${at}- _Reviewed:_ \`2026-01-29\``, row = await landed(h.context, "project", { opening });
    expect(row.raw).toContain(opening);
    expect(row.fields).not.toHaveProperty("Reviewed");
  });

  it("records a decision as the local day, and over an earlier one", async () => {
    const { h, personal } = await inboxes();
    await saveList(h.context.store, personal.reference, content => content.replace("- _Id:_ `11111111`", "- _Reviewed:_ `2026-01-20`\n- _Id:_ `11111111`"));
    expect((await landed(h.context, "project", { decided: true })).fields.Reviewed).toBe("2026-12-03");
  });

  it("replaces a label the entry had, and lands on an insertion too", async () => {
    const { h } = await inboxes();
    const content = "### `[ ]` **New**\n\n- _Kind:_ `Improve`\n\nNew prose.\n";
    const added = await routeEntry({ to: "project", content, options: { kind: "Fix", opening: "Start here.", decided: true } }, h.context);
    if (added.state !== "routed") throw new Error("Expected the entry to be added");
    const row = await listedEntry(h.context, "project", added.entryId);
    expect(row.fields).toMatchObject({ Kind: "Fix", Reviewed: "2026-12-03" });
    expect(visibleText(row)).toBe("Start here.\n\nNew prose.");
  });

  it("lands with a late edit over the fields of the copy it replaces", async () => {
    const { h, personal, unit } = await inboxes();
    await landed(h.context, unit, { shapes: "the old rule" });
    await saveLateEdit(h.context.store, personal, content => content.replace("Prose", "Late edit"));
    const homeVersion = (await listedEntry(h.context, unit, one)).version;
    expect(await routeEntry(await moveRequest(h.context, "personal", one, unit, { homeVersion, options: { shapes: "the new rule", decided: true } }), h.context)).toMatchObject({ carried: "replaced" });
    expect(await listedEntry(h.context, unit, one)).toMatchObject({ raw: expect.stringContaining("Late edit"), fields: { Shapes: "the new rule", Reviewed: "2026-12-03" } });
  });
});

describe("an option the move cannot write", () => {
  it.each([
    { to: "project", options: { shapes: "the rule", kind: "Fix" }, reason: "project does not keep Shapes.", remedy: "Leave out --shapes. project keeps Kind (--kind), Area (--area), Waits on (--waits-on)." },
    { to: "unit", options: { kind: "Fix", waitsOn: "a release", shapes: "the rule" }, reason: "does not keep Kind or Waits on.", remedy: "Leave out --kind and --waits-on." },
  ])("is refused for $to, which names the labels it keeps, and the move lands without it", async ({ to, options, reason, remedy }) => {
    const { h, unit, lists } = await inboxes(), before = await lists(), destination = to === "unit" ? unit : to;
    const request = await moveRequest(h.context, "personal", one, destination, { options });
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining(reason), remedy: { text: expect.stringContaining(remedy) } });
    expect(await lists()).toEqual(before);
    const kept = to === "unit" ? { shapes: "the rule" } : { kind: "Fix" };
    expect(await routeEntry({ ...request, options: kept }, h.context)).toMatchObject({ state: "routed" });
  });

  it.each([
    { name: "a wait", options: { waitsOn: `the release ${OPEN}` }, closed: { waitsOn: `the release ${OPEN} -->` } },
    { name: "a wait in backticks", options: { waitsOn: "`<!--`" }, closed: { waitsOn: "`<!-- -->` text" } },
    { name: "an opening", options: { opening: `Settle this. ${OPEN}` }, closed: { opening: `Settle this. ${OPEN} -->` } },
    { name: "an opening in backticks", options: { opening: "Remove `<!--` first." }, closed: { opening: "Remove `<!-- x -->` first." } },
    { name: "a label", options: { area: OPEN }, closed: { area: `Storage ${OPEN} -->` } },
  ])("is refused as invalid-text when $name leaves a comment open, and lands once it is closed", async ({ options, closed }) => {
    const { h, lists } = await inboxes(), before = await lists();
    const request = await moveRequest(h.context, "personal", one, "project", { options }), refused = await routeEntry(request, h.context);
    expect(refused).toMatchObject({ state: "refused", code: "invalid-text", remedy: { text: expect.stringContaining("Close the comment with `-->`") } });
    expect(await lists()).toEqual(before);
    expect(await routeEntry({ ...request, options: closed }, h.context)).toMatchObject({ state: "routed" });
    expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([three, one]);
    // the next entry is still read after it
    expect(await routeEntry(await moveRequest(h.context, "personal", two, "project"), h.context)).toMatchObject({ state: "routed" });
    expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([three, one, two]);
  });

  it.each([{ kind: "" }, { kind: "`Fix`" }, { area: "one\ntwo" }, { waitsOn: " " }, { opening: "" }, { opening: "One.\nTwo." }, { opening: "## Inbox" }, { opening: "### **Other**" },
    { opening: "- a point" }, { opening: "1. a point" }, { opening: "> quoted" }, { opening: "---" }, { opening: "```" }, { opening: "_Kind:_ `Fix`" }])("is refused as invalid-input for %j", async options => {
    const { h, lists } = await inboxes(), before = await lists();
    const request = await moveRequest(h.context, "personal", one, "project", { options });
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "refused", code: "invalid-input" });
    expect(await lists()).toEqual(before);
  });

  it("is refused with a template request", async () => {
    const { h } = await inboxes();
    expect(await routeEntry({ to: "project", template: true, options: { kind: "Fix" } }, h.context)).toMatchObject({ state: "refused", code: "invalid-input" });
    expect(await routeEntry({ to: "project", template: true, options: {} }, h.context)).toMatchObject({ state: "template" });
  });
});

describe("a list that would not read back as asked", () => {
  it.each(["a move", "an insertion"] as const)("refuses %s behind an entry that leaves a comment open, names that entry, and goes through once it is closed", async form => {
    const { h, project, lists } = await inboxes();
    await saveList(h.context.store, project.reference, content => `${content.trimEnd()}\n\nSee ${OPEN}\n`);
    const before = await lists(), request: RouteEntryInput = form === "a move" ? await moveRequest(h.context, "personal", one, "project") : { to: "project", content: "### `[ ]` **New**\n\nProse\n" };
    const refused = await routeEntry(request, h.context);
    expect(refused).toMatchObject({ state: "refused", code: "invalid-text", reason: expect.stringContaining(`Entry project:${three} (Three) opens a comment`) });
    expect(remedyOf(refused)).toContain("Close that comment in the projected list and run arc save, then retry.");
    expect(await lists()).toEqual(before);
    await saveList(h.context.store, project.reference, content => content.replace(OPEN, `${OPEN} -->`));
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "routed" });
    expect(await listed(h.context, "project")).toHaveLength(2);
  });

  it("names text beside the entries when that leaves the comment open", async () => {
    const { h, project } = await inboxes();
    await saveList(h.context.store, project.reference, () => `## Inbox\n\n${OPEN}\n`);
    expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context)).toMatchObject({ code: "invalid-text", reason: expect.stringContaining("Text beside the entries of project opens a comment") });
  });

  it("is written when the open comment comes after the place the entry goes to", async () => {
    const { h, personal } = await inboxes();
    await saveList(h.context.store, personal.reference, content => `## Errand\n\n${content.trimEnd()}\n\nSee ${OPEN}\n`);
    expect(await routeEntry(await moveRequest(h.context, "project", three, "personal", { section: "Errand" }), h.context)).toMatchObject({ state: "routed" });
    expect((await listed(h.context, "personal")).map(({ id }) => id).sort()).toEqual([one, two, three]);
  });

  it("refuses to move an entry whose own text leaves a comment open", async () => {
    const { h, personal, lists } = await inboxes();
    await saveList(h.context.store, personal.reference, content => `${content.trimEnd()}\n\nSee ${OPEN}\n`);
    const before = await lists();
    expect(await routeEntry(await moveRequest(h.context, "personal", two, "project"), h.context)).toMatchObject({ state: "refused", code: "invalid-text", reason: expect.stringContaining(`The text of entry ${two}`) });
    expect(await lists()).toEqual(before);
    await saveList(h.context.store, personal.reference, content => content.replace(OPEN, `${OPEN} -->`));
    expect(await routeEntry(await moveRequest(h.context, "personal", two, "project"), h.context)).toMatchObject({ state: "routed" });
  });

  it("refuses inserted text that has lines outside its entry, which would be lost", async () => {
    const { h } = await inboxes(), content = "Some context.\n\n### `[ ]` **New**\n\nProse\n";
    expect(await routeEntry({ to: "project", content }, h.context)).toMatchObject({ state: "refused", code: "invalid-text", remedy: { text: expect.stringContaining("under the entry's heading") } });
    expect(await routeEntry({ to: "project", content: "<!-- from a template -->\n### `[ ]` **New**\n\nSome context.\n\nProse\n" }, h.context)).toMatchObject({ state: "routed" });
  });
});

describe("a move that is asked for again", () => {
  const asked = { kind: "Fix", waitsOn: "`other-unit` <!-- soon -->", opening: "Settle this first.", decided: true };
  it("is done when the entry has everything asked for, on a later day too", async () => {
    const { h } = await inboxes(), request = await moveRequest(h.context, "personal", one, "project", { options: asked });
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "routed" });
    const after = await listed(h.context, "project");
    h.context.now = () => new Date("2026-12-09T18:00:00Z");
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "already-home", entryId: one });
    expect(await listed(h.context, "project")).toEqual(after);
  });

  it.each([{ kind: "Improve" }, { waitsOn: "nothing" }, { opening: "Settle that first." }])("leaves the entry with its home when it asks for %j instead, which then goes on it there", async other => {
    const { h } = await inboxes(), request = await moveRequest(h.context, "personal", one, "project", { options: asked });
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "routed" });
    const after = await listed(h.context, "project"), refused = await routeEntry({ ...request, options: { ...asked, ...other } }, h.context);
    expect(refused).toMatchObject({ state: "refused", code: "entry-gone", home: { list: "project", section: "Inbox" }, reason: expect.stringContaining("moved to the project inbox") });
    expect(await listed(h.context, "project")).toEqual(after);
    expect(remedyOf(refused)).toContain("`arc inbox project`, then name it there at the version listed");
    expect(await routeEntry(await moveRequest(h.context, "project", one, "project", { options: other }), h.context)).toMatchObject({ state: "routed" });
    expect((await listed(h.context, "project")).find(({ id }) => id === one)).not.toEqual(after.find(({ id }) => id === one));
  });

  it.each(["never", "2026-99-99"])("leaves the entry with its home when it asks for a decision and the entry says it was reviewed on %s", async reviewed => {
    const { h, personal } = await inboxes();
    await saveList(h.context.store, personal.reference, content => content.replace(`- _Id:_ \`${one}\``, `- _Reviewed:_ \`${reviewed}\`\n- _Id:_ \`${one}\``));
    const request = await moveRequest(h.context, "personal", one, "project");
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "routed" });
    expect(await routeEntry({ ...request, options: { decided: true } }, h.context)).toMatchObject({ state: "refused", code: "entry-gone", home: { list: "project" } });
    expect(await routeEntry(await moveRequest(h.context, "project", one, "project", { options: { decided: true } }), h.context)).toMatchObject({ state: "routed" });
    expect(await routeEntry({ ...request, options: { decided: true } }, h.context), "once the answer is recorded").toMatchObject({ state: "already-home" });
  });

  it("leaves the entry with its home when it asks for a decision the first run did not record, or for another section", async () => {
    const { h } = await inboxes(), plain = await moveRequest(h.context, "personal", one, "project");
    expect(await routeEntry(plain, h.context)).toMatchObject({ state: "routed" });
    expect(await routeEntry({ ...plain, options: { decided: true } }, h.context)).toMatchObject({ state: "refused", code: "entry-gone" });
    const sectioned = await moveRequest(h.context, "project", three, "personal", { section: "Errand" });
    expect(await routeEntry(sectioned, h.context)).toMatchObject({ state: "routed" });
    expect(await routeEntry({ ...sectioned, section: "Work Unit" }, h.context)).toMatchObject({ state: "refused", code: "entry-gone", home: { section: "Errand" } });
    expect(await routeEntry(sectioned, h.context)).toMatchObject({ state: "already-home" });
  });
});
