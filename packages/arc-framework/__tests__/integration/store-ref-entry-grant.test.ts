/** the grant a person gives for a queue entry waits in that person's own records: what publishes it, who can read it, and
 * what a clash with another clone does to it */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wholeEntryGrant } from "../fixtures/autonomy-grant.js";
import { personalFixture, personalTimeout } from "../helpers/store/personal-publication.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import { newerBuild, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import type { RefSyncFixture } from "../helpers/store/ref-sync.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { createRefStore, OwnerIdentitySchema, recordReferences, type Store } from "../../src/lib/store/index.js";
import { readStoredEntryGrant, removeEntryGrant, replaceEntryGrant, writeEntryGrant, type StoredEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";
import { projectionProcessState } from "../../src/lib/store/projection/process-state.js";

const provenance = { verb: "user", lifecycleAction: "save" };
const giver = SlugSchema.parse("andrew"), entry = "5e6f7a8b";
const reference = recordReferences["personal/autonomy-grant"](OwnerIdentitySchema.parse({ type: "person", name: giver }), entry);

type Client = RefSyncFixture["a"];
/** a grant told apart from others by its pass ceiling alone */
const grantOf = (passCeiling: number) => wholeEntryGrant({ passCeiling });
const read = async (store: Store): Promise<StoredEntryGrant> => success(await readStoredEntryGrant(store, giver, entry));
/** approve the entry over what the store holds for it now */
const approve = async (store: Store, passCeiling: number) => replaceEntryGrant(store, { grant: grantOf(passCeiling), standing: await read(store) }, provenance);
const publish = async (client: Client): Promise<void> => { success(await client.store.push()); };
const take = async (client: Client) => success(await client.store.pull());

/** two clones of one person who has answered that their own records publish from both */
async function sharedClones() {
  const h = await personalFixture();
  expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
  return h;
}

describe("a queue entry's stored grant", () => {
  it("is none until the person gives one, and then reads back whole with its version", async () => {
    const { a: { store } } = await personalFixture();
    expect(await read(store)).toEqual({ status: "none" });
    expect(await approve(store, 3)).toEqual({ status: "written" });
    const { version } = success(await store.read({ reference }));
    expect(await read(store)).toEqual({ status: "usable", grant: grantOf(3), version });
  }, personalTimeout);
  it("is refused as a write where it does not hold every term", async () => {
    const { a: { store } } = await personalFixture();
    expect(await store.write({ action: "put", reference, expected: null, content: '{"level":"merge-ready"}', provenance }))
      .toMatchObject({ status: "refused", refusal: { code: "record-malformed", condition: expect.stringContaining("formatVersion") } });
    expect(await read(store)).toEqual({ status: "none" });
  }, personalTimeout);
  it("is unreadable, and says to update, where a newer build wrote it or it names another entry", async () => {
    const { a } = await personalFixture();
    const remedy = { text: expect.stringContaining("update this checkout's ARC CLI") };
    const newer = JSON.stringify({ ...JSON.parse(writeEntryGrant(grantOf(3))) as object, formatVersion: 2 });
    const { version } = success(await newerBuild(a).write({ action: "put", reference, expected: null, content: newer, provenance }));
    expect(await read(a.store)).toMatchObject({ status: "unreadable", condition: expect.stringContaining("formatVersion"), remedy, version });
    const elsewhere = writeEntryGrant(wholeEntryGrant({ source: [{ entry: "6f7a8b9c", version: "v1:0123456789abcdef" }] }));
    success(await a.store.write({ action: "put", reference, expected: version ?? null, content: elsewhere, provenance }));
    expect(await read(a.store)).toMatchObject({ status: "unreadable", condition: expect.stringContaining("6f7a8b9c"), remedy });
  }, personalTimeout);
});

/** the same clone under another identity, which has its own records */
const asBeth = ({ ports }: Client): Store => createRefStore({ ...ports, identity: async () => SlugSchema.parse("beth") });

describe("a queue entry's grant in the giver's other clones", { timeout: TWO_CLONES_MS }, () => {
  it("arrives once the person has answered that their own records publish, and no other identity there finds it", async () => {
    const h = await sharedClones();
    expect(await approve(h.a.store, 3)).toEqual({ status: "written" });
    await publish(h.a);
    await take(h.b);
    expect(await read(h.b.store)).toMatchObject({ status: "usable", grant: grantOf(3) });
    for (const person of ["beth", "andrew"]) {
      expect(await readStoredEntryGrant(asBeth(h.b), SlugSchema.parse(person), entry)).toEqual({ status: "ok", result: { status: "none" } });
    }
  }, personalTimeout);
  it.each([["has not answered", undefined, "unanswered"], ["answered that they stay", "keep", "keep"]] as const)(
    "stays in its own clone where the person %s, and arrives once they answer that it may", async (_case, choice, reason) => {
      const h = await personalFixture();
      if (choice !== undefined) expect(await runStorePersonal(h.a.ports, { choice, to: h.origin })).toMatchObject({ status: "ok" });
      expect(await approve(h.a.store, 3)).toEqual({ status: "written" });
      expect(success(await h.a.store.push()).personalHeld).toMatchObject({ identity: "andrew", reason, families: ["personal"] });
      await take(h.b);
      expect(await h.remoteTips()).not.toContain("refs/arc/user/");
      expect(await read(h.b.store)).toEqual({ status: "none" });
      expect(await read(h.a.store)).toMatchObject({ status: "usable", grant: grantOf(3) });

      expect(await runStorePersonal(h.a.ports, { choice: "publish", to: h.origin })).toMatchObject({ status: "ok" });
      await publish(h.a);
      await take(h.b);
      expect(await read(h.b.store)).toMatchObject({ status: "usable", grant: grantOf(3) });
    }, personalTimeout);
  it("is stored and taken back by no other identity", async () => {
    const { a } = await personalFixture();
    expect(await approve(a.store, 3)).toEqual({ status: "written" });
    const standing = await read(a.store), before = success(await a.store.version());
    if (standing.status === "none") throw new Error("No grant was stored");
    expect(await replaceEntryGrant(asBeth(a), { grant: grantOf(4), standing }, provenance)).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await removeEntryGrant(asBeth(a), { giver, entry, standing }, provenance)).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(success(await a.store.version())).toBe(before);
  }, personalTimeout);
});

