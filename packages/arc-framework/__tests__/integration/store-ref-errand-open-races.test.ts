/** full starts take the capture that was read, across changes by another session */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { openOrdinaryErrandAtRuntime } from "../../src/lib/errand/open-runtime.js";
import { prepareFullErrandStart } from "../../src/lib/inbox/errand-start-entry.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { resolveArcPath } from "../../src/lib/layout/projection.js";
import { formatConflictToken } from "../../src/lib/status/conflict-token.js";
import { parseConflict } from "../../src/lib/inbox/conflicts.js";
import { recordReferences, sameReference } from "../../src/lib/store/identity.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, moveRequest, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { seedProjection } from "../helpers/store/projection/seeded-projection.js";
import { prepareErrandAdoption } from "../../src/lib/inbox/errand-adoption.js";
import { prepareErrandReturn } from "../../src/lib/inbox/errand-return.js";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { readQueueState } from "../../src/lib/inbox/queue-storage.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { timeLimit } from "../helpers/time-limit.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;

const one = "12345678", two = "87654321", slug = "start-concern";
const openArgs = ["errand", "open", slug, "--from-inbox", `project:${one}`, "--json"];

it("reads the inbox and absent queue again after another capture and opens with one owner UID", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const { reference } = await h.inbox("project", entry(one));
  const race = raceWrites(h.context.store, {
    rival: () => saveList(h.other, reference, text => `${text}\n${entry(two, "Independent capture")}\n`),
  });
  const result = await repairCli(f, openArgs, { store: race.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed, merged }) => ({ landed, merged }))).toEqual([
    { landed: false, merged: [] }, { landed: true, merged: [] },
  ]);
  expect(race.writes[1]?.reads).toEqual(expect.arrayContaining(["project-inbox/inbox", "personal/errand-queue"]));
  expect(race.writes[1]?.observed.map(({ kind }) => kind)).toEqual(["project-inbox/inbox", "personal/errand-queue"]);
  const { reference: primary } = success(await h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  const description = success(await h.context.store.read({ reference: recordReferences["work-item/description"](primary.owner) }));
  expect(description.reference.owner).toEqual(primary.owner);
  expect((await listed(h.context, slug)).map(({ id }) => id)).toEqual([one]);
  expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([two]);
  if (primary.owner.type !== "work-item" || primary.owner.uid === undefined) throw new Error("Missing Errand owner UID");
  expect(result.result).toMatchObject({ identity: { branch: `chore/${slug}-${primary.owner.uid.slice(0, 8)}` } });
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(`chore/${slug}-${primary.owner.uid.slice(0, 8)}`);
}, timeLimit("derived147790ms"));

it("leaves a capture edited at the write boundary and says which version is there now", async () => {
  const f = await repairCliFixture();
  await expectObservationsToRefuse(async observations => {
    const h = await createInboxRaceHarness(), { reference } = await h.inbox("project", entry(one));
    const race = raceWrites(h.context.store, {
      observations, rival: () => saveList(h.other, reference, text => text.replace("Prose", "Updated concern")),
    });
    const opened = await repairCli(f, openArgs, { store: race.store });
    return { writes: race.writes, assertRefused: async () => {
      expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused" } });
      const row = await listedEntry(h.context, "project", one);
      expect(opened.result).toMatchObject({ reason: "changed-entry", foundVersion: row.version,
        condition: expect.stringContaining(row.version), remedy: { text: expect.stringContaining("arc inbox project") },
        recommendedPromptText: expect.stringContaining(row.version) });
      expect(row.raw).toContain("Updated concern");
      expect(await h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) })).toMatchObject({
        status: "refused", refusal: { code: "not-found" },
      });
    } };
  });
}, timeLimit("derived147790ms"));

async function startRival(h: Harness, holder: StoreRecord): Promise<void> {
  const plan = await prepareErrandAdoption({ slug: holder.reference.owner.name, from: `project:${one}` }, { ...h.context, store: h.other });
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await h.other.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
}

