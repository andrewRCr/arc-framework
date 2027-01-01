/** `arc direction tidy` takes out each entry whose every named unit has shipped, and leaves every other with the reason */
import { describe, expect, it } from "vitest";
import { shippedReason } from "../../../../src/lib/direction/delivered.js";
import { needsRepair, tidyDirections, TidyResultSchema } from "../../../../src/lib/direction/tidy.js";
import { findEntryRemovals } from "../../../../src/lib/inbox/past-removals.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { RemovalReasonSchema } from "../../../../src/lib/store/removal-record.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText, ownReference } from "../../../helpers/direction-document.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { createClashDouble } from "../../../helpers/store/clash-double.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { createProject, type Standing } from "./project-fixture.js";

const MINE = ownReference("test-user");
const TOP = "# Direction\n\nA note.\n\n- _Order confirmed:_ `2026-01-15`\n\n";

/** a project with these units, and with an order when its text is given, the project's and the person's own */
async function project(units: Record<string, Standing>, content?: string, own?: string) {
  const p = createProject(), added = new Map<string, StoreRecord>();
  for (const [name, standing] of Object.entries(units)) added.set(name, await p.add(name, standing));
  if (content !== undefined) await p.seed(directionReference, `${TOP}${content}`);
  if (own !== undefined) await p.seed(MINE, `${TOP}${own}`);
  const context: InboxContext = { store: p.store, identity: "test-user", now: () => new Date("2026-12-30T18:00:00Z") };
  const tidy = async (store: Store = p.store) => assertSchemaAccepts(TidyResultSchema, await tidyDirections({ ...context, store }));
  /** tidy, and give the result of the project's order beside that of the person's own */
  const both = async (store?: Store) => {
    const result = await tidy(store);
    if (result.state === "refused") throw new Error(result.reason);
    expect(result.documents.map(({ document }) => document)).toEqual(["project-direction", "personal-direction"]);
    return result.documents;
  };
  const only = async (store?: Store) => (await both(store))[0];
  return { ...p, context, unit: (name: string) => added.get(name) ?? expect.fail(`No unit ${name}`), tidy, both, only,
    now: async (reference = directionReference) => lifecycleSuccess(await p.store.read({ reference })).content.replace(TOP, "") };
}

describe("an entry that goes", () => {
  it("is one whose every name has shipped, and every other byte stays, the day of the confirmation too", async () => {
    const kept = `${outcomeText("aaaaaaaa", "Goal")}${entryText("a0000002", "Second", ["one", "open"])}`, gone = entryText("a0000001", "First", ["one", "two"]);
    const p = await project({ one: "shipped", two: "shipped", open: "building" }, `${outcomeText("aaaaaaaa", "Goal")}${gone}${entryText("a0000002", "Second", ["one", "open"])}`);
    expect(await p.only()).toMatchObject({ document: "project-direction", state: "tidied", removed: [{ id: "a0000001", title: "First", names: ["one", "two"] }], left: [{ id: "a0000002" }] });
    expect(await p.now()).toBe(kept);
    expect(lifecycleSuccess(await p.store.read({ reference: directionReference })).content).toContain("- _Order confirmed:_ `2026-01-15`");
  });

  it("is recorded as done with the names that shipped, and can be found later", async () => {
    const p = await project({ one: "shipped", two: "shipped" }, entryText("a0000001", "First", ["one", "two", "one"]));
    await p.tidy();
    expect(await findEntryRemovals({ ids: ["a0000001"] }, p.context)).toMatchObject({ removals: [{ title: "First", kind: "done", reason: "Shipped: one, two", removedBy: "test-user", from: { list: "project-direction" } }] });
    expect(await p.only()).toMatchObject({ removed: [], left: [] });
  });

  it("is one of several, which leave in one write", async () => {
    const p = await project({ one: "shipped" }, entryText("a0000001", "First", ["one"]) + entryText("a0000002", "Second", ["one"]));
    expect(await p.only()).toMatchObject({ removed: [{ id: "a0000001" }, { id: "a0000002" }], left: [] });
    expect((await p.now()).trim()).toBe("");
  });
});

