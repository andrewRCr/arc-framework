/** an edit changes what an item of the project's order says and where it stands, and nothing else in the document */
import { describe, expect, it } from "vitest";
import { editEntries, readEntryEdits, type EntryEdit } from "../../../../src/lib/inbox/edit.js";
import { splitEntry } from "../../../../src/lib/inbox/split.js";
import { CONFIRMED, DIRECTION, directionItem, directionNow, directionText, idOf, itemText, orderIn, seedDirection, TOP_TEXT } from "../../../helpers/direction-commands.js";
import { leftIn, type AskedEdit } from "../../../helpers/entry-in-place.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listedEntry } from "../../../helpers/inbox-route.js";

async function direction(order: string, change: (text: string) => string = text => text) {
  const h = createInboxHarness(), text = change(directionText(order));
  await seedDirection(h, text);
  const editOf = async (name: string, asked: AskedEdit): Promise<EntryEdit> => ({ id: idOf(name), in: DIRECTION, expectedVersion: (await directionItem(h.context, name)).version, ...asked });
  return { h, text, editOf, edit: async (name: string, asked: AskedEdit) => editEntries([await editOf(name, asked)], h.context), now: () => directionNow(h), order: async () => orderIn(await directionNow(h)) };
}
type Direction = Awaited<ReturnType<typeof direction>>;

/** each edit's outcome, with the code of one that was left */
async function outcomes({ h }: Direction, edits: readonly EntryEdit[]) {
  const result = await editEntries(edits, h.context);
  if (result.state !== "settled") throw new Error(JSON.stringify(result));
  return result.entries.map(each => each.outcome === "left" ? each.code : each.outcome);
}

