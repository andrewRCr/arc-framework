/** an abandon returns the description that its own retirement actually reads */
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { ErrandTerminalResultSchema } from "../../src/lib/errand/terminal-result.js";
import { readWorktreeMarkerGeneration } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { removeListed } from "../helpers/entry-removal.js";
import { FILLING_LINE, fillTo, storedBytes } from "../helpers/filling-lists.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { addBareRemote, makeGitExec } from "../helpers/integration.js";
import { PREPARED_REMOTE_PATH } from "../helpers/prepared-repository.js";
import { REF_PEER_PATH } from "../helpers/store/ref-remote.js";
import { repairCli, repairCliFixture, type RepairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "return-capture", id = "12345678", added = "d12a933d";
const abandon = ["errand", "abandon", slug, "--json"];

async function fixture() {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const inbox = await h.inbox("project", entry(id));
  const opened = await repairCli(f, ["errand", "open", slug, "--from-inbox", `project:${id}`, "--json"], { store: h.context.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  const { reference } = success(await h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  return { f, h, inbox, primary: reference, description: recordReferences["work-item/description"](reference.owner) };
}

async function confirmAbandon(f: RepairCliFixture, store: Store) {
  const result = await repairCli(f, abandon, { store });
  const envelope = ErrandTerminalResultSchema.parse(result.result);
  if (envelope.outcome !== "confirmation-required") throw new Error(`Expected an exact-generation confirmation: ${result.stdout}`);
  return repairCli(f, [...abandon, "--confirm-foreign-generation", envelope.generation], { store });
}

it.each(["added", "edited"] as const)("returns an entry %s in a peer clone and received by the abandon's pull", async change => {
  const { f, h, description, primary } = await fixture();
  const peer = h.fixture.remote(true);
  if (peer === undefined) throw new Error("Expected a peer store");
  const root = h.fixture.root, remote = join(root, PREPARED_REMOTE_PATH);
  for (const clone of [root, join(root, REF_PEER_PATH)]) {
    const git = makeGitExec(clone);
    await git("git", ["config", `url.${pathToFileURL(remote).href}.insteadOf`, remote]);
    await git("git", ["config", "remote.origin.pushurl", remote]);
  }
  success(await h.context.store.push());
  const before = success(await h.context.store.read({ reference: description }));
  await saveList(peer, description, text => change === "added"
    ? `${text}\n${entry(added, "Added in peer", "New concern")}\n`
    : text.replace("Prose", "Edited in peer"));
  expect(success(await h.context.store.read({ reference: description })).version).toBe(before.version);
  // the command reloads its modules, so build its Git adapter and lazy backend in that same generation
  const storeFactory = async (): Promise<Store> => {
    const { createRefStore } = await import("../../src/lib/store/create.js");
    const { createDefaultRefStorePorts } = await import("../../src/lib/store/default-ports.js");
    const { exec, execInput, rawExec } = createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null });
    return createRefStore({ ...h.fixture.ports, exec, execInput, rawExec });
  };
  const result = await repairCli(f, abandon, { storeFactory });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied", settlement: { disposition: "retained" } } });
  const project = await listed(h.context, "project");
  expect(project.map(row => row.id)).toEqual([id]);
  if (change === "added") expect(await listed(h.context, "personal")).toMatchObject([{ id: added, title: "Added in peer" }]);
  else expect(project[0]?.raw).toContain("Edited in peer");
  expect(success(await h.context.store.read({ reference: primary })).placement?.kind).toBe("completed");
  expect((await listed(h.context, slug)).map(row => row.id)).toEqual([]);
}, timeLimit("derived147790ms"));

it("rereads the description and return inbox after an unrelated capture, without merging or writing the queue", async () => {
  const { f, h, inbox } = await fixture();
  const sibling = "22222222";
  await seedQueue(h.context, [{ inbox: "project", id: sibling }]);
  const queue = await listErrandQueue(h.context);
  const race = raceWrites(h.context.store, { rival: () => saveList(h.other, inbox.reference, text => `${text}
${entry(sibling, "Unrelated concern")}
`) });
  const result = await repairCli(f, abandon, { store: race.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[0]?.observed.map(({ kind }) => kind)).toEqual(expect.arrayContaining([
    "work-item/record", "work-item/description", "project-inbox/inbox",
  ]));
  expect(race.writes[1]?.reads).toEqual(expect.arrayContaining(["work-item/description", "project-inbox/inbox"]));
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect((await listed(h.context, "project")).map(row => row.id).sort()).toEqual([id, sibling]);
  expect(await listErrandQueue(h.context)).toEqual(queue);
}, timeLimit("derived147790ms"));

it("reports a survivor clash before it frees the checkout, then abandons with the edit carried into the Errand", async () => {
  const { f, h, inbox } = await fixture();
  await saveLateEdit(h.other, inbox, text => text.replace("Prose", "Late edit from an older copy"));
  const survivor = await listedEntry(h.context, "project", id);
  const refused = await repairCli(f, abandon, { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "id-clash",
    foundVersion: survivor.version, remedy: { text: expect.stringContaining(`--expected-version ${survivor.version}`) } } });
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "present" });
  const envelope = ErrandTerminalResultSchema.parse(refused.result);
  const remedy = envelope.outcome === "refused" && "remedy" in envelope ? envelope.remedy.text : "";
  const command = /`arc route ([^`]+)`/u.exec(remedy)?.[1]?.split(" ");
  if (command === undefined) throw new Error("Expected a carry command");
  const carried = await repairCli(f, ["route", ...command], { store: h.context.store });
  expect(carried, JSON.stringify(carried)).toMatchObject({ exitCode: 0 });
  const result = await repairCli(f, abandon, { store: h.context.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  const project = await listed(h.context, "project");
  expect(project).toHaveLength(2);
  expect(project.find(row => row.id === id)?.raw).toContain("Prose");
  expect(project.find(row => row.id !== id)?.raw).toContain("Late edit from an older copy");
  expect(await listed(h.context, "personal")).toEqual([]);
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "absent" });
}, timeLimit("derived147790ms"));

it("returns the entry without dating it, preserving its existing review date", async () => {
  const { f, h, description } = await fixture();
  await saveList(h.other, description, text => text.replace("- _Created:_ `2026-01-01`", "- _Reviewed:_ `2026-01-02`"));
  const result = await repairCli(f, abandon, { store: h.context.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  const { fields } = await listedEntry(h.context, "project", id);
  expect(fields.Reviewed).toBe("2026-01-02");
  expect(fields.Created).toBeUndefined();
}, timeLimit("derived147790ms"));

it("warns from the stored return size after a successful retry, and gives no warning for a refused write", async () => {
  const { f, h, inbox } = await fixture();
  await saveList(h.other, inbox.reference, text => `${text}\n${entry("22222222", "Large entry")}\n`);
  await fillTo(h.other, inbox.reference, FILLING_LINE + 1000);
  const before = success(await h.context.store.read({ reference: inbox.reference }));
  const refusing = new Proxy(h.context.store, { get(target, name) {
    if (name !== "batch") return Reflect.get(target, name, target) as unknown;
    const batch: Store["batch"] = async input => input.provenance?.verb === "errand-abandon"
      ? { status: "refused", refusal: { code: "command-line-capacity", class: "recoverable",
        condition: "The return write was unavailable.", remedy: { text: "Restore store access." } } }
      : target.batch(input);
    return batch;
  } });
  const refused = await repairCli(f, abandon, { store: refusing });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused" } });
  expect(refused.stderr).not.toContain("The list project is");
  expect(success(await h.context.store.read({ reference: inbox.reference }))).toEqual(before);
  const retried = await confirmAbandon(f, h.context.store);
  expect(retried, JSON.stringify(retried)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  const bytes = await storedBytes(h.context.store, inbox.reference);
  expect(retried.stderr).toContain(`The list project is 80% full: it holds ${bytes} of`);
}, timeLimit("derived147790ms"));

it("frees a partial checkout after the entry left, even when its queue cannot be read", async () => {
  const f = await repairCliFixture("partial"), h = await createInboxRaceHarness();
  await addBareRemote(f.cwd);
  await h.inbox("project", entry(id));
  const opened = await repairCli(f, ["errand", "open", slug, "--from-inbox", `project:${id}`, "--json"], { store: h.context.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(await removeListed({ ...h.context, store: h.other }, "project", id)).toMatchObject({ entries: [{ outcome: "removed" }] });
  const queue = await seedQueue(h.context, [{ inbox: "project", id: "22222222" }]);
  const corrupt = await saveList(h.other, queue.reference, text => text.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"));
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "refused" });
  const race = raceWrites(h.context.store, { rival: async () => {} });
  const result = await repairCli(f, abandon, { store: race.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "absent" });
  expect(await listed(h.context, "project")).toEqual([]);
  expect(success(await h.context.store.read({ reference: queue.reference }))).toEqual(corrupt);
  expect(race.writes).toEqual([]);
}, timeLimit("derived147790ms"));

it.each(["the inbox", "the Errand"] as const)("keeps every entry where it is while an open comment in %s would hide one, then abandons", async place => {
  const { f, h, inbox, description } = await fixture();
  const other = "22222222";
  if (place === "the inbox") await saveList(h.other, inbox.reference, text => `${text}\n${entry(other, "Unfinished", "Text <!-- never closed")}\n`);
  else await saveList(h.other, description, text => `${text}\n${entry(other, "Unfinished", "Text <!-- never closed")}\n`);
  const before = { project: await listed(h.context, "project"), errand: await listed(h.context, slug) };
  const refused = await repairCli(f, abandon, { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "invalid-text",
    condition: expect.stringContaining(other), remedy: { text: expect.stringContaining("arc save") } } });
  expect({ project: await listed(h.context, "project"), errand: await listed(h.context, slug) }).toEqual(before);
  expect(await readWorktreeMarkerGeneration(f.cwd)).toMatchObject({ kind: "present" });
  await saveList(h.other, place === "the inbox" ? inbox.reference : description, text => text.replace("never closed", "closed -->"));
  const result = await repairCli(f, abandon, { store: h.context.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  // the Errand's own addition came from no inbox, so it goes to the abandoner's
  const [project, personal] = place === "the inbox" ? [[id, other], []] : [[id], [other]];
  expect((await listed(h.context, "project")).map(row => row.id).sort()).toEqual(project);
  expect((await listed(h.context, "personal")).map(row => row.id)).toEqual(personal);
}, timeLimit("derived147790ms"));
