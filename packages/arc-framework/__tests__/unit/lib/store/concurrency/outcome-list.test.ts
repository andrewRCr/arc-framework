/** a list whose headings are its items: how it splits into outcomes and entries, and how its last list is written last */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rejoinEntryList, splitEntryList, type ListEntry } from "../../../../../src/lib/store/concurrency/entries.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import { withLastListLast } from "../../../../../src/lib/store/concurrency/last-list.js";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";

const newlines = ["\n", "\r\n"];

function items(content: string): ListEntry[] {
  return splitEntryList(content, DIRECTION_CONFIG).parts.filter(part => part.kind === "entry");
}

describe("the items of the list", () => {
  it.each(newlines)("each hold everything from their heading to the next, a rule and any comment among it (line end %j)", newline => {
    const outcome = "## First goal\n\n- _Id:_ `aaaaaaaa`\n\nIts own text.\n\n---\n\nMore, below a rule.", entry = "### One\n\n<!-- a note\nover two lines -->\n\nText.\n\n---\n\n<!-- after the text -->";
    const last = "### Two\n<!-- at the end -->";
    const content = `${outcome}\n\n${entry}\n\n\n${last}\n`.replaceAll("\n", newline);
    expect(items(content)).toMatchObject([
      { id: "aaaaaaaa", bytes: outcome.replaceAll("\n", newline), separator: `${newline}${newline}` },
      { id: undefined, bytes: entry.replaceAll("\n", newline), separator: newline.repeat(3) },
      { id: undefined, bytes: last.replaceAll("\n", newline), separator: newline },
    ]);
    expect(rejoinEntryList(splitEntryList(content, DIRECTION_CONFIG))).toBe(content);
  });

  it("are no headings inside a comment, and are one inside a code block", () => {
    const content = "# Direction\n\n<!--\n## Hidden\n-->\n\n## Goal\n\n<!-- ### Hidden\n### Hidden too -->\n\n```markdown\n### Shown\n```\n";
    expect(items(content).map(({ bytes }) => bytes)).toEqual(["## Goal\n\n<!-- ### Hidden\n### Hidden too -->\n\n```markdown", "### Shown\n```"]);
  });
});

describe("where an item stands", () => {
  const standing = (content: string) => items(content).map(({ bytes, section, item }) => ({ heading: bytes.split("\n")[0], section, item }));

  it("is under the outcome above it, known by that outcome's ID when two outcomes share a heading", () => {
    const content = "## Goal\n- _Id:_ `aaaaaaaa`\n\n### One\n\n## Goal\n- _Id:_ `bbbbbbbb`\n\n### Two\n\n### Three\n\n## Without an ID\n\n### Four\n";
    expect(standing(content)).toEqual([
      { heading: "## Goal", section: "Goal", item: { role: "outcome" } },
      { heading: "### One", section: "Goal", item: { role: "entry", place: "under-outcome", outcome: "aaaaaaaa" } },
      { heading: "## Goal", section: "Goal", item: { role: "outcome" } },
      { heading: "### Two", section: "Goal", item: { role: "entry", place: "under-outcome", outcome: "bbbbbbbb" } },
      { heading: "### Three", section: "Goal", item: { role: "entry", place: "under-outcome", outcome: "bbbbbbbb" } },
      { heading: "## Without an ID", section: "Without an ID", item: { role: "outcome" } },
      { heading: "### Four", section: "Without an ID", item: { role: "entry", place: "under-outcome", outcome: undefined } },
    ]);
  });

  it.each([
    { where: "at the end", content: "### Zero\n\n## Goal\n\n### One\n\n## No outcome\n\n### Two\n", places: ["above-outcomes", "outcome", "under-outcome", "last-list"] },
    { where: "above an outcome", content: "### Zero\n\n## No outcome\n\n### One\n\n### Two\n\n## Goal\n\n### Three\n", places: ["above-outcomes", "last-list", "last-list", "outcome", "under-outcome"] },
    { where: "twice", content: "## No outcome\n\n### One\n\n## Goal\n\n### Two\n\n## No outcome\n\n### Three\n", places: ["last-list", "outcome", "under-outcome", "last-list"] },
  ])("is under no outcome above the first one, or in a last list whose heading stands $where", ({ content, places }) => {
    expect(items(content).map(({ item }) => item?.role === "entry" ? item.place : item?.role)).toEqual(places);
    const served = items(content).filter(({ item }) => item?.role === "entry" && item.place !== "under-outcome");
    expect(served.map(({ section }) => section)).toEqual(served.map(({ item }) => item?.role === "entry" && item.place === "last-list" ? "No outcome" : ""));
    expect(rejoinEntryList(splitEntryList(content, DIRECTION_CONFIG))).toBe(content);
  });
});

describe("text that belongs to no item", () => {
  it.each(newlines)("comes back as it was, above the first item and under the last list's heading (line end %j)", newline => {
    const top = "\n# Direction\n\n_A note._\n\n---\n\n- _Order confirmed:_ `2026-12-29`\n\n", last = "## No outcome \n\nWhat serves none.\n\n<!-- a comment -->\n\n";
    const content = `${top}## Goal\n\n${last}### One\n`.replaceAll("\n", newline), split = splitEntryList(content, DIRECTION_CONFIG);
    expect(split.parts.flatMap(part => part.kind === "outside" ? [part.bytes] : [])).toEqual([top, last].map(text => text.replaceAll("\n", newline)));
    expect(rejoinEntryList(split)).toBe(content);
  });
});

