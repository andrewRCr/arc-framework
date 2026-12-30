/** a new text takes the place of an entry's own, and nothing else in its list changes */
import { describe, expect, it } from "vitest";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { editListed, editOf, leftIn } from "../../../helpers/entry-in-place.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed, listedEntry, saveList } from "../../../helpers/inbox-route.js";
import { success } from "../../../helpers/store/suite-tools.js";

const one = "11111111", two = "22222222", three = "33333333";

async function project(content?: string) {
  const h = createInboxHarness(), { reference } = await h.inbox("project", `${entry(one, "One")}\n\n${entry(two, "Two")}\n\n${entry(three, "Three")}`);
  if (content !== undefined) await saveList(h.context.store, reference, () => content);
  return { h, content: async () => success(await h.context.store.read({ reference })).content };
}

describe("a new text", () => {
  it.each(["\n", "\r\n"])("replaces everything below the fields, whose lines keep their bytes with the heading (line end %j)", async newline => {
    const head = `### \`[ ]\` **Two** <!-- kept -->
_Created:_ \`2026-01-01\`
- _Captured by:_
  \`alice\`
- _Hold:_ \`true\`

- _Id:_ \`${two}\`
- _Routed from:_ personal (alice) \u00a7 Work
  Unit`, before = `## Inbox\n\n${entry(one, "One")}\n\n${head}\n\nOld text.\n\n#### Old detail\n\n- a point\n\n${entry(three, "Three")}\n`.replaceAll("\n", newline);
    const { h, content } = await project(before);
    const result = await editListed(h.context, "project", two, { text: "\n  \nNew text,\r\nin two lines.\n\n#### Detail\n\n- a point\n\n" });
    expect(await content()).toBe(before.replace(["Old text.", "", "#### Old detail", "", "- a point"].join(newline), ["New text,", "in two lines.", "", "#### Detail", "", "- a point"].join(newline)));
    expect(result).toMatchObject({ entries: [{ outcome: "edited", version: (await listedEntry(h.context, "project", two)).version }] });
  });

  it("is added to an entry that has none, and comes after an opening given with it", async () => {
    const { h, content } = await project(`## Inbox\n\n${entry(one, "One").replace("\n\nProse", "")}\n\n${entry(two, "Two")}\n`), before = await content();
    await editListed(h.context, "project", one, { text: "New text.", opening: "Settle this first.", kind: "Fix" });
    expect(await content()).toBe(before.replace(`- _Id:_ \`${one}\``, `- _Kind:_ \`Fix\`\n- _Id:_ \`${one}\`\n\nSettle this first.\n\nNew text.`));
  });

  it.each([
    { name: "names a field in the middle of a sentence", text: "Set `Hold` where\nthe _Hold:_ `true` line was, or - _Kind:_ `Fix`." },
    { name: "has a field line that is indented", text: "Such as:\n\n    - _Hold:_ `true`" },
    { name: "has a closed comment before its end", text: "<!-- note -->\nOne <!-- two\n### lines --> point." },
    { name: "has a heading below the entry's own level", text: "#### Detail\n\nMore." },
  ])("is accepted when it $name", async ({ text }) => {
    const { h, content } = await project(), before = await content(), others = (await listed(h.context, "project")).filter(({ id }) => id !== two);
    expect(await editListed(h.context, "project", two, { text })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await content()).toBe(before.replace(`${two}\`\n\nProse`, () => `${two}\`\n\n${text}`));
    expect((await listed(h.context, "project")).filter(({ id }) => id !== two).map(({ version }) => version)).toEqual(others.map(({ version }) => version));
  });
});

