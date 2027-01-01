/** two changed copies of a list whose headings are its items: what each item says, which items remain, where they stand and
 * when a person last confirmed their order */
import { describe, expect, it } from "vitest";
import type { TextConflictRecord } from "../../../../../src/lib/store/conflict.js";
import { splitEntryList, type ListEntry } from "../../../../../src/lib/store/concurrency/entries.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import type { MergeTextResult } from "../../../../../src/lib/store/concurrency/line-merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { readOrderConfirmed } from "../../../../../src/lib/store/kinds/order-confirmed.js";

const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md");
const currentLabel = { actor: "current", time: "2026-10-01T00:00:00Z" }, incomingLabel = { actor: "incoming", time: "2026-10-01T01:00:00Z" };
const newlines = ["\n", "\r\n"];

interface Texts { readonly top?: string; readonly last?: string; readonly [item: string]: string | undefined }

/** write a document from its outline: `top 1 | a 2 3 | last 4` has entry 1 above every outcome, 2 and 3 under outcome a, and
 * 4 in the last list. `texts` gives an item, the top or the last list other text than its own. */
function doc(outline: string, texts: Texts = {}): string {
  const blocks = [texts.top ?? "# Direction\n\nA note."];
  for (const group of outline === "" ? [] : outline.split(" | ")) {
    const [head = "", ...entries] = group.split(" ");
    if (head === "last") blocks.push(["## No outcome", ...texts.last === undefined ? [] : [texts.last]].join("\n\n"));
    else if (head !== "top") blocks.push(outcome(head, texts[head]));
    blocks.push(...entries.map(id => entry(id, texts[id])));
  }
  return `${blocks.filter(text => text !== "").join("\n\n")}\n`;
}
function outcome(id: string, text = "Its reason."): string { return `## Goal ${id}\n\n- _Id:_ \`${id.repeat(8)}\`\n\n${text}`; }
function entry(id: string, text = "Its text."): string { return `### Entry ${id}\n\n- _Id:_ \`${id.repeat(8)}\`\n\n${text}`; }

function items(content: string): ListEntry[] {
  return splitEntryList(content, DIRECTION_CONFIG).parts.filter(part => part.kind === "entry");
}
/** the outline that `doc` writes a document from, with an item of an unreadable ID as `?` */
function outline(content: string): string {
  const groups: string[] = [];
  for (const { id, item } of items(content)) {
    const name = id?.[0] ?? "?";
    if (item?.role === "outcome") { groups.push(name); continue; }
    if (groups.length === 0) groups.push("top");
    if (item?.place === "last-list" && !groups.at(-1)?.startsWith("last")) groups.push("last");
    groups.push(`${groups.pop()} ${name}`);
  }
  if (content.includes("## No outcome") && !groups.at(-1)?.startsWith("last")) groups.push("last");
  return groups.filter(group => group !== "top").join(" | ");
}

function mergeOnce(base: string, current: string, incoming: string): MergeTextResult {
  return mergeEntryText({ record, baseVersion: null, base, current, incoming, currentLabel, incomingLabel }, DIRECTION_CONFIG);
}
function sidesExchanged(conflict: TextConflictRecord): TextConflictRecord {
  if ("baseVersion" in conflict) {
    return { ...conflict, current: { ...conflict.incoming, label: currentLabel }, incoming: { ...conflict.current, label: incomingLabel },
      currentLines: conflict.incomingLines, incomingLines: conflict.currentLines };
  }
  return { ...conflict, current: { ...conflict.incoming, label: currentLabel }, incoming: { ...conflict.current, label: incomingLabel } };
}
/** merge both ways round, and expect the same document but for which version of a clash it shows */
function merge(base: string, current: string, incoming: string): MergeTextResult {
  const result = mergeOnce(base, current, incoming), exchanged = mergeOnce(base, incoming, current);
  expect(exchanged.conflicts.map(sidesExchanged)).toEqual(result.conflicts);
  expect(outline(exchanged.content)).toBe(outline(result.content));
  if (result.conflicts.length === 0) expect(exchanged.content).toBe(result.content);
  return result;
}
/** merge without a clash, and give the document */
function wholeMerged(base: string, current: string, incoming: string): string {
  const { content, conflicts } = merge(base, current, incoming);
  expect(conflicts).toEqual([]);
  return content;
}
/** the same without the line by which a merge asks a person to look at the order, whose tests stand apart */
function merged(base: string, current: string, incoming: string): string {
  return wholeMerged(base, current, incoming).replace(/(?:\r?\n){2}- _Order confirmed:_ `unconfirmed`|^- _Order confirmed:_ `unconfirmed`(?:\r?\n){2}/u, "");
}

