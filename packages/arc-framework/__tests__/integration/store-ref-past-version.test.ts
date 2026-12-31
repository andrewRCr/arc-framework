/** what a record held at a time in the past: found along its own ref's commits, on the line of the clone that merged them */
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, createStoreHandle, withRefReadSession } from "../../src/lib/store/create.js";
import { RecordReferenceSchema, recordReferences, type PastVersion, type RecordReference, type Store, type StoreRecord } from "../../src/lib/store/index.js";
import { makeGitExec } from "../helpers/integration.js";
import type { ConformanceFixture } from "../helpers/store/fixture-contract.js";
import { ReferenceBackend } from "../helpers/store/reference-backend.js";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { listContent, seedList } from "../helpers/store/removal-writes.js";
import { fixtureRenameProvenance, seed, success, testProvenance, update } from "../helpers/store/suite-tools.js";

const backends = [["in-memory", async () => createReferenceFixture()], ["ref", () => createRefFixture()]] as const;
const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc";
const day = (date: number) => new Date(Date.UTC(2026, 2, date, 12));
const holding = (...ids: string[]) => listContent("project-inbox/inbox", ids);

async function at(store: Pick<Store, "pastVersion">, reference: RecordReference, savedBy: Date): Promise<PastVersion> {
  if (!store.pastVersion) throw new Error("Expected a search for a past version");
  return success(await store.pastVersion({ reference, savedBy }));
}

/** date everything a store writes from here on: in memory by its clock, in Git by the committer's */
function writeOn(store: Store, date: Date): void {
  if (store instanceof ReferenceBackend) { store.environment.now = () => date.getTime(); return; }
  vi.stubEnv("GIT_COMMITTER_DATE", date.toISOString());
  onTestFinished(() => { vi.unstubAllEnvs(); });
}

async function save(f: ConformanceFixture, date: Date, reference: RecordReference, content: string): Promise<StoreRecord> {
  writeOn(f.store, date);
  const current = await f.store.read({ reference });
  success(await f.store.write({ action: "put", reference, content, provenance: testProvenance, expected: current.status === "ok" ? current.result.version : null }));
  return success(await f.store.read({ reference }));
}

async function remove(f: ConformanceFixture, date: Date, { reference, version }: StoreRecord): Promise<void> {
  writeOn(f.store, date);
  success(await f.store.write({ action: "remove", reference, expected: version, provenance: testProvenance }));
}

