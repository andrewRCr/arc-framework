/** a close reports the queue against the work that will still be open */
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { closeMergedErrandGeneration } from "../../src/handlers/errand-merge-close.js";
import { ErrandOperationResultSchema } from "../../src/lib/errand/operation-result.js";
import { ErrandTerminalResultSchema } from "../../src/lib/errand/terminal-result.js";
import { readWorktreeMarker, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness } from "../helpers/inbox-race.js";
import { listedEntry, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { addBareRemote } from "../helpers/integration.js";
import { repairCli, repairCliFixture, type RepairCliFixture } from "../helpers/repair-cli.js";
import { openWork, watchOpenWork } from "../helpers/store/open-work-watch.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "first-errand", held = "12345678", waiting = "22222222", fallback = "33333333";
const opener = ["errand", "open", slug, "--from-inbox", `project:${held}`];
const close = ["errand", "close", slug];
const members = (...ids: string[]) => ids.map(id => ({ inbox: "project" as const, id }));

async function fixture(protection: "full" | "partial", isolate = false) {
  const f = await repairCliFixture(protection), h = await createInboxRaceHarness();
  if (isolate) {
    const configPath = join(f.cwd, ".arc/system/arc-config.yml");
    await writeFile(configPath, (await readFile(configPath, "utf8"))
      .replace(/^worktree\.location_template:.*$/mu, "worktree.location_template: .arc-checkouts/{name}"));
    await f.exec("git", ["commit", "-am", "Keep spawned checkouts inside the fixture"]);
    await writeFile(join(f.cwd, ".git/info/exclude"), ".arc-checkouts/\n", { flag: "a" });
  }
  await addBareRemote(f.cwd);
  const inbox = await h.inbox("project", [
    entry(held, "Original concern", "Original text"),
    entry(waiting, "Wait for the Errand").replace("Prose", `- _Waits on:_ \`${slug}\`\n\nProse`),
    entry(fallback, "Ready fallback"),
  ].join("\n\n"));
  const opened = await repairCli(f, [...opener, ...(isolate ? ["--isolate"] : []), "--json"], { store: h.context.store });
  const result = ErrandOperationResultSchema.parse(opened.result);
  if (result.outcome !== "applied" || result.allocation === null) throw new Error(opened.stdout + opened.stderr);
  return { f, h, inbox, checkout: result.allocation.checkoutPath };
}

async function startOffer(f: RepairCliFixture, store: Store, closed: unknown, id: string) {
  const result = ErrandTerminalResultSchema.parse(closed);
  if ((result.outcome !== "applied" && result.outcome !== "idempotent") || result.nextOffer?.version === undefined) {
    throw new Error("Expected a successful close with a versioned offer");
  }
  expect(result.nextOffer.key).toBe(`project:${id}`);
  const started = await repairCli(f, ["errand", "open", "next-errand", "--from-inbox", result.nextOffer.key,
    "--expected-version", result.nextOffer.version, "--from-offer", "--json"], { store });
  expect(started, started.stdout + started.stderr).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
}

it.each(["full", "partial"] as const)("offers a wait that the %s close ends, and starts from that offer", async protection => {
  const { f, h } = await fixture(protection);
  await seedQueue(h.context, members(waiting, fallback, held));
  const before = await listErrandQueue(h.context);
  const next = await repairCli(f, ["errand", "next", "--json"], { store: h.context.store });
  expect(next.result).toMatchObject({ nextOffer: { key: `project:${fallback}` } });
  const watch = watchOpenWork(h.context.store);
  const ended = await repairCli(f, [...close, "--json"], { store: watch.store });
  expect(ended, ended.stdout + ended.stderr).toMatchObject({ exitCode: 0, result: { outcome: "applied",
    nextOffer: { key: `project:${waiting}` }, finished: [{ inbox: "project", id: held }], leftOut: [], skipped: [] } });
  expect(watch.reads()).toBe(1);
  expect(await listErrandQueue(h.context)).toEqual(before);
  await startOffer(f, h.context.store, ended.result, waiting);
}, timeLimit("derived147790ms"));

it("reports the queued entry it finished when a merge closes the Errand, and leaves the queue as it was", async () => {
  const { f, h } = await fixture("full"), { store } = h.context;
  await seedQueue(h.context, members(waiting, held));
  const before = await listErrandQueue(h.context);
  const remote = (await f.exec("git", ["config", "--get", "remote.origin.url"])).stdout.trim();
  await f.exec("git", ["config", `url.${remote}.insteadOf`, "https://github.com/owner/repo.git"]);
  await f.exec("git", ["config", "remote.origin.url", "https://github.com/owner/repo.git"]);
  const head = (await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  const { reference } = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  const { claimId, branch } = JSON.parse(success(await store.read({ reference })).content) as { claimId: string; branch: string };
  const merged = { slug: SlugSchema.parse(slug), claimId, branch, generation: `errand-v1/${slug}/${claimId}` };
  const landed = { target: { repository: "owner/repo", pullRequest: 1, baseRef: "main", headRef: branch, headSha: head }, mergeCommitSha: head };
  // the merge reads through its own view of the store, which has to offer every read the close makes
  const command = new ReviewCommandReads(f.exec), reads = command.forCheckout(f.cwd, { store });
  expect(await command.run(() => closeMergedErrandGeneration(reads, f.cwd, "test-user", merged, landed)))
    .toMatchObject({ outcome: "applied", finished: [{ inbox: "project", id: held }] });
  expect(success(await store.read({ reference })).placement?.kind).toBe("completed");
  expect(await listErrandQueue(h.context)).toEqual(before);
}, timeLimit("derived147790ms"));

it.each(["full", "partial"] as const)("offers an edited capture that survives the %s close", async protection => {
  const { f, h, inbox } = await fixture(protection);
  if (protection === "full") await saveLateEdit(h.other, inbox, text => text.replace("Original text", "Surviving edit"));
  else await saveList(h.other, inbox.reference, text => text.replace("Original text", "Surviving edit"));
  await seedQueue(h.context, members(held, fallback));
  const survivor = await listedEntry(h.context, "project", held);
  const ended = await repairCli(f, [...close, "--json"], { store: h.context.store });
  expect(ended, ended.stdout + ended.stderr).toMatchObject({ exitCode: 0, result: { outcome: "applied",
    nextOffer: { key: `project:${held}`, version: survivor.version }, leftOut: [], skipped: [] } });
  expect(ended.result).not.toHaveProperty("finished");
  await startOffer(f, h.context.store, ended.result, held);
}, timeLimit("derived147790ms"));

it("withholds the report when full cleanup refuses after selection, then prints the offer and the finished member", async () => {
  const { f, h } = await fixture("full");
  await seedQueue(h.context, members(held, waiting, fallback));
  const before = await listErrandQueue(h.context);
  const file = join(f.cwd, "appeared-during-close.txt");
  const watch = watchOpenWork(h.context.store, async () => {
    await writeFile(file, "A new, untracked edit.\n");
    return openWork(h.context.store);
  });
  const refused = await repairCli(f, [...close, "--json"], { store: watch.store });
  expect(refused, refused.stdout + refused.stderr).toMatchObject({ exitCode: 1, result: {
    outcome: "refused", recommendedPromptText: expect.stringContaining("checkout is dirty") } });
  expect(watch.reads()).toBe(1);
  for (const field of ["nextOffer", "leftOut", "skipped", "finished"]) expect(refused.result).not.toHaveProperty(field);
  expect(refused.stderr).not.toContain("Next queued Errand");
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present" });
  await rm(file);
  const ended = await repairCli(f, close, { store: h.context.store });
  const printed = ended.stdout + ended.stderr;
  expect(ended.exitCode, printed).toBe(0);
  expect(printed).toContain(`Next queued Errand: project:${waiting}`);
  expect(printed).toContain(`Queued entry project:${held} finished with this Errand.`);
  expect(printed).not.toContain(`Left out project:${held}`);
  expect(await listErrandQueue(h.context)).toEqual(before);
}, timeLimit("derived147790ms"));

it("passes over the partial Errand's entry while closing a full Errand in a linked checkout", async () => {
  const { f, h, checkout } = await fixture("full", true);
  const row = await listedEntry(h.context, "project", fallback);
  await writeWorktreeMarker(f.cwd, { spawnedByArc: false, createdFor: { kind: "partial-errand", slug: "in-flight", claimId: null },
    spawningIdentity: "test-user", createdAt: "2026-01-01T12:00:00Z", provisioning: "ready",
    originEntry: `project:${fallback}`, originEntryVersion: row.version });
  await seedQueue(h.context, members(fallback, waiting));
  const ended = await repairCli({ ...f, cwd: checkout }, [...close, "--json"], { store: h.context.store });
  expect(ended, ended.stdout + ended.stderr).toMatchObject({ exitCode: 0, result: { outcome: "applied",
    nextOffer: { key: `project:${waiting}` }, leftOut: [{ id: fallback, reason: expect.stringContaining("partial Errand in-flight") }] } });
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { slug: "in-flight" } } });
}, timeLimit("derived147790ms"));

