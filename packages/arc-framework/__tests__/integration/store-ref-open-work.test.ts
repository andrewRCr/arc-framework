/** one read returns every open item by its metadata, whichever backend holds it, at a cost finished work does not raise */
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, createStoreHandle, withRefReadSession } from "../../src/lib/store/create.js";
import {
  RecordReferenceSchema, type OpenWork, type RecordReference, type Store, type StoreRecord,
} from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import type { ConformanceFixture } from "../helpers/store/fixture-contract.js";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { plantRef, removeLooseObject } from "../helpers/store/ref-plant.js";
import { plantRefPrimary } from "../helpers/store/ref-primary-plant.js";
import { seed, success, testProvenance, update } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4");
const completed = { kind: "completed", quarter } as const, active = { kind: "active" } as const;
const firstUid = "00000000-0000-4000-8000-000000000001";
const backends = [["in-memory", async () => createReferenceFixture()], ["ref", () => createRefFixture()]] as const;

async function openWork(store: Pick<Store, "openWork">): Promise<OpenWork> {
  if (!store.openWork) throw new Error("Expected a read of open work");
  return success(await store.openWork());
}

function uidOf({ owner }: RecordReference): string {
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored item's UID");
  return owner.uid;
}

/** the item a record stands for, as the read describes it */
function item(type: "work-unit" | "cohort" | "errand", { reference }: Pick<StoreRecord, "reference">, formerNames: string[] = []) {
  return { type, name: reference.owner.name, formerNames, uid: uidOf(reference), reference };
}

async function place(f: ConformanceFixture, { reference }: StoreRecord, placement: typeof active | typeof completed): Promise<StoreRecord> {
  const record = success(await f.store.read({ reference }));
  success(await f.store.write({ ...update(f, record), placement }));
  return success(await f.store.read({ reference }));
}

async function rename(f: ConformanceFixture, record: StoreRecord, name: string): Promise<StoreRecord> {
  const reference = RecordReferenceSchema.parse({ ...record.reference, owner: { ...record.reference.owner, name } });
  success(await f.store.write({ ...update(f, record), reference }));
  return success(await f.store.read({ reference }));
}

/** replace a stored ref's metadata file, keeping its records */
async function writeMetadata(f: RefConformanceFixture, reference: RecordReference, content: string) {
  const { ref, metadataPath } = expandStoredPath(reference, { registry: f.ports.registry });
  const entries = await capturedEntries(f, ref);
  return plantRef(f.root, ref, entries.map(entry => entry.path === metadataPath ? { path: metadataPath, content } : entry));
}