describe("the reason that a removal gives", () => {
  it("records a count when no name fits and removes the rest of the batch", async () => {
    const long = "a".repeat(292), p = await project({ [long]: "shipped", one: "shipped" },
      entryText("a0000001", "Long", [long]) + entryText("a0000002", "Short", ["one"]));
    expect(await p.only()).toMatchObject({ removed: [{ id: "a0000001" }, { id: "a0000002" }], left: [] });
    expect(await findEntryRemovals({ ids: ["a0000001"] }, p.context)).toMatchObject({ removals: [{ reason: "Shipped: 1 design unit" }] });
    expect(shippedReason([long, "one"])).toBe("Shipped: 2 design units");
  });

  it("holds as many names as fit, and says how many more there are", () => {
    const names = Array.from({ length: 40 }, (_, index) => `unit-number-${String(index + 1)}`), reason = shippedReason(names);
    const listed = /^Shipped: (.+) and (\d+) more$/u.exec(reason);
    expect(RemovalReasonSchema.safeParse(reason).success).toBe(true);
    expect(listed?.[1]?.split(", ")).toEqual(names.slice(0, 40 - Number(listed?.[2])));
    expect(reason.length + ", unit-number-20".length).toBeGreaterThan(300);
    expect(shippedReason(names.slice(0, 3))).toBe("Shipped: unit-number-1, unit-number-2, unit-number-3");
    // at the limit itself every name still stands
    expect(shippedReason(["a".repeat(150), "b".repeat(139)])).toBe(`Shipped: ${"a".repeat(150)}, ${"b".repeat(139)}`);
    expect(shippedReason(["a".repeat(150), "b".repeat(140)])).toBe(`Shipped: ${"a".repeat(150)} and 1 more`);
  });
});

describe("an entry that stays", () => {
  it.each(["provisional", "planned", "parked", "designing", "building", "landing"] as const)("is one with a unit that is %s beside a shipped one", async standing => {
    const text = entryText("a0000001", "First", ["one", "other"]), p = await project({ one: "shipped", other: standing }, text);
    expect(await p.only()).toMatchObject({ removed: [], left: [{ id: "a0000001", title: "First", code: "not-shipped", reason: "`other` has not shipped." }] });
    expect(await p.now()).toBe(text);
  });

  it("is one with a name that fits no unit, with the command that says what the name was", async () => {
    const p = await project({ one: "shipped", open: "building" }, entryText("a0000001", "First", ["open", "one", "missing"]));
    expect(await p.only()).toMatchObject({ removed: [], left: [{ code: "name-unsettled", reason: "`missing` fits no design unit. `open` has not shipped.", remedy: { text: "See what the records show about the name: arc direction check missing.", argv: ["arc", "direction", "check", "missing"] } }] });
  });

  it("is one with such a name in the person's own order too, with the command that looks there", async () => {
    const p = await project({ one: "shipped" }, entryText("a0000001", "First", ["missing"]), entryText("b0000001", "Mine", ["missing"])), remedies = (await p.both()).map(each => each.state === "tidied" ? each.left[0]?.remedy : null);
    expect(remedies.map(remedy => remedy?.argv)).toEqual([["arc", "direction", "check", "missing"], ["arc", "direction", "check", "missing", "--personal"]]);
    expect(remedies[1]?.text).toContain("arc direction check missing --personal.");
  });

  it("is one with a name that a unit gave up in a rename, though a shipped unit had it too", async () => {
    const p = await project({ former: "shipped", current: "building" }, entryText("a0000001", "First", ["former"]));
    p.stored(p.unit("current")).formerSlugs.push(SlugSchema.parse("former"));
    expect(await p.only()).toMatchObject({ removed: [], left: [{ code: "name-unsettled" }] });
  });

  it("is one with a name that several open units have", async () => {
    const p = await project({ first: "designing", second: "planned", one: "shipped" }, entryText("a0000001", "First", ["one", "shared"]));
    const store = createClashDouble(p.store, { slug: "shared", holders: [p.unit("first").reference, p.unit("second").reference] });
    expect(await p.only(store)).toMatchObject({ removed: [], left: [{ code: "name-unsettled", reason: "More than one open design unit has the name `shared`." }] });
  });

  it("is one whose name an open unit has taken again", async () => {
    const p = await project({ one: "shipped" }, entryText("a0000001", "First", ["one"]));
    await p.add("one", "designing");
    expect(await p.only()).toMatchObject({ removed: [], left: [{ code: "not-shipped" }] });
  });

  it("is an outcome, and an entry with no name, neither of which has work to ship", async () => {
    const text = outcomeText("aaaaaaaa", "Goal", "- _Work:_ `one`\n") + entryText("a0000001", "First") + outcomeText("bbbbbbbb", "Empty"), p = await project({ one: "shipped" }, text);
    expect(await p.only()).toMatchObject({ removed: [], left: [] });
    expect(await p.now()).toBe(text);
  });
});

