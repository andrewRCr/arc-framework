/** A move, a start and an abandon delete the old receipts that nothing needs, and no other record. */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { moveRequest } from "../../../helpers/inbox-route.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";
import { transformStoreErrand } from "../../../../src/lib/errand/store-runtime.js";
import { TransientIdentityRecordSchema } from "../../../../src/lib/errand/identity-record.js";
import type { OrdinaryErrandRecord } from "../../../../src/lib/errand/identity-transitions.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { prepareErrandReturn } from "../../../../src/lib/inbox/errand-return.js";
import type { RoutingCoordinate } from "../../../../src/lib/inbox/receipts.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { writeRoutingReceipt } from "../../../../src/lib/store/kinds/routing-receipt.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import type { Mutation } from "../../../../src/lib/store/write.js";

type Harness = ReturnType<typeof createInboxHarness>;
type Group = "personal" | "project";
const DAY = 24 * 60 * 60 * 1000;
const gone = "aaaaaaaa", mover = "11111111", second = "22222222", other = "33333333";
const personal: RoutingCoordinate = { list: "personal", identity: "test-user", section: "Work Unit" }, project: RoutingCoordinate = { list: "project", section: "Inbox" };
const elsewhere: RoutingCoordinate = { list: "00000000-0000-4000-8000-00000000abcd", section: "Inbound" };
const refusal = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [], condition: "The item's metadata is unavailable.", remedy: { text: "Restore it, then retry." } };
const slugOf = ({ reference }: StoreRecord): string => reference.owner.name;
const homeOf = ({ reference: { owner } }: StoreRecord): RoutingCoordinate => ({ list: owner.type === "work-item" ? owner.uid ?? owner.name : "", section: "Description" });

/** two entries to move, one already in the project inbox, and one store to watch: its batches and its open-work reads */
async function inboxes() {
  const h = createInboxHarness(), batches: (readonly Mutation[])[] = [];
  await h.inbox("personal", `${entry(mover, "Mover")}\n\n${entry(second, "Second")}`); await h.inbox("project", entry(other, "Other"));
  const watched = { openWork: 0 };
  const store: Store = new Proxy(h.fixture.store, { get(target, key) {
    if (key === "batch") return (input: Parameters<Store["batch"]>[0]) => { batches.push(input.writes); return target.batch(input); };
    if (key === "openWork") return () => { watched.openWork += 1; return target.openWork?.(); };
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } });
  return { h, watched, batches, context: { ...h.context, store } };
}

/** write a receipt of the given age beside one inbox, under a key the test can look for */
async function plant(h: Harness, group: Group, key: string, receipt: { id?: string; from?: RoutingCoordinate; to?: RoutingCoordinate; days: number }): Promise<void> {
  const owner = success(await h.context.store.list({ family: "project-inbox", kind: "project-inbox/inbox" }));
  if (owner.status !== "complete" || owner.records[0] === undefined) throw new Error("Expected a project inbox");
  success(await h.context.store.write({ action: "put", expected: null, provenance: testProvenance,
    reference: group === "personal" ? recordReferences["personal/routing-receipt"](h.fixture.reference("personal/inbox").owner, key)
      : recordReferences["project-inbox/routing-receipt"](owner.records[0].reference.owner, key),
    content: writeRoutingReceipt({ entryId: receipt.id ?? gone, source: receipt.from ?? (group === "personal" ? personal : project), destination: receipt.to ?? elsewhere,
      time: new Date(h.context.now().getTime() - receipt.days * DAY).toISOString() }) }));
}

/** the planted receipts still there; the ones that moves write have keys of their own */
async function planted(h: Harness): Promise<string[]> {
  const keys: string[] = [];
  for (const input of [{ family: "personal", kind: "personal/routing-receipt" }, { family: "project-inbox", kind: "project-inbox/routing-receipt" }] as const) {
    const listed = success(await h.fixture.store.list(input));
    if (listed.status === "complete") keys.push(...listed.records.flatMap(({ reference }) => "key" in reference && typeof reference.key === "string" && !reference.key.startsWith("move-") ? [reference.key] : []));
  }
  return keys.sort();
}

async function route(context: Harness["context"], from: string, id: string, to: string): Promise<void> {
  expect(await routeEntry(await moveRequest(context, from, id, to), context)).toMatchObject({ state: "routed" });
}

async function commit(h: Harness, plan: { status: "ok"; result: { writes: Mutation[] } } | { status: "refused"; refusal: { condition: string } }): Promise<void> {
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await h.context.store.batch({ writes: plan.result.writes, provenance: testProvenance }));
}

async function end(h: Harness, errand: StoreRecord): Promise<void> {
  success(await h.context.store.write({ ...recordPut(errand, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } }), provenance: testProvenance }));
}

