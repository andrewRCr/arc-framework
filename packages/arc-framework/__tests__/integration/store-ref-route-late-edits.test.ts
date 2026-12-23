/** an edit that brought an entry back is carried to the copy its mover compared, or kept as a new entry, and nothing else */
import { describe, expect, it } from "vitest";
import { judgeCameBack } from "../../src/lib/inbox/came-back.js";
import { prepareErrandAdoption } from "../../src/lib/inbox/errand-adoption.js";
import { resolveEntryList } from "../../src/lib/inbox/lists.js";
import { resolveQueueExecutionOffer } from "../../src/lib/inbox/offer.js";
import { setErrandQueue } from "../../src/lib/inbox/queue.js";
import { removeInboxEntry } from "../../src/lib/inbox/removal.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { followRoute, listed, listedEntry, moveRequest, printedRoute, remedyOf, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const one = "11111111", two = "22222222";
const nameOf = ({ reference }: StoreRecord): string => reference.owner.name;
const titled = async (context: InboxContext, list: string): Promise<string[]> => (await listed(context, list)).map(({ raw }) => raw.includes("Late edit") ? "edited" : "original");

/** move an entry out of an inbox, then save an edit of it from the copy read before, as another clone's sync does */
async function cameBack(from: "personal" | "project", to: (h: Harness) => Promise<{ to: string; section?: string }>, context?: (h: Harness) => InboxContext) {
  const h = await createInboxRaceHarness(), saved = await h.inbox(from, entry(one, "One"));
  await h.inbox(from === "personal" ? "project" : "personal", entry(two, "Two"));
  const destination = await to(h);
  expect(await routeEntry(await moveRequest(h.context, from, one, destination.to, destination), context?.(h) ?? h.context)).toMatchObject({ state: "routed" });
  await saveLateEdit(h.other, saved, content => content.replace("Prose", "Late edit"));
  expect(await listedEntry(h.context, from, one)).toMatchObject({ survivor: { home: expect.anything() } });
  return h;
}