describe("a change of fields", () => {
  it("writes each field that an entry takes, over the one it has or before its ID, and leaves every other byte", async () => {
    const d = await direction("a 1 2 | last 3"), result = await d.edit("1", { work: "`one-unit`, `two-unit`", why: "It is first now." });
    expect(await d.now()).toBe(d.text.replace(`- _Id:_ \`${idOf("1")}\`\n- _Why here:_ Reason 1`, `- _Work:_ \`one-unit\`, \`two-unit\`\n- _Id:_ \`${idOf("1")}\`\n- _Why here:_ It is first now.`));
    expect(result).toEqual({ schemaVersion: 1, mode: "entry-edit", state: "settled", entries: [{ id: idOf("1"), list: DIRECTION, outcome: "edited", version: (await directionItem(d.h.context, "1")).version }] });
  });

  it("writes each field that an outcome takes, and leaves its entries at their versions", async () => {
    const d = await direction("a 1 | b"), before = (await directionItem(d.h.context, "1")).version;
    expect(await d.edit("a", { by: "2026-06-30", doneWhen: "the docs are read", why: "It orders the rest." })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect((await directionItem(d.h.context, "a")).fields).toEqual({ Id: idOf("a"), "Why here": "It orders the rest.", By: "2026-06-30", "Done when": "the docs are read" });
    expect((await directionItem(d.h.context, "1")).version).toBe(before);
    expect(await d.order()).toBe("a 1 | b");
  });

  it("replaces a field that runs over several lines, and one that several lines give", async () => {
    const d = await direction("a 1", text => text.replace("- _Why here:_ Reason 1", "- _Why here:_ Reason 1\n  goes on\n- _Work:_ `old-unit`,\n  `older-unit`\n- _Work:_ `third-unit`"));
    expect((await directionItem(d.h.context, "1")).fields.Work).toBe("`old-unit`, `older-unit`, `third-unit`");
    await d.edit("1", { work: "`new-unit`", why: "Short." });
    expect(await d.now()).toBe(d.text.replace("Reason 1\n  goes on", "Short.").replace("`old-unit`,\n  `older-unit`\n- _Work:_ `third-unit`", "`new-unit`"));
  });

  it("drops each field named, a misplaced one among them", async () => {
    const d = await direction("a 1", text => text.replace("- _Why here:_ Reason a", "- _Why here:_ Reason a\n- _Work:_ `one-unit`"));
    expect(await d.edit("a", { clear: ["Work", "Why here"] })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await d.now()).toBe(d.text.replace("- _Why here:_ Reason a\n- _Work:_ `one-unit`\n", ""));
  });

  it("says that an item reads that way already, and writes nothing", async () => {
    const d = await direction("a 1");
    expect(await d.edit("1", { why: "Reason 1" })).toMatchObject({ entries: [{ outcome: "unchanged", version: (await directionItem(d.h.context, "1")).version }] });
    expect(await d.now()).toBe(d.text);
  });
});

describe("a new text", () => {
  it.each(["\n", "\r\n"])("takes the place of everything below an item's fields, with line end %j", async newline => {
    const d = await direction("a 1 | b", text => text.replaceAll("\n", newline));
    for (const name of ["a", "1"]) expect(await d.edit(name, { text: `\nNew text.\n\n---\n\nMore of ${name}. <!-- a note -->\n\n` })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await d.now()).toBe(["a", "1"].reduce((text, name) => text.replace(`Text of ${name}.`, ["New text.", "", "---", "", `More of ${name}. <!-- a note -->`].join(newline)), d.text));
  });

  it.each(["### Another", "## Another", "- _Why here:_ again", "- _Work:_ `one-unit`", "Open <!-- comment", "  \n"])("is refused when the document would read %j as more than text", async text => {
    const d = await direction("a 1 | last 2");
    expect(leftIn(await d.edit("1", { text: text.trim() === "" ? text : `First.\n\n${text}\n` }))).toMatchObject({ code: "invalid-text", reason: expect.stringContaining(idOf("1")) });
    expect(await d.now()).toBe(d.text);
  });
});

describe("the line that says when the order was confirmed", () => {
  it.each<[string, AskedEdit]>([["fields", { why: "Now." }], ["a new text", { text: "Now." }], ["a move", { under: "none" }]])("stays as it was through an edit of %s", async (_name, asked) => {
    const d = await direction("a 1 | last 2");
    expect(await d.edit("1", asked)).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await d.now()).toContain(`\n\n${CONFIRMED}\n\n`);
    expect((await d.now()).startsWith(`${TOP_TEXT}\n\n${itemText("a")}\n\n`)).toBe(true);
  });
});

