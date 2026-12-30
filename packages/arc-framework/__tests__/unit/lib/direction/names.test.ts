/** the design unit that a name on a `Work` line fits, where that unit stands, and the words that say so */
import { describe, expect, it } from "vitest";
import { describeUnitState, readNames } from "../../../../src/lib/direction/names.js";
import { UnitStateSchema, type UnitState } from "../../../../src/lib/direction/schema.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../../../src/lib/errand/identity-record.js";
import { createClashDouble } from "../../../helpers/store/clash-double.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { seedPausedCompletedWorkUnit } from "../../../helpers/store/paused-completed-work-unit.js";
import { createProject, type Standing } from "./project-fixture.js";

type Project = ReturnType<typeof createProject>;

async function readOne(project: Project, name: string, store?: Store) {
  return (await readNames([name], await project.read(store))).get(name);
}

/** record a name that the unit had before, as a rename leaves it */
function formerly(project: Project, unit: StoreRecord, name: string): void { project.stored(unit).formerSlugs.push(SlugSchema.parse(name)); }

describe("the unit a name fits", () => {
  it("is the open one, over a shipped one of the same name", async () => {
    const project = createProject();
    await project.add("reused", "shipped");
    await project.add("reused", "designing");
    expect(await readOne(project, "reused")).toEqual({ state: { kind: "in-design", priority: "P3" } });
  });

  it("is a shipped one when none is open", async () => {
    const project = createProject();
    await project.add("reused", "shipped");
    await project.add("reused", "shipped");
    expect(await readOne(project, "reused")).toEqual({ state: { kind: "shipped" } });
  });

  it("is none when nothing has the name", async () => {
    const project = createProject();
    await project.add("other", "designing");
    expect(await readOne(project, "missing")).toEqual({ unsettled: "unmatched" });
  });

  it("is not settled between two open ones", async () => {
    const project = createProject(), first = await project.add("first", "designing"), second = await project.add("second", "planned");
    const store = createClashDouble(project.store, { slug: "shared", holders: [first.reference, second.reference] });
    expect(await readOne(project, "shared", store)).toEqual({ unsettled: "ambiguous" });
  });

  it("is not settled while a record with the name cannot be read, though a shipped unit has it too", async () => {
    const project = createProject();
    await project.add("broken", "shipped");
    const stored = project.stored(await project.add("broken", "designing"));
    stored.content = stored.content.replace("`Planning`", "`Dreaming`");
    expect(await readOne(project, "broken")).toEqual({ unsettled: "unreadable" });
  });

  it.each([false, true])("is none for a name that an open unit gave up in a rename (a shipped unit has it: %s)", async shipped => {
    const project = createProject();
    if (shipped) await project.add("former", "shipped");
    formerly(project, await project.add("current", "building"), "former");
    expect(await readOne(project, "former")).toEqual({ unsettled: "unmatched" });
  });

  it("is none for a name that two open units gave up", async () => {
    const project = createProject();
    for (const name of ["first", "second"]) formerly(project, await project.add(name, "building"), "former");
    expect(await readOne(project, "former")).toEqual({ unsettled: "unmatched" });
  });

  it("is none for a cohort's name and for an Errand's", async () => {
    const project = createProject(), cohort = OwnerIdentitySchema.parse({ type: "cohort", name: "grouped" });
    await project.seed(recordReferences["cohort/document"](cohort), "# Cohort: grouped\n\n**Purpose:** Hold a group together.\n");
    const errand = TransientIdentityRecordV3Schema.parse({ version: 3, slug: "small-fix", claimId: "a".repeat(32), createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z", kind: "errand", purpose: "errand", owner: "test-user", intent: "Fix", branch: "chore/small-fix", state: "open", savedHead: null,
      changeRequest: null, origin: "description", originEntry: null });
    await project.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "small-fix" })), serializeTransientIdentityRecord(errand), { kind: "active" });
    const readings = await readNames(["grouped", "small-fix"], await project.read());
    expect([...readings]).toEqual([["grouped", { unsettled: "unmatched" }], ["small-fix", { unsettled: "unmatched" }]]);
  });
});

