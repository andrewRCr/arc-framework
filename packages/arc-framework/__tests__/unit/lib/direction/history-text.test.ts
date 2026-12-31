/** the history of a direction document in text: who changed what, with what each text said before and after */
import { expect, it } from "vitest";
import type { DirectionChange, DirectionVersion, ItemPlace } from "../../../../src/lib/direction/history-schema.js";
import { renderDirectionHistory } from "../../../../src/lib/direction/history-text.js";

const saved = { commit: `0123456789${"a".repeat(30)}`, author: "ann@example.test", date: "2026-12-01T12:00:00.000Z" };
const first = { role: "entry" as const, id: "a0000001", title: "First" }, goal = { role: "outcome" as const, id: "aaaaaaaa", title: "Goal" };
const at = (number: number, place: Partial<ItemPlace> = {}): ItemPlace => ({ number, group: "under-outcome", outcome: { id: "aaaaaaaa", title: "Goal" }, follows: null, ...place });
const print = (...versions: DirectionVersion[]): string[] => renderDirectionHistory({ schemaVersion: 1, mode: "direction-history", state: "read", id: null, versions }, "project").split("\n");
/** the lines of one version's changes, below the line that names it */
const lines = (...changes: DirectionChange[]): string[] => print({ kind: "changed", ...saved, changes }).slice(1);

it("names each version by its date, its maker and its commit, with a blank line between two", () => {
  const change: DirectionChange = { kind: "title", item: first, before: "One", after: "First" };
  expect(print({ kind: "changed", ...saved, changes: [change] }, { kind: "unreadable", ...saved, author: "bo", reason: "An item has no ID." })).toEqual([
    "2026-12-01 by ann@example.test, commit 0123456789", "  Renamed entry a0000001", "    was: One", "    now: First", "",
    "2026-12-01 by bo, commit 0123456789", "  This version cannot be read as a direction document. An item has no ID."]);
});

it.each([
  ["ann@0b9c1f6e-7d98-420a-9604-e2a67c09e48d", "ann"], ["ann@example.test", "ann@example.test"], ["unknown", "unknown"],
])("names the maker %s as %s, without the ID of the machine", (author, named) => {
  expect(print({ kind: "unreadable", ...saved, author, reason: "An item has no ID." })[0]).toBe(`2026-12-01 by ${named}, commit 0123456789`);
});

it("says where an item was added and what it said", () => {
  expect(lines({ kind: "added", item: first, to: at(2, { follows: { id: "b0000002", title: "Second" } }), after: "### First\n\n- _Id:_ `a0000001`" }))
    .toEqual(['  Added entry "First" (a0000001) at 2, under "Goal" after "Second"', "    | ### First", "    |", "    | - _Id:_ `a0000001`"]);
});

it("says where an item stood when it left, what it said, and how it left when that was recorded", () => {
  const removed = { kind: "removed" as const, item: first, from: at(1), before: "### First" };
  expect(lines({ ...removed, removal: { kind: "folded", reason: "It went into Second" } }))
    .toEqual(['  Removed entry "First" (a0000001) from 1, first under "Goal"', "    folded: It went into Second", "    | ### First"]);
  expect(lines({ ...removed, removal: null })).toEqual(['  Removed entry "First" (a0000001) from 1, first under "Goal"', "    | ### First"]);
});

it.each<[string, ItemPlace, ItemPlace]>([
  ['from 3, first above every outcome to 4, in the last list after "Second"', at(3, { group: "above-outcomes", outcome: null }), at(4, { group: "last-list", outcome: null, follows: { id: "b0000002", title: "Second" } })],
  ['from 1, first among the outcomes to 2, after "Other"', at(1, { group: "outcomes", outcome: null }), at(2, { group: "outcomes", outcome: null, follows: { id: "bbbbbbbb", title: "Other" } })],
])("says that an item moved %s", (words, from, to) => {
  expect(lines({ kind: "moved", item: goal, from, to })).toEqual([`  Moved outcome "Goal" (aaaaaaaa) ${words}`]);
});

it("gives a field as it was and as it is, and says so when there was none or is none", () => {
  const field = { kind: "field" as const, item: first, field: "Why here" };
  expect(lines({ ...field, before: "Then.", after: "Now." }, { ...field, before: null, after: "Now." }, { ...field, before: "Then.", after: null })).toEqual([
    '  Changed Why here of entry "First" (a0000001)', "    was: Then.", "    now: Now.",
    '  Set Why here of entry "First" (a0000001)', "    now: Now.",
    '  Cleared Why here of entry "First" (a0000001)', "    was: Then."]);
});

it("gives only the lines that differ of a longer text", () => {
  expect(lines({ kind: "text", item: first, before: "Same.\nOld one.\nOld two.\nEnd.", after: "Same.\nNew one.\nEnd." }, { kind: "document", before: "# Direction", after: "# Direction\n\n- _Order confirmed:_ `2026-12-01`" })).toEqual([
    '  Changed the text of entry "First" (a0000001)', "    was:", "    | Old one.", "    | Old two.", "    now:", "    | New one.",
    "  Changed the document's own text", "    now:", "    |", "    | - _Order confirmed:_ `2026-12-01`"]);
});

it("says when a version is compared with one further back, since the one before it cannot be read", () => {
  expect(print({ kind: "changed", ...saved, pastUnreadable: true, changes: [{ kind: "title", item: first, before: "One", after: "First" }] })[1])
    .toBe("  The version before it cannot be read, so this is what changed since the last one that can be.");
});

it("says that nobody has written an order when there is no version, as the order's other displays do", () => {
  expect(print()).toEqual([expect.stringMatching(/^No direction is written yet\. /u)]);
});