describe("what an item says", () => {
  it.each([
    { what: "an entry within its outcome", moved: "a 2 3 1 | b 4 | last 5", edited: "1" },
    { what: "an entry to another outcome", moved: "a 2 3 | b 1 4 | last 5", edited: "1" },
    { what: "an entry to the last list", moved: "a 2 3 | b 4 | last 1 5", edited: "1" },
    { what: "an outcome with its entries", moved: "b 4 | a 1 2 3 | last 5", edited: "a" },
  ])("keeps an edit in one copy and a move in the other: $what", ({ moved, edited }) => {
    const base = "a 1 2 3 | b 4 | last 5";
    expect(merged(doc(base), doc(moved), doc(base, { [edited]: "Edited." }))).toBe(doc(moved, { [edited]: "Edited." }));
  });

  it("keeps edits of different items, and one edit that both copies made", () => {
    expect(merged(doc("a 1 2"), doc("a 1 2", { 1: "One.", a: "Both." }), doc("a 1 2", { 2: "Two.", a: "Both." })))
      .toBe(doc("a 1 2", { 1: "One.", 2: "Two.", a: "Both." }));
  });

  it.each([
    { what: "an entry under an outcome", id: "1", written: entry, sections: ["Goal a", "Goal a", "Goal a"], moved: "a 1 2 | b" },
    { what: "an entry that one copy also moved", id: "1", written: entry, sections: ["Goal a", "Goal b", "Goal a"], moved: "a 2 | b 1" },
    { what: "an entry that one copy also moved above every outcome", id: "1", written: entry, sections: ["Goal a", "", "Goal a"], moved: "top 1 | a 2 | b" },
    { what: "an outcome", id: "b", written: outcome, sections: ["Goal b", "Goal b", "Goal b"], moved: "a 1 2 | b" },
  ])("keeps both versions of a clash as a conflict in that item alone: $what", ({ id, written, sections, moved }) => {
    const base = doc("a 1 2 | b"), result = merge(base, doc(moved, { [id]: "Current." }), doc("a 1 2 | b", { [id]: "Incoming.", 2: "Two." }));
    expect(result.content).toBe(doc(moved, { [id]: "Current.", 2: "Two." }));
    expect(result.conflicts).toEqual([{ record, location: { kind: "entry", id: id.repeat(8) }, base: written(id), baseSection: sections[0],
      current: { content: written(id, "Current."), section: sections[1], label: currentLabel },
      incoming: { content: written(id, "Incoming."), section: sections[2], label: incomingLabel } }]);
  });

  it("records no base for an item that both copies added with one ID and different text", () => {
    const { conflicts } = merge(doc("a"), doc("a 1", { 1: "Current." }), doc("a 1", { 1: "Incoming." }));
    expect(conflicts).toMatchObject([{ base: "", baseSection: null, current: { content: entry("1", "Current.") }, incoming: { content: entry("1", "Incoming.") } }]);
  });
});

describe("a removal", () => {
  it.each([
    { what: "an entry", base: "a 1 2 3", removed: "a 1 3", moved: "a 2 1 3", left: "a 1 3" },
    { what: "an entry moved to another outcome", base: "a 1 2 | b 3", removed: "a 1 | b 3", moved: "a 1 | b 3 2", left: "a 1 | b 3" },
    { what: "an outcome with no entry", base: "a 1 | b | c 2", removed: "a 1 | c 2", moved: "b | a 1 | c 2", left: "a 1 | c 2" },
  ])("wins over a move alone: $what", ({ base, removed, moved, left }) => {
    expect(merged(doc(base), doc(removed), doc(moved, { top: "# Direction" }))).toBe(doc(left, { top: "# Direction" }));
  });

  it.each([
    { what: "an entry", base: "a 1 2 3", removed: "a 1 3", id: "2" },
    { what: "an entry in the last list", base: "a 1 | last 2", removed: "a 1", id: "2" },
    { what: "an entry above every outcome", base: "top 2 | a 1", removed: "a 1", id: "2" },
  ])("is outlived by an edit: $what", ({ base, removed, id }) => {
    expect(merged(doc(base), doc(removed), doc(base, { [id]: "Edited." }))).toBe(doc(base, { [id]: "Edited." }));
  });

  it("holds when both copies made it, and when the other copy left the item alone", () => {
    expect(merged(doc("a 1 2 3 | b"), doc("a 1 | b"), doc("a 1 3 | b", { b: "Edited." }))).toBe(doc("a 1 | b", { b: "Edited." }));
  });
});

describe("text that belongs to no item", () => {
  it("merges by lines above the first item and under the last list's heading, each apart from the other", () => {
    const top = "# Direction\n\nOne.\n\nTwo.", last = "Three.\n\nFour.";
    expect(merged(doc("a 1 | last 2", { top, last }), doc("a 1 | last 2", { top: top.replace("One.", "Uno."), last: `${last}\n\nFive.` }),
      doc("a 1 | last 2", { top: top.replace("Two.", "Due."), last: last.replace("Three.", "Tre.") })))
      .toBe(doc("a 1 | last 2", { top: "# Direction\n\nUno.\n\nDue.", last: "Tre.\n\nFour.\n\nFive." }));
  });

  it.each(newlines)("is in conflict where both copies changed a line, at its lines in the base document (line end %j)", newline => {
    const texts = (word: string) => ({ top: `# Direction\n\n${word} note.\n\nMore.`, last: `Serves none.\n\n${word} text.` });
    const written = (word: string) => doc("a 1 | last 2", texts(word)).replaceAll("\n", newline);
    const base = written("Base"), result = merge(base, written("Current"), written("Incoming"));
    expect(result.content).toBe(written("Current"));
    const line = (content: string) => `${content}${newline.slice(0, -1)}`, at = base.split("\n").indexOf(line("Base text."));
    expect(result.conflicts).toEqual([[2, "note."], [at, "text."]].map(([start, word]) => ({ record, baseVersion: null, location: { kind: "hunk", start, end: Number(start) + 1 },
      currentLines: 1, incomingLines: 1, base: line(`Base ${word}`), current: { content: line(`Current ${word}`), label: currentLabel }, incoming: { content: line(`Incoming ${word}`), label: incomingLabel } })));
  });

  it("is placed by the lines of the base as it was stored, when its last list stands above an outcome", () => {
    const stored = (word: string) => `# Direction\n\n## No outcome\n\n${word} text.\n\n${entry("2")}\n\n${outcome("a")}\n`;
    const { content, conflicts } = merge(stored("Base"), stored("Current"), stored("Incoming"));
    expect(content).toBe(doc("a | last 2", { top: "# Direction", last: "Current text." }));
    expect(conflicts).toMatchObject([{ location: { kind: "hunk", start: 4, end: 5 }, base: "Base text." }]);
  });

  it("is placed at the end of a base without a last list, when both copies wrote one", () => {
    const base = doc("a 1"), end = base.split("\n").length - 1;
    const { content, conflicts } = merge(base, doc("a 1 | last", { last: "Current." }), doc("a 1 | last", { last: "Incoming." }));
    expect(content).toBe(doc("a 1 | last", { last: "Current." }));
    expect(conflicts).toMatchObject([{ location: { kind: "hunk", start: end, end }, base: "" }]);
  });
});

