/** one search of commit messages finds why an entry was removed, and names whatever it could not search */
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, createStoreHandle, withRefReadSession } from "../../src/lib/store/create.js";
import { writeLineageRecord } from "../../src/lib/store/kinds/lineage/index.js";
import type { RefStorePorts } from "../../src/lib/store/ports.js";
import {
  RecordReferenceSchema, recordReferences, type PastRemovals, type PastRemovalsInput, type RecordReference, type RemovalRecord, type Store, type StoreRecord,
} from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { makeGitExec } from "../helpers/integration.js";
import type { ConformanceFixture } from "../helpers/store/fixture-contract.js";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { damageLooseObject, plantRef, removeLooseObject } from "../helpers/store/ref-plant.js";
import { deleteByHand, listContent, plantRemovalCommit, removalRecord, removeEntries, seedList } from "../helpers/store/removal-writes.js";
import { fixtureRenameProvenance, seed, success, testProvenance, update } from "../helpers/store/suite-tools.js";

const completed = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;
const backends = [["in-memory", async () => createReferenceFixture()], ["ref", () => createRefFixture()]] as const;
const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc";

async function search(store: Pick<Store, "pastRemovals">, input: PastRemovalsInput): Promise<PastRemovals> {
  if (!store.pastRemovals) throw new Error("Expected a search for past removals");
  return success(await store.pastRemovals(input));
}
const byId = (store: Pick<Store, "pastRemovals">, ...ids: string[]) => search(store, { lists: "all", ids });
const found = ({ removals }: PastRemovals) => removals.map(({ removal }) => removal);

function uidOf({ owner }: RecordReference): string {
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored item's UID");
  return owner.uid;
}

async function complete(f: ConformanceFixture, { reference }: StoreRecord): Promise<void> {
  success(await f.store.write({ ...update(f, success(await f.store.read({ reference }))), placement: completed }));
}

async function rename(f: ConformanceFixture, record: StoreRecord, name: string): Promise<StoreRecord> {
  const reference = RecordReferenceSchema.parse({ ...record.reference, owner: { ...record.reference.owner, name } });
  success(await f.store.write({ ...update(f, record), reference, provenance: fixtureRenameProvenance }));
  return success(await f.store.read({ reference }));
}

/** end a unit the way an abandonment does: its lineage lands and its record goes, in one write */
async function abandon(f: ConformanceFixture, { reference, version }: StoreRecord): Promise<void> {
  const content = writeLineageRecord({ schemaVersion: 2, origin: { name: reference.owner.name, uid: uidOf(reference) }, kind: "abandon", successors: [], incoming: [] });
  success(await f.store.batch({ provenance: testProvenance, writes: [
    { action: "put", reference: recordReferences["lineage/transition"](reference.owner), expected: null, content },
    { action: "remove", reference, expected: version }] }));
}

/** record the removal of item A on a write to a direction document, the project's when none is given */
async function removeFromDirection(f: ConformanceFixture, document = f.reference("project-vector/direction")): Promise<RemovalRecord> {
  const { reference, version, content } = await seed(f, document), removal = removalRecord(reference, A);
  success(await f.store.batch({ writes: [{ action: "put", reference, expected: version, content: `${content}\nAn item left.\n` }],
    provenance: { verb: "entry-remove", lifecycleAction: "remove", removals: [removal] } }));
  return removal;
}