describe.each(backends)("open work in the %s store", (_backend, create) => {
  it("is every design unit in an open placement, every cohort and every Errand", async () => {
    const f = await create();
    const units = [];
    for (const [suffix, placement] of [["planned", { kind: "backlog", commitment: "planned" }],
      ["provisional", { kind: "backlog", commitment: "provisional" }], ["active", active]] as const) {
      units.push(await seed(f, f.reference("work-item/meta", suffix), undefined, placement));
    }
    const cohort = await seed(f, f.reference("cohort/document"));
    const errand = await seed(f, f.reference("work-item/record", "errand"));
    const { items, unread } = await openWork(f.store);
    expect(items).toHaveLength(5);
    expect(items).toEqual(expect.arrayContaining([...units.map(unit => item("work-unit", unit)), item("cohort", cohort), item("errand", errand)]));
    expect(unread).toEqual([]);
  });

  it("keeps the names an item had before", async () => {
    const f = await create();
    const unit = await seed(f, f.reference("work-item/meta")), cohort = await seed(f, f.reference("cohort/document"));
    const renamed = await rename(f, await rename(f, unit, "second-name"), "third-name");
    const renamedCohort = await rename(f, cohort, "second-cohort");
    const { items } = await openWork(f.store);
    expect(items).toHaveLength(2);
    expect(items).toEqual(expect.arrayContaining([item("work-unit", renamed, [unit.reference.owner.name, "second-name"]),
      item("cohort", renamedCohort, [cohort.reference.owner.name])]));
  });

  it("leaves out completed items until they are reopened", async () => {
    const f = await create();
    const unit = await seed(f, f.reference("work-item/meta")), errand = await seed(f, f.reference("work-item/record", "errand"));
    await place(f, unit, completed);
    await place(f, errand, completed);
    expect(await openWork(f.store)).toEqual({ items: [], unread: [] });
    const reopened = await place(f, unit, active);
    expect(await openWork(f.store)).toEqual({ items: [item("work-unit", reopened)], unread: [] });
  });

  it("leaves out an abandoned item, including one whose notes outlive it", async () => {
    const f = await create();
    const gone = await seed(f, f.reference("work-item/meta", "gone")), noted = await seed(f, f.reference("work-item/meta", "noted"));
    await seed(f, RecordReferenceSchema.parse({ owner: noted.reference.owner, kind: "work-item/draft" }));
    for (const { reference, version } of [gone, noted]) {
      success(await f.store.write({ action: "remove", reference, expected: version, provenance: testProvenance }));
    }
    expect(await openWork(f.store)).toEqual({ items: [], unread: [] });
  });

  it("names each item whose metadata cannot be read, and returns the rest", async () => {
    const f = await create();
    const unit = await seed(f, f.reference("work-item/meta")), cohort = await seed(f, f.reference("cohort/document"));
    await f.plant(cohort.reference, "family-unreadable");
    expect(await openWork(f.store)).toEqual({ items: [item("work-unit", unit)], unread: [
      { family: "cohort", uid: uidOf(cohort.reference), refusal: expect.objectContaining({ code: "namespace-corrupt" }) }] });
  });

  it("is not changed by a damaged record beside intact metadata", async () => {
    const f = await create();
    const unit = await seed(f, f.reference("work-item/meta"));
    await f.plant(unit.reference, "unreadable");
    expect(await openWork(f.store)).toEqual({ items: [item("work-unit", unit)], unread: [] });
  });

  it("holds both items that share a name, and resolves every name to the item a lookup finds", async () => {
    const f = await create();
    const first = await seed(f, f.reference("work-item/meta", "first")), second = await seed(f, f.reference("work-item/record", "second"));
    const renamed = await rename(f, first, "renamed-first"), reused = await rename(f, second, first.reference.owner.name);
    const finished = await seed(f, f.reference("work-item/meta", "finished"));
    await place(f, finished, completed);
    const { items } = await openWork(f.store);
    const holding = (name: string) => items.filter(open => open.name === name || open.formerNames.some(former => former === name));
    expect(holding(first.reference.owner.name).map(({ uid }) => uid).sort()).toEqual([renamed, reused].map(({ reference }) => uidOf(reference)).sort());
    for (const { name, reference } of items) {
      expect(success(await f.store.lookup({ kind: "slug", slug: name })).reference).toEqual(reference);
    }
    expect(success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("work-item-second") })).reference)
      .toEqual(holding("work-item-second")[0]?.reference);
  });
});

