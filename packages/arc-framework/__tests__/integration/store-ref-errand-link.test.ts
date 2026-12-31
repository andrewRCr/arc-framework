/** links bind an inbox entry and an open Errand in the same store transition */
import { expect, it } from "vitest";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { linkOrdinaryErrandAtRuntime } from "../../src/lib/errand/link-runtime.js";
import { prepareErrandLinkEntry } from "../../src/lib/inbox/errand-link-entry.js";
import type { Store } from "../../src/lib/store/contract.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, moveRequest, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const id = "12345678", key = `project:${id}`, slug = "link-target";
const link = ["errand", "link", slug, "--from-inbox", key, "--json"];

async function fixture() {
  const f = await repairCliFixture(), h = await createInboxRaceHarness();
  const inbox = await h.inbox("project", entry(id));
  await seedQueue(h.context, [{ inbox: "project", id }]);
  const opened = await repairCli(f, ["errand", "open", slug, "--intent", "Investigate the concern", "--json"], { store: h.context.store });
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  return { f, h, inbox };
}

it("leaves a late edit in its inbox and reports the version found", async () => {
  await expectObservationsToRefuse(async observations => {
    const { f, h, inbox } = await fixture();
    const race = raceWrites(h.context.store, { observations,
      rival: () => saveList(h.other, inbox.reference, text => text.replace("Prose", "Late edit")) });
    const linked = await repairCli(f, link, { store: race.store });
    return { writes: race.writes, assertRefused: async () => {
      const found = await listedEntry(h.context, "project", id);
      expect(linked, JSON.stringify(linked)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
        reason: "changed-entry", foundVersion: found.version, remedy: { text: expect.stringContaining("arc inbox project") } } });
      expect(found.raw).toContain("Late edit");
      expect((await listed(h.context, slug)).map(row => row.id)).not.toContain(id);
      expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id }] });
    } };
  });
}, timeLimit("derived147790ms"));

it("rereads the inbox and destination after an unrelated capture, then links the listed version", async () => {
  const { f, h, inbox } = await fixture();
  const { version } = await listedEntry(h.context, "project", id);
  const other = "22222222";
  const race = raceWrites(h.context.store, { rival: () => saveList(h.other, inbox.reference, text => `${text}\n${entry(other, "Another concern")}\n`) });
  const linked = await repairCli(f, [...link, "--expected-version", version], { store: race.store });
  expect(linked, JSON.stringify(linked)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false, true]);
  expect(race.writes[0]?.observed.map(({ kind }) => kind)).toEqual(expect.arrayContaining([
    "project-inbox/inbox", "personal/errand-queue", "work-item/record", "work-item/description",
  ]));
  expect(race.writes[1]?.reads).toEqual(expect.arrayContaining(["project-inbox/inbox", "personal/errand-queue", "work-item/description"]));
  expect(race.writes.flatMap(({ merged }) => merged)).toEqual([]);
  expect((await listed(h.context, "project")).map(row => row.id)).toEqual([other]);
  expect((await listed(h.context, slug)).map(row => row.id)).toContain(id);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [] });
}, timeLimit("derived147790ms"));

it.each(["errand-close", "errand-abandon"])("leaves the entry queued when the Errand ended through %s", async verb => {
  const { f, h } = await fixture();
  const { reference } = success(await h.other.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  const primary = success(await h.other.read({ reference }));
  const race = raceWrites(h.context.store, { rival: async () => {
    success(await h.other.write({ ...recordPut(primary, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
      provenance: { verb, lifecycleAction: "retire" } }));
  } });
  const linked = await repairCli(f, link, { store: race.store });
  expect(linked, JSON.stringify(linked)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "identity-conflict",
    recommendedPromptText: expect.stringContaining("ended before the requested transition") } });
  expect(race.writes.map(({ landed }) => landed)).toEqual([false]);
  expect(success(await h.context.store.read({ reference })).placement?.kind).toBe("completed");
  expect((await listed(h.context, "project")).map(row => row.id)).toEqual([id]);
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id }] });
}, timeLimit("derived147790ms"));

it("leaves an entry a partial Errand is working on in this clone", async () => {
  const { f, h } = await fixture();
  const { version } = await listedEntry(h.context, "project", id);
  await writeWorktreeMarker(f.cwd, partialErrandMarker("in-flight", { originEntry: key, originEntryVersion: version }));
  const linked = await repairCli(f, link, { store: h.context.store });
  expect(linked, JSON.stringify(linked)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
    reason: "entry-in-flight", errand: "in-flight" } });
  expect((await listed(h.context, "project")).map(row => row.id)).toEqual([id]);
}, timeLimit("derived147790ms"));