describe("a comment that a merge by lines would cut open", () => {
  const texts = ["note\n\nmore", "more", "<!-- one\n\ntwo -->\n\n# D\n\nmore"].map((text, index) => index === 2 ? text : `# D\n\n${text}`) as [string, string, string];
  const hidden = ["<!--\na\nkept\n-->\nmore", "<!--\na\n### Not an entry\nkept\n-->\nmore", "a\nkept\nmore"] as [string, string, string];
  const heading = ["<!-- a\nb -->\nkept\nc\nmore", "<!-- a\nB -->\nkept\nc\nmore", "<!-- a\nb\nkept\n## No outcome\nc\nmore -->"] as [string, string, string];

  it.each([
    { where: "above the first item", at: "top", texts }, { where: "in the last list", at: "last", texts },
    { where: "above the first item, showing what it hid", at: "top", texts: hidden }, { where: "in the last list, showing what it hid", at: "last", texts: hidden },
    { where: "above the first item, showing a heading of the last list", at: "top", texts: heading }, { where: "in the last list, showing its heading again", at: "last", texts: heading },
  ])("is a clash over that whole text, which leaves every item to be read: $where", ({ at, texts }) => {
    const [base, one, other] = texts.map(text => doc("a 1 | last 2", { [at]: text })) as [string, string, string];
    const { content, conflicts } = merge(base, doc("a 1 3 | last 2", { [at]: texts[1] }), other);
    expect(content).toBe(doc("a 1 3 | last 2", { [at]: texts[1] }));
    expect(conflicts).toMatchObject([{ location: { kind: "hunk" }, current: { content: expect.stringContaining(texts[1].split("\n").at(-1) ?? "") }, incoming: { content: expect.stringContaining(texts[2].split("\n").at(-1) ?? "") } }]);
    expect(outline(merge(base, one, other).content)).toBe("a 1 | last 2");
  });
});

describe("the last list's heading", () => {
  const last = "What serves none.";

  it.each([
    { when: "an entry edited in the other copy needs it", base: doc("a 1 | last 2"), other: doc("a 1 | last 2", { 2: "Edited." }), result: doc("a 1 | last 2", { 2: "Edited." }) },
    { when: "an entry moved there in the other copy needs it", base: doc("a 1 | last"), other: doc("a | last 1"), result: doc("a | last 1") },
    { when: "text the other copy added needs it", base: doc("a 1 | last"), other: doc("a 1 | last", { last }), result: doc("a 1 | last", { last }) },
  ])("comes back when one copy took it out and $when", ({ base, other, result }) => {
    expect(merged(base, doc("a 1"), other)).toBe(result);
  });

  it("goes and comes as one copy changed it when nothing needs it, its text with it", () => {
    const top = "# Direction";
    expect(merged(doc("a 1 | last", { last }), doc("a 1"), doc("a 1 | last", { last, top }))).toBe(doc("a 1", { top }));
    expect(merged(doc("a 1"), doc("a 1 | last"), doc("a 1", { top }))).toBe(doc("a 1 | last", { top }));
  });

  it("stays when one copy changed its text and the other took it out, whichever version is shown", () => {
    const removed = doc("a 1"), edited = doc("a 1 | last", { last: "Edited." });
    expect(merge(doc("a 1 | last", { last }), edited, removed)).toMatchObject({ content: edited, conflicts: [{ base: `\n${last}` }] });
    expect(mergeOnce(doc("a 1 | last", { last }), removed, edited).content).toBe(doc("a 1 | last"));
  });
});

describe("the last list's text with no base", () => {
  it.each(newlines)("is no clash when the other copy has only the heading, or no such list (line end %j)", newline => {
    const last = "What waits.", written = (outline: string, texts?: Texts) => doc(outline, texts).replaceAll("\n", newline);
    expect(merged("", written("top 1"), written("top 1 | last", { last }))).toBe(written("top 1 | last", { last }));
    expect(merged("", written("top 1 | last"), written("top 1 | last", { last }))).toBe(written("top 1 | last", { last }));
  });
});