/** take back whatever the store holds for the entry now */
async function withdraw(store: Store) {
  const standing = await read(store);
  if (standing.status === "none") throw new Error("There is no grant to take back");
  return removeEntryGrant(store, { giver, entry, standing }, provenance);
}
const openConflicts = async (store: Store): Promise<number> => {
  const listed = success(await store.list({ family: "personal", kind: "personal/conflict-record" }));
  return listed.status === "complete" ? listed.records.length : 0;
};
/** every record one change wrote, which has to be one batch */
async function writtenTogether(store: Store, change: () => Promise<unknown>): Promise<string[]> {
  const from = success(await store.version());
  expect(await change()).toEqual({ status: "written" });
  const changes = success(await store.changes({ from, to: success(await store.version()) }));
  expect(new Set(changes.map(({ provenance: saved }) => "batchId" in saved ? saved.batchId : null)).size).toBe(1);
  return changes.map(({ reference: { kind } }) => kind).sort();
}

const clashes = [
  ["each clone approved it anew", (store: Store) => approve(store, 4), (store: Store) => approve(store, 5)],
  ["the other clone had taken it back", (store: Store) => approve(store, 4), withdraw],
  ["the clone that published first had taken it back", withdraw, (store: Store) => approve(store, 5)],
] as const;
/** a grant both clones hold, changed in each, with the first clone's change published and met in the second */
async function clashed([, first, second]: (typeof clashes)[number]) {
  const h = await sharedClones();
  await approve(h.a.store, 3);
  await publish(h.a);
  await take(h.b);
  expect(await first(h.a.store)).toEqual({ status: "written" });
  expect(await second(h.b.store)).toEqual({ status: "written" });
  await publish(h.a);
  const published = await read(h.a.store);
  const notices = (await take(h.b)).pulls.flatMap(pull => pull.notices);
  expect(notices).toMatchObject([{ kind: "conflict-filed", record: reference }]);
  return { ...h, published, notices };
}