async function endRival(h: Harness, holder: StoreRecord, abandon: boolean): Promise<void> {
  const back = abandon ? await prepareErrandReturn(holder.reference.owner.name, { ...h.context, store: h.other }) : null;
  if (back?.status === "refused") throw new Error(back.refusal.condition);
  const saved = success(await h.other.read({ reference: holder.reference }));
  const retire = recordPut(saved, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } });
  success(await h.other.batch({ writes: [retire, ...(back?.result.writes ?? []).filter(({ reference }) => !sameReference(reference, holder.reference))],
    provenance: { verb: abandon ? "errand-abandon" : "errand-close", lifecycleAction: "retire" } }));
}

it.each(["open", "closed"] as const)("refuses a capture taken by a rival Errand that is now %s", async state => {
  const f = await repairCliFixture();
  await expectObservationsToRefuse(async observations => {
    const h = await createInboxRaceHarness();
    await h.inbox("project", entry(one));
    const holder = await h.errand("rival");
    const race = raceWrites(h.context.store, { observations, rival: async () => {
      await startRival(h, holder);
      if (state === "closed") await endRival(h, holder, false);
    } });
    const opened = await repairCli(f, openArgs, { store: race.store });
    return { writes: race.writes, assertRefused: async () => {
      const home = holder.reference.owner.type === "work-item" ? holder.reference.owner.uid : undefined;
      const details = state === "open" ? { reason: "entry-held", errand: holder.reference.owner.name }
        : { reason: "entry-gone", home: { list: home, section: "Description" } };
      expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", ...details,
        condition: expect.stringContaining(state === "open" ? `held by open Errand ${holder.reference.owner.name}` : "is no longer in that list"),
        remedy: { text: expect.any(String) } } });
      expect(await listed(h.context, "project")).toEqual([]);
      expect((await listed(h.context, holder.reference.owner.name)).map(({ id }) => id)).toEqual([one]);
    } };
  });
}, timeLimit("derived147790ms"));

it("names a concurrent holder without reporting a survivor when the inbox read preceded the start", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  await h.inbox("project", `${entry(one)}\n\n${entry(two, "Keep this")}`);
  const holder = await h.errand("rival"), sibling = await listedEntry(h.context, "project", two);
  const holderName = holder.reference.owner.name;
  let started = false;
  const list: Store["list"] = async input => {
    const result = await h.context.store.list(input);
    if (!started && input.kind === "project-inbox/inbox") {
      started = true;
      await startRival(h, holder);
    }
    return result;
  };
  const store = new Proxy(h.context.store, { get(target, name) {
    return name === "list" ? list : Reflect.get(target, name, target) as unknown;
  } });
  const refused = await repairCli(f, openArgs, { store });
  expect(started).toBe(true);
  expect(await listed(h.context, "project")).toMatchObject([{ id: two, version: sibling.version, raw: sibling.raw }]);
  expect((await listed(h.context, holderName)).map(row => row.id)).toEqual([one]);
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: {
    outcome: "refused", reason: "entry-held", errand: holderName,
    condition: `Entry project:${one} is held by open Errand ${holderName}, owned by test-user.`,
    remedy: { text: `Continue it in ${holderName}, or leave it out of the request.` },
  } });
}, timeLimit("derived147790ms"));

it("opens after a rival Errand abandons the byte-identical capture it took", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  await h.inbox("project", entry(one).replace("**\n- ", "**\n\n- "));
  const original = await listedEntry(h.context, "project", one), holder = await h.errand("rival");
  const race = raceWrites(h.context.store, { rival: async () => {
    await startRival(h, holder);
    await endRival(h, holder, true);
    expect((await listedEntry(h.context, "project", one)).version).toBe(original.version);
    // the return can restore the same record version, so a separate entry changes the observation
    const { reference } = success(await h.context.store.read({ reference: h.fixture.reference("project-inbox/inbox") }));
    await saveList(h.other, reference, text => `${text}\n${entry(two)}\n`);
  } });
  const opened = await repairCli(f, openArgs, { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[1]?.reads).toEqual(expect.arrayContaining(["project-inbox/inbox", "personal/errand-queue"]));
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([two]);
  expect((await listed(h.context, slug)).map(({ id }) => id)).toEqual([one]);
}, timeLimit("derived147790ms"));

