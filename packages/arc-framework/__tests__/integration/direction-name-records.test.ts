/** what a real store's records and history show about a name that fits no design unit */
import { describe, expect, it } from "vitest";
import { fileDecomposeConflict } from "../fixtures/decompose-conflict.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { nameFixture, saveOn, split, splitFixture, uidOf } from "../helpers/store/direction-names.js";
import { plantRefPrimary } from "../helpers/store/ref-primary-plant.js";
import { success } from "../helpers/store/suite-tools.js";
import { renderMetaFile } from "../../src/lib/store/kinds/meta/writers.js";

const completed = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;
const name = (value: string) => SlugSchema.parse(value);

describe("the name of a unit, a cohort or an Errand", () => {
  it("gives a renamed unit's current name for each name it had, as the exact edit", async () => {
    const h = await nameFixture(), unit = await h.seedMeta("before");
    await h.rename("before", "between");
    await h.rename("between", "after");
    for (const asked of ["before", "between"]) expect(await h.answer(asked)).toEqual({ kind: "former-name", name: asked, gaps: [],
      unit: { is: "unit", name: "after", uid: uidOf(unit), state: "open", fits: true }, repair: { takeOut: asked, putIn: ["after"] } });
    expect(await h.answer("after")).toMatchObject({ kind: "one-unit", repair: null });
    expect(await h.answer("never-used")).toEqual({ kind: "unknown", name: "never-used", gaps: [], repair: null });
  }, 90_000);

  it("takes a shipped unit for the name's own until an open unit has given that name up", async () => {
    const h = await nameFixture(), shipped = await h.seedMeta("shared", { state: "Shipped" }, completed);
    expect(await h.answer("shared")).toMatchObject({ kind: "one-unit", repair: null, unit: { state: "shipped", fits: true } });
    await h.seedMeta("shared");
    expect(await h.answer("shared")).toMatchObject({ kind: "one-unit", unit: { state: "open", fits: true }, others: [{ state: "shipped", uid: uidOf(shipped), fits: false }] });
    await h.rename("shared", "moved-on");
    const both = await h.answer("shared");
    expect(both).toMatchObject({ kind: "undecided", repair: null, holders: { length: 2 } });
    expect(both.kind === "undecided" ? both.holders.map(holder => holder.name).sort() : []).toEqual(["moved-on", "shared"]);
  }, 90_000);

  it("lists each of two open units that have one name, with its UID", async () => {
    const h = await nameFixture(), first = await h.seedMeta("shared"), uid = "12345678-abcd-4abc-8abc-123456789abc";
    await plantRefPrimary(h, { kind: "work-item/meta", name: "shared", uid, placement: { kind: "backlog", commitment: "planned" },
      content: renderMetaFile("shared", { state: "Planning", owner: "test-user", workClass: "Light", currentWorkflow: null }) });
    const answer = await h.answer("shared");
    expect(answer).toMatchObject({ kind: "several-open", repair: null, others: [] });
    expect(answer.kind === "several-open" ? answer.units.map(unit => unit.uid).sort() : []).toEqual([uidOf(first), uid].sort());
  }, 90_000);

  it("lists the open units of a cohort, those of a cohort inside it too, by its former name as well", async () => {
    const h = await nameFixture(), group = await h.cohort("group");
    await h.cohort("inner", "`group`");
    const direct = await h.seedMeta("direct", { cohort: "group" }), nested = await h.seedMeta("nested", { cohort: "group/inner" });
    await h.seedMeta("shipped", { cohort: "group", state: "Shipped" }, completed);
    const units = [{ name: "direct", uid: uidOf(direct) }, { name: "nested", uid: uidOf(nested) }];
    expect(await h.answer("group")).toEqual({ kind: "cohort", name: "group", gaps: [], repair: null,
      cohort: { is: "cohort", name: "group", uid: uidOf(group), state: "open", units: expect.toSatisfy((listed: typeof units) =>
        JSON.stringify([...listed].sort((a, b) => a.name.localeCompare(b.name))) === JSON.stringify(units)) as never } });
    await h.rename("group", "circle", true);
    expect(await h.answer("group")).toMatchObject({ kind: "cohort", cohort: { name: "circle", units: { length: 2 } } });
  }, 90_000);

  it("lists each of two cohorts that have one name, and says when one is closed", async () => {
    const h = await nameFixture(), uid = "12345678-abcd-4abc-8abc-123456789abc";
    await h.cohort("group");
    await plantRefPrimary(h, { kind: "cohort/document", name: "group", uid, content: "# Cohort: `group`\n\n**Parent:** [none]\n\n**Purpose:** Coordinate the work.\n" });
    expect(await h.answer("group")).toMatchObject({ kind: "undecided", repair: null, gaps: [], holders: [{ is: "cohort" }, { is: "cohort" }] });
    await h.cohort("ended", "[none]", completed);
    expect(await h.answer("ended")).toMatchObject({ kind: "cohort", cohort: { state: "closed", units: [] } });
  }, 90_000);

  it("says that an Errand is one", async () => {
    const h = await nameFixture(), errand = await h.errand("chore");
    expect(await h.answer("chore")).toEqual({ kind: "errand", name: "chore", gaps: [], repair: null,
      errand: { is: "errand", name: "chore", uid: uidOf(errand), state: "open" } });
    await h.errand("done", completed);
    expect(await h.answer("done")).toMatchObject({ kind: "errand", errand: { state: "ended" } });
  }, 60_000);
});

