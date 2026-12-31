/** what every display of a project's order prints beside the document: labels, counts, states and flags */
import { describe, expect, it } from "vitest";
import { workOutDirection } from "../../../../src/lib/direction/direction.js";
import type { DirectionDocument } from "../../../../src/lib/inbox/direction-name.js";
import { DirectionSchema, type DirectionEntry, type Flag } from "../../../../src/lib/direction/schema.js";
import { keyedReference, OwnerIdentitySchema, type RecordReference } from "../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { parseListText } from "../../../../src/lib/store/kinds/entry-list.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { createClashDouble } from "../../../helpers/store/clash-double.js";
import { createProject, type Standing } from "./project-fixture.js";

const TODAY = "2026-12-30";
const conflict = (key: string): RecordReference => keyedReference(OwnerIdentitySchema.parse({ type: "project", name: "project" }), "project-inbox/conflict-record", key);

const VERSION = "v1:document";
interface Setting { units?: Record<string, Standing>; paused?: readonly string[]; conflicts?: ReadonlyMap<string, readonly RecordReference[]>; documentConflicts?: readonly RecordReference[]; name?: DirectionDocument }

async function workOut(content: string, { units = {}, paused = [], conflicts = new Map(), documentConflicts, name = "project" }: Setting = {}) {
  const parsed = parseListText(content, DIRECTION_CONFIG), project = createProject();
  if (!parsed.success) throw new Error(parsed.error);
  for (const [name, standing] of Object.entries(units)) {
    const unit = await project.add(name, standing);
    if (paused.includes(name)) await project.pause(unit);
  }
  const worked = assertSchemaAccepts(DirectionSchema, await workOutDirection({ name, document: parsed.data, version: VERSION, conflicts, documentConflicts, today: TODAY, ...await project.read() }));
  return { worked, reads: project.reads };
}

async function readable(content: string, setting?: Setting) {
  const { worked } = await workOut(content, setting);
  if (worked.kind !== "readable") throw new Error(`Expected a readable order, not ${worked.kind}`);
  return { ...worked, entries: worked.groups.flatMap(({ entries }) => entries), outcomes: worked.groups.flatMap(({ outcome }) => outcome ?? []) };
}

const outcome = (id: string, fields = "") => `## Goal ${id}\n\n- _Id:_ \`${id}\`\n${fields}\n`;
const entry = (id: string, names: readonly string[] = [], fields = "") =>
  `### Work ${id}\n\n- _Id:_ \`${id}\`\n${names.length === 0 ? "" : `- _Work:_ ${names.map(name => `\`${name}\``).join(", ")}\n`}${fields}\n`;
const labels = (entries: readonly DirectionEntry[]) => entries.map(({ label }) => label);
const flags = (items: readonly { flags: readonly Flag[] }[]) => items.map(({ flags: found }) => found.map(({ code, about }) => ({ code, about })));
const about = (id: string) => ({ kind: "item", id });

describe("an entry's label", () => {
  it("is Now when any of its names runs, Next when only another entry of its outcome does, and else Later", async () => {
    const content = outcome("aaaaaaaa") + entry("a0000001", ["shipped", "designing"]) + entry("a0000002", ["planned"]) + entry("a0000003")
      + outcome("bbbbbbbb") + entry("b0000001", ["planned"]) + entry("b0000002", ["missing"]);
    const { entries } = await readable(content, { units: { shipped: "shipped", designing: "designing", planned: "planned" } });
    expect(labels(entries)).toEqual(["now", "next", "next", "later", "later"]);
  });

  it("is Now or Later for an entry that serves no outcome, whatever runs beside it", async () => {
    const content = entry("a0000001", ["building"]) + entry("a0000002") + outcome("aaaaaaaa") + "## No outcome\n\n" + entry("a0000003", ["landing"]) + entry("a0000004", ["planned"]);
    const { entries } = await readable(content, { units: { building: "building", landing: "landing", planned: "planned" } });
    expect(labels(entries)).toEqual(["now", "later", "now", "later"]);
  });

  it("is not Now for a unit that is paused, parked, provisional, ready or shipped", async () => {
    const content = outcome("aaaaaaaa") + ["held", "parked", "provisional", "planned", "shipped"].map((name, index) => entry(`a000000${index}`, [name])).join("");
    const units = { held: "building", parked: "parked", provisional: "provisional", planned: "planned", shipped: "shipped" } as const;
    expect(labels((await readable(content, { units, paused: ["held"] })).entries)).toEqual(["later", "later", "later", "later", "later"]);
  });

  it("is counted for each outcome", async () => {
    const content = entry("00000001", ["one"]) + outcome("aaaaaaaa") + entry("a0000001", ["one"]) + entry("a0000002", ["two"]) + entry("a0000003")
      + outcome("bbbbbbbb") + entry("b0000001") + entry("b0000002") + outcome("cccccccc");
    const { outcomes } = await readable(content, { units: { one: "building", two: "landing" } });
    expect(outcomes.map(({ counts }) => counts)).toEqual([{ now: 2, next: 1, later: 0 }, { now: 0, next: 0, later: 2 }, { now: 0, next: 0, later: 0 }]);
  });
});