it.each(["project", "started-project", "another person's inbox", "open Errand"] as const)(
  "leaves an edit that came back after a move to %s", async destination => {
    const f = await repairCliFixture(), h = await createInboxRaceHarness();
    const from = destination.endsWith("project") ? "personal" : "project";
    const before = await h.inbox(from, entry(one)), holder = await h.errand("rival");
    let place: string;
    if (destination === "open Errand") {
      await startRival(h, holder);
      place = `open Errand ${holder.reference.owner.name}`;
    } else if (destination.endsWith("project")) {
      expect(await routeEntry(await moveRequest(h.context, from, one, "project"), h.context)).toMatchObject({ state: "routed" });
      if (destination === "started-project") await startRival(h, holder);
      place = "the project inbox";
    } else {
      const jane = { ...h.context, identity: "jane" };
      h.fixture.identity("jane");
      expect(await routeEntry(await moveRequest(jane, from, one, "personal", { section: "Errand" }), jane)).toMatchObject({ state: "routed" });
      h.fixture.identity("test-user");
      place = "the personal inbox of jane";
    }
    await saveLateEdit(h.other, before, content => content.replace("Prose", "Late edit"));
    const race = raceWrites(h.context.store, { rival: async () => {} });
    const opened = await repairCli(f, ["errand", "open", slug, "--from-inbox", `${from}:${one}`, "--json"], { store: race.store });
    const details = destination === "open Errand" ? { reason: "entry-held", errand: holder.reference.owner.name }
      : { reason: "entry-moved", home: destination.endsWith("project") ? { list: "project" } : { list: "personal", identity: "jane" } };
    expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", ...details,
      condition: expect.stringContaining(place), remedy: { text: expect.any(String) } } });
    expect(JSON.stringify(opened.result)).toContain("brought it back");
    expect(race.writes).toEqual([]);
    expect((await listedEntry(h.context, from, one)).raw).toContain("Late edit");
  }, timeLimit("derived147790ms"));

it("leaves the entry that this clone's partial Errand holds", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  await h.inbox("project", entry(one));
  const { version } = await listedEntry(h.context, "project", one);
  await writeWorktreeMarker(f.cwd, partialErrandMarker("partial-holder", { originEntry: `project:${one}`, originEntryVersion: version }));
  const race = raceWrites(h.context.store, { rival: async () => {} });
  const opened = await repairCli(f, openArgs, { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-in-flight",
    errand: "partial-holder", condition: expect.stringContaining("in flight"), remedy: { text: expect.stringContaining("partial-holder") } } });
  expect(race.writes).toEqual([]);
}, timeLimit("derived147790ms"));

it("settles every conflict of the member it starts and preserves the rest of the queue", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  await h.inbox("project", [entry(one), entry(two, "Second")].join("\n\n"));
  const before = await seedQueue(h.context, [one, two].map(id => ({ inbox: "project", id })));
  const initial = await readQueueState(h.context);
  if (initial.status === "refused") throw new Error(initial.refusal.condition);
  const amend = (text: string, ids: readonly string[], suffix: string): string => initial.result.members.filter(member => ids.includes(member.id))
    .reduce((current, { rank }) => current.replace(`\`${rank}\``, `\`${rank}${suffix}\``), text);
  await saveList(h.other, before.reference, text => amend(text, [one, two], "1"));
  await saveLateEdit(h.other, before, text => amend(text, [one, two], "3"));
  await saveLateEdit(h.other, before, text => amend(text, [one], "5"));
  const queue = await listErrandQueue(h.context);
  if (queue.state !== "listed") throw new Error(JSON.stringify(queue));
  expect(queue.conflicts.map(conflict => "entry" in conflict ? conflict.entry : null).sort()).toEqual([one, one, two].sort());
  const opened = await repairCli(f, openArgs, { store: h.context.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  const after = await listErrandQueue(h.context);
  expect(after).toMatchObject({ state: "listed", members: queue.members.filter(({ id }) => id === two),
    conflicts: queue.conflicts.filter(conflict => "entry" in conflict && conflict.entry === two) });
}, timeLimit("derived147790ms"));

it("removes only its own member after its rank changes at the write boundary", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const members = [one, two].map(id => ({ id, inbox: "project" as const }));
  await h.inbox("project", [entry(one), entry(two, "Second")].join("\n\n"));
  await seedQueue(h.context, members);
  const queue = await readQueueState(h.context);
  if (queue.status === "refused") throw new Error(queue.refusal.condition);
  const member = queue.result.members.find(({ id }) => id === one);
  if (member === undefined) throw new Error("The member to rerank is missing");
  const race = raceWrites(h.context.store, { rival: () => saveList(h.other, queue.result.reference,
    text => text.replace(`\`${member.rank}\``, `\`${member.rank}1\``)),
  });
  const opened = await repairCli(f, openArgs, { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[1]?.reads).toContain("personal/errand-queue");
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: two }] });
}, timeLimit("derived147790ms"));