describe("a record that cannot be read", () => {
  it("gives the failure and the repair of the unit that has the name", async () => {
    const h = await nameFixture(), disputed = await h.seedMeta("disputed"), damaged = await h.seedMeta("damaged");
    await fileDecomposeConflict(h.store, disputed);
    const conflict = await h.answer("disputed");
    expect(conflict).toMatchObject({ kind: "unreadable", repair: null, unit: { uid: uidOf(disputed), condition: expect.stringContaining("conflict") as string } });
    await h.plant(damaged.reference, "oversized");
    const oversized = await h.answer("damaged");
    expect(oversized).toMatchObject({ kind: "unreadable", repair: null, gaps: [], unit: { name: "damaged", uid: uidOf(damaged) } });
    expect(oversized.kind === "unreadable" ? oversized.unit.remedy.text : "").not.toBe("");
  }, 90_000);

  it("offers no edit for another name while it may matter, and says what cannot be read", async () => {
    const h = await nameFixture(), damaged = await h.seedMeta("damaged");
    await h.seedMeta("before");
    await h.rename("before", "after");
    await h.plant(damaged.reference, "oversized");
    expect(await h.answer("before")).toMatchObject({ kind: "former-name", unit: { name: "after" }, repair: null, gaps: [{ condition: expect.stringContaining("damaged") as string }] });
    expect(await h.answer("never-used")).toMatchObject({ kind: "unknown", gaps: { length: 1 } });
  }, 90_000);
});

describe("a unit that was abandoned", () => {
  it("dates it by the version of its record that first said so, not by a later repair of that record", async () => {
    const h = await nameFixture(), unit = await h.seedMeta("before");
    await h.rename("before", "asked");
    saveOn("2026-03-05T12:00:00Z");
    const ended = await h.abandon(unit);
    saveOn("2026-03-09T12:00:00Z");
    const { reference, content } = h.lineage(ended, { kind: "abandon", successors: [], retiredBranches: [{ repository: "repo", ref: "feat/asked", linkedAs: "created", excluded: [] }] });
    const saved = success(await h.store.read({ reference }));
    success(await h.store.write({ action: "put", reference, content, expected: saved.version, provenance: { verb: "repair-lineage", lifecycleAction: "repair-lineage" } }));
    for (const asked of ["asked", "before"]) expect(await h.answer(asked)).toEqual({ kind: "abandoned", name: asked, gaps: [], repair: null,
      unit: { is: "abandoned-unit", name: "asked", uid: uidOf(unit), abandonedAt: "2026-03-05T12:00:00.000Z" } });
  }, 90_000);

  it("says so for a unit whose record of it is in dispute, and that the record is", async () => {
    const h = await nameFixture(), unit = await h.abandon(await h.seedMeta("asked"));
    await fileDecomposeConflict(h.store, success(await h.store.read({ reference: h.lineage(unit, { kind: "abandon", successors: [] }).reference })));
    expect(await h.answer("asked")).toMatchObject({ kind: "abandoned", repair: null, gaps: [{ condition: expect.stringContaining("The record of how design unit asked ended") as string }] });
  }, 90_000);

  it("takes a unit that is still listed for an open one, whatever a record of its end says", async () => {
    const h = await nameFixture(), unit = await h.seedMeta("asked");
    success(await h.store.write({ ...h.lineage(unit, { kind: "abandon", successors: [] }), provenance: { verb: "abandon", lifecycleAction: "abandon" } }));
    expect(await h.answer("asked")).toMatchObject({ kind: "one-unit", unit: { state: "open" }, others: [], gaps: [] });
  }, 90_000);

  it("offers no edit for a name that two retired units had", async () => {
    const h = await nameFixture(), first = await h.seedMeta("asked");
    await h.abandon(first);
    const second = await h.seedMeta("asked");
    await h.abandon(second);
    const answer = await h.answer("asked");
    expect(answer).toMatchObject({ kind: "undecided", repair: null, gaps: [], holders: [{ is: "abandoned-unit" }, { is: "abandoned-unit" }] });
    expect(answer.kind === "undecided" ? answer.holders.map(({ uid }) => uid).sort() : []).toEqual([uidOf(first), uidOf(second)].sort());
  }, 90_000);

  it("offers no edit for a former name of an open unit that a retired unit also had", async () => {
    const h = await nameFixture();
    await h.abandon(await h.seedMeta("asked"));
    await h.seedMeta("asked");
    await h.rename("asked", "after");
    expect(await h.answer("asked")).toMatchObject({ kind: "undecided", repair: null, holders: [{ is: "unit", name: "after" }, { is: "abandoned-unit" }] });
  }, 90_000);
});

