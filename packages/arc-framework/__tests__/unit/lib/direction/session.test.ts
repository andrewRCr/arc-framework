/** what a session's start shows of the project's order and of a person's own */
import { describe, expect, it } from "vitest";
import { compileDirectionOrientation } from "../../../../src/commands/agenda/direction.js";
import type { DirectionRead } from "../../../../src/lib/direction/read-direction.js";
import { describeUnitPlace, findFirstReady, readSessionDirection, SessionDirectionSchema, type DirectionLine } from "../../../../src/lib/direction/session.js";
import { keyedReference, OwnerIdentitySchema, recordReferences, RecordVersionSchema, type RecordReference } from "../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { parseListText } from "../../../../src/lib/store/kinds/entry-list.js";
import { listLifecycleIndex, type LifecycleEntry } from "../../../../src/lib/store/lifecycle-index.js";
import { directionConflict, fileConflicts } from "../../../helpers/direction-document.js";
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

function lineFor(read: DirectionRead, unit: string, document: "personal" | "project" = "project"): DirectionLine | null {
  const line = describeUnitPlace(document, read, unit);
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

describe("where it stands in a person's own order", () => {
  it("is the first entry that names it, as in the project's", () => {
    const content = entry("a0000001", ["other"]) + entry("a0000002", ["one"], "It comes first.") + entry("a0000003", ["one"]);
    expect(lineFor(readable(content), "one", "personal")).toEqual({ kind: "entry", document: "personal", place: 2, entries: 3, title: "Work a0000002", reason: "It comes first.", others: 1 });
  });

  it("is nothing when no entry names it, since the person's order need not hold every unit", () => {
    expect(lineFor(readable(entry("a0000001", ["other"])), "one", "personal")).toBeNull();
    expect(lineFor({ kind: "absent" }, "one", "personal")).toBeNull();
  });

  it("is what to settle when only an entry in conflict names it, and the failure when the document cannot be read", () => {
    expect(lineFor(readable(entry("a0000001", ["one"]), ["a0000001"]), "one", "personal")).toMatchObject({ kind: "failed", document: "personal",
      condition: "Your own order names `one` only in an entry with an unsettled conflict." });
    const remedy = { text: "Repair the document." };
    expect(lineFor({ kind: "unreadable", reason: "The document is broken.", remedy }, "one", "personal")).toEqual({ kind: "failed", document: "personal", condition: "The document is broken.", remedy });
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
    expect(await findFirstReady([{ document: "project", read: readable(content) }], await unitsOf(project))).toEqual([
      { unit: "two", document: "project", place: 1, title: "Work a0000001", reason: "It comes first." },
      { unit: "one", document: "project", place: 1, title: "Work a0000001", reason: "It comes first." },
      { unit: "three", document: "project", place: 4, title: "Work a0000004", reason: null }]);
  });

  it("leave out a unit that is started, parked, paused, provisional or shipped, and a name that fits no unit", async () => {
    const project = createProject();
    for (const standing of ["designing", "building", "landing", "parked", "provisional", "shipped", "planned"] as const) await project.add(standing, standing);
    await project.pause(await project.add("paused", "planned"));
    const names = ["designing", "building", "landing", "parked", "provisional", "shipped", "paused", "missing", "planned"];
    const found = await findFirstReady([{ document: "project", read: readable(names.map((name, index) => entry(`a000000${index}`, [name])).join("")) }], await unitsOf(project));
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
    const first = async (listed: readonly LifecycleEntry[]) => (await findFirstReady([{ document: "project", read }], listed)).map(({ unit }) => unit);
    expect(await first(units)).toEqual(["lacks", "free"]);
    expect(await first(units.filter(unit => unit.reference.owner.name !== "gone"))).toEqual(["free"]);
  });

  it.each([{ names: [] }, { names: ["missing"] }, { names: ["shipped"] }])("skips readiness without a candidate in $names", async ({ names }) => {
    const project = createProject();
    await project.add("shipped", "shipped");
    await project.add("ready", "planned", { dependsOn: ["shipped"] });
    let reads = 0;
    const units = (await unitsOf(project)).map(unit => ({ ...unit, fields: { ...unit.fields,
      get dependsOn() { reads += 1; return unit.fields.dependsOn; } } }));
    expect(await findFirstReady([{ document: "project", read: readable(entry("a0000001", names)) }], units)).toEqual([]);
    expect(reads).toBe(0);
  });

  it("are taken from no entry in conflict, and from the next that names them", async () => {
    const project = createProject();
    for (const name of ["one", "two"]) await project.add(name, "planned");
    const content = entry("a0000001", ["one", "two"]) + entry("a0000002", ["two"]);
    expect(await findFirstReady([{ document: "project", read: readable(content, ["a0000001"]) }], await unitsOf(project))).toEqual([{ unit: "two", document: "project", place: 2, title: "Work a0000002", reason: null }]);
  });
});

describe("the units that two orders put first", () => {
  it("are the person's own and then the project's, three in all, each once under the first entry that names it", async () => {
    const project = createProject();
    for (const name of ["one", "two", "three", "four"]) await project.add(name, "planned");
    const units = await unitsOf(project), shared = { document: "project" as const, read: readable(["one", "two", "three", "four"].map((name, index) => entry(`a000000${index}`, [name])).join("")) };
    const own = (...names: readonly string[]) => ({ document: "personal" as const, read: readable(names.map((name, index) => entry(`b000000${index}`, [name])).join("")) });
    const first = async (...documents: Parameters<typeof findFirstReady>[0]) => (await findFirstReady(documents, units)).map(({ unit, document, place }) => `${document} ${place} ${unit}`);
    expect(await first(own("three"), shared)).toEqual(["personal 1 three", "project 1 one", "project 2 two"]);
    expect(await first(own("missing", "four", "three", "two", "one"), shared)).toEqual(["personal 2 four", "personal 3 three", "personal 4 two"]);
    expect(await first(own("missing"), shared)).toEqual(["project 1 one", "project 2 two", "project 3 three"]);
    expect(await first(own("two"))).toEqual(["personal 1 two"]);
  });
});

describe("a session of a person who keeps an order of their own", () => {
  const shared = recordReferences["project-vector/direction"](OwnerIdentitySchema.parse({ type: "project", name: "project" }));
  const own = recordReferences["user-vector/direction"](OwnerIdentitySchema.parse({ type: "person", name: "ada" }));
  const BROKEN = "### Work\n\n- _Work:_ one\n";
  /** the lines of a start on the unit `one`, or the list of a start with nothing in hand, over these documents */
  async function start(documents: { shared?: string; own?: string }, { unit = null, identity = "ada" }: { unit?: string | null; identity?: string | null } = {}) {
    const made = createProject();
    for (const name of ["one", "two"]) await made.add(name, "planned");
    for (const [reference, content] of [[shared, documents.shared], [own, documents.own]] as const) {
      if (content === undefined) continue;
      await made.seed(reference, entry("c0000001", ["two"]));
      const stored = [...made.store.state.records.values()].find(record => record.reference.kind === reference.kind);
      if (stored === undefined) throw new Error("Expected a stored document");
      stored.content = content;
    }
    const units = await unitsOf(made), counted = createCountingStore(made.store), read = await readSessionDirection(counted.store, unit, { identity, units });
    if (read !== null) assertSchemaAccepts(SessionDirectionSchema, read);
    return { lines: read?.lines.map(({ kind, document }) => `${document} ${kind}`) ?? [], first: read?.first.map(({ unit, document }) => `${document} ${unit}`) ?? [],
      reads: counted.observations().map(({ input }) => (input as { reference: RecordReference }).reference) };
  }

  it("has its line before the project's, and each stands without the other's document", async () => {
    const both = await start({ shared: entry("a0000001", ["one"]), own: entry("b0000001", ["one"]) }, { unit: "one" });
    expect(both).toEqual({ lines: ["personal entry", "project entry"], first: [], reads: [own, shared] });
    expect((await start({ own: entry("b0000001", ["one"]) }, { unit: "one" })).lines).toEqual(["personal entry"]);
    expect((await start({ shared: entry("a0000001", ["two"]) }, { unit: "one" })).lines).toEqual(["project unnamed"]);
    expect((await start({ shared: entry("a0000001", ["two"]), own: entry("b0000001", ["two"]) }, { unit: "one" })).lines).toEqual(["project unnamed"]);
  });

  it("keeps the other document's line, or its list, when one cannot be read", async () => {
    const good = entry("a0000001", ["one"]);
    expect((await start({ shared: good, own: BROKEN }, { unit: "one" })).lines).toEqual(["personal failed", "project entry"]);
    expect((await start({ shared: BROKEN, own: good }, { unit: "one" })).lines).toEqual(["personal entry", "project failed"]);
    expect(await start({ shared: good, own: BROKEN })).toMatchObject({ lines: ["personal failed"], first: ["project one"] });
    expect(await start({ shared: BROKEN, own: good })).toMatchObject({ lines: ["project failed"], first: ["personal one"] });
  });

  it("puts that person's units first with nothing in hand", async () => {
    expect(await start({ shared: entry("a0000001", ["one"]), own: entry("b0000001", ["two"]) })).toEqual({ lines: [], first: ["personal two", "project one"], reads: [own, shared] });
  });

  it("reads the project's order alone in a clone that knows nobody's name", async () => {
    expect(await start({ shared: entry("a0000001", ["one"]), own: entry("b0000001", ["one"]) }, { unit: "one", identity: null })).toEqual({ lines: ["project entry"], first: [], reads: [shared] });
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
    expect(assertSchemaAccepts(SessionDirectionSchema, await readSessionDirection(counted.store, null, { identity: null, units })))
      .toEqual({ lines: [], first: [{ unit: "one", document: "project", place: 1, title: "Work a0000001", reason: null }] });
    expect(counted.observations()).toEqual([{ operation: "read", input: { reference: document } }]);
  });

  it.each([["without a document", undefined], ["when the order names no unit that is ready", entry("a0000001", ["other"])]] as const)("shows nothing %s", async (_name, content) => {
    const { units, counted } = await project(content);
    expect(await readSessionDirection(counted.store, null, { identity: null, units })).toBeNull();
    expect(counted.observations()).toHaveLength(1);
  });

  it("shows no list without a complete listing of the units", async () => {
    const { counted } = await project(entry("a0000001", ["one"]));
    expect(await readSessionDirection(counted.store, null, { identity: null })).toBeNull();
  });

  it.each(["one", null])("shows a whole-order conflict beside the order for session subject %s", async unit => {
    const { store, units } = await project(entry("a0000001", ["one"]));
    await fileConflicts(store, directionConflict("whole"));
    const read = assertSchemaAccepts(SessionDirectionSchema, await readSessionDirection(store, unit, { identity: null, units }));
    const shown = JSON.stringify(compileDirectionOrientation({ ok: true, value: read }));
    expect(shown).toContain(unit === null ? "First in the order, not started" : "#1 of 1");
    expect(shown).toContain("Work a0000001");
    expect(shown).toContain("arc save --resolve project-vector/project/project/whole");
    expect(shown.match(/arc save --resolve/gu)).toHaveLength(1);
  });

  it.each(["one", null])("shows how to settle the empty current order for session subject %s", async unit => {
    const { store, units } = await project("# Direction\n\n## No outcome\n");
    await fileConflicts(store, directionConflict("whole"));
    const read = await readSessionDirection(store, unit, { identity: null, units });
    expect(read).toMatchObject({ lines: [{ document: "project", remedy: {
      text: expect.stringContaining("arc save --resolve project-vector/project/project/whole") as string } }], first: [] });
  });

  it("shows why the document cannot be read, with or without a listing", async () => {
    const { store, units } = await project(entry("a0000001", ["one"]));
    const stored = [...store.state.records.values()].find(({ reference }) => reference.kind === document.kind);
    if (stored === undefined) throw new Error("Expected a stored document");
    stored.content = "### Work\n\n- _Work:_ one\n";
    const expected = { lines: [expect.objectContaining({ kind: "failed", document: "project" })], first: [] };
    expect(await readSessionDirection(store, null, { identity: null, units })).toEqual(expected);
    expect(await readSessionDirection(store, null, { identity: null })).toEqual(expected);
  });
});