it("stops after three stale batches and leaves the entry and the checkout where they were", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const { reference } = await h.inbox("project", [entry(one), entry(two, "Second", "Unrelated concern")].join("\n\n"));
  const race = raceWrites(h.context.store, { on: "every",
    rival: attempt => saveList(h.other, reference, text => text.replace(/Unrelated concern.*$/mu, `Unrelated concern ${attempt}`)),
  });
  const opened = await repairCli(f, openArgs, { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "version-conflict",
    recommendedPromptText: expect.stringContaining("all 3 attempts") } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, false, false]);
  expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([one, two]);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe("main");
  expect(opened.result).toMatchObject({ remedy: { text: expect.stringContaining("Run the same request again") } });
  const sibling = await listedEntry(h.context, "project", two);
  const queue = await listErrandQueue(h.context);
  expect(await repairCli(f, openArgs, { store: h.context.store })).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(await listed(h.context, "project")).toMatchObject([{ id: sibling.id, raw: sibling.raw, version: sibling.version }]);
  expect(await listErrandQueue(h.context)).toEqual(queue);
}, timeLimit("derived147790ms"));

it("reports an unreadable partial marker during a retry and starts in its isolated checkout", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const { reference } = await h.inbox("project", entry(one));
  const marker = resolveWorktreeMarkerPath(f.cwd);
  const race = raceWrites(h.context.store, { rival: async () => {
    await mkdir(dirname(marker), { recursive: true });
    await writeFile(marker, "{invalid JSON");
    await saveList(h.other, reference, text => `${text}\n${entry(two, "Independent capture")}\n`);
  } });
  const opened = await repairCli(f, [...openArgs, "--isolate"], { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied", allocation: { kind: "spawned" } },
    stderr: expect.stringContaining("A partial Errand open in this clone may hold an entry that was written.") });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
}, timeLimit("derived147790ms"));

it("recognizes a landed claim before trying its entry decision again", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const { reference } = await h.inbox("project", entry(one));
  let attempts = 0;
  const batch: Store["batch"] = async input => {
    attempts += 1;
    const landed = await h.context.store.batch(input);
    if (landed.status === "refused") return landed;
    return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [reference],
      condition: "The inbox version changed.", remedy: { text: "Read the inbox again." } } };
  };
  const store = new Proxy(h.context.store, { get(target, key) {
    return key === "batch" ? batch : Reflect.get(target, key, target) as unknown;
  } });
  const opened = await repairCli(f, openArgs, { store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(attempts).toBe(1);
  expect(await listed(h.context, "project")).toEqual([]);
  expect((await listed(h.context, slug)).map(({ id }) => id)).toEqual([one]);
}, timeLimit("derived147790ms"));

it("rereads a queue created at its write boundary and removes the member that just joined", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  await h.inbox("project", [entry(one), entry(two, "Second")].join("\n\n"));
  const race = raceWrites(h.context.store, { rival: () => seedQueue({ ...h.context, store: h.other },
    [one, two].map(id => ({ id, inbox: "project" }))) });
  const opened = await repairCli(f, openArgs, { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[1]?.reads).toContain("personal/errand-queue");
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: two }] });
}, timeLimit("derived147790ms"));