describe("where a unit stands", () => {
  const rows: { at: Standing; state: UnitState; words: string }[] = [
    { at: "provisional", state: { kind: "not-planned", priority: "P1" }, words: "not planned yet · P1" },
    { at: "planned", state: { kind: "ready", priority: "P1" }, words: "ready · P1" },
    { at: "designing", state: { kind: "in-design", priority: "P1" }, words: "in design · P1" },
    { at: "landing", state: { kind: "landing", priority: "P1" }, words: "landing · P1" },
    { at: "parked", state: { kind: "parked", priority: "P1" }, words: "parked · P1" },
    { at: "shipped", state: { kind: "shipped" }, words: "shipped" },
  ];
  it.each(rows)("is $state.kind for a unit that is $at", async ({ at, state, words }) => {
    const project = createProject();
    await project.add("one", at, { priority: "P1" });
    expect(await readOne(project, "one")).toEqual({ state });
    expect(describeUnitState(assertSchemaAccepts(UnitStateSchema, state))).toBe(words);
  });

  it("is waiting on each dependency that is not met, by the name its record gives", async () => {
    const project = createProject();
    await project.add("done", "shipped");
    await project.add("open", "building");
    formerly(project, await project.add("current", "building"), "former");
    await project.add("one", "planned", { priority: "P2", dependsOn: ["open", "done", "former"] });
    const state = { kind: "waiting", priority: "P2", unmet: ["open", "former"] };
    expect(await readOne(project, "one")).toEqual({ state });
    expect(describeUnitState(assertSchemaAccepts(UnitStateSchema, state))).toBe("waits on `open`, `former` · P2");
  });

  it("is ready when a dependency that it names by a former name has shipped", async () => {
    const project = createProject();
    formerly(project, await project.add("current", "shipped"), "former");
    await project.add("one", "planned", { dependsOn: ["former"] });
    expect(await readOne(project, "one")).toEqual({ state: { kind: "ready", priority: "P3" } });
  });

  it.each(["provisional", "planned", "designing", "building", "landing"] as const)("is paused for a unit paused while it is %s", async at => {
    const project = createProject();
    await project.pause(await project.add("one", at));
    expect(await readOne(project, "one")).toEqual({ state: { kind: "paused", priority: "P3" } });
    expect(describeUnitState({ kind: "paused", priority: "P3" })).toBe("paused · P3");
  });

  it("is shipped for a unit that shipped with its pause still recorded", async () => {
    const project = createProject();
    await seedPausedCompletedWorkUnit(project, "one");
    expect(await readOne(project, "one")).toEqual({ state: { kind: "shipped" } });
  });
});

describe("a unit that is building", () => {
  const building = async (tasks?: string): Promise<Project> => {
    const project = createProject(), unit = await project.add("one", "building");
    if (tasks !== undefined) await project.addTasks(unit, tasks);
    return project;
  };
  const task = "### `[ ]` **1.1 Read the names**\n\n    - `[x]` **1.1.a Match them**\n    - `[ ]` **1.1.b Say the state**";

  it.each([
    { list: "an open task", tasks: task, state: { status: "found", id: "1.1.b", title: "Say the state" }, words: "building, task 1.1.b: Say the state · P3" },
    { list: "no open task", tasks: task.replaceAll("[ ]", "[x]"), state: { status: "no-open-task" }, words: "building, no open task · P3" },
    { list: "nothing, since there is none", tasks: undefined, state: { status: "unknown" }, words: "building, task unknown · P3" },
  ])("says its task in hand when its task list holds $list", async ({ tasks, state, words }) => {
    const expected = { kind: "building", priority: "P3", task: state };
    expect(await readOne(await building(tasks), "one")).toEqual({ state: expected });
    expect(describeUnitState(assertSchemaAccepts(UnitStateSchema, expected))).toBe(words);
  });

  it("says unknown when its list is out of form", async () => {
    const project = createProject();
    const list = project.stored(await project.addTasks(await project.add("one", "building"), task));
    list.content = list.content.replace("1.1 Read the names", "Read the names");
    expect(await readOne(project, "one")).toEqual({ state: { kind: "building", priority: "P3", task: { status: "unknown" } } });
  });

  it("says unknown when its list cannot be read, and not the next task its record holds", async () => {
    const project = createProject();
    await project.add("one", "building", { nextTask: "1.1 Read the names" });
    expect(JSON.stringify(await readOne(project, "one"))).not.toContain("Read the names");
    expect(await readOne(project, "one")).toEqual({ state: { kind: "building", priority: "P3", task: { status: "unknown" } } });
  });

  it("has its task list read once however often it is named, and no other unit has", async () => {
    const project = await building(task);
    for (const at of ["provisional", "planned", "parked", "designing", "landing", "shipped"] as const) await project.add(at, at);
    await project.pause(await project.add("held", "building"));
    await project.add("unnamed", "building");
    await readNames(["one", "provisional", "planned", "one", "parked", "designing", "landing", "shipped", "held", "missing", "one"], await project.read());
    expect(project.reads).toEqual(["one"]);
  });
});