describe.each(clashes)("a queue entry's grant in conflict, where %s", { timeout: TWO_CLONES_MS }, (...clash) => {
  const kinds = (kept: StoredEntryGrant) => [...kept.status === "none" ? [] : ["personal/autonomy-grant"], "personal/conflict-record"];
  it("is reported by the sync that met it, with the commands that settle it", async () => {
    const { notices } = await clashed(clash);
    expect(notices).toMatchObject([{ remedy: { text: expect.stringMatching(new RegExp(`arc autonomy set merge-ready --entries ${entry} .*arc autonomy set task --entries ${entry}\\.`, "u")) } }]);
  }, personalTimeout);
  it("is not usable in either clone", async () => {
    const h = await clashed(clash), found = await read(h.b.store);
    expect(found).toEqual({ status: "in-conflict", version: "version" in h.published ? h.published.version : null,
      conflicts: [expect.objectContaining({ kind: "personal/conflict-record" })] });
    await publish(h.b);
    await take(h.a);
    expect(await read(h.a.store)).toEqual(found);
    expect(await readStoredEntryGrant(h.a.store, giver, "6f7a8b9c")).toEqual({ status: "ok", result: { status: "none" } });
  }, personalTimeout);
  it("is usable again in both once its entry is approved again, in one write", async () => {
    const h = await clashed(clash);
    expect(await writtenTogether(h.b.store, () => approve(h.b.store, 6))).toEqual(["personal/autonomy-grant", "personal/conflict-record"]);
    await publish(h.b);
    await take(h.a);
    for (const { store } of [h.a, h.b]) {
      expect(await read(store)).toMatchObject({ status: "usable", grant: grantOf(6) });
      expect(await openConflicts(store)).toBe(0);
    }
  }, personalTimeout);
  it("leaves nothing in either once it is taken back, in one write", async () => {
    const h = await clashed(clash);
    expect(await writtenTogether(h.b.store, () => withdraw(h.b.store))).toEqual(kinds(h.published));
    await publish(h.b);
    await take(h.a);
    for (const { store } of [h.a, h.b]) {
      expect(await read(store)).toEqual({ status: "none" });
      expect(await openConflicts(store)).toBe(0);
    }
  }, personalTimeout);
});

describe("a change to a queue entry's grant that lost a race", () => {
  /** both changes, made over what stood before another one landed */
  async function lateChanges(store: Store, standing: StoredEntryGrant): Promise<unknown[]> {
    return [await replaceEntryGrant(store, { grant: grantOf(9), standing }, provenance),
      ...standing.status === "none" ? [] : [await removeEntryGrant(store, { giver, entry, standing }, provenance)]];
  }
  it.each([
    ["approved the entry first", async () => {}, (store: Store) => approve(store, 4)],
    ["approved it again", (store: Store) => approve(store, 3), (store: Store) => approve(store, 4)],
    ["took the grant back", (store: Store) => approve(store, 3), withdraw],
  ] as const)("applies nothing and gives what stands where another session %s", async (_case, before, meanwhile) => {
    const { a: { store } } = await personalFixture();
    await before(store);
    const standing = await read(store);
    await meanwhile(store);
    const found = await read(store), version = success(await store.version()), late = await lateChanges(store, standing);
    for (const change of late) expect(change).toEqual({ status: "moved-on", found });
    expect(success(await store.version())).toBe(version);
  }, personalTimeout);
  it("applies nothing where a sync brought a conflict over the same grant", async () => {
    const h = await clashed(clashes[0]), standing = await read(h.a.store);
    await publish(h.b);
    await take(h.a);
    const found = await read(h.a.store), version = success(await h.a.store.version());
    expect([standing.status, found.status]).toEqual(["usable", "in-conflict"]);
    expect(await lateChanges(h.a.store, standing)).toEqual([{ status: "moved-on", found }, { status: "moved-on", found }]);
    expect(success(await h.a.store.version())).toBe(version);
  }, personalTimeout);
  it.each([["approved the entry again", (store: Store) => approve(store, 6), "usable"], ["took the conflict back", withdraw, "none"]] as const)(
    "applies nothing over a conflict with no grant beside it where another session %s", async (_case, meanwhile, status) => {
      const h = await clashed(clashes[2]), standing = await read(h.b.store);
      await meanwhile(h.b.store);
      if (standing.status === "none") throw new Error("No conflict was found");
      const version = success(await h.b.store.version());
      expect(await removeEntryGrant(h.b.store, { giver, entry, standing }, provenance)).toMatchObject({ status: "moved-on", found: { status } });
      expect(success(await h.b.store.version())).toBe(version);
    }, personalTimeout);
});

