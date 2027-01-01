/** the project's order put together for its displays: the stored document, the units already listed, and their task lists */
import { describe, expect, it } from "vitest";
import { readProjectDirection } from "../../../../src/lib/direction/project-direction.js";
import { renderDirectionBlock } from "../../../../src/lib/direction/render.js";
import { DirectionSchema } from "../../../../src/lib/direction/schema.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText } from "../../../helpers/direction-document.js";
import { createProject } from "./project-fixture.js";

const NOON = new Date(2026, 11, 30, 12);
type Reader = Pick<Store, "read">;

async function show(project: ReturnType<typeof createProject>, { store = project.store, now = NOON }: { store?: Reader; now?: Date } = {}) {
  const asked: RecordReference[] = [], { standing, facts } = await project.read();
  const counted: Reader = { read: input => { asked.push(input.reference); return store.read(input); } };
  return { direction: assertSchemaAccepts(DirectionSchema, await readProjectDirection({ store: counted, units: { standing, facts }, now })), asked };
}
async function shown(...args: Parameters<typeof show>) {
  const { direction, asked } = await show(...args);
  if (direction.kind !== "readable") throw new Error(`Expected a readable order, not ${JSON.stringify(direction)}`);
  return { ...direction, asked, states: direction.groups.flatMap(({ entries }) => entries.flatMap(({ names }) => names.map(({ state }) => state))) };
}

describe("the project's order", () => {
  it("is worked out from the stored document with its version and its conflicts", async () => {
    const project = createProject(), document = await project.seed(directionReference, outcomeText("aaaaaaaa", "Goal") + entryText("a0000001", "Work", ["one"]) + entryText("a0000002", "More"));
    await project.add("one", "designing");
    await fileConflicts(project.store, directionConflict("item", "a0000002"), directionConflict("whole"));
    const { version, groups, flags, states } = await shown(project);
    expect({ version, states, flags }).toMatchObject({ version: document.version, states: [{ kind: "in-design" }], flags: [{ code: "conflict", about: { kind: "order" } }] });
    expect(groups[0]?.entries.map(({ label }) => label)).toEqual(["now", null]);
  });

  it("opens the project view with the conflict when the current order holds no item", async () => {
    const project = createProject();
    await project.seed(directionReference, "# Direction\n\n## No outcome\n");
    await fileConflicts(project.store, directionConflict("whole"));
    const { direction } = await show(project);
    expect(renderDirectionBlock(direction)).toContain("arc save --resolve project-vector/project/project/whole");
    expect(renderDirectionBlock(direction)).not.toContain("No direction is written");
  });

  it("reads the document once, and the task list of each unit that is building and named, once", async () => {
    const project = createProject();
    await project.seed(directionReference, entryText("a0000001", "One", ["one", "ready"]) + entryText("a0000002", "Two", ["one", "two"]));
    for (const name of ["one", "two", "other"]) await project.addTasks(await project.add(name, "building"), "### `[ ]` **1.1 Write it**");
    await project.add("ready", "planned");
    const { asked, states } = await shown(project);
    expect(asked.map(({ kind, owner }) => `${kind} ${owner.name}`)).toEqual(["project-vector/direction project", "work-item/task-list one", "work-item/task-list two"]);
    expect(states[0]).toEqual({ kind: "building", priority: "P3", task: { status: "found", id: "1.1", title: "Write it" } });
  });

  it.each(["missing", "refused", "in conflict", "unreadable"])("says that the task is unknown when the task list is %s", async fault => {
    const project = createProject(), unit = await project.add("one", "building");
    await project.seed(directionReference, entryText("a0000001", "One", ["one"]));
    if (fault !== "missing") await project.addTasks(unit, "### `[ ]` **1.1 Write it**");
    const store: Reader = { read: async input => {
      const read = await project.store.read(input);
      if (input.reference.kind !== "work-item/task-list" || read.status === "refused") return read;
      if (fault === "unreadable") throw new Error("The object is damaged.");
      return fault === "in conflict" ? { status: "ok", result: { ...read.result, conflicts: [recordReferences["work-item/conflict-record"](unit.reference.owner, "one")] } }
        : { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work-item", condition: "It is damaged.", remedy: { text: "Repair it." } } };
    } };
    expect((await shown(project, { store })).states).toEqual([{ kind: "building", priority: "P3", task: { status: "unknown" } }]);
  });

  it("takes a date to have passed from the day after on the local calendar", async () => {
    const project = createProject();
    await project.seed(directionReference, outcomeText("aaaaaaaa", "Goal", "- _By:_ `2026-12-30`\n") + entryText("a0000001", "Work"));
    const flagsAt = async (now: Date) => (await shown(project, { now })).groups[0]?.outcome?.flags.map(({ code }) => code);
    expect(await flagsAt(new Date(2026, 11, 30, 23, 59))).toEqual([]);
    expect(await flagsAt(new Date(2026, 11, 31, 0, 1))).toEqual(["by-passed"]);
  });

  it("is absent when nobody has written it and when it holds no item, and unreadable with its repair, and no task list is read", async () => {
    const project = createProject();
    await project.addTasks(await project.add("one", "building"), "### `[ ]` **1.1 Write it**");
    expect(await show(project)).toEqual({ direction: { kind: "absent" }, asked: [directionReference] });
    const refusal = { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } as const;
    expect(await show(project, { store: { read: async () => ({ status: "refused", refusal }) } })).toEqual({ asked: [directionReference],
      direction: { kind: "unreadable", condition: refusal.condition, remedy: refusal.remedy } });
    await project.seed(directionReference, "# Direction\n\n## No outcome\n");
    expect(await show(project)).toEqual({ direction: { kind: "absent" }, asked: [directionReference] });
  });
});