describe.each(backends)("past removals in the %s store", (_name, create) => {
  it("are found by ID in each kind of list, with everything the removal recorded", async () => {
    const f = await create();
    const unit = await seed(f, f.reference("work-item/meta"));
    const personal = await seedList(f, "personal/inbox", [A, B]), project = await seedList(f, "project-inbox/inbox", [A, B]);
    const inbound = await seedList(f, "work-item/inbound", [C], unit);
    const removals = [
      removalRecord(personal.reference, A, { kind: "duplicate", reason: "The same problem", capturedBy: "test-user",
        kept: { list: project.reference, id: B } }),
      removalRecord(project.reference, B, { kind: "done", reason: "Fixed by the last release", capturedBy: "alice", removedBy: "bob" }),
      removalRecord(inbound.reference, C, { kind: "folded", reason: "Now part of the design" }),
    ];
    const before = Date.now();
    for (const [index, list] of [personal, project, inbound].entries()) await removeEntries(f, list, [removals[index]!]);
    const result = await byId(f.store, A, B, C);
    expect(found(result)).toHaveLength(3);
    expect(found(result)).toEqual(expect.arrayContaining(removals));
    expect(result).toMatchObject({ unitsWithoutHistory: [], unread: [], personalSearched: true });
    if (isRefFixture(f)) for (const { removedAt } of result.removals) {
      expect(removedAt.getTime()).toBeGreaterThanOrEqual(Math.floor(before / 1000) * 1000);
      expect(removedAt.getTime()).toBeLessThanOrEqual(Date.now());
    }
  });

  it("are returned for the asked IDs alone, and from both lists that used one", async () => {
    const f = await create();
    const personal = await seedList(f, "personal/inbox", [A, C]), project = await seedList(f, "project-inbox/inbox", [A, B]);
    await removeEntries(f, personal, [removalRecord(personal.reference, A)]);
    await removeEntries(f, project, [removalRecord(project.reference, A, { reason: "Another problem" }), removalRecord(project.reference, B)]);
    await removeEntries(f, personal, [removalRecord(personal.reference, C, { kind: "duplicate", kept: { list: project.reference, id: A } })]);
    expect(found(await byId(f.store, A)).map(({ list, reason }) => [list.kind, reason]).sort()).toEqual([
      ["personal/inbox", `No need for ${A}`], ["project-inbox/inbox", "Another problem"]]);
  });

  it("are found after their unit is renamed or completed", async () => {
    const f = await create();
    const renamed = await seed(f, f.reference("work-item/meta", "renamed")), finished = await seed(f, f.reference("work-item/meta", "finished"));
    const removals = [];
    for (const [unit, id] of [[renamed, A], [finished, B]] as const) {
      const list = await seedList(f, "work-item/inbound", [id], unit);
      removals.push(removalRecord(list.reference, id));
      await removeEntries(f, list, removals.slice(-1));
    }
    await rename(f, renamed, "second-name");
    await complete(f, finished);
    const result = await byId(f.store, A, B);
    expect(found(result)).toHaveLength(2);
    expect(found(result)).toEqual(expect.arrayContaining(removals));
    expect(result.unitsWithoutHistory).toEqual([]);
  });

  it("are never another person's", async () => {
    const f = await create();
    const project = await seedList(f, "project-inbox/inbox", [A]);
    f.identity("alice");
    const reference = recordReferences["personal/inbox"]({ ...f.reference("personal/inbox").owner, name: "alice" } as RecordReference["owner"]);
    const list = await seed(f, reference, listContent("personal/inbox", [A, B]));
    await removeEntries(f, list, [removalRecord(reference, A, { removedBy: "alice" })]);
    // one write can carry a personal removal onto a shared list's history, where its reason still stays private
    await removeEntries(f, project, [removalRecord(project.reference, A, { removedBy: "alice" }), removalRecord(reference, B, { removedBy: "alice" })]);
    expect(found(await byId(f.store, A, B))).toHaveLength(3);
    f.identity("test-user");
    expect(found(await byId(f.store, A, B))).toEqual([removalRecord(project.reference, A, { removedBy: "alice" })]);
    expect(found(await search(f.store, { lists: "inboxes", since: new Date(0) }))).toEqual([removalRecord(project.reference, A, { removedBy: "alice" })]);
  });

  it("leave out an entry deleted by hand, which recorded nothing", async () => {
    const f = await create();
    const project = await seedList(f, "project-inbox/inbox", [A, B]);
    const after = await removeEntries(f, project, [removalRecord(project.reference, A)]);
    await deleteByHand(f, after, []);
    expect(await byId(f.store, B)).toEqual({ removals: [], unitsWithoutHistory: [], unread: [], personalSearched: true });
    expect(found(await byId(f.store, A, B)).map(({ id }) => id)).toEqual([A]);
  });

  it("are searched over a period in every list, or in the two inboxes alone", async () => {
    const f = await create();
    const unit = await seed(f, f.reference("work-item/meta"));
    const lists = [await seedList(f, "personal/inbox", [A]), await seedList(f, "project-inbox/inbox", [B]), await seedList(f, "work-item/inbound", [C], unit)];
    for (const [index, list] of lists.entries()) await removeEntries(f, list, [removalRecord(list.reference, [A, B, C][index]!)]);
    const since = new Date(0), later = new Date(Date.now() + 86_400_000);
    expect(found(await search(f.store, { lists: "all", since })).map(({ id }) => id).sort()).toEqual([A, B, C]);
    expect(found(await search(f.store, { lists: "inboxes", since })).map(({ id }) => id).sort()).toEqual([A, B]);
    for (const input of [{ lists: "all", since: later }, { lists: "inboxes", since: later }] as const) expect(found(await search(f.store, input))).toEqual([]);
  });

  it("are searched in the project inbox and the lists of design units not archived, and in no personal inbox", async () => {
    const f = await create(), D = "dddddddd";
    const open = await seed(f, f.reference("work-item/meta", "open")), ended = await seed(f, f.reference("work-item/meta", "ended"));
    const lists = [await seedList(f, "personal/inbox", [A]), await seedList(f, "project-inbox/inbox", [B]),
      await seedList(f, "work-item/inbound", [C], open), await seedList(f, "work-item/inbound", [D], ended)];
    for (const [index, list] of lists.entries()) await removeEntries(f, list, [removalRecord(list.reference, [A, B, C, D][index]!)]);
    await complete(f, ended);
    const result = await search(f.store, { lists: "live", since: new Date(0) });
    expect(found(result).map(({ id }) => id).sort()).toEqual([B, C]);
    expect(result).toMatchObject({ unitsWithoutHistory: [], unread: [], personalSearched: false });
    expect(found(await search(f.store, { lists: "live", since: new Date(Date.now() + 86_400_000) }))).toEqual([]);
  });

  it("are found in the project's direction document by a search of every list alone", async () => {
    const f = await create(), project = await seedList(f, "project-inbox/inbox", [B]);
    await removeEntries(f, project, [removalRecord(project.reference, B)]);
    const removal = await removeFromDirection(f), since = new Date(0);
    expect(found(await byId(f.store, A))).toEqual([removal]);
    expect(found(await search(f.store, { lists: "all", since })).map(({ id }) => id).sort()).toEqual([A, B]);
    for (const lists of ["inboxes", "live"] as const) expect(found(await search(f.store, { lists, since })).map(({ id }) => id)).toEqual([B]);
  });

  it("are found in the reader's own direction document by a search of every list alone, and never in another person's", async () => {
    const f = await create(), personal = await seedList(f, "personal/inbox", [B]), since = new Date(0);
    await removeEntries(f, personal, [removalRecord(personal.reference, B)]);
    const removal = await removeFromDirection(f, f.reference("user-vector/direction"));
    expect(found(await byId(f.store, A))).toEqual([removal]);
    expect(found(await search(f.store, { lists: "all", since })).map(({ id }) => id).sort()).toEqual([A, B]);
    expect(found(await search(f.store, { lists: "inboxes", since })).map(({ id }) => id)).toEqual([B]);
    expect(found(await search(f.store, { lists: "live", since }))).toEqual([]);
    f.identity("alice");
    expect(found(await byId(f.store, A, B))).toEqual([]);
  });

  it("count a write that left a conflict once", async () => {
    const f = await create();
    const base = await seedList(f, "project-inbox/inbox", [A, B]);
    success(await f.store.write(update(f, base, base.content.replace(/Prose\n$/u, "Theirs\n"))));
    const removal = removalRecord(base.reference, A);
    const written = success(await f.store.batch({ provenance: { verb: "entry-remove", lifecycleAction: "remove", removals: [removal] },
      writes: [{ action: "put", reference: base.reference, expected: base.version, content: listContent("project-inbox/inbox", [B]).replace(/Prose\n$/u, "Ours\n") }] }));
    expect(written.writes[0]?.conflicts).toHaveLength(1);
    if (isRefFixture(f)) expect((await makeGitExec(f.root)("git", ["log", "--oneline", "--grep=^Arc-Removals: ", "refs/arc/project/inbox"])).stdout.split("\n")).toHaveLength(2);
    expect(found(await byId(f.store, A))).toEqual([removal]);
  });

  it("cover the shared lists where no identity is configured, and say the personal inbox was not searched", async () => {
    const f = await create();
    const personal = await seedList(f, "personal/inbox", [A]), project = await seedList(f, "project-inbox/inbox", [A]);
    for (const { reference } of [personal, project]) await removeEntries(f, reference === personal.reference ? personal : project, [removalRecord(reference, A)]);
    f.identity(undefined);
    expect(await byId(f.store, A)).toMatchObject({ removals: [{ removal: { list: project.reference } }], personalSearched: false });
  });
});