/** the files under a checkout's `.arc`, leaving out the projection's own bookkeeping */
async function laidFiles(checkout: string): Promise<string[]> {
  const entries = await readdir(join(checkout, ".arc"), { recursive: true, withFileTypes: true });
  return entries.filter((each) => each.isFile()).map((each) => join(each.parentPath, each.name).slice(checkout.length + 1).replaceAll("\\", "/"))
    .filter((path) => !path.startsWith(".arc/system/") && !path.endsWith(".npmignore")).sort();
}

async function refresh({ root: checkout, store }: Client, rebuildProjection = false) {
  const started = await startProjection({ checkout, store, rebuildProjection });
  await endProjection({ checkout, store });
  return { applied: started.kind === "ready" ? started.applied : started.kind, reported: projectionProcessState().diagnostics };
}

describe("a queue entry's grant in a checkout", () => {
  const person = OwnerIdentitySchema.parse({ type: "person", name: giver });
  const document = recordReferences["personal/document"](person, "scratch/notes.md");
  const laid = [".arc/user/andrew/scratch/notes.md"];

  it("is laid as no file and reported as no misplaced path, after a refresh and after a full rebuild, in either clone", async () => {
    const h = await sharedClones();
    success(await h.a.store.write({ action: "put", reference: document, expected: null, content: "Notes.\n", provenance }));
    for (const { root } of [h.a, h.b]) await configureEngineCheckout(root);
    const share = async (): Promise<void> => { await publish(h.a); await take(h.b); };
    await share();
    for (const client of [h.a, h.b]) expect(await refresh(client)).toEqual({ applied: "rebuilt", reported: [] });

    await approve(h.a.store, 3);
    await share();
    for (const client of [h.a, h.b]) {
      expect(await refresh(client)).toEqual({ applied: "replayed", reported: [] });
      expect(await laidFiles(client.root)).toEqual(laid);
      expect(await refresh(client, true)).toEqual({ applied: "rebuilt", reported: [] });
      expect(await laidFiles(client.root)).toEqual(laid);
      expect(await read(client.store)).toMatchObject({ status: "usable", grant: grantOf(3) });
    }
  }, personalTimeout);
  it("holds up no refresh where only a newer build can read it, whatever else of the person's is added or removed", async () => {
    const { a } = await personalFixture(), other = recordReferences["personal/document"](person, "scratch/other.md");
    await configureEngineCheckout(a.root);
    for (const reference of [document, other]) success(await a.store.write({ action: "put", reference, expected: null, content: "Notes.\n", provenance }));
    expect(await refresh(a)).toEqual({ applied: "rebuilt", reported: [] });

    const newer = JSON.stringify({ ...JSON.parse(writeEntryGrant(grantOf(3))) as object, formatVersion: 2 });
    success(await newerBuild(a).write({ action: "put", reference, expected: null, content: newer, provenance }));
    expect(await refresh(a)).toEqual({ applied: "replayed", reported: [] });
    success(await a.store.write({ action: "remove", reference: other, expected: success(await a.store.read({ reference: other })).version, provenance }));
    // a refresh has nothing left to do only where the one before it settled
    for (const [rebuild, applied] of [[false, "replayed"], [false, "none"], [true, "rebuilt"], [false, "none"]] as const) {
      expect(await refresh(a, rebuild)).toEqual({ applied, reported: [] });
      expect(await laidFiles(a.root)).toEqual(laid);
    }
  }, personalTimeout);
});