/** the same, for an entry that a started Errand took */
async function startedAndEdited() {
  const h = await createInboxRaceHarness(), saved = await h.inbox("personal", entry(one, "One")), errand = await h.errand("fix");
  await h.inbox("project", entry(two, "Two"));
  const plan = await prepareErrandAdoption({ slug: nameOf(errand), from: `personal:${one}` }, h.context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await h.context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
  await saveLateEdit(h.other, saved, content => content.replace("Prose", "Late edit"));
  return { h, errand };
}

describe("a late edit carried to the copy it replaces", () => {
  it("is refused without that copy's version, and replaces the copy at the version given", async () => {
    let unit = "";
    const h = await cameBack("personal", async harness => ({ to: unit = nameOf(await harness.workUnit("target")) }));
    const copy = await listedEntry(h.context, unit, one);
    const refused = await routeEntry(await moveRequest(h.context, "personal", one, unit), h.context);
    expect(refused).toMatchObject({ state: "refused", code: "entry-moved", foundVersion: copy.version, reason: expect.stringContaining(unit), home: { section: "Inbound" } });
    expect(await titled(h.context, unit), "nothing is replaced unseen").toEqual(["original"]);
    expect(await followRoute(remedyOf(refused), h.context)).toMatchObject({ state: "routed", carried: "replaced", entryId: one });
    expect([await listed(h.context, "personal"), await titled(h.context, unit)]).toEqual([[], ["edited"]]);
  });

  it("is refused with the version found when the copy changes after the comparison, and lands at that version", async () => {
    await expectObservationsToRefuse(async observations => {
      let unit = "", inbound: StoreRecord["reference"] | undefined;
      const h = await cameBack("personal", async harness => {
        const record = await harness.workUnit("target");
        inbound = recordReferences["work-item/inbound"](record.reference.owner);
        return { to: unit = nameOf(record) };
      });
      const homeVersion = (await listedEntry(h.context, unit, one)).version, request = await moveRequest(h.context, "personal", one, unit, { homeVersion });
      const race = raceWrites(h.fixture.store, { observations, rival: async () => inbound && saveList(h.other, inbound, content => content.replace("Prose", "Owner's note")) });
      const result = await routeEntry(request, { ...h.context, store: race.store });
      return { writes: race.writes, assertRefused: async () => {
        const copy = await listedEntry(h.context, unit, one);
        expect(copy.raw).toContain("Owner's note");
        expect(result).toMatchObject({ state: "refused", code: "changed-entry", foundVersion: copy.version, reason: expect.stringContaining(`${unit}:${one}`),
          remedy: { text: expect.stringMatching(/`arc inbox \S+`.*`--home-version`/u) } });
        expect(await routeEntry({ ...request, homeVersion: copy.version }, h.context)).toMatchObject({ state: "routed", carried: "replaced" });
      } };
    });
  });

  it("names the section of a copy in a personal inbox, so that the command it prints runs", async () => {
    const h = await cameBack("project", async () => ({ to: "personal", section: "Errand" }));
    const refused = await routeEntry(await moveRequest(h.context, "project", one, "project"), h.context);
    expect(refused).toMatchObject({ code: "entry-moved", reason: expect.stringContaining("your personal inbox") });
    expect(printedRoute(remedyOf(refused))).toMatchObject({ to: "personal", section: "Errand" });
    expect(await followRoute(remedyOf(refused), h.context)).toMatchObject({ state: "routed", carried: "replaced" });
  });

  it("needs an edit that came back: the option is refused on any other move", async () => {
    const h = await createInboxRaceHarness(); await h.inbox("personal", entry(one, "One")); await h.inbox("project", entry(two, "Two"));
    const { version } = await listedEntry(h.context, "project", two), request = await moveRequest(h.context, "personal", one, "project");
    expect(await routeEntry({ ...request, homeVersion: version }, h.context)).toMatchObject({ state: "refused", code: "invalid-input", remedy: { text: "Leave out --home-version." } });
    expect(await routeEntry(request, h.context)).toMatchObject({ state: "routed" });
  });
});

describe("an entry that came back, moved to any other place", () => {
  it("is left while an open Errand holds it, and its edit is carried into that Errand beside the original", async () => {
    const { h, errand } = await startedAndEdited();
    const refused = await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context);
    expect(refused).toMatchObject({ state: "refused", code: "entry-held", errand: nameOf(errand) });
    expect(await listed(h.context, "project")).toMatchObject([{ id: two }]);
    expect(await followRoute(remedyOf(refused), h.context)).toMatchObject({ state: "routed", carried: "cited" });
    expect([await listed(h.context, "personal"), await titled(h.context, nameOf(errand))]).toEqual([[], ["original", "edited"]]);
  });

  it("is left with the place it went to, and is carried there", async () => {
    let unit = "";
    const h = await cameBack("personal", async harness => ({ to: unit = nameOf(await harness.workUnit("target")) }));
    const refused = await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context);
    expect(refused).toMatchObject({ state: "refused", code: "entry-moved", reason: expect.stringContaining(unit) });
    expect(await listed(h.context, "project")).toMatchObject([{ id: two }]);
    expect(await followRoute(remedyOf(refused), h.context)).toMatchObject({ state: "routed", carried: "replaced" });
  });

  it.each(["a design unit", "an open Errand"] as const)("is left when the copy has gone on from %s, and its edit is kept as a new entry", async where => {
    let place = "", h: Harness;
    if (where === "a design unit") h = await cameBack("personal", async harness => ({ to: place = nameOf(await harness.workUnit("target")) }));
    else { const started = await startedAndEdited(); h = started.h; place = nameOf(started.errand); }
    const next = nameOf(await h.workUnit("next"));
    expect(await routeEntry(await moveRequest(h.context, place, one, next), h.context)).toMatchObject({ state: "routed" });
    for (const to of ["project", place]) {
      const refused = await routeEntry(await moveRequest(h.context, "personal", one, to), h.context);
      expect(refused).toMatchObject({ state: "refused", code: where === "a design unit" ? "entry-moved" : "entry-held", reason: expect.stringContaining(place),
        remedy: { text: expect.stringMatching(/as a new entry, without its `_Id:_` line, on standard input to `arc route --to <destination>`.*remove this one/u) } });
    }
    const row = await listedEntry(h.context, "personal", one);
    const added = await routeEntry({ to: "project", content: row.raw.replace(/- _Id:_.*(?:\n|$)/u, "") }, h.context);
    expect(added).toMatchObject({ state: "routed" });
    expect(await removeInboxEntry({ list: "personal", id: one, expectedVersion: row.version }, h.context)).toMatchObject({ result: { disposition: "removed" } });
    expect([await titled(h.context, "project"), await titled(h.context, next)]).toEqual([["original", "edited"], ["original"]]);
  });

  it("is left, naming the other person's inbox it went to, for everyone but that person", async () => {
    const h = await createInboxRaceHarness(), saved = await h.inbox("project", entry(one, "One")), unit = nameOf(await h.workUnit("target"));
    const jane: InboxContext = { ...h.context, identity: "jane" };
    h.fixture.identity("jane");
    expect(await routeEntry(await moveRequest(jane, "project", one, "personal", { section: "Errand" }), jane)).toMatchObject({ state: "routed" });
    h.fixture.identity("test-user");
    await saveLateEdit(h.context.store, saved, content => content.replace("Prose", "Late edit"));
    const request = await moveRequest(h.context, "project", one, unit), refused = await routeEntry(request, h.context);
    expect(refused).toMatchObject({ state: "refused", code: "entry-moved", reason: expect.stringContaining("the personal inbox of jane"), home: { identity: "jane" },
      remedy: { text: expect.stringContaining("as a new entry") } });
    expect(refused).not.toHaveProperty("foundVersion");
    h.fixture.identity("jane");
    expect(await followRoute(remedyOf(await routeEntry(request, jane)), jane)).toMatchObject({ state: "routed", carried: "replaced" });
  });

  it.each(["a design unit", "an Errand"] as const)("moves as any other entry does once %s it went to has ended", async where => {
    let place: StoreRecord | undefined;
    const h = await cameBack("personal", async harness => ({ to: nameOf(place = where === "a design unit" ? await harness.workUnit("target") : await harness.errand("fix")) }));
    if (place === undefined) throw new Error("Expected the place");
    const open = success(await h.fixture.store.read({ reference: place.reference }));
    if (where === "a design unit") await saveList(h.context.store, recordReferences["work-item/inbound"](place.reference.owner), () => "## Inbound\n");
    success(await h.context.store.write({ ...recordPut(open, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") },
      ...(where === "a design unit" ? { content: makeMetaFixture(nameOf(place), { state: "Shipped", owner: "test-user" }) } : {}) }), provenance: testProvenance }));
    expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context)).toMatchObject({ state: "routed" });
    expect(await titled(h.context, "project")).toEqual(["original", "edited"]);
  });
});