it.each([
  ["full close", "full", [close]], ["partial close", "partial", [close]],
  ["queue read", "full", [["errand", "next"], ["errand", "queue"]]],
] as const)("gives a damaged queue's code, repair and version as JSON and in print from a %s, and the repair works", async (_reader, protection, commands) => {
  const { f, h } = await fixture(protection), store = h.context.store;
  const queue = await seedQueue(h.context, members(fallback));
  const damaged = await saveList(h.other, queue.reference, text => text.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"));
  for (const command of commands) {
    const refused = await repairCli(f, [...command, "--json"], { store });
    const result = refused.result as Record<string, unknown>;
    expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
    expect(result).toMatchObject({ foundVersion: damaged.version });
    expect([result.code, result.reason]).toContain("record-malformed");
    expect(JSON.stringify(result.remedy)).toContain("arc errand queue set");
    const human = await repairCli(f, command, { store }), printed = (human.stdout + human.stderr).replace(/[\s│■]+/gu, " ");
    for (const said of ["[record-malformed]", damaged.version, "arc errand queue set"]) expect(printed).toContain(said);
    expect(printed.split(damaged.version)).toHaveLength(2);
  }
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present" });
  const { version } = await listedEntry(h.context, "project", fallback);
  expect(await repairCli(f, ["errand", "queue", "set", "-"], { store, stdin: JSON.stringify({ schemaVersion: 1,
    expectedVersion: damaged.version, members: members(fallback).map(member => ({ ...member, expectedVersion: version })) }) })).toMatchObject({ exitCode: 0 });
  for (const command of commands) expect(await repairCli(f, [...command, "--json"], { store })).toMatchObject({ exitCode: 0 });
}, timeLimit("derived221684ms"));
