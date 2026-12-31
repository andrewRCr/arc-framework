/** an open conflict of the queue is shown with both versions, and only a set that names it settles it */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveQueueExecutionOffer } from "../../src/lib/inbox/offer.js";
import { listErrandQueue, setErrandQueue, type ErrandQueueResult } from "../../src/lib/inbox/queue.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences } from "../../src/lib/store/identity.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { entry } from "../helpers/inbox-harness.js";
import { asSeen, personal, queueVersion, setQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { saveLateEdit } from "../helpers/inbox-route.js";
import { makeGitExec } from "../helpers/integration.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
type Listed = Extract<ErrandQueueResult, { state: "listed" }>;
const one = "11111111", two = "22222222", three = "33333333", all = [one, two, three];

async function threeQueued() {
  const h = await createInboxRaceHarness();
  await h.inbox("personal", [entry(one, "One"), entry(two, "Two"), entry(three, "Three")].join("\n\n"));
  expect(await setQueue(h.context, personal(...all))).toMatchObject({ state: "set" });
  const { members } = await shown(h.context), rank = members.find(({ id }) => id === three)?.rank ?? "";
  // the queue from which another session gives the last member a place of its own
  return { h, before: { ...await savedQueue(h.context), rank } };
}

async function savedQueue({ store, identity }: InboxContext): Promise<StoreRecord> {
  return success(await store.read({ reference: recordReferences["personal/errand-queue"](OwnerIdentitySchema.parse({ type: "person", name: identity })) }));
}

async function shown(context: InboxContext): Promise<Listed> {
  const listed = await listErrandQueue(context);
  if (listed.state !== "listed") throw new Error("Expected the queue to be listed");
  return listed;
}

/** move the last member first, then record a conflict about it: another clone's sync brings a second place for it */
async function conflicted(count: 1 | 2 = 1) {
  const { h, before } = await threeQueued();
  expect(await setQueue(h.context, personal(three, one, two))).toMatchObject({ state: "set" });
  const version = await queueVersion(h.context);
  for (const suffix of count === 1 ? ["5"] : ["5", "7"]) await recordConflict(h, before, suffix);
  expect(await queueVersion(h.context), "a conflict leaves the queue at its version").toBe(version);
  return { h, before, version };
}

function recordConflict(h: Harness, before: StoreRecord & { rank: string }, suffix: string): Promise<void> {
  return saveLateEdit(h.other, before, content => content.replace(`\`${before.rank}\``, `\`${before.rank}${suffix}\``));
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { writes: race.writes, context: { ...h.context, store: race.store } };
}

/** damage a conflict's record in the repository, and give the way to put it back as it was */
async function damage(h: Harness, id: string, kind: "unknown-format-version" | "malformed"): Promise<() => Promise<void>> {
  const reference = RecordReferenceSchema.parse({ owner: { type: "person", name: "test-user" }, kind: "personal/conflict-record", key: id });
  const { ref } = expandStoredPath(reference), sound = await capturedEntries(h.fixture, ref);
  await h.fixture.plant(reference, kind);
  return async () => { await plantRef(h.fixture.root, ref, sound, { parents: [(await makeGitExec(h.fixture.root)("git", ["rev-parse", ref])).stdout.trim()] }); };
}

/** the queue in two clones that sync through one remote */
async function twoClones() {
  const { h, before } = await threeQueued(), peer = h.fixture.remote(true);
  if (peer === undefined) throw new Error("Expected a second clone");
  success(await h.fixture.store.push());
  return { h, before, peer: { ...h.context, store: peer } };
}

/** put text that no command would write in this clone's queue */
async function plantQueue(h: Harness, change: (content: string) => string): Promise<void> {
  const queue = await savedQueue(h.context), { ref, path } = expandStoredPath(queue.reference), separate = join(h.fixture.root, ".git/arc/store");
  const gitDir = existsSync(separate) ? separate : undefined;
  const parent = (await makeGitExec(h.fixture.root)("git", [...gitDir === undefined ? [] : [`--git-dir=${gitDir}`], "rev-parse", ref])).stdout.trim();
  const entries = await capturedEntries({ ...h.fixture, ...(gitDir === undefined ? {} : { gitDir }) }, ref);
  await plantRef(h.fixture.root, ref, entries.map(item => item.path === path ? { path, content: change(queue.content) } : item), { parents: [parent], gitDir });
}

describe("a member that two clones placed differently", () => {
  it("is listed with both versions once they sync, and a set that names the conflict settles it", async () => {
    const { h, peer } = await twoClones();
    expect(await setQueue(peer, personal(one, three, two))).toMatchObject({ state: "set" });
    const rankIn = async (context: InboxContext) => (await shown(context)).members.find(({ id }) => id === three)?.rank;
    expect(await setQueue(h.context, personal(three, one, two))).toMatchObject({ state: "set" });
    expect((await shown(h.context)).conflicts).toEqual([]);
    const chosen = [await rankIn(h.context), await rankIn(peer)];
    success(await h.fixture.store.pull());
    const { conflicts } = await shown(h.context), kept = await rankIn(h.context), other = chosen.find(rank => rank !== kept);
    expect(conflicts).toEqual([{ id: expect.any(String), entry: three, current: { inbox: "personal", title: "Three", rank: kept }, incoming: { inbox: "personal", title: "Three", rank: other } }]);
    expect(await setQueue(h.context, personal(one, three, two), { settles: conflicts.map(({ id }) => id) })).toMatchObject({ state: "set", members: [{ id: one }, { id: three }, { id: two }] });
    expect(await shown(h.context)).toMatchObject({ conflicts: [] });
  }, timeLimit("derived147790ms"));

  it("stops a set that does not name its conflict, which lists it and lands once it is named", async () => {
    const { h, version } = await conflicted(), before = success(await h.fixture.store.version());
    const refused = await setQueue(h.context, personal(one, two, three));
    const { conflicts } = await shown(h.context);
    expect(refused).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts, reason: expect.stringContaining(conflicts[0]?.id ?? "none"),
      remedy: { argv: ["arc", "errand", "queue", "--json"], text: expect.stringContaining("`settles`") } });
    expect(success(await h.fixture.store.version())).toBe(before);
    expect(await setErrandQueue({ schemaVersion: 1, expectedVersion: version, members: personal(one, two, three), settles: conflicts.map(({ id }) => id) }, h.context)).toMatchObject({ state: "set" });
    expect((await savedQueue(h.context)).conflicts).toEqual([]);
  });

  it("stops a set that names one conflict of two, and lists the other alone", async () => {
    const { h } = await conflicted(2), { conflicts } = await shown(h.context);
    expect(conflicts).toHaveLength(2);
    expect(await setQueue(h.context, personal(one), { settles: [conflicts[0]?.id] })).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts: [conflicts[1]] });
    expect((await savedQueue(h.context)).conflicts).toHaveLength(2);
    expect(await setQueue(h.context, personal(one), { settles: conflicts.map(({ id }) => id) })).toMatchObject({ state: "set" });
    expect(await shown(h.context)).toMatchObject({ members: [{ id: one }], conflicts: [] });
  });

  it("stops a set that names a conflict another session has settled, though the queue is at the same version", async () => {
    const { h, version } = await conflicted(), { conflicts } = await shown(h.context), settles = conflicts.map(({ id }) => id);
    expect(await setQueue({ ...h.context, store: h.other }, personal(three, one, two), { settles })).toMatchObject({ state: "set", version });
    const request = { schemaVersion: 1, expectedVersion: version, members: personal(one, two, three) };
    expect(await setErrandQueue({ ...request, settles }, h.context)).toMatchObject({ state: "refused", code: "queue-changed", reason: expect.stringContaining(settles[0] ?? "none") });
    expect(await shown(h.context)).toMatchObject({ members: [{ id: three }, { id: one }, { id: two }] });
    expect(await setErrandQueue(request, h.context), "rebuilt from the listing, which shows no conflict").toMatchObject({ state: "set" });
  });

  it.each(["before", "after"] as const)("stops a set when the conflict is recorded after the listing, %s its check", async when => {
    const scenario = async (observations: "kept" | "removed") => {
      const { h, before } = await threeQueued();
      expect(await setQueue(h.context, personal(three, one, two))).toMatchObject({ state: "set" });
      const request = { schemaVersion: 1, expectedVersion: await queueVersion(h.context), members: personal(one, two) };
      if (when === "before") await recordConflict(h, before, "5");
      const { context, writes } = raced(h, { observations, rival: async () => { if (when === "after") await recordConflict(h, before, "5"); } });
      const result = await setErrandQueue(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts: [{ entry: three }] });
        expect(await shown(h.context)).toMatchObject({ members: [{ id: three }, { id: one }, { id: two }], conflicts: [{ entry: three }] });
      } };
    };
    if (when === "after") return expectObservationsToRefuse(scenario);
    const { writes, assertRefused } = await scenario("kept");
    await assertRefused();
    expect(writes).toEqual([]);
  });

  it("is passed over by the offer, whose remedy puts it back", async () => {
    const { h } = await conflicted(), offer = await resolveQueueExecutionOffer(h.context), { conflicts } = await shown(h.context);
    expect(offer).toMatchObject({ status: "ok", result: { nextOffer: { key: `personal:${one}` }, skipped: [{ id: three, remedy: { text: expect.stringMatching(/`arc errand queue --json`.*`arc errand queue set`.*`settles`/u) } }] } });
    expect(await setQueue(h.context, personal(three, one, two), { settles: conflicts.map(({ id }) => id) })).toMatchObject({ state: "set" });
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: { key: `personal:${three}` }, skipped: [] } });
  });
});