it("labels the edit that joins an Errand, and a repeat of that carry is done only with the same labels", async () => {
  const { h, errand } = await startedAndEdited(), to = nameOf(errand);
  const request = await moveRequest(h.context, "personal", one, to, { options: { kind: "Fix" } });
  expect(await routeEntry(request, h.context)).toMatchObject({ state: "routed", carried: "cited" });
  const [original, edit] = await listed(h.context, to);
  expect([original?.fields, edit?.fields]).toEqual([expect.not.objectContaining({ Kind: "Fix" }), expect.objectContaining({ Kind: "Fix", Cites: one })]);
  expect(await routeEntry(request, h.context)).toMatchObject({ state: "already-home", entryId: edit?.id });
  expect(await routeEntry({ ...request, options: { kind: "Improve" } }, h.context)).toMatchObject({ state: "refused", code: "entry-gone", home: { section: "Description" } });
});

it.each(["a design unit", "an open Errand"] as const)("is taken off the queue and then carried to %s, by the remedy that the queue's offer prints", async where => {
  let h: Harness;
  if (where === "a design unit") h = await cameBack("personal", async harness => ({ to: nameOf(await harness.workUnit("target")) }));
  else ({ h } = await startedAndEdited());
  const set = await setErrandQueue({ schemaVersion: 1, expectedVersion: null, members: [{ inbox: "personal", id: one }, { inbox: "project", id: two }] }, h.context);
  const offer = await resolveQueueExecutionOffer(h.context);
  if (offer.status === "refused" || set.state === "refused") throw new Error("Expected a queue and its offer");
  expect(offer.result).toMatchObject({ nextOffer: { key: `project:${two}` }, leftOut: [{ id: one, remedy: { text: expect.stringMatching(/off the queue first, with `arc errand queue set`.*`arc route/u) } }] });
  const remedy = offer.result.leftOut[0]?.remedy.text ?? "";
  expect(await followRoute(remedy, h.context), "while it is queued").toMatchObject({ state: "refused", code: "entry-queued" });
  expect(await setErrandQueue({ schemaVersion: 1, expectedVersion: set.version, members: [{ inbox: "project", id: two }] }, h.context)).toMatchObject({ state: "set" });
  expect(await followRoute(remedy, h.context)).toMatchObject({ state: "routed", carried: where === "a design unit" ? "replaced" : "cited" });
});

it("judges an entry for the commands that act on it where it is: one back in an inbox is left, and one back on a unit's list passes", async () => {
  let unit: StoreRecord | undefined;
  const h = await cameBack("personal", async harness => ({ to: nameOf(unit = await harness.workUnit("target")) }));
  if (unit === undefined) throw new Error("Expected the unit");
  const name = nameOf(unit), inbound = success(await h.fixture.store.read({ reference: recordReferences["work-item/inbound"](unit.reference.owner) }));
  expect(await routeEntry(await moveRequest(h.context, name, one, "project"), h.context)).toMatchObject({ state: "routed" });
  await saveLateEdit(h.other, inbound, content => content.replace("Prose", "Late edit"));
  const judge = async (list: string, id: string) => {
    const resolved = await resolveEntryList(list, h.context);
    if (resolved.status === "refused") throw new Error(resolved.refusal.condition);
    return judgeCameBack({ list, id }, await listedEntry(h.context, list, id), resolved.result, h.context);
  };
  expect(await judge("personal", one)).toMatchObject({ status: "refused", refusal: { code: "entry-moved" } });
  expect(await judge("project", two)).toMatchObject({ status: "ok", result: { id: two } });
  expect(await judge(name, one)).toMatchObject({ status: "ok", result: { id: one } });
});
