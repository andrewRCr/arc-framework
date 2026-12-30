/** the IDs that a save gives a list whose headings are its items: one for each outcome and each entry, kept while it stays
 * what it is */
import { describe, expect, it } from "vitest";
import { splitEntryList, type ListEntry } from "../../../../../src/lib/store/concurrency/entries.js";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { restoreWriteBackIds } from "../../../../../src/lib/store/projection/write-back-ids.js";

const reference = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md");
const newlines = ["\n", "\r\n"];

function items(content: string): ListEntry[] {
  return splitEntryList(content, DIRECTION_CONFIG).parts.filter(part => part.kind === "entry");
}
/** each item's heading and ID, in order */
const ids = (content: string) => items(content).map(({ bytes, id }) => [bytes.split(/\r?\n/u)[0], id]);
const restore = (base: string, content: string) => restoreWriteBackIds({ reference, base, content, grammar: DIRECTION_CONFIG }).content;
const item = (heading: string, id?: string, text = "Text.") => `${heading}\n\n${id === undefined ? "" : `- _Id:_ \`${id}\`\n\n`}${text}\n\n`;
const goal = item("## Goal", "aaaaaaaa"), one = item("### One", "11111111"), two = item("### Two", "22222222");

it("gives an ID to each item that has none, an outcome or an entry, and never one that another item has", () => {
  const draws = [0x11111111, 0xaaaaaaaa, 0xbbbbbbbb, 0xbbbbbbbb, 0xcccccccc].map(draw => draw / 0x100000000);
  const content = item("### Zero") + goal + one + item("## Second goal") + item("## No outcome") + item("### Last", "22222222");
  const stamped = stampEntryIds(content, DIRECTION_CONFIG, () => draws.shift() ?? 0);
  expect(ids(stamped)).toEqual([["### Zero", "bbbbbbbb"], ["## Goal", "aaaaaaaa"], ["### One", "11111111"], ["## Second goal", "cccccccc"], ["### Last", "22222222"]]);
  expect(stamped.replace("- _Id:_ `bbbbbbbb`\n", "").replace("- _Id:_ `cccccccc`\n", "")).toBe(content);
});

describe("two items with one ID in a file", () => {
  it.each([
    { kinds: "two entries", first: item("### One", "aaaaaaaa"), later: item("### Two", "aaaaaaaa") },
    { kinds: "two outcomes", first: goal, later: item("## Second goal", "aaaaaaaa") },
    { kinds: "an outcome, then an entry", first: goal, later: item("### One", "aaaaaaaa") },
    { kinds: "an entry, then an outcome", first: item("### One", "aaaaaaaa"), later: goal },
  ])("keep it on the first and take a new one on the later ($kinds)", ({ first, later }) => {
    for (const base of ["", first]) {
      const [kept, renewed] = ids(restore(base, first + later));
      expect(kept?.[1]).toBe("aaaaaaaa");
      expect(renewed?.[1]).toMatch(/^[0-9a-f]{8}$/u);
      expect(renewed?.[1]).not.toBe("aaaaaaaa");
    }
  });

  it("are still two items when one was copied under another outcome", () => {
    const second = item("## Second goal", "bbbbbbbb"), base = goal + one + second, content = goal + one + second + one;
    const restored = restore(base, content), [, original, , copy] = items(restored);
    expect(original).toMatchObject({ id: "11111111", item: { role: "entry", outcome: "aaaaaaaa" } });
    expect(copy).toMatchObject({ item: { role: "entry", outcome: "bbbbbbbb" } });
    expect(copy?.id).not.toBe("11111111");
    expect(copy?.bytes.replace(copy.id ?? "", "11111111")).toBe(original?.bytes);
  });
});

describe("an item whose ID line was deleted", () => {
  it.each(newlines)("gets its old ID back by its text, or else by its heading, an outcome or an entry (line end %j)", newline => {
    const second = item("## Second goal", "bbbbbbbb"), base = goal + one + second + two;
    const content = item("## Goal") + item("### One", undefined, "Another text.") + item("## Second goal", undefined, "Its new text.") + item("### Two");
    expect(ids(restore(base.replaceAll("\n", newline), content.replaceAll("\n", newline))))
      .toEqual([["## Goal", "aaaaaaaa"], ["### One", "11111111"], ["## Second goal", "bbbbbbbb"], ["### Two", "22222222"]]);
  });

  it("gets none that the base gives to an item of the other kind, whatever they share", () => {
    expect(ids(restore(item("## Same", "aaaaaaaa"), item("### Same")))).toEqual([["### Same", undefined]]);
    expect(ids(restore(item("### Same", "aaaaaaaa"), item("## Same")))).toEqual([["## Same", undefined]]);
  });

  it("gets none when two items of the file could be it", () => {
    expect(ids(restore(goal + one, goal + item("### One") + item("### One")))).toEqual([["## Goal", "aaaaaaaa"], ["### One", undefined], ["### One", undefined]]);
  });
});

describe("an item whose heading changed level since the base", () => {
  it.each([
    { change: "an outcome to an entry", base: item("## Goal", "bbbbbbbb") + item("## Name", "aaaaaaaa") + one, content: item("## Goal", "bbbbbbbb") + item("### Name", "aaaaaaaa") + one },
    { change: "an entry to an outcome", base: item("## Goal", "bbbbbbbb") + item("### Name", "aaaaaaaa") + one, content: item("## Goal", "bbbbbbbb") + item("## Name", "aaaaaaaa") + one },
  ])("gets a new ID, and every other item keeps its own ($change)", ({ base, content }) => {
    const restored = restore(base, content), renewed = items(restored)[1]?.id ?? "";
    expect(renewed).toMatch(/^[0-9a-f]{8}$/u);
    expect(["aaaaaaaa", "bbbbbbbb", "11111111"]).not.toContain(renewed);
    expect(restored.replace(renewed, "aaaaaaaa")).toBe(content);
    expect(restore(base, content)).toBe(restored);
  });

  it("keeps its ID when there is no base to compare with, or when the base does not have that ID", () => {
    const content = item("### Name", "aaaaaaaa") + one;
    expect(restore("", content)).toBe(content);
    expect(restore(two, content)).toBe(content);
  });

  it("gets a new ID after a repeated one is settled, so neither item takes the other's place", () => {
    const base = item("## Name", "aaaaaaaa") + one, restored = ids(restore(base, item("### Name", "aaaaaaaa") + item("## Name", "aaaaaaaa") + one));
    expect(new Set([...restored.map(([, id]) => id), "aaaaaaaa"]).size).toBe(4);
    expect(restored[2]).toEqual(["### One", "11111111"]);
  });
});