function isRefFixture(f: ConformanceFixture): f is RefConformanceFixture { return "ports" in f; }

/** a store over the fixture whose Git starts, and everything sent to one, are recorded */
function observed(f: RefConformanceFixture) {
  const starts: string[][] = [], sent: string[] = [];
  const note = (args: string[], input = "") => { starts.push(args); sent.push(args.join(" "), input); };
  const ports: RefStorePorts = { ...f.ports,
    exec: (command, args, options) => { note(args, options?.input); return f.ports.exec(command, args, options); },
    execInput: (args, input, options) => { note(args, input); return f.ports.execInput(args, input, options); },
    rawExec: (args, options) => {
      const input = new TextDecoder().decode(options?.input);
      // a batch reader is one process for the whole search, however often it is asked
      if (options?.batchReader && starts.some(earlier => earlier.includes("--batch"))) sent.push(input); else note(args, input);
      return f.ports.rawExec(args, options);
    } };
  return { ports, store: createRefStore(ports), starts, sent, reset: () => { starts.length = 0; sent.length = 0; } };
}

describe("past removals from the history of refs", () => {
  const day = (date: string) => new Date(`${date}T12:00:00Z`);

  it("come newest first, and from the start of the period on", async () => {
    const f = await createRefFixture();
    const { reference: project } = await seedList(f, "project-inbox/inbox", []), { reference: personal } = await seedList(f, "personal/inbox", []);
    await plantRemovalCommit(f, project, { date: day("2026-03-01"), batchId: "one", removals: [removalRecord(project, A)] });
    await plantRemovalCommit(f, personal, { date: day("2026-03-02"), batchId: "two", removals: [removalRecord(personal, B)] });
    await plantRemovalCommit(f, project, { date: day("2026-03-03"), batchId: "three", removals: [removalRecord(project, C)] });
    const all = await byId(f.store, A, B, C);
    expect(all.removals.map(({ removal, removedAt }) => [removal.id, removedAt])).toEqual([[C, day("2026-03-03")], [B, day("2026-03-02")], [A, day("2026-03-01")]]);
    for (const lists of ["all", "inboxes"] as const) {
      expect(found(await search(f.store, { lists, since: day("2026-03-02") })).map(({ id }) => id)).toEqual([C, B]);
    }
  });

  it("are found under an older date than the write before them, as clones with different clocks leave", async () => {
    const f = await createRefFixture();
    const { reference } = await seedList(f, "project-inbox/inbox", []);
    await plantRemovalCommit(f, reference, { date: day("2026-03-02"), batchId: "one", removals: [removalRecord(reference, A)] });
    await plantRemovalCommit(f, reference, { date: new Date(day("2026-03-02").getTime() - 3_600_000), batchId: "two", removals: [removalRecord(reference, B)] });
    for (const lists of ["all", "inboxes"] as const) expect(found(await search(f.store, { lists, since: day("2026-03-02") })).map(({ id }) => id)).toEqual([A]);
  });

  it("are found after their unit is abandoned", async () => {
    const f = await createRefFixture();
    const unit = await seed(f, f.reference("work-item/meta")), list = await seedList(f, "work-item/inbound", [A], unit);
    await removeEntries(f, list, [removalRecord(list.reference, A)]);
    await abandon(f, unit);
    expect(await byId(f.store, A)).toMatchObject({ removals: [{ removal: removalRecord(list.reference, A) }], unitsWithoutHistory: [], unread: [] });
  });

  it("name each ended unit whose history is not in this clone", async () => {
    const f = await createRefFixture(), git = makeGitExec(f.root);
    const project = await seedList(f, "project-inbox/inbox", [A]);
    await removeEntries(f, project, [removalRecord(project.reference, A)]);
    const ended = [];
    for (const [suffix, end] of [["completed", complete], ["abandoned", abandon]] as const) {
      const unit = await seed(f, f.reference("work-item/meta", suffix)), list = await seedList(f, "work-item/inbound", [A], unit);
      await removeEntries(f, list, [removalRecord(list.reference, A)]);
      await end(f, unit);
      ended.push(unit.reference);
    }
    const held = await seed(f, f.reference("work-item/meta", "held")), errand = await seed(f, f.reference("work-item/record", "errand"));
    const cohort = await seed(f, f.reference("cohort/document"));
    for (const item of [held, errand, cohort]) await complete(f, item);
    await seed(f, f.reference("work-item/meta", "open"));
    for (const [family, reference] of [...ended.map(unit => ["work", unit] as const), ["work", errand.reference], ["cohort", cohort.reference]] as const) {
      await git("git", ["update-ref", "-d", `refs/arc/history/${family}/${uidOf(reference)}`]);
    }
    const without = [{ name: "work-item-abandoned", uid: uidOf(ended[1]!) }, { name: "work-item-completed", uid: uidOf(ended[0]!) }];
    const result = await byId(f.store, A);
    expect(found(result)).toEqual([removalRecord(project.reference, A)]);
    expect(result).toMatchObject({ unitsWithoutHistory: without, unread: [] });
    expect(await byId(f.store, B)).toMatchObject({ removals: [], unitsWithoutHistory: without });
    expect(await search(f.store, { lists: "inboxes", since: new Date(0) })).toMatchObject({ unitsWithoutHistory: [], unread: [] });
  });

  it.each([["missing", removeLooseObject], ["damaged", damageLooseObject]] as const)("keep what a %s commit does not hide, and name its ref", async (_fault, fault) => {
    const f = await createRefFixture();
    const project = await seedList(f, "project-inbox/inbox", []), units = [];
    for (const suffix of ["one", "two", "three"]) units.push(await seedList(f, "work-item/inbound", [], await seed(f, f.reference("work-item/meta", suffix))));
    const lists = [project, ...units].map(({ reference }) => reference), lost = [];
    for (const [index, list] of lists.entries()) {
      lost.push(await plantRemovalCommit(f, list, { date: day("2026-03-01"), batchId: `old-${index}`, removals: [removalRecord(list, A)] }));
      // Git stops at the commit whose parent it cannot read, so the walk loses that one too
      await plantRemovalCommit(f, list, { date: day("2026-03-02"), batchId: `between-${index}` });
      await plantRemovalCommit(f, list, { date: day("2026-03-03"), batchId: `new-${index}`, removals: [removalRecord(list, B)] });
    }
    for (const index of [0, 2]) await fault(f.root, lost[index]!);
    const { removals, unread } = await byId(f.store, A, B);
    expect(removals.filter(({ removal }) => removal.id === B)).toHaveLength(4);
    expect(removals.filter(({ removal }) => removal.id === A).map(({ removal }) => removal.list).sort((a, b) => a.owner.name < b.owner.name ? -1 : 1))
      .toEqual([lists[1], lists[3]].sort((a, b) => a!.owner.name < b!.owner.name ? -1 : 1));
    expect(unread.map(({ at }) => at).sort()).toEqual([lists[0]!, lists[2]!].map(list => expandStoredPath(list, { registry: f.ports.registry }).ref).sort());
  });

  it("over a period in the inboxes or the live lists never reach what was written before it", async () => {
    const f = await createRefFixture();
    const { reference } = await seedList(f, "project-inbox/inbox", []);
    const old = await plantRemovalCommit(f, reference, { date: day("2026-01-01"), batchId: "old", removals: [removalRecord(reference, A)] });
    await plantRemovalCommit(f, reference, { date: day("2026-01-02"), batchId: "between", removals: [removalRecord(reference, C)] });
    await plantRemovalCommit(f, reference, { date: day("2026-03-02"), batchId: "new", removals: [removalRecord(reference, B)] });
    await removeLooseObject(f.root, old);
    const since = day("2026-03-01");
    for (const lists of ["inboxes", "live"] as const) expect(await search(f.store, { lists, since })).toMatchObject({ removals: [{ removal: { id: B } }], unread: [] });
    expect(await search(f.store, { lists: "all", since })).toMatchObject({ removals: [{ removal: { id: B } }], unread: [{ at: "refs/arc/project/inbox" }] });
  });

  it("name a commit whose removals this version cannot read, once for each write and within the period", async () => {
    const f = await createRefFixture();
    const { reference } = await seedList(f, "project-inbox/inbox", []);
    const message = "entry-remove project\n\nArc-Lifecycle-Action: remove\nArc-Removals: [{\"id\":\"aaaaaaaa\",\"kind\":\"a later kind\"}]\nArc-Batch: later\n";
    await plantRemovalCommit(f, reference, { date: day("2026-03-01"), batchId: "good", removals: [removalRecord(reference, A)] });
    await plantRemovalCommit(f, reference, { date: day("2026-03-02"), batchId: "later", message });
    const commit = await plantRemovalCommit(f, reference, { date: day("2026-03-02"), batchId: "later", message });
    const result = await byId(f.store, A);
    expect(found(result).map(({ id }) => id)).toEqual([A]);
    expect(result.unread).toEqual([{ at: commit, condition: expect.stringContaining("cannot be read"), remedy: { text: expect.any(String) } }]);
    expect((await search(f.store, { lists: "inboxes", since: day("2026-03-03") })).unread).toEqual([]);
  });

  it("name an archive or a registry that cannot show which units ended", async () => {
    const f = await createRefFixture(), git = makeGitExec(f.root);
    const project = await seedList(f, "project-inbox/inbox", [A]);
    await removeEntries(f, project, [removalRecord(project.reference, A)]);
    await complete(f, await seed(f, f.reference("work-item/meta", "completed")));
    await abandon(f, await seed(f, f.reference("work-item/meta", "abandoned")));
    await removeLooseObject(f.root, (await git("git", ["rev-parse", "refs/arc/archive/2026-q4^{tree}"])).stdout);
    await plantRef(f.root, "refs/arc/project/registry", [{ path: "metadata-registry.json", content: "not JSON" }, { path: "stray.json", content: "{}" }]);
    const result = await byId(f.store, A);
    expect(found(result).map(({ id }) => id)).toEqual([A]);
    expect(result.unread.map(({ at }) => at).sort()).toEqual(["refs/arc/archive/2026-q4", "refs/arc/project/registry"]);
  });

  it("never ask Git for another person's ref", async () => {
    const f = await createRefFixture();
    const project = await seedList(f, "project-inbox/inbox", [A]);
    await removeEntries(f, project, [removalRecord(project.reference, A)]);
    const theirs = await plantRef(f.root, "refs/arc/user/alice/personal", [{ path: "alice/USER-INBOX.md.alice", content: listContent("personal/inbox", [A]) }]);
    await removeLooseObject(f.root, theirs.tip);
    const { store, sent } = observed(f);
    for (const input of [{ lists: "all", ids: [A] }, { lists: "inboxes", since: new Date(0) }, { lists: "live", since: new Date(0) }] as const) {
      expect(await search(store, input)).toMatchObject({ removals: [{ removal: { id: A } }], unread: [] });
    }
    expect(sent.join("\n")).toContain((await makeGitExec(f.root)("git", ["rev-parse", "refs/arc/project/inbox"])).stdout);
    expect(sent.join("\n")).not.toMatch(new RegExp(`${theirs.tip}|user/alice`, "u"));
  });

  it("ask Git for the direction document's ref only in a search of every list", async () => {
    const f = await createRefFixture(), project = await seedList(f, "project-inbox/inbox", [B]), since = new Date(0);
    await removeEntries(f, project, [removalRecord(project.reference, B)]);
    await removeFromDirection(f);
    const { store, sent } = observed(f), tip = (await makeGitExec(f.root)("git", ["rev-parse", "refs/arc/project/direction"])).stdout;
    for (const lists of ["inboxes", "live"] as const) await search(store, { lists, since });
    expect(sent.join("\n")).not.toContain(tip);
    await search(store, { lists: "all", since });
    expect(sent.join("\n")).toContain(tip);
  });

  it("list the history refs of ended items only for a search of every list", async () => {
    const f = await createRefFixture(), { store, starts, reset } = observed(f), since = new Date(0);
    const list = await seedList(f, "project-inbox/inbox", [A]);
    await removeEntries(f, list, [removalRecord(list.reference, A)]);
    await complete(f, await seed(f, f.reference("work-item/meta")));
    const listsHistory = async (input: PastRemovalsInput) => {
      reset();
      expect(found(await search(store, input)).map(({ id }) => id)).toEqual([A]);
      const listings = starts.filter(([command]) => command === "for-each-ref");
      expect(listings).not.toEqual([]);
      return listings.some(args => !args.includes("--exclude=refs/arc/history/"));
    };
    expect(await listsHistory({ lists: "inboxes", since })).toBe(false);
    expect(await listsHistory({ lists: "live", since })).toBe(false);
    expect(await listsHistory({ lists: "all", since })).toBe(true);
  });

  it("take one walk of the history, however many units and removals there are", async () => {
    const f = await createRefFixture(), { store, starts, reset } = observed(f);
    const grow = async (from: number, to: number) => {
      for (let index = from; index < to; index += 1) {
        const unit = await seed(f, f.reference("work-item/meta", `unit-${index}`)), list = await seedList(f, "work-item/inbound", [A], unit);
        await removeEntries(f, list, [removalRecord(list.reference, A)]);
        if (index % 2) await complete(f, unit);
      }
    };
    const count = async (removals: number) => { reset(); expect((await byId(store, A)).removals).toHaveLength(removals); return starts.map(args => args[0]); };
    await grow(0, 2);
    const small = await count(2);
    await grow(2, 8);
    expect(await count(8)).toEqual(small);
    expect(small.filter(command => command === "rev-list")).toHaveLength(1);
  });
});

