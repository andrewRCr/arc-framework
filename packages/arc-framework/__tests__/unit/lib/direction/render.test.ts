/** the order as text: the layout of the block that the project view opens with, and of the whole document with its IDs */
import { describe, expect, it } from "vitest";
import { describeFlag, flagConflict, flagDocumentConflict, flagEntry, flagOutcome, flagUnconfirmed, flagUnnamedUnit } from "../../../../src/lib/direction/flags.js";
import { renderDirectionBlock, renderOrder } from "../../../../src/lib/direction/render.js";
import { DirectionSchema, type Direction, type DirectionEntry, type DirectionOutcome } from "../../../../src/lib/direction/schema.js";
import type { ParsedListEntry } from "../../../../src/lib/store/kinds/entry-list.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { directionConflict } from "../../../helpers/direction-document.js";

type Readable = Extract<Direction, { kind: "readable" }>;
const item = (place: number, id: string) => ({ id, version: `v1:${id}`, place, title: `Title ${id}`, fields: {}, flags: [] });
const outcome = (place: number, id: string, more: Partial<DirectionOutcome> = {}): DirectionOutcome => ({ ...item(place, id), counts: { now: 0, next: 0, later: 0 }, ...more });
const entry = (place: number, id: string, more: Partial<DirectionEntry> = {}): DirectionEntry => ({ ...item(place, id), label: "later", names: [], ...more });
const order = (groups: Readable["groups"], more: Partial<Readable> = {}): Direction =>
  assertSchemaAccepts(DirectionSchema, { kind: "readable", version: "v1:document", orderConfirmed: null, flags: [], groups, unnamed: { running: [], ready: 0 }, ...more });
const parsed = (id: string, more: Partial<ParsedListEntry> = {}): ParsedListEntry =>
  ({ kind: "entry", section: "", id, title: "Title", fields: {}, version: `v1:${id}`, bytes: "", separator: "", ...more });
const many = (count: number, from = 1): DirectionEntry[] => Array.from({ length: count }, (_, index) => entry(from + index, `a00000${String(index + 10)}`));