describe("a conflict about the whole queue", () => {
  it("is listed with both texts after a sync with a damaged queue, and a set that names it settles it", async () => {
    const { h, peer } = await twoClones(), sameId = (content: string): string => content.replace(two, one);
    expect(await setQueue(peer, personal(two, one, three))).toMatchObject({ state: "set" });
    const theirs = await savedQueue(peer), ours = await savedQueue(h.context);
    await plantQueue(h, sameId);
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "refused", code: "record-malformed" });
    success(await h.fixture.store.pull());
    const { members, conflicts } = await shown(h.context);
    expect(conflicts).toEqual([{ id: expect.any(String), current: { text: theirs.content }, incoming: { text: sameId(ours.content) } }]);
    expect(members).toMatchObject([{ id: two }, { id: one }, { id: three }]);
    expect(await resolveQueueExecutionOffer(h.context), "it holds back every member").toMatchObject({ status: "ok", result: { nextOffer: null, skipped: [{ id: two }, { id: one }, { id: three }] } });
    expect(await setQueue(h.context, personal(one, two))).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts });
    expect(await setQueue(h.context, personal(one, two), { settles: conflicts.map(({ id }) => id) })).toMatchObject({ state: "set" });
    expect(await shown(h.context)).toMatchObject({ members: [{ id: one }, { id: two }], conflicts: [] });
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: { key: `personal:${one}` } } });
  }, timeLimit("derived147790ms"));
});