describe("a move of an entry", () => {
  it.each<{ name: string; asked: AskedEdit; from: string; to: string }>([
    { name: "in front of another", asked: { before: idOf("1") }, from: "a 1 2 3", to: "a 3 1 2" },
    { name: "behind another", asked: { after: idOf("4") }, from: "a 1 3 | b 4 5", to: "a 1 | b 4 3 5" },
    { name: "behind the one that stands in front of it", asked: { after: idOf("2") }, from: "a 1 2 3 4", to: "a 1 2 3 4" },
    { name: "last under an outcome", asked: { under: idOf("b") }, from: "a 1 3 | b 4 5", to: "a 1 | b 4 5 3" },
    { name: "last under its own outcome", asked: { under: idOf("a") }, from: "a 3 1", to: "a 1 3" },
    { name: "under an outcome that has none", asked: { under: idOf("b") }, from: "a 3 | b | c 1", to: "a | b 3 | c 1" },
    { name: "to the last list", asked: { under: "none" }, from: "a 3 1 | last 2", to: "a 1 | last 2 3" },
    { name: "to a last list that is empty", asked: { under: "none" }, from: "a 3 1 | last", to: "a 1 | last 3" },
    { name: "to a last list that the document lacks", asked: { under: "none" }, from: "a 3 1", to: "a 1 | last 3" },
    { name: "out of the last list", asked: { under: idOf("a") }, from: "a 1 | last 3", to: "a 1 3" },
    { name: "above every outcome", asked: { before: idOf("1") }, from: "top 1 | a 3", to: "top 3 1 | a" },
  ])("puts it $name, with its ID, its bytes and its version", async ({ asked, from, to }) => {
    const d = await direction(from), before = await directionItem(d.h.context, "3"), result = await d.edit("3", asked);
    expect(await d.order()).toBe(to);
    expect(await directionItem(d.h.context, "3")).toMatchObject({ raw: before.raw, version: before.version });
    expect(result).toMatchObject({ entries: [{ id: idOf("3"), outcome: from === to ? "unchanged" : "edited", version: before.version }] });
    if (from === to) expect(await d.now()).toBe(d.text);
  });

  it("leaves one blank line on each side of it, and every other byte as it was", async () => {
    const d = await direction("a 1 2 3 | b 4", text => text.replaceAll("\n\n### Entry", "\n\n\n\n### Entry"));
    await d.edit("2", { under: idOf("b") });
    const [first, second, fourth] = ["1", "2", "4"].map(name => itemText(name));
    expect(await d.now()).toBe(d.text.replace(`\n\n\n\n${second}`, "").replace(`${fourth}\n`, `${fourth}\n\n${second}\n`));
    expect(await d.now()).toContain(`${first}\n\n\n\n### Entry 3`);
  });

  it("lands together with a change of the same item, and is left whole with it", async () => {
    const d = await direction("a 1 2");
    expect(await d.edit("2", { why: "First now.", before: idOf("9") })).toMatchObject({ entries: [{ outcome: "left", code: "place-gone" }] });
    expect(await d.now()).toBe(d.text);
    expect(await d.edit("2", { why: "First now.", before: idOf("1") })).toMatchObject({ entries: [{ outcome: "edited", version: (await directionItem(d.h.context, "2")).version }] });
    expect([await d.order(), (await directionItem(d.h.context, "2")).fields["Why here"]]).toEqual(["a 2 1", "First now."]);
  });
});

describe("a move of an outcome", () => {
  it.each<{ name: string; asked: AskedEdit; from: string; to: string }>([
    { name: "in front of another", asked: { before: idOf("a") }, from: "top 5 | a 1 2 | b 3 | c 4 | last 6", to: "top 5 | c 4 | a 1 2 | b 3 | last 6" },
    { name: "behind another", asked: { after: idOf("a") }, from: "a 1 | b 2 | c 3 4 | last 5", to: "a 1 | c 3 4 | b 2 | last 5" },
  ])("puts it $name with every entry it has", async ({ asked, from, to }) => {
    const d = await direction(from), before = await directionItem(d.h.context, "c");
    expect(await d.edit("c", asked)).toMatchObject({ entries: [{ outcome: "edited", version: before.version }] });
    expect(await d.order()).toBe(to);
    expect((await directionItem(d.h.context, "4")).raw).toBe(itemText("4"));
  });
});

it("sets a moved outcome and its group apart by one blank line, and keeps those between its entries", async () => {
  const d = await direction("a 1 | b 2 3 | c", text => text.replaceAll("\n\n#", "\n\n\n#"));
  await d.edit("b", { before: idOf("a") });
  const [a, first, b, second, third, c] = ["a", "1", "b", "2", "3", "c"].map(name => itemText(name));
  expect(await d.now()).toBe(`${TOP_TEXT}\n\n${b}\n\n${second}\n\n\n${third}\n\n${a}\n\n\n${first}\n\n\n${c}\n`);
});

