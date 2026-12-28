/** partial starts decide before occupying the checkout, then drop their queue member */
import { expect, it, vi } from "vitest";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { readWorktreeMarkerGeneration, resolveWorktreeMarkerPath } from "../../src/lib/git/worktree-marker.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { listedEntry } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";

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
    reason: "offer-changed", currentOffer: { key: `project:${two}` } } });
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "absent" });
}, 30000);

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
}, 30000);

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
}, 30000);

it("reports a failed queue write as an open Errand and names the queued member", async () => {
  const { f, h } = await fixture();
  await seedQueue(h.context, members(one, two));
  const store = new Proxy(h.context.store, { get(target, name) {
    if (name !== "batch") return Reflect.get(target, name, target) as unknown;
    const batch: typeof target.batch = async input => input.provenance?.verb === "errand-open"
      ? { status: "refused", refusal: { code: "command-line-capacity", class: "recoverable",
        condition: "The queue write was unavailable.", remedy: { text: "Restore store access." } } }
      : target.batch(input);
    return batch;
  } });
  const started = await repairCli(f, ["errand", "open", "partial-start", "--from-inbox", key, "--json"], { store });
  expect(started, JSON.stringify(started)).toMatchObject({ exitCode: 0, result: { outcome: "applied",
    subject: { key: "partial-start" }, recommendedPromptText: expect.stringContaining(`Remove ${key} from the queue`) } });
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "present" });
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: one }, { id: two }] });
}, 30000);