describe("what an item says", () => {
  it("is its ID, version, place, title and fields, and each of an entry's names once with its state", async () => {
    const content = `${outcome("aaaaaaaa", "- _By:_ `2027-02-28`\n- _Why here:_ The deadline.\n")}### No ID\n\n${entry("a0000001", ["one", "two", "one"], "- _Why here:_ A must-have.\n")}`;
    const parsed = parseListText(content, DIRECTION_CONFIG);
    if (!parsed.success) throw new Error(parsed.error);
    const [goal, unnumbered, work] = parsed.data.entries.map(({ version }) => version);
    expect((await readable(content, { units: { one: "designing" } })).groups).toEqual([{
      outcome: { id: "aaaaaaaa", version: goal, place: 1, title: "Goal aaaaaaaa", counts: { now: 1, next: 1, later: 0 }, flags: [],
        fields: { Id: "aaaaaaaa", By: "2027-02-28", "Why here": "The deadline." } },
      entries: [
        { id: null, version: unnumbered, place: 1, title: "No ID", label: "next", names: [], flags: [], fields: {} },
        { id: "a0000001", version: work, place: 2, title: "Work a0000001", label: "now", flags: [expect.objectContaining({ code: "name-unmatched" })],
          names: [{ name: "one", state: { kind: "in-design", priority: "P3" } }, { name: "two", state: null }],
          fields: { Id: "a0000001", Work: "`one`, `two`, `one`", "Why here": "A must-have." } },
      ],
    }]);
  });

  it("is nothing for a document that holds no item, which reads as one not written yet", async () => {
    const { worked } = await workOut("# Direction\n\n- _Order confirmed:_ `unconfirmed`\n\n## No outcome\n", { units: { one: "building" } });
    expect(worked).toEqual({ kind: "absent" });
  });
});

describe("a flag on an entry", () => {
  it("says that all of its work has shipped, and not while a name is open or fits no unit", async () => {
    const content = entry("a0000001", ["one", "two"]) + entry("a0000002", ["one", "open"]) + entry("a0000003", ["one", "missing"]) + entry("a0000004");
    const { entries } = await readable(content, { units: { one: "shipped", two: "shipped", open: "planned" } });
    expect(flags(entries)).toEqual([[{ code: "all-shipped", about: about("a0000001") }], [], [{ code: "name-unmatched", about: { kind: "name", name: "missing" } }], []]);
    expect(entries[0]?.flags[0]?.remedy).toMatchObject({ text: expect.stringContaining("arc direction tidy"), argv: ["arc", "direction", "tidy"] });
  });

  it("names each name that settles on no unit, with the command that looks it up", async () => {
    const { entries } = await readable(entry("a0000001", ["missing", "one", "gone", "missing"]), { units: { one: "designing" } });
    expect(flags(entries)).toEqual([[{ code: "name-unmatched", about: { kind: "name", name: "missing" } }, { code: "name-unmatched", about: { kind: "name", name: "gone" } }]]);
    expect(entries[0]?.flags.map(({ remedy }) => remedy.argv)).toEqual([["arc", "direction", "check", "missing"], ["arc", "direction", "check", "gone"]]);
    expect(entries[0]?.flags[0]?.remedy.text).toContain("arc direction check missing");
  });

  it("tells a name that two open units have and one whose record cannot be read from one that fits no unit", async () => {
    const parsed = parseListText(entry("a0000001", ["shared", "broken"]), DIRECTION_CONFIG), project = createProject();
    if (!parsed.success) throw new Error(parsed.error);
    const holders = [(await project.add("first", "designing")).reference, (await project.add("second", "planned")).reference] as const;
    const broken = project.stored(await project.add("broken", "planned"));
    broken.content = broken.content.replace("`Planning`", "`Dreaming`");
    const records = await project.read(createClashDouble(project.store, { slug: "shared", holders }));
    const worked = assertSchemaAccepts(DirectionSchema, await workOutDirection({ name: "project", document: parsed.data, version: VERSION, conflicts: new Map(), today: TODAY, ...records }));
    if (worked.kind !== "readable") throw new Error("Expected a readable order");
    expect(flags(worked.groups.flatMap(({ entries }) => entries))).toEqual([[{ code: "name-ambiguous", about: { kind: "name", name: "shared" } }, { code: "name-unreadable", about: { kind: "name", name: "broken" } }]]);
    expect(worked.groups[0]?.entries[0]).toMatchObject({ label: "later", names: [{ name: "shared", state: null }, { name: "broken", state: null }] });
  });

  it("names each of an outcome's fields that it holds, once", async () => {
    const { entries } = await readable(entry("a0000001", [], "- _By:_ `2020-01-01`\n- _Done when:_ It works.\n- _By:_ soon\n"));
    expect(flags(entries)).toEqual([[{ code: "outcome-field-on-entry", about: about("a0000001") }, { code: "outcome-field-on-entry", about: about("a0000001") }]]);
    expect(entries[0]?.flags.map(({ remedy }) => remedy.text)).toEqual([expect.stringMatching(/`By`.*outcome/u), expect.stringMatching(/`Done when`.*outcome/u)]);
  });
});