it("prints the named conflict, then opens after saving its resolution beside a standing conflict", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness(), store = h.context.store;
  const original = await h.inbox("project", `${entry(one)}\n\n${entry(two, "Other concern", "Other prose")}`);
  await saveList(store, original.reference, text => text.replace("Prose", "Local edit").replace("Other prose", "Other local edit"));
  await saveLateEdit(h.other, original, text => text.replace("Prose", "Rival edit").replace("Other prose", "Other rival edit"));
  const clashed = success(await store.read({ reference: original.reference }));
  const conflicts = await Promise.all(clashed.conflicts.map(async reference => {
    const conflict = parseConflict(success(await store.read({ reference })));
    return { reference, id: conflict?.location.kind === "entry" ? conflict.location.id : null };
  }));
  const named = conflicts.find(conflict => conflict.id === one)?.reference;
  const standing = conflicts.find(conflict => conflict.id === two)?.reference;
  if (named === undefined || standing === undefined || typeof named.key !== "string") throw new Error("Expected two entry conflicts");

  const race = raceWrites(store, { rival: async () => {} });
  const opened = await repairCli(f, openArgs, { store: race.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-conflicted",
    condition: expect.stringContaining(named.key), remedy: { text: expect.stringContaining("Resolve the named conflicts") } } });
  const human = await repairCli(f, openArgs.filter(arg => arg !== "--json"), { store: race.store });
  expect(human.stdout + human.stderr).toContain("Refused [entry-conflicted]");
  expect(human.stdout + human.stderr).toContain("Resolve the named conflicts");
  expect(race.writes).toEqual([]);

  const path = resolveArcPath({ kind: "inbox", scope: { kind: "project" } }), file = join(f.cwd, path);
  const token = formatConflictToken(named), other = formatConflictToken(standing);
  await rm(file, { force: true });
  await seedProjection({ store, checkout: f.cwd, identity: SlugSchema.parse("test-user"), files: [{ path, reference: original.reference }] });
  const projected = await readFile(file, "utf8");
  const resolved = projected.replace(/^<{7} .*\n([\s\S]*?)^={7}\n[\s\S]*?^>{7} .*\n/gmu, (marker, current: string) =>
    marker.split("\n")[0]?.includes(JSON.stringify(token)) ? current : marker);
  expect(projected).toContain(token);
  expect(resolved).not.toContain(token);
  expect(resolved).toContain(other);
  await writeFile(file, resolved);
  const saved = await repairCli(f, ["save", "--resolve", token, "--json"], { store });
  expect(saved, saved.stdout + saved.stderr).toMatchObject({ exitCode: 0, result: { status: "ok" } });
  const survivor = await listedEntry(h.context, "project", two);
  const queue = await listErrandQueue(h.context);
  expect(await repairCli(f, openArgs, { store })).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect((await listedEntry(h.context, slug, one)).raw).toContain("Local edit");
  expect(await listed(h.context, "project")).toMatchObject([{ id: two, raw: survivor.raw, version: survivor.version }]);
  expect(success(await store.read({ reference: original.reference })).conflicts).toEqual([standing]);
  expect(await listErrandQueue(h.context)).toEqual(queue);
}, timeLimit("derived147790ms"));

it("gives the entry's new home when it moved before the command began", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  await h.inbox("personal", entry(one));
  expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context)).toMatchObject({ state: "routed" });
  const result = await repairCli(f, ["errand", "open", slug, "--from-inbox", `personal:${one}`, "--json"], { store: h.context.store });
  expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-gone",
    home: { list: "project", section: "Inbox" }, condition: expect.stringContaining("the project inbox"),
    remedy: { text: expect.stringContaining("arc inbox project") } } });
  const { version } = await listedEntry(h.context, "project", one);
  expect(await repairCli(f, [...openArgs, "--expected-version", version], { store: h.context.store }))
    .toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
}, timeLimit("derived147790ms"));

