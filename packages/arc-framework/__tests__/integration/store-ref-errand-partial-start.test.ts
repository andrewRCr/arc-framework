/** partial starts decide before occupying the checkout, then drop their queue member */
import { expect, it, vi } from "vitest";
import { ErrandNextResultSchema } from "../../src/commands/errand-next.js";
import { ErrandQueueResultSchema, listErrandQueue } from "../../src/lib/inbox/queue.js";
import type { Store } from "../../src/lib/store/contract.js";
import { readWorktreeMarkerGeneration, resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, saveLateEdit } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { timeLimit } from "../helpers/time-limit.js";

const markerWrite = vi.hoisted(() => ({ after: null as ((path: unknown) => Promise<void>) | null }));
vi.mock("node:fs/promises", async importOriginal => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  const writeFile: typeof fs.writeFile = async (path, ...args) => {
    await fs.writeFile(path, ...args);
    await markerWrite.after?.(path);
  };
  return { ...fs, writeFile };
});

const one = "12345678", two = "87654321", key = `project:${one}`;
const members = (...ids: string[]) => ids.map(id => ({ inbox: "project" as const, id }));

async function fixture() {
  const f = await repairCliFixture("partial"), h = await createInboxRaceHarness();
  await h.inbox("project", [entry(one), entry(two, "Second")].join("\n\n"));
  return { f, h, version: (await listedEntry(h.context, "project", one)).version };
}

it("refuses an offer superseded by the pull without occupying the checkout", async () => {
  const { f, h, version } = await fixture();
  await seedQueue(h.context, members(one, two));
  const store = new Proxy(h.context.store, { get(target, name) {
    if (name !== "pull") return Reflect.get(target, name, target) as unknown;
    const pull: typeof target.pull = async input => {
      await seedQueue({ ...h.context, store: h.other }, members(two, one));
      return target.pull(input);
    };
    return pull;
  } });
  const started = await repairCli(f, ["errand", "open", "partial-start", "--from-inbox", key,
    "--expected-version", version, "--from-offer", "--json"], { store });
  expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
    reason: "offer-changed", currentOffer: { key: `project:${two}` }, remedy: { text: expect.stringContaining("arc errand next --json") } } });
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "absent" });
  const binding = { store: h.context.store }, inbox = await listed(h.context, "project");
  const next = await repairCli(f, ["errand", "next", "--json"], binding);
  const offer = ErrandNextResultSchema.parse(next.result);
  if (offer.state !== "available" || offer.nextOffer.version === undefined) throw new Error(next.stdout);
  expect(await repairCli(f, ["errand", "open", "partial-start", "--from-inbox", offer.nextOffer.key,
    "--expected-version", offer.nextOffer.version, "--from-offer", "--json"], binding))
    .toMatchObject({ exitCode: 0, result: { outcome: "applied", originEntry: `project:${two}` } });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: one }], conflicts: [] });
  expect(await listed(h.context, "project")).toEqual(inbox);
}, timeLimit("derived147790ms"));

it("rereads the queue when a post-open write changes the order, and drops only its own member", async () => {
  const { f, h, version } = await fixture();
  await seedQueue(h.context, members(one, two));
  const race = raceWrites(h.context.store, { rival: async () => {
    expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "present" });
    await seedQueue({ ...h.context, store: h.other }, members(two, one));
  } });
  const started = await repairCli(f, ["errand", "open", "partial-start", "--from-inbox", key,
    "--expected-version", version, "--from-offer", "--json"], { store: race.store });
  expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "present" });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[1]?.reads).toContain("personal/errand-queue");
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: two }], conflicts: [] });
}, timeLimit("derived147790ms"));

it("drops a member that first joined as the marker was written", async () => {
  const { f, h } = await fixture();
  await seedQueue(h.context, members(two));
  markerWrite.after = async path => {
    if (path !== resolveWorktreeMarkerPath(f.cwd)) return;
    markerWrite.after = null;
    await seedQueue({ ...h.context, store: h.other }, members(two, one));
  };
  try {
    const started = await repairCli(f, ["errand", "open", "partial-start", "--from-inbox", key, "--json"], { store: h.context.store });
    expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
    expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "present" });
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: two }] });
  } finally {
    markerWrite.after = null;
  }
}, timeLimit("derived147790ms"));