describe("a unit retired by a split", () => {
  it("puts in each unit that got its work by the name it has now, and leaves out one that got none", async () => {
    const h = await splitFixture();
    expect(await h.answer("origin")).toEqual({ kind: "split", name: "origin", gaps: [], repair: { takeOut: "origin", putIn: ["member-a", "member-b", "home"] },
      unit: { is: "split-unit", name: "origin", uid: uidOf(h.primary), destinations: [
        { name: "member-a", uid: uidOf(h.memberA), origin: "made-by-split", fits: true },
        { name: "member-b", uid: uidOf(h.memberB), origin: "made-by-split", fits: true },
        { name: "home", uid: uidOf(h.home), origin: "existing", fits: true }] } });
    await h.rename("member-a", "part");
    await h.rename("spare", "spared");
    expect((await h.answer("origin")).repair).toEqual({ takeOut: "origin", putIn: ["part", "member-b", "home"] });
  }, 120_000);

  it("offers no edit once a unit that got work has retired or gave up the name the split knew it by", async () => {
    const h = await splitFixture();
    await h.rename("home", "house");
    expect(await h.answer("origin")).toMatchObject({ kind: "split", repair: null, unit: { destinations: [{ fits: true }, { fits: true }, { name: "home", fits: false }] } });
    await h.rename("house", "home");
    expect((await h.answer("origin")).repair).not.toBeNull();
    await h.abandon(h.memberB);
    expect(await h.answer("origin")).toMatchObject({ kind: "split", repair: null, unit: { destinations: [{ fits: true }, { name: "member-b", fits: false }, { fits: true }] } });
  }, 120_000);

  it("offers no edit when another unit had the name of an existing unit that got work", async () => {
    const h = await splitFixture(async earlier => earlier.abandon(await earlier.seedMeta("home")));
    expect(await h.answer("origin")).toMatchObject({ kind: "split", repair: null, unit: { destinations: [{}, {}, { name: "home", fits: false }] } });
  }, 120_000);

  it("lists what is known and names the history it lacks when this clone does not have it", async () => {
    const h = await splitFixture();
    await h.git("update-ref", "-d", `refs/arc/history/work/${uidOf(h.primary)}`);
    const answer = await h.answer("origin");
    expect(answer).toMatchObject({ kind: "split", repair: null, unit: { destinations: [{ name: "member-a" }, { name: "member-b" }] } });
    expect(answer.gaps).toHaveLength(1);
    expect(answer.gaps[0]?.condition).toContain("The map of the split that retired design unit origin cannot be read.");
  }, 120_000);
});

describe("a unit retired by a split whose map its history lacks", () => {
  it("says so, and does not take the map of an earlier split that kept the unit for it", async () => {
    const h = await nameFixture(true), [part] = await split(h, "extract");
    if (part === undefined) throw new Error("Expected the unit that the first split made");
    const { reference, version } = success(await h.store.read({ reference: h.primary.reference }));
    success(await h.store.batch({ writes: [h.lineage(h.primary, { kind: "decompose", successors: [{ name: part.reference.owner.name, uid: uidOf(part) }], outgoing: [] }),
      { action: "remove", reference, expected: version }], provenance: { verb: "decompose", lifecycleAction: "terminal" } }));
    expect(await h.answer("origin")).toMatchObject({ kind: "split", repair: null, unit: { destinations: [{ name: "member-a", fits: true }] },
      gaps: [{ condition: expect.stringContaining("holds no readable map of the split that retired it") as string }] });
  }, 90_000);
});