describe("a conflict record that is damaged", () => {
  it("is listed with its reason and remedy when it cannot be read, and blocks a set until it is repaired", async () => {
    const { h } = await conflicted(), [conflict] = (await shown(h.context)).conflicts, id = conflict?.id ?? "";
    const repair = await damage(h, id, "unknown-format-version");
    const { conflicts } = await shown(h.context);
    expect(conflicts).toEqual([{ id, reason: expect.stringMatching(/\S/u), remedy: { text: expect.stringMatching(/\S/u) } }]);
    for (const settles of [undefined, [id]]) {
      expect(await setQueue(h.context, personal(one), settles === undefined ? {} : { settles })).toMatchObject({ state: "refused", code: "queue-conflicted", conflicts,
        remedy: { text: expect.stringContaining(conflicts[0] !== undefined && "remedy" in conflicts[0] ? conflicts[0].remedy.text : "none") } });
    }
    await repair();
    expect((await shown(h.context)).conflicts).toEqual([conflict]);
    expect(await setQueue(h.context, personal(one), { settles: [id] })).toMatchObject({ state: "set" });
  });

  it("stops the listing and the set with the store's own refusal when it does not say what it is about, until it is repaired", async () => {
    const { h, version } = await conflicted(), { conflicts } = await shown(h.context), settles = conflicts.map(({ id }) => id);
    const request = { schemaVersion: 1, expectedVersion: version, members: await asSeen(h.context, personal(one)), settles };
    const repair = await damage(h, settles[0] ?? "", "malformed");
    const store = await h.fixture.store.read({ reference: recordReferences["personal/errand-queue"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" })) });
    if (store.status !== "refused") throw new Error("Expected the store to refuse the queue");
    const refusal = { state: "refused", code: store.refusal.code, reason: store.refusal.condition, remedy: store.refusal.remedy };
    expect(await listErrandQueue(h.context)).toMatchObject(refusal);
    expect(await setErrandQueue(request, h.context)).toMatchObject(refusal);
    await repair();
    expect(await shown(h.context)).toMatchObject({ conflicts });
    expect(await setErrandQueue(request, h.context)).toMatchObject({ state: "set" });
  });
});