describe.each(backends)("a past version in the %s store", (_name, create) => {
  it("is the newest one saved by the time, that moment included", async () => {
    const f = await create(), inbox = f.reference("project-inbox/inbox");
    for (const [date, ids] of [[1, [A]], [3, [A, B]], [5, [B]]] as const) await save(f, day(date), inbox, holding(...ids));
    expect(await at(f.store, inbox, day(4))).toEqual({ state: "saved", version: { content: holding(A, B), savedAt: day(3) } });
    expect(await at(f.store, inbox, day(3))).toEqual({ state: "saved", version: { content: holding(A, B), savedAt: day(3) } });
    expect(await at(f.store, inbox, new Date(day(3).getTime() - 1000))).toEqual({ state: "saved", version: { content: holding(A), savedAt: day(1) } });
    expect(await at(f.store, inbox, day(9))).toEqual({ state: "saved", version: { content: holding(B), savedAt: day(5) } });
  });

  it("is the first one, and said to be younger, when none is that old", async () => {
    const f = await create(), inbox = f.reference("project-inbox/inbox");
    for (const [date, id] of [[3, A], [5, B]] as const) await save(f, day(date), inbox, holding(id));
    expect(await at(f.store, inbox, day(2))).toEqual({ state: "younger", first: { content: holding(A), savedAt: day(3) } });
  });

  it("has no content between a removal and the record's next creation", async () => {
    const f = await create(), inbox = f.reference("project-inbox/inbox");
    await remove(f, day(3), await save(f, day(1), inbox, holding(A)));
    await save(f, day(5), inbox, holding(B));
    expect(await at(f.store, inbox, day(4))).toEqual({ state: "saved", version: { content: null, savedAt: day(3) } });
    expect(await at(f.store, inbox, day(2))).toEqual({ state: "saved", version: { content: holding(A), savedAt: day(1) } });
    expect(await at(f.store, inbox, day(6))).toEqual({ state: "saved", version: { content: holding(B), savedAt: day(5) } });
    expect(await at(f.store, inbox, new Date(0))).toEqual({ state: "younger", first: { content: holding(A), savedAt: day(1) } });
  });

  it("is of that record alone, not of another beside it", async () => {
    const f = await create(), inbox = f.reference("project-inbox/inbox");
    const receive = async (date: number, suffix: string) => { const receipt = f.reference("project-inbox/routing-receipt", suffix); await save(f, day(date), receipt, f.content(receipt)); };
    await receive(1, "one");
    expect(await at(f.store, inbox, day(9))).toEqual({ state: "never-saved" });
    await save(f, day(2), inbox, holding(A));
    await receive(3, "two");
    expect(await at(f.store, inbox, day(9))).toEqual({ state: "saved", version: { content: holding(A), savedAt: day(2) } });
    expect(await at(f.store, inbox, day(1))).toEqual({ state: "younger", first: { content: holding(A), savedAt: day(2) } });
  });

  it("is never another person's, by its date or from a saved state", async () => {
    const f = await create(), personal = f.reference("personal/inbox");
    const saved = await save(f, day(1), personal, listContent("personal/inbox", [A])), asOf = await f.settle();
    expect(await at(f.store, personal, day(2))).toMatchObject({ state: "saved" });
    expect(success(await f.store.read({ reference: personal, asOf }))).toEqual(saved);
    f.identity("alice");
    for (const read of [f.store.pastVersion?.({ reference: personal, savedBy: day(2) }), f.store.read({ reference: personal, asOf })]) {
      expect(await read).toMatchObject({ status: "refused", refusal: { code: "not-found", reference: personal } });
    }
  });

  it("is still found after its unit is renamed and completed", async () => {
    const f = await create();
    writeOn(f.store, day(1));
    const unit = await seed(f, f.reference("work-item/meta")), list = await seedList(f, "work-item/inbound", [A], unit);
    writeOn(f.store, day(3));
    const renamed = RecordReferenceSchema.parse({ ...unit.reference, owner: { ...unit.reference.owner, name: "second-name" } });
    success(await f.store.write({ ...update(f, unit), reference: renamed, provenance: fixtureRenameProvenance }));
    const inbound = recordReferences["work-item/inbound"](renamed.owner);
    await save(f, day(5), inbound, listContent("work-item/inbound", [B]));
    writeOn(f.store, day(7));
    success(await f.store.write({ ...update(f, success(await f.store.read({ reference: renamed }))), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } }));
    expect(await at(f.store, inbound, day(2))).toEqual({ state: "saved", version: { content: list.content, savedAt: day(1) } });
    expect(await at(f.store, inbound, day(6))).toEqual({ state: "saved", version: { content: listContent("work-item/inbound", [B]), savedAt: day(5) } });
  });
});

