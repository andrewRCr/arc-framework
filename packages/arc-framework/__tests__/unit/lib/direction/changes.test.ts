/** what one version of a direction document changed, item by item, from two texts of it */
import { describe, expect, it } from "vitest";
import { compareDirections, describeUnreadable } from "../../../../src/lib/direction/changes.js";
import type { DirectionChange } from "../../../../src/lib/direction/history-schema.js";
import { entryText, outcomeText } from "../../../helpers/direction-document.js";

const GOAL = outcomeText("aaaaaaaa", "Goal"), OTHER = outcomeText("bbbbbbbb", "Other goal"), LAST = "## No outcome\n\n";
const E = Object.fromEntries([1, 2, 3, 4].map(n => [n, entryText(`e000000${n}`, `Entry ${n}`)])) as Record<1 | 2 | 3 | 4, string>;
const text = (...items: string[]): string => `# Direction\n\n${items.join("")}`;
const entry = (n: number) => ({ role: "entry", id: `e000000${n}`, title: `Entry ${n}` });
const named = (n: number) => ({ id: `e000000${n}`, title: `Entry ${n}` });
const goal = { id: "aaaaaaaa", title: "Goal" }, other = { id: "bbbbbbbb", title: "Other goal" };
/** each change in short: what it is, and of which item */
const brief = (changes: readonly DirectionChange[]): string[] => changes.map(change => change.kind === "document" ? "document" : `${change.kind} ${change.item.title}`);

describe("what left and what came", () => {
  it("gives an added item with its place and its text", () => {
    expect(compareDirections(text(GOAL, E[1]), text(GOAL, E[1], E[2]))).toEqual([{ kind: "added", item: entry(2),
      to: { number: 2, group: "under-outcome", outcome: goal, follows: named(1) }, after: E[2].trimEnd() }]);
  });

  it("gives a removed item with the place it had and what it said", () => {
    const said = entryText("e0000002", "Entry 2", ["a-unit"], "- _Why here:_ It was next.\n") + "More words.\n\n";
    expect(compareDirections(text(E[1], said, E[3]), text(E[1], E[3]))).toEqual([{ kind: "removed", item: entry(2),
      from: { number: 2, group: "above-outcomes", outcome: null, follows: named(1) }, before: said.trimEnd(), removal: null }]);
  });

  it("gives every item of a first document as added, and every item of one that was emptied as removed", () => {
    expect(brief(compareDirections("", text(GOAL, E[1])))).toEqual(["added Goal", "added Entry 1", "document"]);
    expect(brief(compareDirections(text(GOAL, E[1]), ""))).toEqual(["removed Goal", "removed Entry 1", "document"]);
  });

  it("takes an outcome that became an entry for another item", () => {
    expect(brief(compareDirections(text(GOAL), text(GOAL.replace("## ", "### "))))).toEqual(["added Goal", "removed Goal"]);
  });
});

describe("what moved", () => {
  it("is the one item that went past the others", () => {
    expect(compareDirections(text(E[1], E[2], E[3], E[4]), text(E[4], E[1], E[2], E[3]))).toEqual([{ kind: "moved", item: entry(4),
      from: { number: 4, group: "above-outcomes", outcome: null, follows: named(3) }, to: { number: 1, group: "above-outcomes", outcome: null, follows: null } }]);
  });

  it("is both of two neighbors that swapped", () => {
    expect(brief(compareDirections(text(E[1], E[2], E[3]), text(E[2], E[1], E[3])))).toEqual(["moved Entry 2", "moved Entry 1"]);
  });

  it("is every item that one of several equally long runs leaves out", () => {
    expect(brief(compareDirections(text(E[1], E[2], E[3], E[4]), text(E[3], E[4], E[1], E[2])))).toEqual([3, 4, 1, 2].map(n => `moved Entry ${n}`));
  });

  it("is no item whose number alone changed as others came and left", () => {
    expect(brief(compareDirections(text(E[1], E[2], E[3]), text(E[4], E[2], E[3])))).toEqual(["added Entry 4", "removed Entry 1"]);
  });

  it("is an entry that stands under another outcome, also when its neighbors are the same", () => {
    expect(compareDirections(text(GOAL, E[1], OTHER), text(GOAL, OTHER, E[1]))).toEqual([{ kind: "moved", item: entry(1),
      from: { number: 1, group: "under-outcome", outcome: goal, follows: null }, to: { number: 1, group: "under-outcome", outcome: other, follows: null } }]);
    expect(compareDirections(text(E[1], GOAL), text(GOAL, LAST, E[1]))).toEqual([{ kind: "moved", item: entry(1),
      from: { number: 1, group: "above-outcomes", outcome: null, follows: null }, to: { number: 1, group: "last-list", outcome: null, follows: null } }]);
  });

  it("is an outcome alone when its entries went with it", () => {
    const third = outcomeText("cccccccc", "Third goal");
    expect(compareDirections(text(GOAL, E[1], OTHER, E[2], third), text(OTHER, E[2], third, GOAL, E[1]))).toEqual([{ kind: "moved", item: { role: "outcome", ...goal },
      from: { number: 1, group: "outcomes", outcome: null, follows: null }, to: { number: 3, group: "outcomes", outcome: null, follows: { id: "cccccccc", title: "Third goal" } } }]);
  });

  it("is every entry that an outcome leaves to the last list as it goes", () => {
    expect(brief(compareDirections(text(GOAL, E[1], E[2]), text(LAST, E[1], E[2])))).toEqual(["moved Entry 1", "moved Entry 2", "removed Goal"]);
  });
});