describe("several edits in one request", () => {
  it("say that nothing changed when their moves undo each other", async () => {
    const d = await direction("a 1 2");
    expect(await outcomes(d, [await d.editOf("1", { after: idOf("2") }), await d.editOf("2", { after: idOf("1") })])).toEqual(["unchanged", "unchanged"]);
    expect(await d.now()).toBe(d.text);
  });

  it("apply their moves in the order given, each to the order that those before it leave", async () => {
    const d = await direction("a 1 2 3 | b 4");
    expect(await outcomes(d, [await d.editOf("1", { after: idOf("4") }), await d.editOf("2", { after: idOf("4") }), await d.editOf("3", { before: idOf("1") }), await d.editOf("a", { after: idOf("b") })])).toEqual(["edited", "edited", "edited", "edited"]);
    expect(await d.order()).toBe("b 4 2 3 1 | a");
  });

  it("move beside a neighbor that the same request has moved", async () => {
    const d = await direction("a 1 2 | b 3");
    expect(await outcomes(d, [await d.editOf("1", { under: idOf("b") }), await d.editOf("2", { before: idOf("1") })])).toEqual(["edited", "edited"]);
    expect(await d.order()).toBe("a | b 3 2 1");
  });

  it("leave an item whose neighbor is gone where it was, land the rest, and move it beside one that is there", async () => {
    const d = await direction("a 1 2 | b 3"), lost = await d.editOf("1", { after: idOf("9") });
    const result = await editEntries([lost, await d.editOf("2", { under: idOf("b") }), await d.editOf("3", { why: "New." })], d.h.context);
    expect(leftIn(result)).toMatchObject({ id: idOf("1"), code: "place-gone", reason: expect.stringContaining(`${DIRECTION}:99999999`), remedy: { text: expect.stringContaining("`arc direction`") } });
    expect(await d.order()).toBe("a 1 | b 3 2");
    expect((await directionItem(d.h.context, "3")).fields["Why here"]).toBe("New.");
    expect(await d.edit("1", { after: idOf("3") })).toMatchObject({ entries: [{ outcome: "edited" }] });
    expect(await d.order()).toBe("a | b 3 1 2");
  });

  it("name entries of other lists too, in one write", async () => {
    const d = await direction("a 1 2"), { h } = d;
    await h.inbox("project", entry("12345678"));
    const { version } = await listedEntry(h.context, "project", "12345678");
    expect(await outcomes(d, [await d.editOf("2", { before: idOf("1") }), { id: "12345678", in: "project", expectedVersion: version, kind: "Fix" }])).toEqual(["edited", "edited"]);
    expect([await d.order(), (await listedEntry(h.context, "project", "12345678")).fields.Kind]).toEqual(["a 2 1", "Fix"]);
  });

  it("are read from a request file with every field, text and place", () => {
    const item = { id: idOf("1"), in: DIRECTION, expectedVersion: "v1:0123456789abcdef", work: "`one-unit`", why: "Now.", by: "2026-06-30", doneWhen: "it runs", clear: ["Work"], text: "New.", before: idOf("2"), after: idOf("3"), under: "none" };
    expect(readEntryEdits(JSON.stringify({ schemaVersion: 1, entries: [item] }))).toEqual({ status: "ok", result: [item] });
    expect(readEntryEdits(JSON.stringify({ schemaVersion: 1, entries: [{ ...item, beside: "x" }] }))).toMatchObject({ status: "refused", refusal: { remedy: { text: expect.stringMatching(/doneWhen.*before/u) } } });
  });
});

