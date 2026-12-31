/** partial close settles only the capture version its marker names */
import { expect, it } from "vitest";
import { readWorktreeMarkerGeneration } from "../../src/lib/git/worktree-marker.js";
import type { Store } from "../../src/lib/store/contract.js";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { recordedRemovals } from "../helpers/entry-removal.js";
import { FILLING_LINE, fillTo, storedBytes } from "../helpers/filling-lists.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, saveList } from "../helpers/inbox-route.js";
import { addBareRemote } from "../helpers/integration.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "finish-capture", id = "12345678", sibling = "22222222";
const close = ["errand", "close", slug, "--json"];

async function fixture() {
  const f = await repairCliFixture("partial"), h = await createInboxRaceHarness();
  await addBareRemote(f.cwd);
  const inbox = await h.inbox("project", [entry(id, "Finish this", "Work in progress"), entry(sibling, "Keep this")].join("\n\n"));
  const opened = await repairCli(f, ["errand", "open", slug, "--from-inbox", `project:${id}`, "--json"], { store: h.context.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  return { f, h, inbox };
}

it("keeps an entry edited at the write boundary, frees the checkout and records no removal", async () => {
  await expectObservationsToRefuse(async observations => {
    const { f, h, inbox } = await fixture();
    const race = raceWrites(h.context.store, { observations,
      rival: () => saveList(h.other, inbox.reference, text => text.replace("Work in progress", "Edited after the check")) });
    const closed = await repairCli(f, close, { store: race.store });
    return { writes: race.writes, assertRefused: async () => {
      expect(closed, JSON.stringify(closed)).toMatchObject({ exitCode: 0, result: { outcome: "applied",
        settlement: { disposition: "retained", originEntry: `project:${id}` } } });
      expect(race.writes).toHaveLength(1);
      expect((await listedEntry(h.context, "project", id)).raw).toContain("Edited after the check");
      expect(await recordedRemovals(h.context, id)).toEqual([]);
      expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "absent" });
    } };
  });
}, timeLimit("derived147790ms"));

it("rereads a changed inbox, leaves the queue as read, and records done exactly once", async () => {
  const { f, h, inbox } = await fixture();
  const other = "33333333";
  await seedQueue(h.context, [{ inbox: "project", id: sibling }]);
  const queue = await listErrandQueue(h.context);
  const race = raceWrites(h.context.store, {
    rival: () => saveList(h.other, inbox.reference, text => `${text}\n${entry(other, "New capture")}\n`) });
  const closed = await repairCli(f, close, { store: race.store });
  expect(closed, JSON.stringify(closed)).toMatchObject({ exitCode: 0, result: { outcome: "applied",
    settlement: { disposition: "removed" }, nextOffer: { key: `project:${sibling}` } } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[1]?.reads).toContain("project-inbox/inbox");
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect((await listed(h.context, "project")).map(row => row.id)).toEqual([sibling, other]);
  expect(await listErrandQueue(h.context)).toEqual(queue);
  expect(await repairCli(f, close, { store: h.context.store })).toMatchObject({ exitCode: 0, result: { outcome: "idempotent" } });
  expect(await recordedRemovals(h.context, id)).toMatchObject([{ id, kind: "done", reason: slug }]);
}, timeLimit("derived147790ms"));

it("refuses a damaged queue before removing the capture or releasing the marker", async () => {
  const { f, h, inbox } = await fixture();
  const queue = await seedQueue(h.context, [{ inbox: "project", id: sibling }]);
  const damaged = await saveList(h.other, queue.reference, text => text.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"));
  const before = success(await h.context.store.read({ reference: inbox.reference }));
  const marker = await readWorktreeMarkerGeneration(f.cwd);
  const race = raceWrites(h.context.store, { rival: async () => {} });
  const refused = await repairCli(f, close, { store: race.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
    reason: "record-malformed", foundVersion: damaged.version, remedy: { text: expect.stringContaining("arc errand queue set") } } });
  for (const field of ["nextOffer", "leftOut", "skipped", "finished"]) expect(refused.result).not.toHaveProperty(field);
  expect(race.writes).toEqual([]);
  expect(success(await h.context.store.read({ reference: inbox.reference }))).toEqual(before);
  expect(await readWorktreeMarkerGeneration(f.cwd)).toEqual(marker);
  expect(await recordedRemovals(h.context, id)).toEqual([]);
  const keeper = await listedEntry(h.context, "project", sibling);
  const repaired = await repairCli(f, ["errand", "queue", "set", "-"], { store: h.context.store,
    stdin: JSON.stringify({ schemaVersion: 1, expectedVersion: damaged.version,
      members: [{ id: sibling, inbox: "project", expectedVersion: keeper.version }] }) });
  expect(repaired, JSON.stringify(repaired)).toMatchObject({ exitCode: 0 });
  const repairedQueue = await listErrandQueue(h.context);
  expect(repairedQueue).toMatchObject({ state: "listed", members: [{ id: sibling, inbox: "project" }], conflicts: [] });
  expect(await repairCli(f, close, { store: h.context.store })).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(await listed(h.context, "project")).toMatchObject([{ id: sibling, raw: keeper.raw, version: keeper.version }]);
  expect(await listErrandQueue(h.context)).toEqual(repairedQueue);
}, timeLimit("derived147790ms"));

it("warns about the list left by a successful close and gives no warning for a refused write", async () => {
  const { f, h, inbox } = await fixture();
  await fillTo(h.other, inbox.reference, FILLING_LINE + 1000);
  const before = success(await h.context.store.read({ reference: inbox.reference }));
  const marker = await readWorktreeMarkerGeneration(f.cwd);
  const refusing = new Proxy(h.context.store, { get(target, name) {
    if (name !== "batch") return Reflect.get(target, name, target) as unknown;
    const batch: Store["batch"] = async input => input.provenance?.verb === "errand-close"
      ? { status: "refused", refusal: { code: "command-line-capacity", class: "recoverable",
        condition: "The removal write was unavailable.", remedy: { text: "Restore store access." } } }
      : target.batch(input);
    return batch;
  } });
  const refused = await repairCli(f, close, { store: refusing });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
    reason: "command-line-capacity", remedy: { text: "Restore store access." } } });
  expect(refused.stderr).not.toContain("The list project is");
  expect(success(await h.context.store.read({ reference: inbox.reference }))).toEqual(before);
  expect(await readWorktreeMarkerGeneration(f.cwd)).toEqual(marker);
  const retried = await repairCli(f, close, { store: h.context.store });
  expect(retried, JSON.stringify(retried)).toMatchObject({ exitCode: 0, result: { outcome: "applied", settlement: { disposition: "removed" } } });
  expect(retried.stderr).toContain(`The list project is 80% full: it holds ${await storedBytes(h.context.store, inbox.reference)} of`);
}, timeLimit("derived147790ms"));