describe("what an item says", () => {
  const written = (fields: string, prose = ""): string => text(entryText("e0000001", "Entry 1", ["one-unit"], fields) + prose, E[2]);

  it("gives a new title with the old one", () => {
    expect(compareDirections(text(GOAL, E[1]), text(GOAL.replace("Goal", "Clear goal"), E[1])))
      .toEqual([{ kind: "title", item: { role: "outcome", id: "aaaaaaaa", title: "Clear goal" }, before: "Goal", after: "Clear goal" }]);
  });

  it("gives each field that changed, was set or was taken out, and no other", () => {
    const why = "- _Why here:_ First.\n";
    expect(compareDirections(written(why), written("- _Why here:_ Second,\n  on two lines.\n"))).toEqual([{ kind: "field", item: entry(1), field: "Why here", before: "First.", after: "Second, on two lines." }]);
    expect(compareDirections(written(why), written(""))).toEqual([{ kind: "field", item: entry(1), field: "Why here", before: "First.", after: null }]);
    expect(compareDirections(written(why), written(why).replace("`one-unit`", "`one-unit`, `two-unit`"))).toEqual([{ kind: "field", item: entry(1), field: "Work", before: "`one-unit`", after: "`one-unit`, `two-unit`" }]);
    expect(compareDirections(text(GOAL), text(outcomeText("aaaaaaaa", "Goal", "- _By:_ `2027-02-28`\n")))).toMatchObject([{ kind: "field", field: "By", before: null, after: "2027-02-28" }]);
  });

  it("gives a field that belongs to the other sort of item", () => {
    expect(compareDirections(written(""), written("- _By:_ soon\n"))).toEqual([{ kind: "field", item: entry(1), field: "By", before: null, after: "soon" }]);
  });

  it("gives the text beside the fields", () => {
    expect(compareDirections(written("", "First words.\n\n"), written("", "Other words.\n\n"))).toEqual([{ kind: "text", item: entry(1), before: "First words.", after: "Other words." }]);
    expect(compareDirections(written(""), written("- _Why here:_ Now.\n", "Words.\n\n")).map(({ kind }) => kind)).toEqual(["field", "text"]);
  });

  it("gives all of an item's text when only a comment on a field's line or the line's form changed", () => {
    const [plain, noted] = ["- _Why here:_ Now.\n", "- _Why here:_ Now. <!-- ask Bo -->\n"].map(why => written(why)) as [string, string];
    expect(compareDirections(plain, noted)).toEqual([{ kind: "text", item: entry(1), before: expect.stringMatching(/^### Entry 1[^]*Now\.$/u), after: expect.stringMatching(/^### Entry 1[^]*ask Bo -->$/u) }]);
  });

  it("gives a changed Work comment along with a title and field edit", () => {
    const before = entryText("e0000001", "Entry 1", ["one-unit"]).replace("`one-unit`", "`one-unit` <!-- first approval\n  for the work -->");
    const after = before.replace("Entry 1", "New name").replace("one-unit", "two-unit").replace("first approval", "approval revoked");
    const changes = compareDirections(text(before), text(after));
    expect(changes.map(({ kind }) => kind)).toEqual(["title", "field", "text"]);
    expect(changes[2]).toMatchObject({ before: expect.stringContaining("first approval\n  for the work -->"),
      after: expect.stringContaining("approval revoked\n  for the work -->") });
  });

  it("ignores a rewritten ID line and a blank line inside an item", () => {
    const before = entryText("e0000001", "Entry 1", ["one-unit"]);
    expect(compareDirections(text(before), text(before.replace("- _Id:_ ", "- _Id:_  ").replace("- _Work:_", "\n- _Work:_")))).toEqual([]);
  });

  it("gives a move and an edit of one item apart", () => {
    expect(brief(compareDirections(text(E[1], E[2], E[3]), text(E[2], E[3], E[1].replace("Entry 1", "New name"))))).toEqual(["moved New name", "title New name"]);
  });
});

describe("the text of no item", () => {
  it("is one change, whatever changed in it", () => {
    const dated = (day: string, note: string): string => `# Direction\n\n- _Order confirmed:_ \`${day}\`\n\n${E[1]}## No outcome\n\n${note}\n\n${E[2]}`;
    expect(compareDirections(dated("2026-12-01", "Loose ends."), dated("2026-12-30", "Small things."))).toEqual([{ kind: "document",
      before: "# Direction\n\n- _Order confirmed:_ `2026-12-01`\n\nLoose ends.", after: "# Direction\n\n- _Order confirmed:_ `2026-12-30`\n\nSmall things." }]);
  });

  it("holds neither the last list's own heading nor the blank lines between items", () => {
    expect(brief(compareDirections(text(E[1]), text(E[1], LAST, E[2])))).toEqual(["added Entry 2"]);
    expect(compareDirections(text(E[1], E[2]), text(E[1], "\n\n", E[2]))).toEqual([]);
  });
});

describe("a text that cannot be read", () => {
  it.each([
    ["a value that does not fit its field", text(entryText("e0000001", "Entry 1", [], "- _Work:_ a-unit\n")), /Entry e0000001.*Work/u],
    ["an ID that two items share", text(E[1], E[1]), /^Two items have the ID e0000001\.$/u],
    ["an item without an ID", text("### Entry\n"), /^An item has no ID\.$/u],
  ])("says so for %s", (_, content, reason) => { expect(describeUnreadable(content)).toMatch(reason); });

  it("is not one with no item in it", () => {
    for (const content of ["", "# Direction\n\n## No outcome\n", text(GOAL, E[1])]) expect(describeUnreadable(content)).toBeUndefined();
  });
});
