/** Saves a ref update outside ARC drops are held, reported with commands that settle them, and never written over. */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { refSyncFixture, type RefSyncFixture } from "../helpers/store/ref-sync.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { success } from "../helpers/store/suite-tools.js";
import { follow, look } from "../helpers/store/rollback.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, RecordReferenceSchema, type StateVersion, type Store } from "../../src/lib/store/index.js";
import type { RecordReference } from "../../src/lib/store/identity.js";

type Side = RefSyncFixture["a"];
const forced = "+refs/arc/*:refs/arc/*", provenance = { verb: "save", lifecycleAction: "save" };
const quarter = ArchiveQuarterSchema.parse("2026-q4");
// each case works in two clones, and starting Git takes many times longer on Windows
const CASE_TIMEOUT_MS = process.platform === "win32" ? 120_000 : 30_000;

/** Create a work item with one document beside its meta, which any text can replace. */
async function item(side: Side, name: string) {
  const { reference } = success(await side.store.write({ action: "put", expected: null, content: makeMetaFixture(name),
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }),
    placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "activate" } }));
  if (reference.owner.type !== "work-item" || reference.owner.uid === undefined) throw new Error("A stored item needs its UID");
  const note = RecordReferenceSchema.parse({ kind: "work-item/companion", owner: reference.owner, key: "extra" });
  success(await side.store.write({ action: "put", expected: null, content: "published\n", reference: note, provenance }));
  return { meta: reference, note, ref: `refs/arc/work/${reference.owner.uid}` };
}

async function save(store: Store, reference: RecordReference, content: string) {
  return store.write({ action: "put", reference, content, expected: success(await store.read({ reference })).version, provenance });
}

async function place(store: Store, reference: RecordReference, placement: { kind: "active" } | { kind: "completed"; quarter: typeof quarter }): Promise<void> {
  const record = success(await store.read({ reference })), verb = placement.kind === "active" ? "reopen" : "archive";
  success(await store.write({ action: "put", reference: record.reference, expected: record.version, content: record.content,
    placement, provenance: { verb, lifecycleAction: verb } }));
}

const tip = async (side: Side, ref: string): Promise<string> => (await side.git(["rev-parse", ref])).stdout.trim();
const held = async (side: Side): Promise<string[]> =>
  (await side.git(["for-each-ref", "--format=%(refname)", "refs/arc-lost/"])).stdout.split(/\r?\n/u).filter(Boolean);

/** Publish two items, save one twice more, then let a forced fetch put its published version back. */
async function rolledBack(layout: "default" | "separate") {
  const h = await refSyncFixture(layout), lost = await item(h.a, "lost"), other = await item(h.a, "other");
  success(await h.a.store.push());
  const older = await tip(h.a, lost.ref);
  for (const content of ["second\n", "third\n"]) success(await save(h.a.store, lost.note, content));
  const newer = await tip(h.a, lost.ref), from = success(await h.a.store.version());
  expect(await look(h.a.store, from)).toEqual({ compared: false, refusal: null });
  await h.a.git(["fetch", h.origin, forced]);
  expect(await tip(h.a, lost.ref)).toBe(older);
  return { ...h, lost, other, older, newer, from };
}