describe("a receipt of an entry that has gone", () => {
  it("is deleted once it is more than 30 days old, and not a moment before", async () => {
    const { h, context } = await inboxes();
    await plant(h, "project", "older", { days: 400 }); await plant(h, "project", "just-over", { days: 30 + 1 / DAY });
    await plant(h, "project", "at-30", { days: 30 }); await plant(h, "project", "just-under", { days: 30 - 1 / DAY }); await plant(h, "project", "recent", { days: 1 });
    await route(context, "personal", mover, "project");
    expect(await planted(h)).toEqual(["at-30", "just-under", "recent"]);
  });

  it("is deleted only beside the inboxes that the move writes to", async () => {
    const { h, context } = await inboxes(), unit = slugOf(await h.workUnit()), next = slugOf(await h.workUnit("next"));
    await plant(h, "personal", "mine", { days: 40 }); await plant(h, "project", "shared", { days: 40 });
    await route(context, "personal", mover, unit);
    expect(await planted(h)).toEqual(["shared"]);
    await route(context, unit, mover, next);
    expect(await planted(h), "a move between two units' lists writes to no inbox").toEqual(["shared"]);
    await route(context, "personal", second, "project");
    expect(await planted(h)).toEqual([]);
  });

  it("goes with the first move of a day, and a second move that day deletes nothing more", async () => {
    const { h, batches, context } = await inboxes(), unit = slugOf(await h.workUnit());
    await plant(h, "personal", "closed", { days: 40 }); await plant(h, "personal", "the-mover's-own", { id: mover, from: project, to: personal, days: 40 });
    await route(context, "personal", mover, unit);
    expect(await planted(h), "the entry has just left the last inbox that listed it").toEqual([]);
    await route(context, "personal", second, unit);
    expect(batches.map(writes => writes.filter(({ action }) => action === "remove").length)).toEqual([2, 0]);
  });
});

describe("an old receipt that is still needed", () => {
  it("stays while either inbox lists its entry, whichever of them the move writes to", async () => {
    const { h, context, watched } = await inboxes(), unit = slugOf(await h.workUnit());
    await plant(h, "personal", "in-project", { id: other, to: project, days: 400 }); await plant(h, "personal", "in-personal", { id: second, from: project, to: personal, days: 400 });
    await plant(h, "project", "listed", { id: other, days: 400 });
    await route(context, "personal", mover, unit);
    await route(context, "project", other, "project");
    expect(await planted(h)).toEqual(["in-personal", "in-project", "listed"]);
    expect(watched.openWork, "nothing has to be asked about an entry that is listed").toBe(0);
  });

  it("stays with its entry when the move itself takes that entry from one inbox to the other", async () => {
    const { h, context } = await inboxes();
    await plant(h, "personal", "earlier", { id: mover, from: project, to: personal, days: 400 });
    await route(context, "personal", mover, "project");
    expect(await planted(h)).toEqual(["earlier"]);
  });

  it("stays while an open Errand holds its entry, with every earlier one, and goes once that Errand has ended", async () => {
    const { h, context } = await inboxes(), errand = await h.errand();
    await plant(h, "personal", "triaged", { to: project, days: 90 }); await plant(h, "project", "triaged", { from: personal, to: project, days: 90 });
    await plant(h, "project", "started", { to: homeOf(errand), days: 60 });
    await route(context, "personal", mover, "project");
    expect(await planted(h)).toEqual(["started", "triaged", "triaged"]);
    await end(h, errand);
    await route(context, "personal", second, "project");
    expect(await planted(h)).toEqual([]);
  });

  it("goes when its entry has left the open Errand for a place outside the inboxes", async () => {
    const { h, context } = await inboxes(), errand = await h.errand();
    await plant(h, "project", "started", { to: homeOf(errand), days: 60 }); await plant(h, "project", "returned", { from: homeOf(errand), to: project, days: 50 });
    await plant(h, "project", "folded", { days: 40 });
    await route(context, "personal", mover, "project");
    expect(await planted(h)).toEqual([]);
  });

  it("stays for the entry an open Errand holds when another entry with the same ID has moved on since", async () => {
    const { h, context } = await inboxes(), errand = await h.errand();
    await plant(h, "personal", "started", { to: homeOf(errand), days: 60 }); await plant(h, "project", "namesake", { days: 40 });
    await route(context, "personal", mover, "project");
    expect(await planted(h)).toEqual(["namesake", "started"]);
  });
});