it("never starts afresh when the Errand it would resume is abandoned between its reads", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const inbox = await h.inbox("project", entry(one)), holder = await h.errand("rival"), name = holder.reference.owner.name;
  await startRival(h, holder);
  const reads = { "project-inbox/inbox": 0, "project-inbox/routing-receipt": 0 };
  let abandoned = false;
  const list: Store["list"] = async input => {
    const { kind } = input;
    // the first reading of each finds the holder; whichever is read next is the resume's own
    if (kind === "project-inbox/inbox" || kind === "project-inbox/routing-receipt") {
      reads[kind] += 1;
      if (!abandoned && reads[kind] === 2) { abandoned = true; await endRival(h, holder, true); }
    }
    return h.context.store.list(input);
  };
  const store = new Proxy(h.context.store, { get(target, key) {
    return key === "list" ? list : Reflect.get(target, key, target) as unknown;
  } });
  const race = raceWrites(store, { rival: () => saveList(h.other, inbox.reference, text => text.replace("Prose", "Later edit")) });
  const args = ["errand", "open", name, "--from-inbox", `project:${one}`, "--json"];
  const opened = await repairCli(f, args, { store: race.store });
  expect(abandoned).toBe(true);
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-gone" } });
  expect(race.writes).toEqual([]);
  expect((await listed(h.context, "project")).map(({ id }) => id)).toEqual([one]);
  expect(await listed(h.context, name)).toEqual([]);
  await saveList(h.other, inbox.reference, text => text.replace("Prose", "Later edit"));
  expect(await repairCli(f, args, { store: h.context.store })).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect((await listedEntry(h.context, name, one)).raw).toContain("Later edit");
}, timeLimit("derived147790ms"));

it("refuses to start a capture whose open comment would hide what follows it", async () => {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const { reference } = await h.inbox("project", entry(one, "Concern", "Prose <!-- never closed"));
  const before = await listed(h.context, "project");
  const refused = await repairCli(f, openArgs, { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "invalid-text",
    condition: expect.stringContaining(`project:${one}`) } });
  expect(await listed(h.context, "project")).toEqual(before);
  await saveList(h.other, reference, text => text.replace("never closed", "closed -->"));
  expect(await repairCli(f, openArgs, { store: h.context.store })).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect((await listed(h.context, slug)).map(({ id }) => id)).toEqual([one]);
}, timeLimit("derived147790ms"));

/** another session's full start of the entry as it is now, in a checkout of its own */
async function openElsewhere(h: Harness, { cwd, exec }: Awaited<ReturnType<typeof repairCliFixture>>): Promise<void> {
  const context = { ...h.context, store: h.other }, ownerUid = randomUUID();
  const plan = await prepareFullErrandStart({ slug, from: `project:${one}`, ownerUid }, context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  expect(await openOrdinaryErrandAtRuntime({ store: h.other, companionWrites: plan.result.writes, planCompanions: plan.result.planCompanions, ownerUid,
    provenanceVerb: "errand-open", cwd, slug, inbox: plan.result.origin, protection: "full", base: "main", syncBase: false, createdAt: new Date().toISOString(),
    identity: context.identity, locationTemplate: "../{repo}.{slug}", repo: "rival", postCreateScript: "", registeredHarnessDirs: "", exec,
    execInput: h.fixture.ports.execInput })).toMatchObject({ outcome: "applied" });
}

it.each(["a version", "no version"] as const)("refuses the entry it read when a rival starts an edit under the same name: %s named", async named => {
  const f = await repairCliFixture(), rival = await repairCliFixture(), h = await createInboxRaceHarness();
  const inbox = await h.inbox("project", entry(one)), { version } = await listedEntry(h.context, "project", one);
  let raced = false;
  const lookup: Store["lookup"] = async input => {
    if (!raced && input.kind === "slug" && input.slug === slug) {
      raced = true;
      await saveList(h.other, inbox.reference, text => text.replace("Prose", "Edited by the rival"));
      await openElsewhere(h, rival);
    }
    return h.context.store.lookup(input);
  };
  const race = raceWrites(new Proxy(h.context.store, { get(target, key) {
    return key === "lookup" ? lookup : Reflect.get(target, key, target) as unknown;
  } }), { rival: async () => {} });
  const opened = await repairCli(f, [...openArgs, ...named === "a version" ? ["--expected-version", version] : []], { store: race.store });
  expect(raced).toBe(true);
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-held", errand: slug } });
  expect(race.writes).toEqual([]);
  expect((await f.exec("git", ["branch", "--list", `chore/${slug}*`])).stdout.trim()).toBe("");
  expect((await listedEntry(h.context, slug, one)).raw).toContain("Edited by the rival");
  expect(await listed(h.context, "project")).toEqual([]);
}, timeLimit("derived147790ms"));