describe.each(["default", "separate"] as const)("saves lost outside ARC (%s)", { timeout: CASE_TIMEOUT_MS }, (layout) => {
  it("names what a forced fetch dropped, stops writes to that record alone, and restores it with the printed command", async () => {
    const h = await rolledBack(layout), { store } = h.a;
    const found = await look(store, h.from);
    expect(found).toMatchObject({ compared: true, refusal: { code: "record-rolled-back", refs: [h.lost.ref],
      condition: `${h.lost.ref} (lost) went back outside ARC from ${h.newer.slice(0, 12)} to ${h.older.slice(0, 12)}, which lacks 2 saves.` } });
    expect(await look(createRefStore(h.a.ports), null)).toEqual({ compared: false, refusal: found.refusal });

    expect(await save(store, h.lost.note, "on top\n")).toMatchObject({ status: "refused", refusal: found.refusal });
    success(await save(store, h.other.note, "unrelated\n"));
    const [one, two] = await Promise.all([h.other.note, h.lost.note].map(async (reference) => success(await store.read({ reference }))));
    if (!one || !two) throw new Error("Both notes should read");
    expect(await store.batch({ provenance, writes: [one, two].map(({ reference, version }) => ({ action: "put" as const, reference, expected: version, content: "both\n" })) }))
      .toMatchObject({ status: "refused", refusal: { code: "record-rolled-back" } });
    expect(await tip(h.a, h.lost.ref)).toBe(h.older);
    expect(success(await store.read({ reference: h.other.note })).content).toBe("unrelated\n");

    await follow(h.a, found.refusal?.remedy.text ?? "", "Restore");
    expect(success(await store.read({ reference: h.lost.note })).content).toBe("third\n");
    success(await save(store, h.lost.note, "after\n"));
    expect(await held(h.a)).toEqual([]);
    expect(await look(store, h.from)).toEqual({ compared: false, refusal: null });
  });

  it("keeps the older version for every checkout once the lost saves are set aside", async () => {
    const h = await rolledBack(layout), { store } = h.a;
    const { refusal } = await look(store, h.from);
    await follow(h.a, refusal?.remedy.text ?? "", "Or keep");
    success(await save(store, h.lost.note, "on top of the older\n"));
    expect(await held(h.a)).toEqual([]);
    expect(await look(createRefStore(h.a.ports), h.from)).toEqual({ compared: false, refusal: null });
    expect((await h.a.git(["for-each-ref", "--format=%(objectname)", "refs/arc-kept/"])).stdout.trim()).toBe(h.newer);
  });

  it("reports a record a pruning fetch deleted, and restores it", async () => {
    const h = await rolledBack(layout), { store } = h.a, unpublished = await item(h.a, "unpublished");
    const from = success(await store.version()), newest = await tip(h.a, unpublished.ref);
    await h.a.git(["fetch", "--prune", h.origin, forced]);
    const { refusal } = await look(store, from);
    expect(refusal).toMatchObject({ refs: [unpublished.ref],
      condition: `${unpublished.ref} (unpublished) was deleted outside ARC at ${newest.slice(0, 12)}, and 2 saves would be lost with it.` });
    await follow(h.a, refusal?.remedy.text ?? "", "Restore");
    expect(success(await store.read({ reference: unpublished.note })).content).toBe("published\n");
  });

  it("restores saves another clone's version replaced, and lets a pull merge the two", async () => {
    const h = await rolledBack(layout), theirs = RecordReferenceSchema.parse({ ...h.lost.note, key: "theirs" });
    success(await h.b.store.pull());
    success(await h.b.store.write({ action: "put", reference: theirs, expected: null, content: "from the other clone\n", provenance }));
    success(await h.b.store.push());
    await h.a.git(["fetch", h.origin, forced]);
    const { refusal } = await look(h.a.store, h.from);
    expect(refusal?.condition).toMatch(/was replaced outside ARC: \w+ holds 2 saves that \w+ lacks, and \w+ holds 1 save that \w+ lacks\.$/u);
    await follow(h.a, refusal?.remedy.text ?? "", "Restore");
    success(await h.a.store.pull());
    expect(await look(h.a.store, h.from)).toEqual({ compared: false, refusal: null });
    expect(success(await h.a.store.read({ reference: h.lost.note })).content).toBe("third\n");
    expect(success(await h.a.store.read({ reference: theirs })).content).toBe("from the other clone\n");
  });

  it("holds a rolled-back record out of a pull that merges the others", async () => {
    const h = await rolledBack(layout);
    success(await h.b.store.pull());
    for (const { note } of [h.lost, h.other]) success(await save(h.b.store, note, "from the other clone\n"));
    success(await h.b.store.push());
    const { refusal } = await look(h.a.store, h.from);
    const notices = success(await h.a.store.pull()).pulls.flatMap((pull) => pull.notices);
    expect(notices).toEqual([expect.objectContaining({ ref: h.lost.ref, condition: refusal?.condition, remedy: refusal?.remedy })]);
    expect(await tip(h.a, h.lost.ref)).toBe(h.older);
    expect(success(await h.a.store.read({ reference: h.other.note })).content).toBe("from the other clone\n");
  });
});