describe("past removals through each store a caller can hold", () => {
  it("are read from a command's capture, whose state a later write does not change", async () => {
    vi.stubEnv("ARC_IN_REPO_STORE", "");
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const f = await createRefFixture();
    const list = await seedList(f, "project-inbox/inbox", [A, B]), after = await removeEntries(f, list, [removalRecord(list.reference, A)]);
    const locks = { tracked: async <T>(run: () => Promise<T>) => run(), notes: async <T>(run: () => Promise<T>) => run() };
    const handle = createStoreHandle({ ...f.ports, remote: async () => null, locks });
    try {
      expect(found(await byId(handle.store, A, B)).map(({ id }) => id)).toEqual([A]);
      await removeEntries(f, after, [removalRecord(list.reference, B)]);
      expect(found(await byId(handle.store, A, B)).map(({ id }) => id)).toEqual([A]);
    } finally { await handle.close(); }
  });

  it("start Git once within a session", async () => {
    const f = await createRefFixture(), { ports, starts, reset } = observed(f);
    const list = await seedList(f, "project-inbox/inbox", [A]);
    await removeEntries(f, list, [removalRecord(list.reference, A)]);
    await complete(f, await seed(f, f.reference("work-item/meta")));
    await withRefReadSession(ports, async store => {
      reset();
      starts.push(["--batch"]);
      expect(found(await byId(store, A)).map(({ id }) => id)).toEqual([A]);
      expect(starts.slice(1).map(([command]) => command)).toEqual(["rev-list"]);
    });
  });
});