describe("a flag on an outcome", () => {
  it("says that it holds `Work`, which names no unit there", async () => {
    const { outcomes, unnamed } = await readable(outcome("aaaaaaaa", "- _Work:_ `one`\n") + entry("a0000001"), { units: { one: "building" } });
    expect(flags(outcomes)).toEqual([[{ code: "work-on-outcome", about: about("aaaaaaaa") }]]);
    expect(outcomes[0]?.flags[0]?.remedy.text).toMatch(/entry beneath/u);
    expect(unnamed.running.map(({ name }) => name)).toEqual(["one"]);
  });

  it("says that its date has passed, from the day after", async () => {
    const content = ["2026-12-29", TODAY, "2026-12-31"].map((date, index) => outcome(`aaaaaaa${index}`, `- _By:_ \`${date}\`\n`) + entry(`a000000${index}`)).join("");
    const { outcomes } = await readable(content);
    expect(flags(outcomes)).toEqual([[{ code: "by-passed", about: about("aaaaaaa0") }], [], []]);
    expect(outcomes[0]?.flags[0]?.remedy.text).toContain(`arc entry edit aaaaaaa0 --in project-direction --expected-version ${outcomes[0]?.version} --by`);
  });

  it("says that no entry stands beneath it", async () => {
    const { outcomes } = await readable(outcome("aaaaaaaa") + outcome("bbbbbbbb") + entry("b0000001") + "## No outcome\n\n" + entry("b0000002"));
    expect(flags(outcomes)).toEqual([[{ code: "outcome-empty", about: about("aaaaaaaa") }], []]);
    expect(outcomes[0]?.flags[0]?.remedy.text).toContain(`arc entry remove aaaaaaaa --from project-direction --expected-version ${outcomes[0]?.version} --as done`);
  });
});

describe("what no entry names", () => {
  it("is each unit that is running, with its flag, and the count of those that are ready", async () => {
    const units = { named: "building", "b-design": "designing", "a-build": "building", land: "landing", held: "building", parked: "parked", later: "provisional", done: "shipped",
      "named-ready": "planned", "ready-one": "planned", "ready-two": "planned" } as const;
    const { unnamed } = await readable(entry("a0000001", ["named", "named-ready"]), { units, paused: ["held"] });
    expect(unnamed.running.map(({ name }) => name)).toEqual(["a-build", "b-design", "land"]);
    expect(flags(unnamed.running)[0]).toEqual([{ code: "unit-in-no-entry", about: { kind: "unit", name: "a-build" } }]);
    expect(unnamed.running[0]?.flags[0]?.remedy.text).toContain("arc route --to project-direction");
    expect(unnamed.ready).toBe(2);
  });

  it("has no task list read for it", async () => {
    const { reads } = await workOut(entry("a0000001", ["named"]) + entry("a0000002", ["named"]), { units: { named: "building", other: "building" } });
    expect(reads).toEqual(["named"]);
  });
});

describe("a person's own order", () => {
  it("has each flag name the command that acts on it, and none for a unit that it does not hold", async () => {
    const content = `# Direction: my order\n\n- _Order confirmed:_ \`unconfirmed\`\n\n${outcome("aaaaaaaa", "- _By:_ `2026-01-01`\n")}${entry("a0000001", ["gone"])}`;
    const own = await readable(content, { units: { running: "building", ready: "planned" }, name: "personal" });
    expect(own.flags.map(({ code, remedy }) => [code, remedy.text])).toEqual([["order-unconfirmed",
      "Read the order with arc direction --personal, then confirm it: arc direction confirm --personal --expected-version <version>."]]);
    expect(own.outcomes[0]?.flags.map(({ remedy }) => remedy.text)).toEqual([expect.stringMatching(/ arc entry edit aaaaaaaa --in personal-direction --expected-version /u)]);
    expect(own.entries[0]?.flags.map(({ remedy }) => remedy)).toEqual([{ text: "See what the records show about the name: arc direction check gone --personal.", argv: ["arc", "direction", "check", "gone", "--personal"] }]);
    // the project's order is where a unit that runs in no entry is a gap
    expect(own.unnamed).toEqual({ running: [{ name: "running", flags: [] }], ready: 1 });
    expect((await readable(outcome("aaaaaaaa"), { name: "personal" })).outcomes[0]?.flags[0]?.remedy.text).toContain("arc entry remove aaaaaaaa --from personal-direction ");
  });
});