it.each(["went back", "was replaced"] as const)("publishes the other records, but not one that %s, until its lost saves are restored", { timeout: CASE_TIMEOUT_MS }, async (change) => {
  const h = await rolledBack("default"), { store } = h.a, published = async (ref: string): Promise<string> => (await h.remote("git", ["rev-parse", ref])).stdout.trim();
  const second = await tip(h.a, `${h.newer}^`), commit = ["-c", "user.name=x", "-c", "user.email=x@example.com", "commit-tree", `${second}^{tree}`, "-p", h.older];
  await h.a.git(["update-ref", h.lost.ref, change === "went back" ? second
    : (await h.a.git([...commit, "-m", (await h.a.git(["log", "-1", "--format=%B", second])).stdout])).stdout.trim()]);
  const { refusal } = await look(store, h.from);
  success(await save(store, h.other.note, "unrelated\n"));
  const failed = (await success(await store.push())).publishes.filter(({ status }) => status === "failed");
  expect(failed).toEqual([expect.objectContaining({ families: ["work-item"], failure: expect.objectContaining({ condition: refusal?.condition, remedy: refusal?.remedy }) as unknown })]);
  expect(await published(h.lost.ref)).toBe(h.older);
  expect(await published(h.other.ref)).toBe(await tip(h.a, h.other.ref));
  await follow(h.a, refusal?.remedy.text ?? "", "Restore");
  expect(success(await store.push()).publishes.filter(({ status }) => status === "failed")).toEqual([]);
  expect(await published(h.lost.ref)).toBe(h.newer);
});

it("reports no failure for a rolled-back record that has nothing to publish", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await rolledBack("default");
  await look(h.a.store, h.from);
  expect(success(await h.a.store.push()).publishes.filter(({ status }) => status === "failed")).toEqual([]);
  expect(await held(h.a)).toHaveLength(1);
});

it("goes on holding lost saves whose history Git can't read, and notices a healthy loss beside them", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await rolledBack("default"), { store } = h.a;
  success(await save(store, h.other.note, "second\n"));
  const from = success(await store.version()), healthy = await tip(h.a, h.other.ref), missing = await tip(h.a, `${h.newer}^`);
  await look(store, h.from);
  await rm(join(h.a.root, ".git", "objects", missing.slice(0, 2), missing.slice(2)));
  await h.a.git(["update-ref", h.other.ref, `${healthy}^`]);
  const { compared, refusal } = await look(createRefStore(h.a.ports), from);
  expect({ compared, refs: refusal?.refs }).toEqual({ compared: true, refs: [h.lost.ref, h.other.ref].sort() });
  expect(refusal?.condition).toContain(`${h.lost.ref} (lost) changed outside ARC from ${h.newer.slice(0, 12)} to ${h.older.slice(0, 12)}. Git can't read all of its history`);
  expect(refusal?.condition).toContain("(other) went back outside ARC");
  expect(await save(store, h.lost.note, "on top\n")).toMatchObject({ status: "refused", refusal: { code: "record-rolled-back" } });
  expect(await held(h.a)).toHaveLength(2);
  await follow(h.a, refusal?.remedy.text ?? "", "Or keep");
  for (const { note } of [h.lost, h.other]) success(await save(store, note, "goes on\n"));
  expect(await held(h.a)).toEqual([]);
});

it("holds back an end withdrawn over a rolled-back record, and withdraws it once the record settles", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await refSyncFixture(), { meta, ref } = await item(h.a, "ended-twice");
  success(await h.a.store.push());
  success(await h.b.store.pull());
  await place(h.b.store, meta, { kind: "completed", quarter });
  success(await h.b.store.push());
  await place(h.a.store, meta, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2027-q1") });
  const pin = ref.replace("refs/arc/", "refs/arc-lost/"), tree = (await h.a.git(["rev-parse", `${ref.replace("refs/arc/", "refs/arc/history/")}^{tree}`])).stdout.trim();
  await h.a.git(["update-ref", pin, (await h.a.git(["-c", "user.name=x", "-c", "user.email=x@example.com", "commit-tree", tree, "-m", "save ended-twice"])).stdout.trim()]);
  const notices = async () => success(await h.a.store.pull()).pulls.flatMap((pull) => pull.notices);
  expect(await notices()).toContainEqual(expect.objectContaining({ ref, remedy: { text: expect.stringContaining("Restore the lost saves:") as string } }));
  await h.a.git(["update-ref", "-d", pin]);
  expect(await notices()).toContainEqual(expect.objectContaining({ kind: "end-withdrawn" }));
});