describe("open work read from live refs", () => {
  it("returns both items that were given one name on two machines", async () => {
    const f = await createRefFixture();
    const local = await seed(f, f.reference("work-item/meta"));
    const arrived = await plantRefPrimary(f, { kind: "cohort/document", uid: firstUid, name: local.reference.owner.name });
    const { items } = await openWork(f.store);
    expect(items).toHaveLength(2);
    expect(items).toEqual(expect.arrayContaining([item("work-unit", local), item("cohort", { reference: arrived })]));
    const lookup = await f.store.lookup({ kind: "slug", slug: local.reference.owner.name });
    expect(lookup).toMatchObject({ status: "refused", refusal: { code: "ambiguous-match",
      candidates: expect.arrayContaining(items.map(({ reference }) => reference)) } });
  });

  it.each(["open", "paused", "awaiting-merge"] as const)("returns an Errand whose record says it is %s", async state => {
    const f = await createRefFixture();
    const head = "a".repeat(40), branch = "chore/tidy-notes";
    const record = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "tidy-notes",
      claimId: "a".repeat(32), intent: "Tidy the notes", branch, createdAt: "2026-10-16T00:00:00Z", updatedAt: "2026-10-16T00:00:00Z",
      origin: "description", originEntry: null, state, savedHead: state === "paused" ? head : null,
      changeRequest: state === "awaiting-merge"
        ? { repositoryRef: "owner/repo", hostRef: "github.com", baseRef: "main", headRef: branch, headSha: head } : null });
    const reference = await plantRefPrimary(f, { kind: "work-item/record", uid: firstUid, name: record.slug,
      content: serializeTransientIdentityRecord(record) });
    expect(await openWork(f.store)).toEqual({ items: [item("errand", { reference })], unread: [] });
  });

  it("leaves out a live item whose metadata says it completed", async () => {
    const f = await createRefFixture();
    const unit = await plantRefPrimary(f, { kind: "work-item/meta", uid: firstUid, name: "finished-elsewhere" });
    await writeMetadata(f, unit, JSON.stringify({ formatVersion: 1, formats: {}, slug: unit.owner.name,
      primary: { role: "work-item/meta", placement: completed } }));
    const cohort = await seed(f, f.reference("cohort/document"));
    await writeMetadata(f, cohort.reference, JSON.stringify({ formatVersion: 1, formats: {}, slug: cohort.reference.owner.name, placement: completed }));
    expect(await openWork(f.store)).toEqual({ items: [], unread: [] });
  });

  it.each([["damaged", "namespace-corrupt"], ["missing", "state-unresolvable"]] as const)("names one item whose metadata file is %s", async (fault, code) => {
    const f = await createRefFixture();
    const intact = await seed(f, f.reference("work-item/meta", "intact")), faulty = await seed(f, f.reference("work-item/meta", "faulty"));
    const planted = await writeMetadata(f, faulty.reference, "not JSON");
    if (fault === "missing") for (const blob of planted.blobs.values()) await removeLooseObject(f.root, blob);
    expect(await openWork(f.store)).toEqual({ items: [item("work-unit", intact)], unread: [
      { family: "work-item", uid: uidOf(faulty.reference), refusal: expect.objectContaining({ code }) }] });
  });

  it("reads as many objects however many units are finished", async () => {
    const f = await createRefFixture();
    let objects = 0;
    const store = createRefStore({ ...f.ports, rawExec: (args, options) => {
      if (args.includes("--batch")) objects += new TextDecoder().decode(options?.input).split("\n").filter(Boolean).length;
      return f.ports.rawExec(args, options);
    } });
    const finish = async (from: number, to: number) => {
      for (let unit = from; unit < to; unit += 1) await place(f, await seed(f, f.reference("work-item/meta", `finished-${unit}`)), completed);
    };
    const measure = async (read: () => Promise<unknown>) => { objects = 0; await read(); return objects; };
    const lookup = () => store.lookup({ kind: "slug", slug: SlugSchema.parse("absent") });
    const open = item("work-unit", await seed(f, f.reference("work-item/meta", "open")));
    await finish(0, 2);
    const small = { open: await measure(async () => expect(await openWork(store)).toEqual({ items: [open], unread: [] })), lookup: await measure(lookup) };
    await finish(2, 14);
    const large = { open: await measure(async () => expect(await openWork(store)).toEqual({ items: [open], unread: [] })), lookup: await measure(lookup) };
    expect(small.open).toBeGreaterThan(0);
    expect(large.open).toBe(small.open);
    // the same measurement shows what a read that kept the archive would add
    expect(large.lookup).toBeGreaterThan(small.lookup);
  }, timeLimit("derived98527ms"));
});

describe("open work through each store a caller can hold", () => {
  it("is read from a command's capture, whose state a later write does not change", async () => {
    vi.stubEnv("ARC_IN_REPO_STORE", "");
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const f = await createRefFixture();
    const before = item("work-unit", await seed(f, f.reference("work-item/meta", "before")));
    const locks = { tracked: async <T>(run: () => Promise<T>) => run(), notes: async <T>(run: () => Promise<T>) => run() };
    const handle = createStoreHandle({ ...f.ports, remote: async () => null, locks });
    try {
      expect(await openWork(handle.store)).toEqual({ items: [before], unread: [] });
      await seed(f, f.reference("work-item/meta", "after"));
      expect(await openWork(handle.store)).toEqual({ items: [before], unread: [] });
    } finally { await handle.close(); }
  });

  it("is read within a session without starting Git again", async () => {
    const f = await createRefFixture();
    const unit = item("work-unit", await seed(f, f.reference("work-item/meta")));
    const starts: string[][] = [];
    await withRefReadSession({ ...f.ports, rawExec: (args, options) => {
      if (options?.batchReader === undefined) starts.push([...args]);
      return f.ports.rawExec(args, options);
    } }, async store => {
      starts.length = 0;
      expect(await openWork(store)).toEqual({ items: [unit], unread: [] });
      expect(starts).toEqual([]);
    });
  });
});