it("does not take the place of a text whose open comment hides other entries, until that comment is closed", async () => {
  const { h, content } = await project(`## Inbox\n\n${entry(one, "One", "Prose <!-- never closed")}\n\n${entry(two, "Two")}\n`), before = await content();
  expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([one]);
  expect(leftIn(await editListed(h.context, "project", one, { text: "New text." }))).toMatchObject({ code: "invalid-text", reason: expect.stringContaining(`project:${one} opens a comment and never closes it`) });
  expect(await content()).toBe(before);
  await saveList(h.context.store, h.fixture.reference("project-inbox/inbox"), text => text.replace("never closed", "now closed --> here."));
  expect(await editListed(h.context, "project", one, { text: "New text." })).toMatchObject({ entries: [{ outcome: "edited" }] });
  expect(await content()).toBe(before.replace("Prose <!-- never closed", "New text."));
});

describe("a separator that ends no line of an entry", () => {
  it.each(["\r", "\u2028", "\u2029"].flatMap(at => ["\n", "\r\n"].map(newline => ({ at, newline }))))("lands in a new text before what looks like a field, and sets no field ($at in lines that end in $newline)", async ({ at, newline }) => {
    const { h, content } = await project(`## Inbox\n\n${entry(one, "One")}\n\n${entry(two, "Two")}\n`.replaceAll("\n", newline)), before = await content();
    const { fields } = await listedEntry(h.context, "project", two), text = `Notes${at}- _Reviewed:_ \`2026-01-29\``;
    expect(await editListed(h.context, "project", two, { text })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await content()).toBe(before.replace(`${two}\`${newline}${newline}Prose`, `${two}\`${newline}${newline}${text}`));
    expect((await listedEntry(h.context, "project", two)).fields).toEqual(fields);
  });
});

describe("a target whose value runs over two lines", () => {
  const wrapped = "- _WU_Target:_ `other-unit\n  (planned)`";

  it("leaves the entry when only the new text gives it, and names the field", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(one, "One"));
    const before = await listed(h.context, "personal"), { code, reason, remedy } = leftIn(await editListed(h.context, "personal", one, { text: `Notes\n${wrapped}` }));
    expect({ code, reason }).toEqual({ code: "invalid-text", reason: `This edit of entry ${one} would also change WU_Target, which it does not ask for.` });
    expect(remedy.text).toContain("Take it out of the edit.");
    expect(await listed(h.context, "personal")).toEqual(before);
    expect(await editListed(h.context, "personal", one, { text: "Notes" })).toMatchObject({ entries: [{ outcome: "edited" }] });
  });

  it("is not lost with the text it stands in: the entry is left until the value is on one line", async () => {
    const h = createInboxHarness(), saved = await h.inbox("personal", entry(one, "One").replace("- _Id:_", `${wrapped}\n- _Id:_`)), before = await listed(h.context, "personal");
    expect(leftIn(await editListed(h.context, "personal", one, { text: "New text." }))).toMatchObject({ code: "invalid-text", reason: expect.stringContaining("change WU_Target,"),
      remedy: { text: expect.stringContaining("first put it on one line in the projected list") } });
    expect(await listed(h.context, "personal")).toEqual(before);
    await saveList(h.context.store, saved.reference, content => content.replace("other-unit\n  (planned)", "other-unit (planned)"));
    expect(await editListed(h.context, "personal", one, { text: "New text." })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await listedEntry(h.context, "personal", one)).toMatchObject({ fields: { WU_Target: "other-unit (planned)" }, raw: expect.stringMatching(/\n\nNew text\.$/u) });
  });
});

