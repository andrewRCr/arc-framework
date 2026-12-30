/** two changed copies of a list whose headings are its items: what each item says, which items remain and where they stand */
import { describe, expect, it } from "vitest";
import type { TextConflictRecord } from "../../../../../src/lib/store/conflict.js";
import { splitEntryList, type ListEntry } from "../../../../../src/lib/store/concurrency/entries.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import type { MergeTextResult } from "../../../../../src/lib/store/concurrency/line-merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";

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
function merged(base: string, current: string, incoming: string): string {
  const { content, conflicts } = merge(base, current, incoming);
  expect(conflicts).toEqual([]);
  return content;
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

describe("IDs that the merge cannot tell apart", () => {
  it("are refused when two outcomes or two entries share one, or an item has none", () => {
    for (const broken of [doc("a 1 1"), doc("a | a 1"), "### Entry\n"]) {
      expect(() => mergeOnce(doc("a 1"), doc("a 1 2"), broken)).toThrow("Entries need distinct managed IDs before merge");
    }
  });

  it("lose neither item when one copy has an outcome and the other an entry with the same ID", () => {
    const name = "- _Id:_ `aaaaaaaa`", result = merged(doc("a 1"), doc("a 1 2"), `# Direction\n\n### Goal a\n\n${name}\n\n${entry("1")}\n`);
    expect(items(result).filter(({ id }) => id === "aaaaaaaa").map(({ item }) => item?.role).sort()).toEqual(["entry", "outcome"]);
    expect(items(result).map(({ id }) => id)).toEqual(expect.arrayContaining(["11111111", "22222222"]));
  });
});