describe("a unit whose record cannot be read", () => {
  it("holds back the entries that name it, also when an older unit of that name has shipped", async () => {
    const p = await project({ one: "shipped" }, entryText("a0000001", "First", ["one"]) + entryText("a0000002", "Second", ["two"]));
    await p.add("two", "shipped");
    const broken = p.stored(await p.add("one", "designing"));
    broken.content = broken.content.replace("`Planning`", "`Dreaming`");
    expect(await p.only()).toMatchObject({ removed: [{ id: "a0000002" }], left: [{ id: "a0000001", code: "name-unsettled", reason: "The record of design unit `one` cannot be read." }] });
  });

  /** a listing with one more record that could not be decoded, known by its path alone, or one that is incomplete with no word why */
  const listing = (store: Store, change: object): Store => Object.assign(Object.create(store) as Store, { list: async (input: Parameters<Store["list"]>[0]) => {
    const read = await store.list(input);
    return input.kind !== "work-item/meta" || read.status === "refused" ? read : { status: "ok", result: { ...read.result, ...change } };
  } });
  const UNNAMED = { kind: "unreadable", key: "refs/arc/work/12345678:meta.md", condition: "Object 0123 is missing", remedy: { text: "Fetch it." } };

  it.each([
    { given: "a record that no name goes with", change: { diagnostics: [UNNAMED] }, says: /Object 0123 is missing\. Fetch it\./u },
    { given: "a listing that leaves something out and does not say what", change: { missed: true }, says: /incomplete/u },
  ])("holds back every entry when all that is known is $given, and says why", async ({ change, says }) => {
    const text = entryText("a0000001", "First", ["one"]) + entryText("a0000002", "Second", ["open"]), p = await project({ one: "shipped", open: "building" }, text);
    const result = await p.tidy(listing(p.store, change));
    expect(result).toMatchObject({ documents: [{ removed: [], left: [{ id: "a0000001", code: "units-unread", reason: expect.stringMatching(/cannot be read.*may have/u) }, { id: "a0000002", code: "not-shipped" }] }, { document: "personal-direction", removed: [], left: [] }],
      warnings: [{ code: "units-unread", reason: expect.stringMatching(says) }] });
    if (result.state !== "settled") throw new Error("Expected a tidy result");
    expect(needsRepair(result)).toBe(true);
    expect(await p.now()).toBe(text);
    expect(await p.only()).toMatchObject({ removed: [{ id: "a0000001" }] });
  });
});

describe("a document that is not updated", () => {
  it("is one with an unsettled conflict, and its result names it and the commands that settle it", async () => {
    const text = entryText("a0000001", "First", ["one"]) + entryText("a0000002", "Second", ["open"]), p = await project({ one: "shipped", open: "building" }, text);
    await fileConflicts(p.store, directionConflict("item", "a0000002"));
    expect(await p.only()).toMatchObject({ document: "project-direction", state: "not-updated", code: "record-conflicted", reason: expect.stringContaining("conflict"), remedy: { text: expect.stringMatching(/arc status --conflicts project-vector\/project\/project\/item.*Then run `arc direction tidy`\./u) } });
    expect(await p.now()).toBe(text);
  });

  it("is absent or empty with nothing to do", async () => {
    for (const content of [undefined, "## No outcome\n"]) expect(await (await project({ one: "shipped" }, content)).only()).toEqual({ document: "project-direction", state: "tidied", removed: [], left: [] });
  });
});