describe("the order's confirmation", () => {
  it.each([
    { line: "", read: null, found: [] },
    { line: "- _Order confirmed:_ `2026-01-01`\n\n", read: "2026-01-01", found: [] },
    { line: "- _Order confirmed:_ `unconfirmed`\n\n", read: "unconfirmed", found: [{ code: "order-unconfirmed", about: { kind: "order" } }] },
  ])("reads as $read, and only `unconfirmed` is flagged", async ({ line, read, found }) => {
    const worked = await readable(`# Direction\n\n${line}${entry("a0000001")}`);
    expect(worked.orderConfirmed).toBe(read);
    expect(flags([worked])).toEqual([found]);
    for (const { remedy } of worked.flags) expect(remedy.text).toContain("arc direction confirm");
  });
});

describe("an item in conflict", () => {
  const conflicts = new Map([["a0000001", [conflict("0011")]], ["bbbbbbbb", [conflict("0022"), conflict("0033")]]]);
  const content = outcome("aaaaaaaa") + entry("a0000001", ["one", "missing"], "- _By:_ `2020-01-01`\n") + entry("a0000002", ["planned"])
    + outcome("bbbbbbbb", "- _By:_ `2020-01-01`\n- _Work:_ `one`\n");
  const units = { one: "building", planned: "planned" } as const;

  it("carries that flag alone, with the commands that show and settle each conflict", async () => {
    const { entries, outcomes } = await readable(content, { units, conflicts });
    expect(flags(entries)).toEqual([[{ code: "conflict", about: about("a0000001") }], []]);
    expect(flags(outcomes)).toEqual([[], [{ code: "conflict", about: about("bbbbbbbb") }]]);
    expect(entries[0]?.flags[0]?.remedy.argv).toEqual(["arc", "status", "--conflicts", "project-inbox/project/project/0011"]);
    for (const key of ["0022", "0033"]) for (const command of ["arc status --conflicts", "arc save --resolve"]) {
      expect(outcomes[1]?.flags[0]?.remedy.text).toContain(`${command} project-inbox/project/project/${key}`);
    }
  });

  it("has no state and no label, is in no count, and makes no other entry Next", async () => {
    const { entries, outcomes } = await readable(content, { units, conflicts });
    expect(entries[0]).toMatchObject({ label: null, names: [{ name: "one", state: null }, { name: "missing", state: null }] });
    expect(entries[1]?.label).toBe("later");
    expect(outcomes[0]?.counts).toEqual({ now: 0, next: 0, later: 1 });
  });

  it("still names its units, but has no task list read for them", async () => {
    expect((await readable(content, { units, conflicts })).unnamed).toEqual({ running: [], ready: 0 });
    expect((await workOut(content, { units, conflicts })).reads).toEqual([]);
  });
});

describe("the document", () => {
  it("gives its version, which a change to the whole of it takes", async () => {
    expect((await readable(entry("a0000001"))).version).toBe(VERSION);
  });

  it("flags the order for a conflict that is about no one item, and changes nothing else that it shows", async () => {
    const content = outcome("aaaaaaaa") + entry("a0000001", ["one"]), units = { one: "building" } as const;
    const worked = await readable(content, { units, documentConflicts: [conflict("0011")] });
    expect(flags([worked])).toEqual([[{ code: "conflict", about: { kind: "order" } }]]);
    expect({ ...worked, flags: [] }).toEqual(await readable(content, { units }));
  });

  it("flags the order for a conflict over an item that it no longer holds", async () => {
    const worked = await readable(entry("a0000001"), { conflicts: new Map([["ffffffff", [conflict("0022")]]]), documentConflicts: [conflict("0011")] });
    expect(flags([worked])).toEqual([[{ code: "conflict", about: { kind: "order" } }]]);
    for (const key of ["0011", "0022"]) expect(worked.flags[0]?.remedy.text).toContain(`arc status --conflicts project-inbox/project/project/${key}`);
  });
});
