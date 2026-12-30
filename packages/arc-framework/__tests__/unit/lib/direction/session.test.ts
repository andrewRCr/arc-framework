/** what a session's start shows of the project's order */
import { describe, expect, it } from "vitest";
import type { DirectionRead } from "../../../../src/lib/direction/read-direction.js";
import { describeUnitPlace, SessionDirectionSchema, type DirectionLine } from "../../../../src/lib/direction/session.js";
import { keyedReference, OwnerIdentitySchema, RecordVersionSchema, type RecordReference } from "../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { parseListText } from "../../../../src/lib/store/kinds/entry-list.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";

const conflict = (key: string): RecordReference =>
  keyedReference(OwnerIdentitySchema.parse({ type: "project", name: "project" }), "project-vector/conflict-record", key);
const entry = (id: string, names: readonly string[], why = "") => `### Work ${id}\n\n- _Id:_ \`${id}\`\n`
  + `${names.length === 0 ? "" : `- _Work:_ ${names.map(name => `\`${name}\``).join(", ")}\n`}${why === "" ? "" : `- _Why here:_ ${why}\n`}\n`;

/** a document as the store returns it, with an open conflict on each item named */
function readable(content: string, inConflict: readonly string[] = []): Extract<DirectionRead, { kind: "readable" }> {
  const parsed = parseListText(content, DIRECTION_CONFIG);
  if (!parsed.success) throw new Error(parsed.error);
  return { kind: "readable", list: parsed.data, version: RecordVersionSchema.parse("e1:0123456789abcdef"),
    conflicts: new Map(inConflict.map(id => [id, [conflict(id)]])) };
}

function lineFor(read: DirectionRead, unit: string): DirectionLine | null {
  const line = describeUnitPlace(read, unit);
  if (line !== null) assertSchemaAccepts(SessionDirectionSchema, { lines: [line] });
  return line;
}

describe("where a session's design unit stands in the order", () => {
  it("is the first entry that names it, by its place among all entries, with how many others name it", () => {
    const content = "## No outcome\n\n" + entry("d0000001", ["one"]) + "## Goal\n\n- _Id:_ `aaaaaaaa`\n\n" + entry("a0000001", [])
      + entry("a0000002", ["other", "one"], "It comes\n  first.") + entry("a0000003", ["one"]) + entry("a0000004", ["ones"]);
    expect(lineFor(readable(content), "one")).toEqual({ kind: "entry", document: "project", place: 2, entries: 5, title: "Work a0000002",
      reason: "It comes first.", others: 2 });
    expect(lineFor(readable(content), "ones")).toEqual({ kind: "entry", document: "project", place: 4, entries: 5, title: "Work a0000004",
      reason: null, others: 0 });
  });

  it("is in no entry when none names it", () => {
    const unnamed = { kind: "unnamed", document: "project", unit: "one" };
    expect(lineFor(readable(entry("a0000001", ["other"])), "one")).toEqual(unnamed);
    expect(lineFor(readable("## Goal\n\n- _Id:_ `aaaaaaaa`\n"), "one")).toEqual(unnamed);
  });

  it("is nothing without a document, and with one that holds no item", () => {
    expect(lineFor({ kind: "absent" }, "one")).toBeNull();
    expect(lineFor(readable("# Direction: the project's order\n"), "one")).toBeNull();
  });

  it("is the failure and its repair when the document cannot be read", () => {
    const remedy = { text: "Repair the document.", argv: ["arc", "save"] };
    expect(lineFor({ kind: "unreadable", reason: "The document is broken.", remedy }, "one"))
      .toEqual({ kind: "failed", document: "project", condition: "The document is broken.", remedy });
  });

  it("passes over an entry in conflict, which still counts as naming the unit", () => {
    const content = entry("a0000001", ["one"]) + entry("a0000002", ["one"]) + entry("a0000003", ["two"]);
    expect(lineFor(readable(content, ["a0000001"]), "one")).toMatchObject({ kind: "entry", place: 2, entries: 3, title: "Work a0000002", others: 1 });
    expect(lineFor(readable(content, ["a0000003"]), "one")).toMatchObject({ place: 1, others: 1 });
  });

  it("does not say that no entry names it when only entries in conflict do, and names what settles the first", () => {
    const content = entry("a0000001", ["two"]) + entry("a0000002", ["one"]) + entry("a0000003", ["one"]);
    expect(lineFor(readable(content, ["a0000002", "a0000003"]), "one")).toEqual({ kind: "failed", document: "project",
      condition: "The project's order names `one` only in an entry with an unsettled conflict.",
      remedy: { text: expect.stringContaining("arc status --conflicts"), argv: ["arc", "status", "--conflicts", expect.stringContaining("a0000002")] } });
  });
});