describe("the Direction block", () => {
  it("prints each outcome with its place, date and counts, then its entries with their places, labels, units and reasons, a blank line between them", () => {
    const text = renderDirectionBlock(order([
      { outcome: null, entries: [entry(1, "00000001", { label: "now", names: [{ name: "first", state: { kind: "in-design", priority: "P1" } }] })] },
      { outcome: outcome(1, "aaaaaaaa", { title: "Ready by spring", fields: { By: "2027-02-28", "Why here": "A deadline." }, counts: { now: 0, next: 1, later: 1 } }), entries: [
        entry(2, "a0000001", { title: "Teammates see a start", label: "next", fields: { "Why here": "So two people don't start\n  the same entry." }, names: [
          { name: "queue-lists", state: { kind: "waiting", priority: "P2", unmet: ["right-size", "shared-inbox"] } }, { name: "done", state: { kind: "shipped" } }] }),
        entry(3, "a0000002")] },
      { outcome: outcome(2, "bbbbbbbb"), entries: [] },
      { outcome: null, entries: [entry(4, "c0000001")] },
    ]));
    expect(text).toBe(["## Direction", "",
      "**No outcome yet**", "", "1. Title 00000001 · Now", "   `first` in design · P1", "",
      "**1. Ready by spring** · by 2027-02-28 · 0 Now, 1 Next, 1 Later", "",
      "2. Teammates see a start · Next", "   `queue-lists` waits on `right-size`, `shared-inbox` · P2", "   `done` shipped", "   So two people don't start the same entry.", "",
      "3. Title a0000002 · Later", "",
      "**2. Title bbbbbbbb** · 0 Now, 0 Next, 0 Later", "",
      "**No outcome yet**", "", "4. Title c0000001 · Later"].join("\n"));
  });

  it("prints the first ten entries of each outcome, then how many follow and the command that prints them", () => {
    const text = renderDirectionBlock(order([{ outcome: outcome(1, "aaaaaaaa"), entries: many(13) }, { outcome: outcome(2, "bbbbbbbb"), entries: many(11, 14) }, { outcome: null, entries: many(10, 25) }]));
    const places = [...text.matchAll(/^(\d+)\. /gmu)].map(([, place]) => Number(place)), run = (from: number) => Array.from({ length: 10 }, (_, index) => from + index);
    expect(places).toEqual([...run(1), ...run(14), ...run(25)]);
    expect(text).toContain("10. Title a0000019 · Later\n\n3 more entries. arc direction prints them all.\n\n**2. ");
    expect(text).toContain("1 more entry. arc direction prints them all.\n\n**No outcome yet**");
    expect(text.match(/more entr/gu)).toHaveLength(2);
  });

  it("still prints an entry past the tenth that is in conflict, since a person has to settle it", () => {
    const held = entry(12, "a0000099", { label: null, flags: [flagConflict(parsed("a0000099"), [directionConflict("one", "a0000099").reference])] });
    const text = renderDirectionBlock(order([{ outcome: outcome(1, "aaaaaaaa"), entries: [...many(11), held, ...many(2, 13)] }]));
    expect(text).toMatch(/^12\. Title a0000099 · In conflict\n {4}Flag: .*arc status --conflicts project-vector\/project\/project\/one/mu);
    expect(text).toContain("\n\n3 more entries. ");
  });

  it("puts each flag beside what it is about: the order first, a name in place of its state, and an item under it", () => {
    const goal = parsed("aaaaaaaa", { fields: { By: "2020-01-01" } }), work = parsed("a0000001");
    const nameFlags = flagEntry(work, { unsettled: new Map([["gone", "unmatched"]]), shipped: false }), itemFlags = flagEntry(work, { unsettled: new Map(), shipped: true });
    const lines = renderDirectionBlock(order([{ outcome: outcome(1, "aaaaaaaa", { flags: flagOutcome(goal, { entries: 1, today: "2026-12-30" }) }), entries: [
      entry(1, "a0000001", { fields: { "Why here": "A reason." }, names: [{ name: "gone", state: null }, { name: "one", state: { kind: "ready", priority: "P3" } }], flags: [...itemFlags, ...nameFlags] })] }],
    { flags: [flagUnconfirmed()] })).split("\n");
    expect(lines.slice(2)).toEqual([expect.stringMatching(/^Flag: .*arc direction confirm/u), "",
      "**1. Title aaaaaaaa** · 0 Now, 0 Next, 0 Later", expect.stringMatching(/^Flag: Its date has passed\. .*arc entry edit aaaaaaaa/u), "",
      "1. Title a0000001 · Later", expect.stringMatching(/^ {3}Flag: `gone` fits no design unit\. .*arc direction check gone/u), "   `one` ready · P3", "   A reason.",
      expect.stringMatching(/^ {3}Flag: All of its work has shipped\. .*arc direction tidy/u)]);
  });

  it("prints an item in conflict as that, with the units it names and no state", () => {
    const conflicts = [directionConflict("one", "a0000001").reference];
    const text = renderDirectionBlock(order([{ outcome: outcome(1, "aaaaaaaa", { flags: [flagConflict(parsed("aaaaaaaa"), conflicts)] }),
      entries: [entry(1, "a0000001", { label: null, names: [{ name: "one", state: null }], flags: [flagConflict(parsed("a0000001"), conflicts)] })] }]));
    expect(text).toMatch(/^\*\*1\. Title aaaaaaaa\*\* · In conflict · 0 Now, 0 Next, 0 Later\nFlag: /mu);
    expect(text).toMatch(/^1\. Title a0000001 · In conflict\n {3}`one`\n {3}Flag: /mu);
  });

  it("closes with each unit that runs in no entry and how many ready ones are in none, and with nothing when there are neither", () => {
    const groups = [{ outcome: null, entries: [entry(1, "a0000001")] }], running = ["one", "two"].map(name => ({ name, flags: [flagUnnamedUnit(name)] }));
    const closing = (unnamed: Readable["unnamed"]) => renderDirectionBlock(order(groups, { unnamed })).split("1. Title a0000001 · Later")[1];
    expect(closing({ running, ready: 3 })?.split("\n")).toEqual(["", "", "**In no entry**", "",
      expect.stringMatching(/^- Flag: `one` is running.*arc route --to project-direction/u), expect.stringMatching(/^- Flag: `two` is running/u), "- 3 ready design units"]);
    expect(closing({ running: [], ready: 1 })).toBe("\n\n**In no entry**\n\n- 1 ready design unit");
    expect(closing({ running: [], ready: 0 })).toBe("");
  });

  it("is one line without an order: how to start one, or why it cannot be read and how to repair it", () => {
    const absent = renderDirectionBlock({ kind: "absent" }), unreadable = renderDirectionBlock({ kind: "unreadable", condition: "Its text\nis damaged", remedy: { text: "Repair it." } });
    expect(absent).toMatch(/^## Direction\n\nNo direction is written yet\. [^\n]*arc route --to project-direction [^\n]*--template[^\n]*$/u);
    expect(unreadable).toBe("## Direction\n\nThe project's direction cannot be read. Its text is damaged. Repair it.");
  });
});

describe("the whole order", () => {
  it("cuts nothing and gives each item's ID and version", () => {
    const text = renderOrder(order([{ outcome: outcome(1, "aaaaaaaa"), entries: [...many(12), entry(13, "a0000099", { id: null })] }]), { versions: true });
    expect(text).toMatch(/^\*\*1\. Title aaaaaaaa\*\* · 0 Now, 0 Next, 0 Later · aaaaaaaa v1:aaaaaaaa$/mu);
    expect(text).toMatch(/^12\. Title a0000021 · Later · a0000021 v1:a0000021$/mu);
    expect(text).toMatch(/^13\. Title a0000099 · Later · no ID v1:a0000099$/mu);
    expect(text).not.toContain("more entr");
  });
});

describe("what a flag says is wrong", () => {
  it("is one sentence for each thing that ARC can detect", () => {
    const conflicts = [directionConflict("one").reference], misplaced = [{ field: "Work", value: "`one`" }];
    const unsettled = new Map([["gone", "unmatched"], ["two", "ambiguous"], ["bad", "unreadable"]] as const);
    const found = [...flagOutcome(parsed("aaaaaaaa", { fields: { By: "2020-01-01" }, misplaced }), { entries: 0, today: "2026-12-30" }),
      ...flagEntry(parsed("a0000001", { misplaced: [{ field: "By", value: "soon" }] }), { unsettled, shipped: true }),
      flagConflict(parsed("a0000001"), conflicts), flagDocumentConflict(conflicts), flagUnnamedUnit("one"), flagUnconfirmed()];
    expect(found.map(flag => [flag.code, describeFlag(flag)])).toEqual([
      ["work-on-outcome", "It names work, which does nothing on an outcome."], ["by-passed", "Its date has passed."], ["outcome-empty", "No entry stands beneath it."],
      ["all-shipped", "All of its work has shipped."], ["name-unmatched", "`gone` fits no design unit."], ["name-ambiguous", "More than one open design unit has the name `two`."],
      ["name-unreadable", "The record of design unit `bad` cannot be read."], ["outcome-field-on-entry", "It has a field that belongs to an outcome."],
      ["conflict", "Two versions of it clash."], ["conflict", "The document has a conflict that belongs to no item shown here."],
      ["unit-in-no-entry", "`one` is running and no entry names it."], ["order-unconfirmed", "Nobody has confirmed the order since a merge changed it."]]);
  });

  it("names the commands that show and settle a conflict of the whole document", () => {
    const flag = flagDocumentConflict([directionConflict("one").reference, directionConflict("two").reference]);
    expect(flag).toMatchObject({ code: "conflict", about: { kind: "order" }, remedy: { argv: ["arc", "status", "--conflicts", "project-vector/project/project/one"] } });
    for (const key of ["one", "two"]) for (const command of ["arc status --conflicts", "arc save --resolve"]) expect(flag.remedy.text).toContain(`${command} project-vector/project/project/${key}`);
  });
});