describe("a past version from the commits of a ref", () => {
  it.each(["default", "separate"] as const)("stays on the line of the clone that merged two histories (%s)", async layout => {
    const h = await refSyncFixture(layout), inbox = RecordReferenceSchema.parse({ kind: "project-inbox/inbox", owner: { type: "project", name: "project" } });
    const saveIn = async (clone: typeof h.a, date: Date, ids: string[]) => save({ store: clone.store } as ConformanceFixture, date, inbox, holding(...ids));
    await saveIn(h.a, day(1), [A]);
    success(await h.a.store.push());
    success(await h.b.store.pull());
    // the other clone wrote this one after the merging clone's last, and long before the two met
    await saveIn(h.b, day(4), [A, B]);
    success(await h.b.store.push());
    await saveIn(h.a, day(3), [A, C]);
    writeOn(h.a.store, day(20));
    success(await h.a.store.pull());
    const merged = success(await h.a.store.read({ reference: inbox }));
    for (const id of [A, B, C]) expect(merged.content).toContain(id);
    expect(await at(h.a.store, inbox, day(10))).toEqual({ state: "saved", version: { content: holding(A, C), savedAt: day(3) } });
    expect(await at(h.a.store, inbox, day(21))).toEqual({ state: "saved", version: { content: merged.content, savedAt: day(20) } });
  });

  it("is dated by the clock of whoever saved it, so one that ran slow ends the walk too soon", async () => {
    const f = await createRefFixture(), inbox = f.reference("project-inbox/inbox");
    for (const [date, id] of [[10, A], [2, B], [12, C]] as const) await save(f, day(date), inbox, holding(id));
    expect(await at(f.store, inbox, day(11))).toEqual({ state: "saved", version: { content: holding(B), savedAt: day(2) } });
    expect(await at(f.store, inbox, day(1))).toEqual({ state: "younger", first: { content: holding(A), savedAt: day(10) } });
  });

  it("is found without the commits before it, and refused when one on the way is missing", async () => {
    const f = await createRefFixture(), git = makeGitExec(f.root), inbox = f.reference("project-inbox/inbox"), commits: string[] = [];
    for (const date of [1, 2, 3, 4]) {
      await save(f, day(date), inbox, holding(`${date}`.repeat(8)));
      commits.push((await git("git", ["rev-parse", "refs/arc/project/inbox"])).stdout.trim());
    }
    await removeLooseObject(f.root, commits[0]!);
    expect(await at(f.store, inbox, day(3))).toMatchObject({ state: "saved", version: { savedAt: day(3) } });
    await removeLooseObject(f.root, commits[2]!);
    expect(await f.store.pastVersion?.({ reference: inbox, savedBy: day(2) })).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable" } });
  });
});

describe("a past version through each store a caller can hold", () => {
  it("is read from a command's capture, whose state a later write does not change", async () => {
    vi.stubEnv("ARC_IN_REPO_STORE", "");
    const f = await createRefFixture(), inbox = f.reference("project-inbox/inbox");
    await save(f, day(1), inbox, holding(A));
    const locks = { tracked: async <T>(run: () => Promise<T>) => run(), notes: async <T>(run: () => Promise<T>) => run() };
    const handle = createStoreHandle({ ...f.ports, remote: async () => null, locks });
    try {
      expect(await at(handle.store, inbox, day(9))).toMatchObject({ version: { savedAt: day(1) } });
      await save(f, day(2), inbox, holding(B));
      expect(await at(handle.store, inbox, day(9))).toMatchObject({ version: { savedAt: day(1) } });
    } finally { await handle.close(); }
  });

  it("starts Git once within a session, or twice for a record that is younger, however long its history is", async () => {
    const f = await createRefFixture(), inbox = f.reference("project-inbox/inbox"), starts: string[] = [];
    for (let date = 1; date <= 8; date += 1) await save(f, day(date), inbox, holding(`${date}`.repeat(8)));
    await withRefReadSession({ ...f.ports,
      exec: (command, args, options) => { starts.push(args[0] ?? ""); return f.ports.exec(command, args, options); },
      rawExec: (args, options) => { if (options?.batchReader === undefined) starts.push(args[0] ?? ""); return f.ports.rawExec(args, options); },
    }, async store => {
      starts.length = 0;
      expect(await at(store, inbox, day(2))).toMatchObject({ state: "saved" });
      expect(starts).toEqual(["rev-list"]);
      expect(await at(store, inbox, new Date(0))).toMatchObject({ state: "younger" });
      expect(starts).toEqual(["rev-list", "rev-list", "rev-list"]);
    });
  });

  it("comes from the plain ref store too", async () => {
    const f = await createRefFixture(), inbox = f.reference("project-inbox/inbox");
    await save(f, day(1), inbox, holding(A));
    expect(await at(createRefStore(f.ports), inbox, day(2))).toMatchObject({ state: "saved" });
  });
});