async function openWithFailedCleanup(f: Awaited<ReturnType<typeof repairCliFixture>>, store: Store) {
  const blocked = new Proxy(store, { get(target, name) {
    if (name !== "batch") return Reflect.get(target, name, target) as unknown;
    const batch: Store["batch"] = async input => input.provenance?.verb === "errand-open"
      ? { status: "refused", refusal: { code: "command-line-capacity", class: "recoverable",
        condition: "The queue write was unavailable.", remedy: { text: "Restore store access." } } }
      : target.batch(input);
    return batch;
  } });
  const started = await repairCli(f, ["errand", "open", "partial-start", "--from-inbox", key, "--json"], { store: blocked });
  expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 0, result: { outcome: "applied",
    subject: { key: "partial-start" }, recommendedPromptText: expect.stringMatching(new RegExp(`Remove ${key} from the queue with arc errand queue set\\..*settle it by name`, "u")) } });
}

async function removeStartedMember(f: Awaited<ReturnType<typeof repairCliFixture>>, store: Store, settles?: readonly string[]) {
  const listed = await repairCli(f, ["errand", "queue", "--json"], { store });
  const queue = ErrandQueueResultSchema.parse(listed.result);
  if (queue.state !== "listed") throw new Error(listed.stdout + listed.stderr);
  const members = queue.members.filter(row => row.id !== one).map(({ id, inbox }) => ({ id, inbox }));
  return repairCli(f, ["errand", "queue", "set", "-"], { store,
    stdin: JSON.stringify({ schemaVersion: 1, expectedVersion: queue.version, members, settles }) });
}

it("reports a failed queue write as an open Errand and lets its named member be removed", async () => {
  const { f, h } = await fixture(), store = h.context.store;
  await seedQueue(h.context, members(one, two));
  const queue = await listErrandQueue(h.context);
  if (queue.state !== "listed") throw new Error(JSON.stringify(queue));
  const inbox = await listed(h.context, "project");
  await openWithFailedCleanup(f, store);
  const marker = await readWorktreeMarkerGeneration(f.cwd);
  expect(marker).toMatchObject({ kind: "present" });
  expect(await listErrandQueue(h.context)).toEqual(queue);
  expect(await removeStartedMember(f, store)).toMatchObject({ exitCode: 0, result: { state: "set" } });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed",
    members: queue.members.filter(row => row.id !== one), conflicts: queue.conflicts });
  expect(await listed(h.context, "project")).toEqual(inbox);
  expect(await readWorktreeMarkerGeneration(f.cwd)).toEqual(marker);
}, timeLimit("derived147790ms"));

it("names a separate conflict before the member is removed by hand, and removes it once that is settled", async () => {
  const { f, h } = await fixture(), store = h.context.store;
  const earlier = await seedQueue(h.context, members(one, two));
  const before = await listErrandQueue(h.context);
  if (before.state !== "listed") throw new Error(JSON.stringify(before));
  const rank = before.members.find(row => row.id === two)?.rank;
  if (rank === undefined) throw new Error("Expected the unrelated member");
  await seedQueue(h.context, members(two, one));
  await saveLateEdit(h.other, earlier, content => content.replace(`\`${rank}\``, `\`${rank}5\``));
  const queue = await listErrandQueue(h.context);
  expect(queue).toMatchObject({ state: "listed", conflicts: [{ entry: two }] });
  const inbox = await listed(h.context, "project");
  await openWithFailedCleanup(f, store);
  const marker = await readWorktreeMarkerGeneration(f.cwd);
  expect(marker).toMatchObject({ kind: "present" });
  const refused = await removeStartedMember(f, store);
  expect(refused).toMatchObject({ exitCode: 1, result: { state: "refused", code: "queue-conflicted", conflicts: [{ entry: two }] } });
  expect(await listErrandQueue(h.context)).toEqual(queue);
  const { conflicts } = refused.result as { conflicts: readonly { id: string }[] };
  expect(await removeStartedMember(f, store, conflicts.map(({ id }) => id))).toMatchObject({ exitCode: 0, result: { state: "set" } });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: two }], conflicts: [] });
  expect(await listed(h.context, "project")).toEqual(inbox);
  expect(await readWorktreeMarkerGeneration(f.cwd)).toEqual(marker);
}, timeLimit("derived147790ms"));
