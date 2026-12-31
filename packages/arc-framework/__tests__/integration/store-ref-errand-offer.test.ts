/** the queue offer gives the exact capture version used by a full start */
import { expect, it } from "vitest";
import { ErrandNextResultSchema } from "../../src/commands/errand-next.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue, setQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";

import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { readQueueState } from "../../src/lib/inbox/queue-storage.js";
import type { Store } from "../../src/lib/store/contract.js";
import { timeLimit } from "../helpers/time-limit.js";

const one = "12345678", two = "87654321", three = "11111111", key = `project:${one}`;
const members = (...ids: string[]) => ids.map(id => ({ inbox: "project" as const, id }));

async function offered() {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const inbox = await h.inbox("project", [entry(one), entry(two, "Second"), entry(three, "Third")].join("\n\n"));
  await seedQueue(h.context, members(one, two));
  return { f, h, inbox, version: (await listedEntry(h.context, "project", one)).version };
}

it("prints and returns the exact offered entry version beside its key", async () => {
  const { f, h, version } = await offered();
  const binding = { store: h.context.store };
  expect(await repairCli(f, ["errand", "next", "--json"], binding)).toMatchObject({
    exitCode: 0, result: { nextOffer: { key, version } },
  });
  const human = await repairCli(f, ["errand", "next"], binding);
  expect(human.stdout).toContain(`${key} (version ${version})`);
}, timeLimit("derived147790ms"));

const open = (version: string, from = key, offer = true): string[] => ["errand", "open", "selected",
  "--from-inbox", from, "--expected-version", version, ...(offer ? ["--from-offer"] : []), "--json"];

async function startCurrentOffer(f: Awaited<ReturnType<typeof repairCliFixture>>, store: Store) {
  const listed = await repairCli(f, ["errand", "next", "--json"], { store });
  expect(listed).toMatchObject({ exitCode: 0 });
  const next = ErrandNextResultSchema.parse(listed.result);
  if (next.state !== "available" || next.nextOffer.version === undefined) throw new Error(listed.stdout + listed.stderr);
  return repairCli(f, open(next.nextOffer.version, next.nextOffer.key), { store });
}

it("goes again when the queue changes but still offers the same entry", async () => {
  const { f, h, version } = await offered();
  const race = raceWrites(h.context.store, { rival: () => seedQueue({ ...h.context, store: h.other }, members(one, three, two)) });
  const started = await repairCli(f, open(version), { store: race.store });
  expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[1]?.reads).toEqual(expect.arrayContaining(["project-inbox/inbox", "personal/errand-queue"]));
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: three }, { id: two }] });
}, timeLimit("derived147790ms"));

it("refuses when a queue change offers another entry at the write boundary", async () => {
  await expectObservationsToRefuse(async observations => {
    const { f, h, version } = await offered();
    const current = await listedEntry(h.context, "project", two);
    const race = raceWrites(h.context.store, { observations,
      rival: async () => {
        expect(await setQueue({ ...h.context, store: h.other }, members(two, one))).toMatchObject({ state: "set" });
      } });
    const started = await repairCli(f, open(version), { store: race.store });
    return { writes: race.writes, assertRefused: async () => {
      expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "offer-changed",
        currentOffer: { key: `project:${two}`, version: current.version }, remedy: { text: expect.stringContaining("arc errand next") },
        recommendedPromptText: expect.stringContaining(`project:${two} (version ${current.version})`) } });
      expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: two }, { id: one }] });
      const unchanged = (await listed(h.context, "project")).filter(({ id }) => id !== two);
      expect(unchanged.map(({ id }) => id)).toEqual([one, three]);
      expect(await startCurrentOffer(f, h.context.store)).toMatchObject({ exitCode: 0, result: { outcome: "applied",
        originEntry: `project:${two}` } });
      expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: one }], conflicts: [] });
      expect((await listed(h.context, "project")).map(({ id, raw, version }) => ({ id, raw, version })))
        .toEqual(unchanged.map(({ id, raw, version }) => ({ id, raw, version })));
    } };
  });
}, timeLimit("derived147790ms"));