describe("an edit that is left", () => {
  it.each<{ name: string; item?: string; asked: AskedEdit; code?: string; reason: RegExp }>([
    { name: "a value that does not fit its field", item: "a", asked: { by: "June" }, reason: /By.*June/u },
    { name: "names that are not in backticks", asked: { work: "one-unit" }, reason: /Work.*one-unit/u },
    { name: "a value that opens a comment", asked: { why: "Now <!-- open" }, code: "invalid-text", reason: /--why/u },
    { name: "a value that is a comment alone", asked: { why: "<!-- nothing -->" }, code: "invalid-text", reason: /11111111/u },
    { name: "an outcome's field on an entry", asked: { by: "2026-06-30", doneWhen: "it runs" }, reason: /entry.*By and Done when/u },
    { name: "an entry's field on an outcome", item: "a", asked: { work: "`one-unit`" }, reason: /outcome.*Work/u },
    { name: "a field that an item has not", asked: { clear: ["Kind"] }, reason: /Kind/u },
    { name: "a field both set and dropped", asked: { why: "Now.", clear: ["Why here"] }, reason: /Why here/u },
    { name: "no change", asked: {}, reason: /no change/u },
    { name: "an entry beside itself", asked: { before: idOf("1") }, reason: /11111111/u },
    { name: "an entry beside an outcome", asked: { after: idOf("a") }, reason: /outcome/u },
    { name: "an outcome under another", item: "a", asked: { under: idOf("b") }, reason: /outcome/u },
    { name: "a label of another list", asked: { kind: "Fix", why: "Now." }, reason: /project-direction.*--kind/u },
    { name: "a decision", asked: { decided: true }, reason: /project-direction.*--decided/u },
  ])("asks for $name", async ({ item = "1", asked, code = "invalid-input", reason }) => {
    const d = await direction("a 1 | b 2");
    expect(leftIn(await d.edit(item, asked))).toMatchObject({ code, reason: expect.stringMatching(reason), remedy: { text: expect.stringMatching(/\S/u) } });
    expect(await d.now()).toBe(d.text);
  });

  it.each<AskedEdit>([{ why: "Now." }, { work: "`one-unit`", kind: "Fix" }, { by: "2026-06-30" }, { doneWhen: "it runs" }, { before: "12345678" }, { under: "none", kind: "Fix" }])("asks an entry of another list for %j", async asked => {
    const { h } = await direction("a 1");
    await h.inbox("project", entry("12345678"));
    const before = await listedEntry(h.context, "project", "12345678");
    expect(leftIn(await editEntries([{ id: "12345678", in: "project", expectedVersion: before.version, ...asked }], h.context))).toMatchObject({ code: "invalid-input", reason: expect.stringMatching(/^project /u) });
    expect(await listedEntry(h.context, "project", "12345678")).toEqual(before);
  });

  it("names an item that changed or is gone, and the command that shows the document again", async () => {
    const d = await direction("a 1"), { version } = await directionItem(d.h.context, "1"), stale = { id: idOf("1"), in: DIRECTION, expectedVersion: "v1:0000000000000000", why: "Now." };
    expect(leftIn(await editEntries([stale], d.h.context))).toMatchObject({ code: "changed-entry", foundVersion: version, remedy: { text: expect.stringContaining("`arc direction`") } });
    const gone = leftIn(await editEntries([{ ...stale, id: idOf("9") }], d.h.context));
    expect(gone).toMatchObject({ code: "entry-gone", remedy: { text: expect.stringMatching(/`arc direction`.*`arc entry removals 99999999`/u) } });
    expect(`${gone.reason} ${gone.remedy.text}`).not.toContain("arc inbox");
    expect(await d.now()).toBe(d.text);
  });

  it("is every one of a document that never closes a comment, because items can hide below it", async () => {
    const d = await direction("a 1 | last 2", text => text.replace("Text of 2.", "Text of 2. <!-- open")), asked = { id: idOf("1"), in: DIRECTION, expectedVersion: "v1:0000000000000000", why: "Now." };
    expect(leftIn(await editEntries([asked], d.h.context))).toMatchObject({ code: "record-malformed", reason: expect.stringMatching(/22222222 \(No outcome\) opens a comment/u) });
    expect(await d.now()).toBe(d.text);
  });

  it("asks to split an item, which this list cannot", async () => {
    const d = await direction("a 1"), { version } = await directionItem(d.h.context, "1");
    expect(await splitEntry({ list: DIRECTION, id: idOf("1"), expectedVersion: version, parts: "### One\n\n### Two\n" }, d.h.context)).toMatchObject({ state: "refused", code: "unsupported", reason: expect.stringContaining(DIRECTION) });
    expect(await d.now()).toBe(d.text);
  });
});