describe("a person's own order", () => {
  const first = entryText("a0000001", "First", ["one"]), second = entryText("a0000002", "Second", ["open"]), mine = entryText("b0000001", "Mine", ["one"]), later = entryText("b0000002", "Later", ["open"]);

  it("is tidied beside the project's, each with a result and a write of its own", async () => {
    const p = await project({ one: "shipped", open: "building" }, first + second, mine + later);
    expect(await p.both()).toMatchObject([{ document: "project-direction", removed: [{ id: "a0000001" }], left: [{ id: "a0000002" }] }, { document: "personal-direction", removed: [{ id: "b0000001", title: "Mine", names: ["one"] }], left: [{ id: "b0000002", code: "not-shipped" }] }]);
    expect([await p.now(), await p.now(MINE)]).toEqual([second, later]);
    expect(await findEntryRemovals({ ids: ["b0000001"] }, p.context)).toMatchObject({ removals: [{ kind: "done", reason: "Shipped: one", from: { list: "personal-direction" } }] });
  });

  it.each([{ stuck: "the person's own", at: 1 }, { stuck: "the project's", at: 0 }])("does not wait for the other when $stuck is in conflict, and a second run finishes that one", async ({ at }) => {
    const p = await project({ one: "shipped" }, first, mine), references = [directionReference, MINE], conflict = directionConflict("item", at === 0 ? "a0000001" : "b0000001", references[at]);
    await fileConflicts(p.store, conflict);
    const documents = await p.both(), shows = at === 0 ? "`arc direction`" : "`arc direction --personal`";
    expect(documents[at]).toMatchObject({ state: "not-updated", code: "record-conflicted", remedy: { text: expect.stringContaining(shows) } });
    expect(documents[1 - at]).toMatchObject({ state: "tidied", removed: [{ title: at === 0 ? "Mine" : "First" }] });
    const { reference, version, content } = lifecycleSuccess(await p.store.read({ reference: at === 0 ? directionReference : MINE }));
    lifecycleSuccess(await p.store.write({ action: "put", reference, expected: version, content, resolves: [conflict.reference], provenance: { verb: "save", lifecycleAction: "edit" } }));
    const again = await p.both();
    expect(again[at]).toMatchObject({ state: "tidied", removed: [{ title: at === 0 ? "First" : "Mine" }] });
    expect(again[1 - at]).toMatchObject({ state: "tidied", removed: [] });
  });

  it("is left alone when it is another person's", async () => {
    const p = await project({ one: "shipped" }, first), theirs = ownReference("alice");
    p.store.environment.identity = "alice";
    await p.seed(theirs, mine);
    p.store.environment.identity = "test-user";
    expect(await p.both()).toMatchObject([{ removed: [{ id: "a0000001" }] }, { document: "personal-direction", removed: [], left: [] }]);
    p.store.environment.identity = "alice";
    expect(await p.now(theirs)).toBe(mine);
  });
});

describe("a request that is refused whole", () => {
  it.each([
    { given: "the units cannot be listed", listed: { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work", condition: "It is damaged.", remedy: { text: "Repair it." } } }, code: "namespace-corrupt" },
    { given: "their listing cannot be read", listed: { status: "ok", result: { status: "unreadable", condition: "It is damaged.", remedy: { text: "Repair it." } } }, code: "listing-unreadable" },
  ])("is one for which $given", async ({ listed, code }) => {
    const p = await project({ one: "shipped" }, entryText("a0000001", "First", ["one"]));
    const store = Object.assign(Object.create(p.store) as Store, { list: async (input: Parameters<Store["list"]>[0]) => input.kind === "work-item/meta" ? listed : p.store.list(input) });
    expect(await p.tidy(store)).toMatchObject({ mode: "direction-tidy", state: "refused", code, reason: "It is damaged.", remedy: { text: "Repair it." } });
    expect(await p.now()).toContain("First");
  });

  it("is one by nobody that ARC knows", async () => {
    const p = await project({ one: "shipped" }, entryText("a0000001", "First", ["one"]));
    expect(await tidyDirections({ ...p.context, identity: "" })).toMatchObject({ state: "refused", code: "identity-missing" });
  });
});
