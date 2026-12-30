/** the order of a direction document's items, and the place that each one has in it */
import { expect, it } from "vitest";
import { readOrder } from "../../../../src/lib/direction/order.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { parseListText } from "../../../../src/lib/store/kinds/entry-list.js";

function order(content: string) {
  const parsed = parseListText(content, DIRECTION_CONFIG);
  if (!parsed.success) throw new Error(parsed.error);
  return readOrder(parsed.data).map(({ outcome, entries }) => ({ outcome: outcome === null ? null : `${outcome.place} ${outcome.item.title}`,
    entries: entries.map(({ place, item }) => `${place} ${item.title}`) }));
}

it("numbers outcomes among themselves and entries through the whole document, those with no outcome among them", () => {
  expect(order("### Zero\n\n## Goal\n\n### One\n\n### Two\n\n## Empty\n\n## Goal\n\n### Three\n\n## No outcome\n\n### Four\n")).toEqual([
    { outcome: null, entries: ["1 Zero"] },
    { outcome: "1 Goal", entries: ["2 One", "3 Two"] },
    { outcome: "2 Empty", entries: [] },
    { outcome: "3 Goal", entries: ["4 Three"] },
    { outcome: null, entries: ["5 Four"] },
  ]);
});

it("puts the last list last, wherever its heading stands", () => {
  expect(order("## No outcome\n\n### Two\n\n## Goal\n\n### One\n\n## No outcome\n\n### Three\n")).toEqual([
    { outcome: "1 Goal", entries: ["1 One"] },
    { outcome: null, entries: ["2 Two", "3 Three"] },
  ]);
});

it("is empty for a document that holds no item", () => {
  expect(order("# Direction\n\nA note.\n\n## No outcome\n\nWhat serves none.\n")).toEqual([]);
});