describe("the bytes of the document", () => {
  const untidy = "\n# Direction\n## Goal a\n- _Id:_ `aaaaaaaa`\n### Entry 1\n- _Id:_ `11111111`\n\n\n\n## No outcome \n### Entry 2\n- _Id:_ `22222222`\n  \n\n### Entry 3\n- _Id:_ `33333333`";

  it.each(newlines)("are those of the one copy that changed, whatever its blank lines (line end %j)", newline => {
    const base = doc("a 1 2 | last 3").replaceAll("\n", newline), changed = untidy.replaceAll("\n", newline);
    expect(merged(base, base, changed)).toBe(changed);
    expect(merged(changed, base, changed)).toBe(base);
    expect(merged(base, changed, changed)).toBe(changed);
  });

  it("have the last list at the end, also when one copy changed nothing else", () => {
    const stored = `# Direction\n\n## No outcome\n\n${entry("2")}\n\n${outcome("a")}\n`;
    expect(merged(stored, stored, stored.replace("Direction", "Order"))).toBe(doc("a | last 2", { top: "# Order" }));
    expect(merged(stored, stored.replace("Direction", "Order"), doc("a | last 2", { top: "# Direction", 2: "Edited." }))).toBe(doc("a | last 2", { top: "# Order", 2: "Edited." }));
  });

  it.each(newlines)("keep the blank lines that one copy changed, and have one where both changed them apart (line end %j)", newline => {
    const base = doc("a 1 2 | last 3"), spaced = (content: string, ...after: [string, string][]) =>
      after.reduce((text, [heading, blank]) => text.replace(`\n\n${heading}`, `${blank}${heading}`), content).replaceAll("\n", newline);
    const current = spaced(base, ["## Goal a", "\n"], ["### Entry 1", "\n\n\n"], ["## No outcome", "\n\n\n\n"]);
    const incoming = spaced(base, ["### Entry 1", "\n"], ["### Entry 2", "\n  \n\n"], ["## No outcome", "\n\n\n\n"]);
    expect(merged(base.replaceAll("\n", newline), current, incoming))
      .toBe(spaced(base, ["## Goal a", "\n"], ["### Entry 2", "\n  \n\n"], ["## No outcome", "\n\n\n\n"]));
  });

  it("never clash over blank lines alone, also inside the text above the first item", () => {
    const top = (blank: string) => `# Direction${blank}A note.`;
    expect(merged(doc("a", { top: top("\n\n\n\n") }), doc("a", { top: top("\n\n\n") }), doc("a", { top: top("\n") }))).toBe(doc("a", { top: top("\n\n") }));
  });

  it.each(newlines)("have one blank line on each side of an item that was added or came back (line end %j)", newline => {
    const tight = (content: string) => content.replaceAll(/\n\n(#+ )/gu, "\n$1").replaceAll("\n", newline);
    const base = tight(doc("a 1 2 | b 3")), added = tight(doc("a 1 4 2 | b 3")), edited = tight(doc("a 1 2 | b 3", { 3: "Edited." }));
    expect(merged(base, added, edited)).toBe(tight(doc("a 1 4 2 | b 3", { 3: "Edited." }))
      .replace(`${newline}### Entry 4`, `${newline}${newline}### Entry 4`).replace(`${newline}### Entry 2`, `${newline}${newline}### Entry 2`));
    expect(merged(base, tight(doc("a 2 | b 3", { 2: "Two." })), tight(doc("a 1 2 | b 3", { 1: "Edited." })))).toBe(tight(doc("a 1 2 | b 3", { 1: "Edited.", 2: "Two." }))
      .replace(`${newline}### Entry 1`, `${newline}${newline}### Entry 1`).replace(`${newline}### Entry 2`, `${newline}${newline}### Entry 2`));
  });

  it("end as the one copy that changed the end does, and start with an item when no text stands above it", () => {
    const top = "", base = doc("a 1", { top });
    expect(merged(base, base.trimEnd(), doc("a 1", { top, a: "Edited." }))).toBe(doc("a 1", { top, a: "Edited." }).trimEnd());
    expect(merged("", doc("a 1", { top }), doc("b 2", { top }))).toMatch(/^## Goal [ab]\n[\s\S]*Its text\.\n$/u);
  });

  it("stay CRLF where every document is, for what is added too", () => {
    const crlf = (content: string) => content.replaceAll("\n", "\r\n");
    const result = merged(crlf(doc("a 1 | last")), crlf(doc("a 1 2 | last", { top: "# Direction\n\nA note.\n\nMore." })), crlf(doc("a 1 | b | last 3", { top: "# Order\n\nA note." })));
    expect(result.replaceAll("\r\n", "")).not.toContain("\n");
    expect(outline(result)).toBe("a 1 2 | b | last 3");
    expect(result.startsWith("# Order\r\n\r\nA note.\r\n\r\nMore.\r\n\r\n## Goal a")).toBe(true);
  });
});

describe("an outcome that one copy removed", () => {
  const reason = "- _Why here:_ First, by far.\n- _By:_ `2027-02-28`\n- _Done when:_ it is\n  done";

  it("comes back whole, with no entry under it, when the other copy edited it", () => {
    expect(merged(doc("a 1 | b | c 2"), doc("a 1 | c 2"), doc("a 1 | b | c 2", { b: reason }))).toBe(doc("a 1 | b | c 2", { b: reason }));
    expect(merged(doc("a 1 | b 3 | c 2"), doc("a 1 | c 2"), doc("a 1 | b 3 | c 2", { b: reason }))).toBe(doc("a 1 | b | c 2", { b: reason }));
  });

  it.each([
    { change: "added an entry there", other: doc("a 1 | b 3 4 | c 2", { b: reason }), result: doc("a 1 | b 4 | c 2", { b: reason }) },
    { change: "edited one there", other: doc("a 1 | b 3 | c 2", { b: reason, 3: "Edited." }), result: doc("a 1 | b 3 | c 2", { b: reason, 3: "Edited." }) },
    { change: "moved one there", other: doc("a | b 3 1 | c 2", { b: reason }), result: doc("a | b 1 | c 2", { b: reason }) },
  ])("comes back whole when that copy took its entries out with it and the other $change", ({ other, result }) => {
    expect(merged(doc("a 1 | b 3 | c 2", { b: reason }), doc("a 1 | c 2"), other)).toBe(result);
  });

  it("comes back beside the entry it was turned into, which has a new ID, when the other copy added an entry under it", () => {
    const turned = `${doc("a 1")}\n${entry("9", reason).replace("Entry 9", "Goal b")}\n\n${entry("2")}\n`;
    const result = merged(doc("a 1 | b 2", { b: reason }), turned, doc("a 1 | b 2 3", { b: reason }));
    expect(outline(result)).toBe("a 1 9 2 | b 3");
    expect(items(result).map(({ bytes }) => bytes)).toEqual(expect.arrayContaining([outcome("b", reason), entry("9", reason).replace("Entry 9", "Goal b"), entry("3")]));
  });

  it("leaves the entries where its removal put them, unless the other copy moved them too", () => {
    const base = doc("a 1 | b 2 3 | c 4"), top = "# Direction";
    expect(merged(base, doc("a 1 2 3 | c 4"), doc("a 1 | b 2 3 | c 4", { 2: "Edited." }))).toBe(doc("a 1 2 3 | c 4", { 2: "Edited." }));
    expect(merged(base, doc("a 1 2 3 | c 4"), doc("a 1 | b 2 3 | c 4", { b: "Edited." }))).toBe(doc("a 1 2 3 | b | c 4", { b: "Edited." }));
    expect(outline(merged(base, doc("a 1 2 | c 4 3"), doc("a 1 2 | b 3 | c 4", { top })))).toBe("a 1 2 | c 4 3");
    expect(outline(merged(base, doc("b 2 3 | c 4 1"), doc("top 2 | a 1 | b 3 | c 4")))).toBe("top 2 | b 3 | c 4 1");
  });

  it("stays removed when nobody edited it and nothing ends up under it", () => {
    const top = "# Direction";
    expect(merged(doc("a 1 | b 2 | c 3"), doc("a 1 | c 3"), doc("a 1 | b 2 | c 3", { top }))).toBe(doc("a 1 | c 3", { top }));
    expect(merged(doc("a 1 | b 2 | c 3"), doc("a 1 | c 3"), doc("a 1 2 | b | c 3"))).toBe(doc("a 1 | c 3"));
  });
});

describe("where an item stands", () => {
  it("is where the copy that moved an outcome has it, with every entry that the other copy left or put under it", () => {
    expect(merged(doc("a 1 2 | b 3 | c 4"), doc("c 4 | a 1 2 | b 3"), doc("a 1 | b 3 | c 5 4 2", { 4: "Edited." }))).toBe(doc("c 5 4 2 | a 1 | b 3", { 4: "Edited." }));
    expect(merged(doc("top 6 | a 1 | b 2 | last 3"), doc("top 6 | b 2 | a 1 | last 3"), doc("top 6 | a 1 | b 2 7 | last 3"))).toBe(doc("top 6 | b 2 7 | a 1 | last 3"));
  });

  it.each([
    { what: "an entry", base: "a 1 2 3 | b 4 5", current: "a 1 3 | b 4 2 5", incoming: "a 3 1 2 | b 4 5", result: "a 3 1 | b 4 2 5" },
    { what: "an entry that served no outcome", base: "top 1 | a 2 3 | last 4", current: "a 2 1 3 | last 4", incoming: "top 1 | a 2 | last 3 4", result: "a 2 1 | last 3 4" },
    { what: "an entry that loses its outcome", base: "a 1 2 | b 3 | last 4 5", current: "a 2 | b 3 | last 4 1 5", incoming: "b 3 | a 1 2 | last 5 4", result: "b 3 | a 2 | last 5 4 1" },
  ])("is the place under another outcome, or under none, that one copy gave it: $what", ({ base, current, incoming, result }) => {
    expect(merged(doc(base), doc(current), doc(incoming))).toBe(doc(result));
  });

  it.each([
    { what: "different outcomes", base: "a 1 | b 2 | c 3 | d 4", current: "a | b 2 | c 3 1 | d 4", incoming: "a | b 2 1 | c 3 | d 4", result: "a | b 2 1 | c 3 | d 4" },
    { what: "an outcome and the last list", base: "a 1 | b 2 | last 3", current: "a | b 2 | last 1 3", incoming: "a | b 1 2 | last 3", result: "a | b 1 2 | last 3" },
    { what: "an outcome and the space above the first", base: "a 1 | b 2", current: "top 1 | a | b 2", incoming: "a | b 2 1", result: "a | b 2 1" },
    { what: "the space above the first and the last list", base: "a 1 2 | last 3", current: "a 2 | last 3 1", incoming: "top 1 | a 2 | last 3", result: "top 1 | a 2 | last 3" },
  ])("is one place where both copies moved an entry apart, an outcome before none and the smaller ID first: $what", ({ base, current, incoming, result }) => {
    expect(merged(doc(base), doc(current), doc(incoming))).toBe(doc(result));
    expect(merged("", doc(current), doc(incoming))).toBe(doc(result));
  });

  it("is where each copy moved an entry of an outcome that one of them removed, and the outcome stays removed", () => {
    expect(merged(doc("a 1 | b 2 3 | c 5 | d"), doc("a 1 2 | c 5 | d 3"), doc("a 1 | b 2 | c 3 5 | d"))).toBe(doc("a 1 2 | c 3 5 | d"));
    expect(merged(doc("a 1 | b 2 | c 3 | d 4"), doc("a 1 | c 3 | d 4 2"), doc("a 1 | b | c 2 3 | d 4"))).toBe(doc("a 1 | c 2 3 | d 4"));
    expect(merged(doc("a 1 | b 2 | c 3"), doc("a 1 | c 3 | last 2"), doc("a 1 2 | b | c 3"))).toBe(doc("a 1 2 | c 3 | last"));
  });

  it.each([
    { what: "two moves with an unmoved item between them", base: "a 1 2 3 4 5", current: "a 2 1 3 4 5", incoming: "a 1 2 3 5 4", result: "a 2 1 3 5 4" },
    { what: "a swap of neighbors beside a move of one of them", base: "a 1 2 3 4 5", current: "a 1 3 2 4 5", incoming: "a 1 2 4 5 3", result: "a 1 2 4 5 3" },
    { what: "neighbors swapped in both copies", base: "a 1 2 3 | b 4", current: "a 1 3 2 | b 4", incoming: "a 1 3 2 | b 4 5", result: "a 1 3 2 | b 4 5" },
    { what: "three items that both copies put in one gap in different orders", base: "a 1 2 | b 7 8 9", current: "a 1 9 7 8 2 | b", incoming: "a 1 8 9 7 2 | b", result: "a 1 8 9 7 2 | b" },
    { what: "outcomes that both copies moved", base: "a 1 | b 2 | c 3 | d 4 | e 5", current: "b 2 | a 1 | c 3 | d 4 | e 5", incoming: "a 1 | b 2 | c 3 | e 5 | d 4", result: "b 2 | a 1 | c 3 | e 5 | d 4" },
  ])("keeps the moves of both copies as one order: $what", ({ base, current, incoming, result }) => {
    expect(merged(doc(base), doc(current), doc(incoming))).toBe(doc(result));
  });

  it.each([
    { what: "each moved an entry on its own side of it", base: "a 1 2 3 4 5", removed: "a 2 1 4 5", edited: "a 1 2 3 5 4", result: "a 2 1 3 5 4" },
    { what: "the same with the sides exchanged", base: "a 1 2 3 4 5", removed: "a 1 2 5 4", edited: "a 2 1 3 4 5", result: "a 2 1 3 5 4" },
    { what: "the entry before it has the greatest ID", base: "a 9 1 2 3 4 5", removed: "a 1 2 9 4 5", edited: "a 9 1 2 3 5 4", result: "a 1 2 9 3 5 4" },
    { what: "each moved an outcome", base: "9 | 1 | 2 | 3 | 4 | 5", removed: "1 | 2 | 9 | 4 | 5", edited: "9 | 1 | 2 | 3 | 5 | 4", result: "1 | 2 | 9 | 3 | 5 | 4" },
    { what: "the copy that removed it alone moved one there and added one below", base: "a 1 2 3 4", removed: "a 3 5 2 4", edited: "a 1 2 3 4", result: "a 1 3 5 2 4", item: "1" },
  ])("keeps the moves beside an item that one copy removed and the other edited, and asks a person to look: $what", ({ base, removed, edited, result, item = "3" }) => {
    const texts = { [item]: "Edited." }, asked = "# Direction\n\nA note.\n\n- _Order confirmed:_ `unconfirmed`";
    expect(wholeMerged(doc(base), doc(removed), doc(edited, texts))).toBe(doc(result, { ...texts, top: asked }));
  });
});

describe("the blank lines beside an item that moved", () => {
  /** take the blank lines above every heading out, and put one back above those named */
  const tight = (content: string, newline: string, ...apart: string[]) => apart.reduce((text, heading) => text.replace(`\n${heading}\n`, `\n\n${heading}\n`),
    content.replaceAll(/\n\n(#+ )/gu, "\n$1")).replaceAll("\n", newline);

  it.each(newlines.flatMap(newline => [
    { newline, what: "within its outcome", moved: "a 2 1 3 | b 4 | last 5", apart: ["### Entry 1", "### Entry 2"] },
    { newline, what: "to the end of its outcome", moved: "a 2 3 1 | b 4 | last 5", apart: ["### Entry 1", "## Goal b"] },
    { newline, what: "to another outcome", moved: "a 2 3 | b 1 4 | last 5", apart: ["### Entry 1", "### Entry 4"] },
    { newline, what: "to the end of the document", moved: "a 2 3 | b 4 | last 5 1", apart: ["### Entry 1"] },
    { newline, what: "with its entries, which keep theirs", moved: "b 4 | a 1 2 3 | last 5", apart: ["## Goal b", "### Entry 4", "## Goal a"] },
  ]))("are one on each side wherever it lands, and all others stay: $what (line end $newline)", ({ newline, moved, apart }) => {
    const top = "# Direction", base = "a 1 2 3 | b 4 | last 5";
    expect(merged(tight(doc(base), newline), tight(doc(moved), newline), tight(doc(base, { top }), newline))).toBe(tight(doc(moved, { top }), newline, ...apart));
  });
});

describe("when the merged order was confirmed", () => {
  const [day, later, latest] = ["2026-12-01", "2026-12-10", "2026-12-20"];
  const line = (value: string) => `- _Order confirmed:_ \`${value}\``;
  /** a document that was confirmed on a day, or never */
  const on = (outline: string, value?: string, texts: Texts = {}) => doc(outline, { top: ["# Direction", ...value === undefined ? [] : [line(value)]].join("\n\n"), ...texts });
  const read = (content: string) => readOrderConfirmed(content, DIRECTION_CONFIG);
  const base = "a 1 2 3 | b 4 | last 5";

  it.each([
    { what: "each moved an entry", current: "a 2 1 3 | b 4 | last 5", incoming: "a 1 2 3 4 | b | last 5" },
    { what: "each added an entry", current: "a 1 2 3 6 | b 4 | last 5", incoming: "a 1 2 3 | b 4 7 | last 5" },
    { what: "one moved an outcome and the other added one", current: "b 4 | a 1 2 3 | last 5", incoming: "a 1 2 3 | b 4 | c | last 5" },
    { what: "both moved one entry, to different outcomes", current: "a 2 3 | b 1 4 | last 5", incoming: "a 2 3 | b 4 | last 1 5" },
    { what: "both moved one, and one of them another", current: "a 2 1 3 | b 4 | last 5", incoming: "a 2 1 3 4 | b | last 5" },
  ])("is open when both copies changed the order apart: $what", ({ current, incoming }) => {
    expect(read(wholeMerged(on(base, day), on(current, later), on(incoming, latest)))).toBe("unconfirmed");
  });

  it("is the later day when both copies changed the order the same way", () => {
    expect(read(wholeMerged(on(base, day), on("a 2 1 3 | b 4 6 | last 5", later), on("a 2 1 3 | b 4 6 | last 5", latest)))).toBe(latest);
    expect(read(wholeMerged(on(base, day), on("a 2 1 3 | b 4 | last 5", day), on("a 2 1 3 | b 4 | last 5", later)))).toBe(later);
    expect(read(wholeMerged(on(base, day), on("a 2 1 3 | b 4 | last 5", latest), on("a 2 1 | b 4 | last 5", later)))).toBe(latest);
  });

  it("is open when an outcome or an edited entry came back, though neither copy changed the order", () => {
    expect(wholeMerged(on("a 1 | b", day), on("a 1", later), on("a 1 | b", day, { b: "Edited." }))).toBe(on("a 1 | b", "unconfirmed", { b: "Edited." }));
    expect(wholeMerged(on("a 1 | b", day), on("a 1", day), on("a 1 | b 2", later))).toBe(on("a 1 | b 2", "unconfirmed"));
    expect(wholeMerged(on("a 1 2", day), on("a 1", later), on("a 1 2", day, { 2: "Edited." }))).toBe(on("a 1 2", "unconfirmed", { 2: "Edited." }));
  });

  it("is open when both copies reorder, one takes an entry out and the other edits it, and the entry stays in its place", () => {
    expect(wholeMerged(on("a 1 2 3 4", day), on("a 4 1 3", later), on("a 1 2 4 3", latest, { 2: "Edited." }))).toBe(on("a 4 1 2 3", "unconfirmed", { 2: "Edited." }));
  });

  it.each([
    { what: "moved an entry", incoming: on("a 2 1 3 | b 4 | last 5", later) },
    { what: "added one", incoming: on("a 1 2 3 | b 4 6 | last 5", later) },
    { what: "confirmed the order", incoming: on(base, later) },
    { what: "took an entry out", incoming: on("a 1 2 | b 4 | last 5", later) },
  ])("stays open where a merge left it open in one copy and the other $what", ({ incoming }) => {
    expect(read(wholeMerged(on(base, day), on(base, "unconfirmed", { 1: "Edited." }), incoming))).toBe("unconfirmed");
  });

  it("is settled by a day given to the question that both copies found, unless the other copy changed the order", () => {
    expect(read(wholeMerged(on(base, "unconfirmed"), on(base, later), on(base, "unconfirmed", { 1: "Edited." })))).toBe(later);
    expect(read(wholeMerged(on(base, "unconfirmed"), on(base, later), on("a 2 1 3 | b 4 | last 5", "unconfirmed")))).toBe("unconfirmed");
  });

  it.each([
    { what: "moved an entry in the file", changed: "a 2 1 3 | b 4 | last 5", value: later },
    { what: "moved one by command", changed: "a 2 1 3 | b 4 | last 5", value: day },
    { what: "only added one by command", changed: "a 1 2 3 | b 4 6 | last 5", value: day },
    { what: "only added an outcome by command", changed: "a 1 2 3 | b 4 | c | last 5", value: day },
    { what: "moved one between two places without an outcome", changed: "top 5 | a 1 2 3 | b 4 | last", value: day },
  ])("is what the one copy that changed the order says, though the other confirmed the old one: $what", ({ changed, value }) => {
    expect(wholeMerged(on(base, day), on(changed, value), on(base, latest))).toBe(on(changed, value));
    expect(wholeMerged(on(base), on(changed), on(base, latest))).toBe(on(changed));
  });

  it("is what the copies made of it when neither changed the order, and taking an entry out is no change", () => {
    const edited = { 1: "Edited." }, less = "a 1 2 3 | b 4 | last";
    expect(wholeMerged(on(base, day), on(base, day, edited), on(less, day))).toBe(on(less, day, edited));
    expect(wholeMerged(on(base, day), on(base, later), on(less, day, edited))).toBe(on(less, later, edited));
    expect(wholeMerged(on(base, day), on(base, later), on(less, latest, edited))).toBe(on(less, latest, edited));
    expect(wholeMerged(on(base, day), on(base, undefined, edited), on(less, day))).toBe(on(less, undefined, edited));
    expect(wholeMerged(on(base, day), on(base), on(less, later))).toBe(on(less, later));
  });

  it("is open when no base tells what each copy changed", () => {
    expect(wholeMerged("", on("a 1", day), on("b 2", later))).toBe(on("a 1 | b 2", "unconfirmed"));
  });

  describe("on its line", () => {
    const top = (...parts: string[]) => ["# Direction", ...parts].join("\n\n");
    const written = (outline: string, text: string, texts: Texts = {}) => doc(outline, { ...texts, top: text });

    it.each(newlines)("stands where the copies have it, not at the end of the text (line end %j)", newline => {
      const crlf = (content: string) => content.replaceAll("\n", newline);
      expect(wholeMerged(crlf(written("a 1 2", top(line(day), "A note."))), crlf(written("a 2 1", top(line(later), "A note."))), crlf(written("a 1 2", top(line(day), "A new note.", "More.")))))
        .toBe(crlf(written("a 2 1", top(line(later), "A new note.", "More."))));
      expect(wholeMerged(crlf(written("a 1", `${top("A note.")}\n${line(day)}`)), crlf(written("a 1", `${top("A note.")}\n${line(later)}`)), crlf(written("a 1", `${top("A new note.")}\n${line(day)}`))))
        .toBe(crlf(written("a 1", `${top("A new note.")}\n${line(later)}`)));
    });

    it("stands where one copy moved it, and in the higher place when both did", () => {
      const base = written("a 1", top("One.", "Two.", line(day)));
      expect(wholeMerged(base, written("a 1", top("One.", line(day), "Two.")), written("a 1", top("One.", "Two.", line(later)), { 1: "Edited." }))).toBe(written("a 1", top("One.", line(later), "Two."), { 1: "Edited." }));
      expect(wholeMerged(base, written("a 1", top("One.", line(day), "Two.")), written("a 1", top(line(later), "One.", "Two.")))).toBe(written("a 1", top(line(later), "One.", "Two.")));
    });

    it("stands where the one copy that has it does, and at the end when a merge asks and neither has it", () => {
      expect(wholeMerged(written("a 1 2", top("A note.")), written("a 1 2", top(line(day), "A note.")), written("a 1 2", top("A note.", "More."), { 1: "Edited." }))).toBe(written("a 1 2", top(line(day), "A note.", "More."), { 1: "Edited." }));
      expect(wholeMerged(written("a 1 2", top("A note.")), written("a 2 1", top("A note.")), written("a 1 2 3", top("A note.")))).toBe(written("a 2 1 3", top("A note.", line("unconfirmed"))));
      expect(wholeMerged(written("a 1 2", ""), written("a 2 1", ""), written("a 1 2 3", ""))).toBe(written("a 2 1 3", line("unconfirmed")));
    });

    it("stays below text that the other copy put above it, and above text put below", () => {
      const base = written("a 1", top("A note.", line(day)));
      expect(wholeMerged(base, written("a 1", top("A note.", line(day), "Below.")), written("a 1", top("Above.", "A note.", line(later))))).toBe(written("a 1", top("Above.", "A note.", line(later), "Below.")));
      expect(wholeMerged(base, written("a 1", top(line(day))), written("a 1", top("A note.", line(later))))).toBe(written("a 1", top(line(later))));
    });

    it("keeps the comments beside it, those of both copies when they changed them apart", () => {
      const beside = (value: string, comment: string) => written("a 1", top(`${line(value)} <!-- ${comment} -->`)), edited = (content: string) => content.replace("Its text.", "Edited.");
      expect(wholeMerged(beside(day, "all of us"), beside(later, "all of us"), edited(beside(day, "all of us")))).toBe(edited(beside(later, "all of us")));
      expect(wholeMerged(beside(day, "old"), beside(later, "one"), beside(day, "two"))).toBe(beside(later, "one --> <!-- two"));
      expect(wholeMerged(written("a 1 2", top()), written("a 2 1", top()), written("a 1 2", top(`${line(later)} <!-- why -->`)))).toBe(written("a 2 1", top("<!-- why -->")));
      const open = `${line(day)} <!-- over\ntwo lines -->`;
      expect(wholeMerged(written("a 1", top(open)), written("a 1", top(open.replace(day, later))), written("a 1", top(open), { 1: "Edited." }))).toBe(written("a 1", top(line(later), "<!-- over\ntwo lines -->"), { 1: "Edited." }));
    });

    it("never stands inside a comment, where nobody would read it", () => {
      const noted = written("a 1", top("<!-- one\ntwo\nthree -->\nSeen.", line(day))), other = written("a 1", top("Other.", line(day)));
      const { content } = merge("", noted, other);
      expect(content).toBe(noted);
      const between = written("a 1", top("Other.", line(day), "More."));
      for (const [current, incoming] of [[other, noted], [between, noted], [noted, between]] as const) expect(read(mergeOnce("", current, incoming).content)).toBe(day);
    });

    it("keeps words that are no day when the copy that wrote them is the one that counts", () => {
      const words = `- _Order confirmed:_ soon,\n  we hope`;
      expect(wholeMerged(written("a 1", top(line(day))), written("a 1", top(words)), written("a 1", top(line(day)), { 1: "Edited." }))).toBe(written("a 1", top(words), { 1: "Edited." }));
    });

    it("leaves the lines of a clash over the text beside it counted in the whole base document", () => {
      for (const [parts, start] of [[(note: string) => top(line(day), note), 4], [(note: string) => top(note, line(day)), 2]] as const) {
        const result = merge(written("a 1", parts("Base.")), written("a 1", parts("Current.")), written("a 1", parts("Incoming.")));
        expect(result.content).toBe(written("a 1", parts("Current.")));
        expect(result.conflicts).toMatchObject([{ location: { kind: "hunk", start, end: start + 1 }, base: "Base." }]);
      }
    });
  });
});

describe("IDs that the merge cannot tell apart", () => {
  it("are refused when two outcomes or two entries share one, or an item has none", () => {
    for (const broken of [doc("a 1 1"), doc("a | a 1"), "### Entry\n"]) {
      expect(() => mergeOnce(doc("a 1"), doc("a 1 2"), broken)).toThrow("Entries need distinct managed IDs before merge");
    }
  });

  it("lose neither item when one copy has an outcome and the other an entry with the same ID", () => {
    const name = "- _Id:_ `aaaaaaaa`", base = doc("a 1"), current = doc("a 1 2");
    const incoming = ["# Direction", "", "### Goal a", "", name, "", entry("1"), ""].join("\n");
    const result = mergeOnce(base, current, incoming);
    expect(result).toMatchObject({ content: current, wholeRecord: { base, current, incoming } });
    const copies = [result.wholeRecord?.current ?? "", result.wholeRecord?.incoming ?? ""];
    const held = copies.flatMap(items);
    expect(held.filter(({ id }) => id === "aaaaaaaa").map(({ item }) => item?.role).sort()).toEqual(["entry", "outcome"]);
    expect(held.map(({ id }) => id)).toEqual(expect.arrayContaining(["11111111", "22222222"]));
  });
});