describe("open work", () => {
  it("is asked about once for a request, and only for an old receipt whose entry no inbox lists", async () => {
    const { h, context, watched } = await inboxes();
    await plant(h, "project", "recent", { days: 29 });
    await route(context, "personal", mover, "project");
    expect(watched.openWork).toBe(0);
    await plant(h, "project", "first", { days: 40 }); await plant(h, "project", "second", { id: "bbbbbbbb", days: 40 });
    await route(context, "personal", second, "project");
    expect(watched.openWork).toBe(1);
  });

  it.each([
    { name: "some of it cannot be read", openWork: async (store: Store) => { const open = success(await store.openWork!()); return { status: "ok" as const, result: { ...open, unread: [{ family: "work-item" as const, uid: "damaged", refusal }] } }; } },
    { name: "none of it can be read", openWork: async () => ({ status: "refused" as const, refusal }) },
    { name: "the store does not offer it", openWork: undefined },
  ])("keeps every receipt when $name, and the move lands", async ({ openWork }) => {
    const { h, context } = await inboxes();
    await plant(h, "project", "closed", { days: 40 });
    const store: Store = new Proxy(context.store, { get: (target, key) => key === "openWork" ? openWork && (() => openWork(h.fixture.store)) : Reflect.get(target, key, target) as unknown });
    await route({ ...context, store }, "personal", mover, "project");
    expect(await planted(h)).toEqual(["closed"]);
    await route(context, "personal", second, "project");
    expect(await planted(h), "the next move that can read it deletes them").toEqual([]);
  });
});

it.each([
  { name: "holds an entry that does not read", text: entry(other, "Other").replace("2026-01-01", "yesterday") },
  { name: "has a comment open that hides entries", text: `<!-- a note\n\n${entry(gone, "Hidden")}` },
])("keeps every receipt when the inbox the move leaves alone $name", async ({ text }) => {
  const h = createInboxHarness(), unit = slugOf(await h.workUnit());
  await h.inbox("personal", entry(mover, "Mover")); await h.inbox("project", text);
  await plant(h, "personal", "maybe-listed", { to: project, days: 40 });
  await route(h.context, "personal", mover, unit);
  expect(await planted(h)).toEqual(["maybe-listed"]);
});

describe("an Errand", () => {
  it("deletes old receipts when it starts and when it is abandoned, and keeps those of the entries it takes and returns", async () => {
    const { h, context, watched } = await inboxes(), errand = await h.errand("fix");
    await plant(h, "personal", "closed-before-start", { days: 40 }); await plant(h, "personal", "its-own", { id: mover, from: project, to: personal, days: 400 });
    await commit(h, await prepareErrandAdoption({ slug: slugOf(errand), from: `personal:${mover}` }, context));
    expect(await planted(h)).toEqual(["its-own"]);
    await commit(h, await prepareErrandAdoption({ slug: slugOf(errand), from: `personal:${second}` }, context));
    await plant(h, "personal", "closed-before-abandon", { days: 40 });
    watched.openWork = 0;
    const back = await prepareErrandReturn(slugOf(errand), context);
    expect(back).toMatchObject({ result: { returned: [mover, second] } });
    await commit(h, back);
    expect(await planted(h)).toEqual(["its-own"]);
    expect(watched.openWork, "two entries return in one request").toBe(1);
  });

  it("keeps the receipts of an entry whose start also opens the Errand", async () => {
    const { h, context } = await inboxes();
    await plant(h, "personal", "its-own", { id: mover, from: project, to: personal, days: 400 }); await plant(h, "personal", "closed", { days: 40 });
    const plan = await prepareErrandAdoption({ slug: "fresh", from: `personal:${mover}` }, context);
    if (plan.status === "refused") throw new Error(plan.refusal.condition);
    expect(plan.result.writes.flatMap(({ action, reference }) => action === "remove" && "key" in reference ? [reference.key] : [])).toEqual(["closed"]);
  });

  it("writes nothing when another session deleted the same receipt first, and starts when run again", async () => {
    const { h, context } = await inboxes(), errand = await h.errand("fix");
    await plant(h, "personal", "closed", { days: 40 });
    const plan = await prepareErrandAdoption({ slug: slugOf(errand), from: `personal:${mover}` }, context);
    if (plan.status === "refused") throw new Error(plan.refusal.condition);
    const [removal] = plan.result.writes.filter(({ action }) => action === "remove");
    if (removal?.action !== "remove") throw new Error("Expected the start to delete a receipt");
    success(await h.fixture.store.write({ ...removal, provenance: testProvenance }));
    const record = TransientIdentityRecordSchema.parse(JSON.parse(errand.content)) as OrdinaryErrandRecord, before = success(await h.fixture.store.version());
    const link = (writes: Mutation[]) => transformStoreErrand({ store: h.fixture.store, identity: "test-user", provenanceVerb: "errand-link", companionWrites: writes }, record,
      records => ({ kind: "applied", records: new Map(records).set(record.slug, { ...record, updatedAt: "2026-02-01T00:00:00Z" }), value: record }));
    expect(await link(plan.result.writes)).toMatchObject({ kind: "refused", reason: expect.stringContaining("changed before the requested transition") });
    expect(success(await h.fixture.store.version())).toBe(before);
    const again = await prepareErrandAdoption({ slug: slugOf(errand), from: `personal:${mover}` }, context);
    expect(again.status === "ok" ? await link(again.result.writes) : again).toMatchObject({ kind: "applied" });
  });
});