it("reports nothing after ARC's own ends, reopens, removals and merges", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await refSyncFixture(), { store } = h.a;
  const [ended, reopened, removed, shared] = [await item(h.a, "ended"), await item(h.a, "reopened"), await item(h.a, "removed"), await item(h.a, "shared")];
  success(await store.push());
  success(await h.b.store.pull());
  success(await save(h.b.store, shared.note, "from the other clone\n"));
  await place(h.b.store, shared.meta, { kind: "completed", quarter });
  success(await h.b.store.push());
  const seen = [success(await store.version())];
  const step = async (change: () => Promise<unknown>): Promise<void> => {
    await change();
    for (const from of seen) expect(await look(store, from)).toEqual({ compared: false, refusal: null });
    seen.push(success(await store.version()));
  };
  await step(() => place(store, ended.meta, { kind: "completed", quarter }));
  await step(() => place(store, reopened.meta, { kind: "completed", quarter }));
  await step(() => place(store, reopened.meta, { kind: "active" }));
  await step(async () => {
    const record = success(await store.read({ reference: removed.meta }));
    success(await store.write({ action: "remove", reference: removed.meta, expected: record.version, provenance: { verb: "remove", lifecycleAction: "remove" } }));
  });
  await step(async () => success(await store.pull()));
  await step(async () => success(await store.push()));
  await step(() => h.a.git(["fetch", h.origin, "refs/arc/*:refs/arc/*"]));
  expect(await held(h.a)).toEqual([]);
});

it("starts no process while nothing moved, and the same few however many records did", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await refSyncFixture(), calls: string[] = [];
  const store = createRefStore({ ...h.a.ports, exec: async (command, args, options) => { calls.push(args.join(" ")); return h.a.ports.exec(command, args, options); },
    execInput: async (args, input, options) => { calls.push(args.join(" ")); return h.a.ports.execInput(args, input, options); } });
  const items = [];
  for (const name of ["one", "two", "three", "four", "five", "six"]) items.push(await item(h.a, name));
  const processes = async (from: StateVersion): Promise<string[]> => {
    const to = success(await store.version());
    calls.length = 0;
    if (!store.rollbacks) throw new Error("The ref store reports no rollbacks");
    success(await store.rollbacks({ from, to }));
    return [...calls];
  };
  const from = success(await store.version());
  expect(await processes(from)).toEqual([]);
  if (items[0]) success(await save(h.a.store, items[0].note, "moved\n"));
  const one = await processes(from);
  for (const { note } of items.slice(1)) success(await save(h.a.store, note, "moved\n"));
  expect(await processes(from)).toHaveLength(one.length);
  if (items[0]) await place(h.a.store, items[0].meta, { kind: "completed", quarter });
  expect(await processes(from)).toHaveLength(one.length);
  expect(one.map((call) => /\b(?:rev-list|for-each-ref)\b/u.exec(call)?.[0]).filter(Boolean)).toEqual(["rev-list"]);
});

it("refuses to compare a state with one its records went back to", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await rolledBack("default"), to = success(await h.a.store.version());
  expect(await h.a.store.changes({ from: h.from, to })).toMatchObject({ status: "refused", refusal: { code: "record-rolled-back", refs: [h.lost.ref] } });
  expect(success(await h.a.store.changes({ from: to, to: h.from }))).toHaveLength(2);
});