describe("the last list, as it is written", () => {
  const written = (content: string) => withLastListLast(content, DIRECTION_CONFIG);

  it.each(newlines)("goes to the end with its own text and its entries, one blank line between any two blocks (line end %j)", newline => {
    const before = "# Direction\n\n\n### Zero\n## No outcome\n\nServes none.\n\n### One\n\nText.\n\n---\n\n\n### Two\n## Goal\n\n- _By:_ `2027-01-31`\n### Three\n\n    code";
    const after = "# Direction\n\n### Zero\n\n## Goal\n\n- _By:_ `2027-01-31`\n\n### Three\n\n    code\n\n## No outcome\n\nServes none.\n\n### One\n\nText.\n\n---\n\n### Two\n";
    expect(written(before.replaceAll("\n", newline))).toBe(after.replaceAll("\n", newline));
  });

  it.each(newlines)("is one list where two had its heading, with the text of both above the entries of both (line end %j)", newline => {
    const before = "## No outcome\n\nFirst text.\n\n### One\n\n## Goal\n\n## No outcome <!-- why\nit is here -->\n\n    second text\n\n### Two\n\n## <!-- three -->No outcome\n\n### Three\n";
    const after = "## Goal\n\n## No outcome\n\nFirst text.\n\n<!-- why\nit is here -->\n\n    second text\n\n<!-- three -->\n\n### One\n\n### Two\n\n### Three\n";
    expect(written(before.replaceAll("\n", newline))).toBe(after.replaceAll("\n", newline));
    expect(written("## No outcome\n\n### One\n\n## No outcome\n\n    code\n\n### Two\n")).toBe("## No outcome\n\n    code\n\n### One\n\n### Two\n");
  });

  it.each([
    { name: "already stands last", content: "\n# Direction\n## Goal\n### One\n\n\n\n## No outcome\n### Two\n\n\n### Three" },
    { name: "is not there", content: "# Direction\n\n\n\n## Goal\n### One" },
    { name: "is empty and stands last", content: "## Goal\n\n\n## No outcome\n\n\n" },
    { name: "could only go below a comment that is never closed", content: "## No outcome\n\n### One\n\n## Goal\n\n<!-- closed -->\n\n<!-- never closed\n\n### Two\n" },
  ])("keeps every byte of a document in which it $name", ({ content }) => {
    expect(written(content)).toBe(content);
  });
});

it("takes an ID on an item that has none, as a bullet below the fields its list admits", () => {
  const content = "## Goal\n\n- _Why here:_ First,\n  by far.\n\n- _Kind:_ `Fix`\n\n### One\n\nText.\n", draws = [0.25, 0.5];
  expect(stampEntryIds(content, DIRECTION_CONFIG, () => draws.shift() ?? 0))
    .toBe("## Goal\n\n- _Why here:_ First,\n  by far.\n- _Id:_ `40000000`\n\n- _Kind:_ `Fix`\n\n### One\n- _Id:_ `80000000`\n\nText.\n");
});

it("is not merged by the rules of the lists whose entries stand in sections", () => {
  const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md"), label = { actor: "someone", time: "2026-10-01T00:00:00Z" };
  expect(() => mergeEntryText({ record, baseVersion: null, base: "", current: "", incoming: "", currentLabel: label, incomingLabel: label }, DIRECTION_CONFIG))
    .toThrow("A list whose headings are its items cannot be merged yet");
});

describe("any document", () => {
  const line = fc.constantFrom("## Goal", "## No outcome", "## No outcome <!-- why -->", "### One", "### Two", "Text.", "    code", "---", "- _Id:_ `aaaaaaaa`", "<!-- note -->", "<!--", "-->", "", "  ", "\t");
  const document = fc.array(fc.tuple(line, fc.constantFrom("\n", "\r\n")), { maxLength: 24 })
    .chain(lines => fc.boolean().map(ends => lines.map(([text, end], index) => index === lines.length - 1 && !ends ? text : `${text}${end}`).join("")));
  const isLast = ({ item }: ListEntry) => item?.role === "entry" && item.place === "last-list";

  it("splits and joins again without changing a byte", () => {
    fc.assert(fc.property(document, content => { expect(rejoinEntryList(splitEntryList(content, DIRECTION_CONFIG))).toBe(content); }), { numRuns: 2000 });
  });

  it("keeps every item, its place and all other text when its last list is written last", () => {
    const lines = (content: string) => content.split(/\r?\n/u).filter(text => text.trim() !== "" && !text.startsWith("## No outcome")).map(text => text.trim()).sort();
    fc.assert(fc.property(document, content => {
      const written = withLastListLast(content, DIRECTION_CONFIG), before = items(content);
      const kept = ({ bytes, item }: ListEntry) => ({ bytes, item });
      expect(withLastListLast(written, DIRECTION_CONFIG)).toBe(written);
      expect(items(written).map(kept)).toEqual((written === content ? before : [...before.filter(item => !isLast(item)), ...before.filter(isLast)]).map(kept));
      if (!content.includes("<!-- why -->")) expect(lines(written)).toEqual(lines(content));
      else expect(written.split("<!-- why -->")).toHaveLength(content.split("<!-- why -->").length);
    }), { numRuns: 2000 });
  });
});
