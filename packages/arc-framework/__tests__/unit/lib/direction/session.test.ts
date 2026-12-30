/** what a session's start shows of the project's order */
import { describe, expect, it } from "vitest";
import type { DirectionRead } from "../../../../src/lib/direction/read-direction.js";
import { describeUnitPlace, findFirstReady, readSessionDirection, SessionDirectionSchema, type DirectionLine } from "../../../../src/lib/direction/session.js";
import { keyedReference, OwnerIdentitySchema, recordReferences, RecordVersionSchema, type RecordReference } from "../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { parseListText } from "../../../../src/lib/store/kinds/entry-list.js";
import { listLifecycleIndex, type LifecycleEntry } from "../../../../src/lib/store/lifecycle-index.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { createProject } from "./project-fixture.js";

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
  if (line !== null) assertSchemaAccepts(SessionDirectionSchema, { lines: [line], first: [] });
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

/** the project's units as the sweep's listing holds them */
async function unitsOf({ store }: Pick<ReturnType<typeof createProject>, "store">): Promise<readonly LifecycleEntry[]> {
  const listed = lifecycleSuccess(await listLifecycleIndex(store));
  if (listed.status !== "complete" || listed.missed) throw new Error("Expected a complete listing");
  return listed.index.entries();
}

describe("the units that the order puts first and nothing holds back", () => {
  it("are up to three, in the order, each once under the first entry that names it", async () => {
    const project = createProject();
    for (const name of ["one", "two", "three", "four"]) await project.add(name, "planned");
    const content = "## No outcome\n\n" + entry("d0000001", ["four"]) + "## Goal\n\n- _Id:_ `aaaaaaaa`\n\n" + entry("a0000001", ["two", "one"], "It comes first.")
      + entry("a0000002", ["one"]) + entry("a0000003", []) + entry("a0000004", ["two", "three"]);
    expect(await findFirstReady(readable(content), await unitsOf(project))).toEqual([
      { unit: "two", place: 1, title: "Work a0000001", reason: "It comes first." },
      { unit: "one", place: 1, title: "Work a0000001", reason: "It comes first." },
      { unit: "three", place: 4, title: "Work a0000004", reason: null }]);
  });

  it("leave out a unit that is started, parked, paused, provisional or shipped, and a name that fits no unit", async () => {
    const project = createProject();
    for (const standing of ["designing", "building", "landing", "parked", "provisional", "shipped", "planned"] as const) await project.add(standing, standing);
    await project.pause(await project.add("paused", "planned"));
    const names = ["designing", "building", "landing", "parked", "provisional", "shipped", "paused", "missing", "planned"];
    const found = await findFirstReady(readable(names.map((name, index) => entry(`a000000${index}`, [name])).join("")), await unitsOf(project));
    expect(found.map(({ unit }) => unit)).toEqual(["planned"]);
    expect(project.reads).toEqual([]);
  });

  it("leave out a unit that waits, and one whose dependency the listing lacks", async () => {
    const project = createProject();
    await project.add("done", "shipped");
    await project.add("open", "building");
    await project.add("waits", "planned", { dependsOn: ["done", "open"] });
    await project.add("gone", "shipped");
    await project.add("lacks", "planned", { dependsOn: ["gone"] });
    await project.add("free", "planned", { dependsOn: ["done"] });
    const units = await unitsOf(project), read = readable(entry("a0000001", ["waits", "lacks", "free"]));
    const first = async (listed: readonly LifecycleEntry[]) => (await findFirstReady(read, listed)).map(({ unit }) => unit);
    expect(await first(units)).toEqual(["lacks", "free"]);
    expect(await first(units.filter(unit => unit.reference.owner.name !== "gone"))).toEqual(["free"]);
  });

  it("are taken from no entry in conflict, and from the next that names them", async () => {
    const project = createProject();
    for (const name of ["one", "two"]) await project.add(name, "planned");
    const content = entry("a0000001", ["one", "two"]) + entry("a0000002", ["two"]);
    expect(await findFirstReady(readable(content, ["a0000001"]), await unitsOf(project))).toEqual([{ unit: "two", place: 2, title: "Work a0000002", reason: null }]);
  });
});

describe("a session with nothing in hand", () => {
  const document = recordReferences["project-vector/direction"](OwnerIdentitySchema.parse({ type: "project", name: "project" }));
  async function project(content: string | undefined) {
    const made = createProject();
    await made.add("one", "planned");
    if (content !== undefined) await made.seed(document, content);
    const units = await unitsOf(made), counted = createCountingStore(made.store);
    return { ...made, units, counted };
  }

  it("shows the list and no line, from one read of the document", async () => {
    const { units, counted } = await project(entry("a0000001", ["one"]));
    expect(assertSchemaAccepts(SessionDirectionSchema, await readSessionDirection(counted.store, null, units)))
      .toEqual({ lines: [], first: [{ unit: "one", place: 1, title: "Work a0000001", reason: null }] });
    expect(counted.observations()).toEqual([{ operation: "read", input: { reference: document } }]);
  });

  it.each([["without a document", undefined], ["when the order names no unit that is ready", entry("a0000001", ["other"])]] as const)("shows nothing %s", async (_name, content) => {
    const { units, counted } = await project(content);
    expect(await readSessionDirection(counted.store, null, units)).toBeNull();
    expect(counted.observations()).toHaveLength(1);
  });

  it("shows no list without a complete listing of the units", async () => {
    const { counted } = await project(entry("a0000001", ["one"]));
    expect(await readSessionDirection(counted.store, null)).toBeNull();
  });

  it("shows why the document cannot be read, with or without a listing", async () => {
    const { store, units } = await project(entry("a0000001", ["one"]));
    const stored = [...store.state.records.values()].find(({ reference }) => reference.kind === document.kind);
    if (stored === undefined) throw new Error("Expected a stored document");
    stored.content = "### Work\n\n- _Work:_ one\n";
    const expected = { lines: [expect.objectContaining({ kind: "failed", document: "project" })], first: [] };
    expect(await readSessionDirection(store, null, units)).toEqual(expected);
    expect(await readSessionDirection(store, null)).toEqual(expected);
  });
});