it("leaves an edited entry that came back from a design unit", async () => {
  const { f, h, inbox } = await fixture();
  const home = (await h.workUnit("marked-home")).reference.owner.name;
  expect(await routeEntry(await moveRequest(h.context, "project", id, home), h.context)).toMatchObject({ state: "routed" });
  await saveLateEdit(h.other, inbox, text => text.replace("Prose", "Late edit"));
  const linked = await repairCli(f, link, { store: h.context.store });
  expect(linked, JSON.stringify(linked)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-moved" } });
  expect((await listedEntry(h.context, "project", id)).raw).toContain("Late edit");
}, timeLimit("derived147790ms"));

it("checks an explicitly listed version and accepts a fresh one", async () => {
  const { f, h, inbox } = await fixture();
  const { version } = await listedEntry(h.context, "project", id);
  await saveList(h.other, inbox.reference, text => text.replace("Prose", "Changed before link"));
  const found = await listedEntry(h.context, "project", id);
  const refused = await repairCli(f, [...link, "--expected-version", version], { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
    reason: "changed-entry", foundVersion: found.version } });
  expect(await repairCli(f, [...link, "--expected-version", found.version], { store: h.context.store }))
    .toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect((await listedEntry(h.context, slug, id)).raw).toContain("Changed before link");
}, timeLimit("derived147790ms"));

it("leaves the entry in its inbox while the Errand's description ends in an open comment, then links it", async () => {
  const { f, h } = await fixture();
  const { reference } = success(await h.context.store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
  const description = recordReferences["work-item/description"](reference.owner);
  await saveList(h.other, description, text => `${text.trimEnd()} <!-- never closed\n`);
  const before = { project: await listed(h.context, "project"), errand: await listed(h.context, slug), queue: await listErrandQueue(h.context) };
  const refused = await repairCli(f, link, { store: h.context.store });
  expect(refused, JSON.stringify(refused)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "invalid-text",
    condition: expect.stringContaining(`${slug}:${before.errand[0]?.id ?? "missing"}`) } });
  expect({ project: await listed(h.context, "project"), errand: await listed(h.context, slug), queue: await listErrandQueue(h.context) }).toEqual(before);
  await saveList(h.other, description, text => text.replace("never closed", "closed -->"));
  expect(await repairCli(f, link, { store: h.context.store })).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect((await listed(h.context, slug)).map(row => row.id)).toContain(id);
}, timeLimit("derived147790ms"));

type Linked = Awaited<ReturnType<typeof fixture>>;

/** another session edits the entry and links the new version to the same Errand */
async function linkEdited({ f, h, inbox }: Linked): Promise<void> {
  const context = { ...h.context, store: h.other };
  await saveList(h.other, inbox.reference, text => text.replace("Prose", "Edited by the rival"));
  const plan = await prepareErrandLinkEntry({ slug, from: key }, context);
  if (plan.status === "refused" || plan.result.origin === null) throw new Error("Expected the rival's link plan");
  expect(await linkOrdinaryErrandAtRuntime({ slug, inbox: plan.result.origin, updatedAt: new Date().toISOString(), identity: context.identity,
    store: h.other, planCompanions: plan.result.planCompanions, companionWrites: plan.result.writes, provenanceVerb: "errand-link",
    exec: f.exec, execInput: h.fixture.ports.execInput })).toMatchObject({ outcome: "applied" });
}

it.each([["before the identity read", "a version"], ["before the identity read", "no version"], ["at the write", "a version"], ["at the write", "no version"]] as const)(
  "refuses the version it read when a rival links an edit %s: %s named", async (moment, named) => {
    const linked = await fixture(), { f, h } = linked;
    const { version } = await listedEntry(h.context, "project", id);
    let raced = false;
    const lookup: Store["lookup"] = async input => {
      if (moment === "before the identity read" && !raced && input.kind === "slug") { raced = true; await linkEdited(linked); }
      return h.context.store.lookup(input);
    };
    const race = raceWrites(new Proxy(h.context.store, { get(target, name) {
      return name === "lookup" ? lookup : Reflect.get(target, name, target) as unknown;
    } }), { rival: async () => { if (moment === "at the write") await linkEdited(linked); } });
    const result = await repairCli(f, [...link, ...named === "a version" ? ["--expected-version", version] : []], { store: race.store });
    expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 1, result: { outcome: "refused",
      ...(moment === "at the write" ? {} : { reason: "entry-held", errand: slug }) } });
    expect(race.writes.filter(({ landed }) => landed)).toEqual([]);
    expect((await listedEntry(h.context, slug, id)).raw).toContain("Edited by the rival");
    expect(await listed(h.context, "project")).toEqual([]);
  }, timeLimit("derived147790ms"));