describe("lines that only another sort of list reads as fields", () => {
  const lines = ["- _Why here:_ it comes first,", "  and `soon`", "- _Work:_ `one`", "- _By:_ `2027-02-28`", "", "- _By:_ never", "- _Done when:_", "- _Order confirmed:_ `unconfirmed`"].join("\n");

  it("are text of an inbox entry: they stay as they are through a change of its labels, and come and go with its text", async () => {
    const { h, content } = await project(`## Inbox\n\n${entry(one, "One")}\n\n${entry(two, "Two", lines)}\n`), before = await content();
    expect((await listed(h.context, "project")).map(({ fields }) => Object.keys(fields))).toEqual([["Id", "Created"], ["Id", "Created"]]);
    await editListed(h.context, "project", two, { kind: "Fix", waitsOn: "the release", opening: "Settle this first." });
    expect(await content()).toBe(before.replace(`- _Id:_ \`${two}\`\n\n`, `- _Kind:_ \`Fix\`\n- _Waits on:_ the release\n- _Id:_ \`${two}\`\n\nSettle this first.\n\n`));
    expect(await editListed(h.context, "project", two, { text: "New text." })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await editListed(h.context, "project", one, { text: lines })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect((await listed(h.context, "project")).map(({ raw }) => raw.slice(raw.indexOf("\n\n", raw.indexOf("_Id:_")) + 2))).toEqual([lines, "New text."]);
  });
});

describe("a text that its list would not read as text", () => {
  const refused = [
    { name: "is empty", text: "", says: "empty" },
    { name: "has only blank lines", text: " \n\t\n", says: "empty" },
    { name: "has only a comment", text: "<!-- note -->", says: "empty" },
    { name: "has a field line", text: "Text\n\n- _Hold:_ `true`\n\nMore", says: "- _Hold:_ `true`" },
    { name: "has a field line without its bullet", text: "_Kind:_ `Fix`", says: "_Kind:_ `Fix`" },
    { name: "has a field its list does not keep", text: "- _Shapes:_ the rule", says: "- _Shapes:_ the rule" },
    { name: "has another ID", text: "Text\n- _Id:_ `99999999`", says: "- _Id:_ `99999999`" },
    { name: "has a list it came from", text: "- _Routed from:_ project", says: "- _Routed from:_ project" },
    { name: "has a field whose value is on the next line", text: "- _Kind:_\n  `Fix`", says: "would not read as text alone" },
    { name: "has an entry heading", text: "Text\n\n### Other\n\nMore", says: "### Other" },
    { name: "has a section heading", text: "Text\n\n## Inbox\n\nMore", says: "## Inbox" },
    { name: "has a line that ends the section", text: "Text\n\n---\n\nMore", says: "---" },
    { name: "ends with a line that ends the section", text: "Text\n\n---", says: "---" },
    { name: "leaves a comment open", text: "Text <!-- note", says: "never closes it" },
    { name: "leaves a comment open in backticks", text: "Remove `<!--` here", says: "never closes it" },
    { name: "ends with a comment, which would stand outside the entry", text: "Text\n\n<!-- note -->", says: "<!-- note -->" },
  ];
  it.each(refused)("leaves the entry when it $name, and says so", async ({ text, says }) => {
    const { h, content } = await project(), before = await content();
    expect(leftIn(await editListed(h.context, "project", two, { text }))).toMatchObject({ code: "invalid-text", reason: expect.stringContaining(says) });
    expect(await content()).toBe(before);
    const repaired = "The resolved note.";
    expect(await editListed(h.context, "project", two, { text: repaired })).toMatchObject({ state: "settled",
      entries: [{ id: two, outcome: "edited" }] });
    expect(await content()).toBe(before.replace(entry(two, "Two"), entry(two, "Two", repaired)));
  });

  it("leaves only its own entry in a set", async () => {
    const { h } = await project(), edits = [await editOf(h.context, "project", one, { text: "New one." }), await editOf(h.context, "project", two, { text: "Text\n\n### Other" }), await editOf(h.context, "project", three, { text: "New three." })];
    expect(await editEntries(edits, h.context)).toMatchObject({ entries: [{ outcome: "edited" }, { outcome: "left", id: two, code: "invalid-text" }, { outcome: "edited" }] });
    expect((await listed(h.context, "project")).map(({ raw }) => raw.split("\n\n").at(-1))).toEqual(["New one.", "Prose", "New three."]);
  });
});