it("refuses to compare across a permanent record's disappearance, unless the comparison is about other records", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await refSyncFixture("default"), { store } = h.a, { note } = await item(h.a, "kept"), ref = "refs/arc/user/andrew/personal";
  const inbox = RecordReferenceSchema.parse({ kind: "personal/inbox", owner: { type: "person", name: "andrew" } });
  success(await store.write({ action: "put", reference: inbox, expected: null, content: "# User Inbox\n", provenance }));
  const from = success(await store.version());
  await h.a.git(["update-ref", "-d", ref]);
  await follow(h.a, (await look(store, from)).refusal?.remedy.text ?? "", "Or keep");
  const to = success(await store.version());
  for (const references of [undefined, [inbox]]) expect(await store.changes({ from, to, references })).toMatchObject({ status: "refused", refusal: { code: "record-rolled-back", refs: [ref] } });
  expect(success(await store.changes({ from, to, references: [note] }))).toEqual([]);
  const peer = createRefStore({ ...h.a.ports, identity: async () => SlugSchema.parse("peer") });
  success(await peer.write({ action: "put", reference: RecordReferenceSchema.parse({ kind: "personal/inbox", owner: { type: "person", name: "peer" } }),
    expected: null, content: "# User Inbox\n", provenance }));
  const joined = success(await store.version());
  expect(await store.changes({ from, to: joined })).toMatchObject({ status: "refused", refusal: { code: "record-rolled-back", refs: [ref] } });
  expect(success(await peer.changes({ from, to: joined }))).toHaveLength(1);
});

it("refuses to compare across an archive quarter's disappearance", { timeout: CASE_TIMEOUT_MS }, async () => {
  const h = await refSyncFixture("default"), { store } = h.a, ref = `refs/arc/archive/${quarter}`;
  await place(store, (await item(h.a, "done")).meta, { kind: "completed", quarter });
  const from = success(await store.version());
  await h.a.git(["update-ref", "-d", ref]);
  expect(await store.changes({ from, to: success(await store.version()) })).toMatchObject({ status: "refused", refusal: { code: "record-rolled-back", refs: [ref] } });
});

describe.each(["default", "separate"] as const)("the log of state moves (%s)", { timeout: CASE_TIMEOUT_MS }, (layout) => {
  const entries = async (side: Side, ref: string): Promise<string[]> =>
    (await side.git(["reflog", "show", "--format=%H", ref])).stdout.split(/\r?\n/u).filter(Boolean);

  const logs = async (side: Side): Promise<string[]> => (await side.git(["reflog", "list"])).stdout.split(/\r?\n/u)
    .filter((ref) => ref.startsWith("refs/arc") && !ref.includes("/history/"));

  it("records each save and what a forced fetch replaced", async () => {
    const h = await rolledBack(layout);
    expect((await entries(h.a, h.lost.ref)).slice(0, 2)).toEqual([h.older, h.newer]);
    expect(await entries(h.a, h.lost.ref)).toHaveLength(5);
  });

  it("starts at the next save for a record that had none", async () => {
    const h = await refSyncFixture(layout), { note, ref } = await item(h.a, "unlogged");
    await h.a.git(["reflog", "drop", ref]);
    expect((await h.a.git(["reflog", "list"])).stdout).not.toContain(ref);
    success(await save(h.a.store, note, "logged again\n"));
    expect(await entries(h.a, ref)).toEqual([await tip(h.a, ref)]);
  });

  it("is trimmed to Git's configured age by a handoff's maintenance, and keeps no superseded manifest", async () => {
    const h = await refSyncFixture(layout), { note, ref } = await item(h.a, "trimmed");
    success(await save(h.a.store, note, "second\n"));
    success(await h.a.store.push());
    success(await h.b.store.pull());
    success(await save(h.b.store, note, "from the other clone\n"));
    success(await h.b.store.push());
    success(await h.a.store.pull());
    success(await h.a.store.version());
    success(await h.a.store.maintain());
    expect((await entries(h.a, ref)).length).toBeGreaterThan(1);
    expect(await entries(h.a, "refs/arc/tmp/version")).toEqual([]);
    await h.a.git(["config", "gc.reflogExpire", "now"]);
    success(await h.a.store.maintain());
    for (const { length } of await Promise.all((await logs(h.a)).map((each) => entries(h.a, each)))) expect(length).toBe(0);
    success(await save(h.a.store, note, "third\n"));
  });
});