describe("a rename that older history recorded beside the retired units", () => {
  it.each(["an intermediate conflict", "a missing successor UID", "a retired namesake"])("withholds a repair across %s", async scenario => {
    const h = await nameFixture();
    if (scenario === "a retired namesake") await h.abandon(await h.seedMeta("later"));
    await h.seedMeta("later", { state: "Shipped" }, completed);
    const provenance = { verb: "import-lineage", lifecycleAction: "create" };
    const before = await h.seedMeta("before");
    const between = await h.seedMeta("between");
    const retire = async (unit: typeof before, successor: { name: ReturnType<typeof name>; uid?: string }) => {
      const link = h.lineage(unit, { kind: "rename", successors: [successor] });
      success(await h.store.batch({ writes: [link, { action: "remove", reference: unit.reference, expected: unit.version }], provenance }));
      return success(await h.store.read({ reference: link.reference }));
    };
    if (scenario === "an intermediate conflict") {
      const { reference, content, version, formatVersion } = await retire(between, { name: name("later") });
      const label = { actor: "test-user", time: "2026-12-29T12:00:00Z" };
      success(await h.store.write({ action: "put", expected: null, reference: recordReferences["lineage/conflict-record"](reference.owner, "hold"),
        content: JSON.stringify({ record: reference, location: { kind: "record" }, base: null,
          current: { value: { reference, content, version, formatVersion }, label }, incoming: { value: null, label } }),
        provenance: { verb: "merge", lifecycleAction: "conflict" } }));
    }
    await retire(before, scenario === "an intermediate conflict" ? { name: name("between") }
      : { name: name("later"), ...scenario === "a missing successor UID" ? { uid: "00000000-0000-4000-8000-000000000099" } : {} });
    const answer = await h.answer("before");
    if (scenario === "an intermediate conflict") expect(answer.gaps).toEqual((await h.answer("between")).gaps);
    expect(answer.repair).toBeNull();
  }, 90_000);

  it("leads to the unit's current name, through a later rename too, and to no edit when no unit has the last name", async () => {
    const h = await nameFixture(), unit = await h.seedMeta("known"), imported = { verb: "import-lineage", lifecycleAction: "create" };
    await h.rename("known", "now");
    const old = (from: string, uid: string) => ({ ...unit, reference: { ...unit.reference, owner: { ...unit.reference.owner, name: name(from), uid } } as typeof unit.reference });
    const link = async (from: string, uid: string, to: string): Promise<void> => {
      success(await h.store.write({ ...h.lineage(old(from, uid), { kind: "rename", successors: [{ name: name(to) }] }), provenance: imported }));
    };
    await link("first", "00000000-0000-4000-8000-000000000001", "second");
    await link("second", "00000000-0000-4000-8000-000000000002", "now");
    await link("known", "00000000-0000-4000-8000-000000000004", "now");
    await link("lost", "00000000-0000-4000-8000-000000000003", "nowhere");
    for (const asked of ["first", "second", "known"]) expect(await h.answer(asked)).toMatchObject({ kind: "former-name", gaps: [],
      unit: { name: "now", uid: uidOf(unit) }, repair: { takeOut: asked, putIn: ["now"] } });
    expect(await h.answer("lost")).toMatchObject({ kind: "undecided", repair: null, holders: [{ is: "renamed-unit", name: "lost", renamedTo: "nowhere" }] });
  }, 90_000);
});

it("shows a shipped unit's current name for a former one", async () => {
  const h = await nameFixture(), unit = await h.seedMeta("before");
  await h.rename("before", "after");
  const current = success(await h.store.read({ reference: unit.reference }));
  success(await h.store.write({ ...recordPut(current, { content: renderMetaFile("after", { state: "Shipped", owner: "test-user", workClass: "Light", currentWorkflow: null }), placement: completed }),
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  expect(await h.answer("before")).toMatchObject({ kind: "former-name", unit: { state: "shipped" }, repair: { takeOut: "before", putIn: ["after"] } });
}, 90_000);