it("refuses an offered entry when the start's pull brings its queue conflict", async () => {
  const { f, h, version } = await offered();
  const earlier = await seedQueue(h.context, members(two, three, one)), base = await readQueueState(h.context);
  if (base.status === "refused") throw new Error(base.refusal.condition);
  const rank = base.result.members.find(({ id }) => id === one)?.rank;
  if (rank === undefined) throw new Error("Expected the named member");
  expect(await setQueue(h.context, members(one, two, three))).toMatchObject({ state: "set" });
  expect(await repairCli(f, ["errand", "next", "--json"], { store: h.context.store })).toMatchObject({
    result: { nextOffer: { key, version } },
  });
  const before = await listErrandQueue(h.context);
  expect(before).toMatchObject({ state: "listed", conflicts: [] });
  let pulled = false;
  const pull: Store["pull"] = async input => {
    if (!pulled) {
      pulled = true;
      await saveLateEdit(h.other, earlier, content => content.replace(`\`${rank}\``, `\`${rank}3\``));
    }
    return h.context.store.pull(input);
  };
  // the pull boundary files a real ref-store conflict from a stale reorder
  const store = new Proxy(h.context.store, { get(target, name) {
    return name === "pull" ? pull : Reflect.get(target, name, target) as unknown;
  } });
  const race = raceWrites(store, { rival: async () => {} });
  const started = await repairCli(f, open(version), { store: race.store });
  expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "offer-changed",
    currentOffer: { key: `project:${two}` }, remedy: { text: expect.stringContaining("arc errand next") } } });
  expect(race.writes).toEqual([]);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", version: before.state === "listed" ? before.version : null,
    conflicts: [{ entry: one }] });
  const queued = await listErrandQueue(h.context);
  if (queued.state !== "listed") throw new Error(JSON.stringify(queued));
  const untouched = (await listed(h.context, "project")).filter(({ id }) => id !== two);
  expect(await startCurrentOffer(f, h.context.store)).toMatchObject({
    exitCode: 0, result: { outcome: "applied", originEntry: `project:${two}` },
  });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed",
    members: queued.members.filter(({ id }) => id !== two), conflicts: queued.conflicts });
  expect((await listed(h.context, "project")).map(({ id, raw, version }) => ({ id, raw, version })))
    .toEqual(untouched.map(({ id, raw, version }) => ({ id, raw, version })));
}, timeLimit("derived147790ms"));

it("says when the queue no longer has any current offer", async () => {
  const { f, h, version } = await offered();
  expect(await setQueue(h.context, [])).toMatchObject({ state: "set" });
  const refused = await repairCli(f, open(version), { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "offer-changed",
    currentOffer: null, condition: expect.stringContaining("no current offer"), remedy: { text: expect.stringContaining("arc errand next") } } });
}, timeLimit("derived147790ms"));

it("starts a versioned entry by name even when the queue offers a different one", async () => {
  const { f, h } = await offered();
  const { version } = await listedEntry(h.context, "project", two);
  expect(await repairCli(f, open(version, `project:${two}`, false), { store: h.context.store })).toMatchObject({
    exitCode: 0, result: { identity: { originEntry: `project:${two}` } },
  });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: one }] });
}, timeLimit("derived147790ms"));

it("leaves the changed capture when given a version from a listing and opens after a new listing", async () => {
  const { f, h, inbox, version } = await offered();
  await saveList(h.other, inbox.reference, text => text.replace("Prose", "The concern changed"));
  const found = (await listedEntry(h.context, "project", one)).version;
  const refused = await repairCli(f, open(version, key, false), { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "changed-entry", foundVersion: found,
    remedy: { text: expect.stringContaining("arc inbox project") } } });
  expect(await repairCli(f, open(found, key, false), { store: h.context.store })).toMatchObject({
    exitCode: 0, result: { outcome: "applied" },
  });
}, timeLimit("derived147790ms"));

it.each([[[]], [["--from-inbox", key]], [["--expected-version", "v1:0000000000000000"]]] as const)(
  "requires both the entry and version with --from-offer (%j)", async flags => {
    const { f, h } = await offered();
    const refused = await repairCli(f, ["errand", "open", "selected", "--from-offer", ...flags, "--json"], { store: h.context.store });
    expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "invalid-input",
      condition: expect.stringContaining("--from-inbox and --expected-version"), remedy: { text: expect.stringContaining("arc errand next") } } });
  }, timeLimit("derived147790ms"));
