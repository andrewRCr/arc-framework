/** An offer distinguishes missing entries and same-entry conflicts while leaving ranks untouched. */
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { personal, seedQueue } from "../../../helpers/inbox-queue.js";
import { editListed } from "../../../helpers/entry-in-place.js";
import { moveRequest, saveLateEdit } from "../../../helpers/inbox-route.js";
import { ENTRY_VERSION, partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { watchOpenWork } from "../../../helpers/store/open-work-watch.js";
import { makeTempRoot } from "../../../helpers/temp-repo.js";
import { writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { resolveQueueExecutionOffer, type QueueExecutionOffer } from "../../../../src/lib/inbox/offer.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../../src/lib/store/kinds/entry-list.js";
import { seed, success, testProvenance } from "../../../helpers/store/suite-tools.js";

it("takes the first acceptable member, reporting left-out and skipped members without writing", async () => {
  const h = createInboxHarness();
  const saved = await h.inbox("personal", [entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
  await seedQueue(h.context, personal("11111111", "22222222", "33333333"));
  for (const title of ["Two current", "Two incoming"]) success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, content: saved.content.replace("Two", title), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const before = success(await h.context.store.version());
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: { key: "personal:33333333" }, leftOut: [{ id: "11111111", remedy: { text: expect.stringContaining("arc errand queue set") } }], skipped: [{ id: "22222222", remedy: { text: expect.stringContaining("arc errand queue set") } }] } });
  expect(success(await h.context.store.version())).toBe(before);
});

it("leaves a member out naming another entry's defect, and the repair for it, when that entry blocks the move", async () => {
  const h = createInboxHarness();
  const saved = await h.inbox("personal", entry("11111111", "One"));
  await seedQueue(h.context, personal("11111111"));
  success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, provenance: testProvenance,
    content: `${saved.content}\n### **Broken**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`22222222\`\n- _Hold:_ \`maybe\`\n\nProse\n` }));
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: null,
    leftOut: [{ id: "11111111", reason: expect.stringContaining("Entry 22222222 (Work Unit): Invalid Hold entry value: maybe"),
      remedy: { text: MALFORMED_ENTRY_REMEDY } }] } });
});

type Harness = ReturnType<typeof createInboxHarness>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444", five = "55555555";
const nameOf = ({ reference }: StoreRecord): string => reference.owner.name;
const labelled = (id: string, title: string, ...fields: string[]): string => entry(id, title).replace("- _Id:_", `${fields.map(field => `- ${field}\n`).join("")}- _Id:_`);
const waiting = (id: string, wait: string): string => labelled(id, `Waits ${id}`, `_Waits on:_ ${wait}`);

async function offerOf(context: InboxContext): Promise<QueueExecutionOffer> {
  const offer = await resolveQueueExecutionOffer(context);
  if (offer.status === "refused") throw new Error(offer.refusal.condition);
  return offer.result;
}

async function end({ context }: Harness, { reference }: StoreRecord): Promise<void> {
  const record = success(await context.store.read({ reference }));
  success(await context.store.write({ ...recordPut(record, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } }), provenance: testProvenance }));
}

/** start an entry in an open Errand, as a full start does; the queue is seeded afterwards, because a start takes its entry off */
async function start({ context }: Harness, errand: StoreRecord, from: string): Promise<void> {
  const plan = await prepareErrandAdoption({ slug: nameOf(errand), from }, context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
}

/** what a store was asked for, beside its reads of open work */
function counted({ context }: Harness) {
  const counting = createCountingStore(context.store), { store, reads } = watchOpenWork(counting.store);
  const asked = () => counting.observations().map(({ operation, input }) => operation === "read" || operation === "history" ? `${operation} ${input.reference.kind}`
    : operation === "list" ? `list ${input.kind ?? input.family}` : operation);
  return { context: { ...context, store }, openWorkReads: reads, asked };
}

describe("a member that is not ready", () => {
  it("is passed over with its reason and how to start it by name, and the first ready one is offered", async () => {
    const h = createInboxHarness(), unit = nameOf(await h.workUnit());
    await h.inbox("personal", [waiting(one, `\`${unit}\` and \`2026-01-01\``), labelled(two, "Which way", "_Kind:_ `Decide`"), waiting(three, "the vendor's reply"), waiting(four, "`2026-01-01` and `a reply`"), entry(five, "Ready")].join("\n\n"));
    await seedQueue(h.context, personal(one, two, three, four, five));
    const { nextOffer, leftOut, skipped } = await offerOf(h.context);
    expect([nextOffer?.key, skipped]).toEqual([`personal:${five}`, []]);
    expect(leftOut.map(({ id, reason }) => [id, reason])).toEqual([
      [one, `The entry waits: \`${unit}\` is an open design unit.`],
      [two, "The entry needs a decision, because its kind is Decide."],
      [three, "Whether the entry's wait is over is not known: \"the vendor's reply\" has nothing in backticks to check."],
      [four, "Whether the entry's wait is over is not known: `a reply` is not a date, an entry's ID or a name, so it cannot be checked."],
    ]);
    for (const { id, remedy } of leftOut) expect(remedy.text).toContain(`\`arc errand open <slug> --from-inbox personal:${id}\``);
  });

  it("is offered once what it waits for is over", async () => {
    const h = createInboxHarness(), unit = await h.workUnit();
    await h.inbox("personal", waiting(one, `\`${nameOf(unit)}\``));
    await seedQueue(h.context, personal(one));
    expect(await offerOf(h.context)).toMatchObject({ nextOffer: null, leftOut: [{ id: one }] });
    await end(h, unit);
    expect(await offerOf(h.context)).toEqual({ nextOffer: { kind: "errand", key: `personal:${one}`, version: expect.stringMatching(/^v1:[0-9a-f]{16}$/u), parentCheckoutPath: null }, leftOut: [], skipped: [] });
  });

  it("is passed over while its wait line is empty, until an edit clears or corrects the line", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [waiting(one, "\n- _Waits on:_ `2026-01-01`"), waiting(two, ""), entry(three, "Three")].join("\n\n"));
    await seedQueue(h.context, personal(one, two, three));
    const reason = "Whether the entry's wait is over is not known: the `Waits on` line is empty.";
    expect(await offerOf(h.context)).toMatchObject({ nextOffer: { key: `personal:${three}` }, leftOut: [{ id: one, reason }, { id: two, reason }] });
    await editListed(h.context, "personal", two, { clear: ["Waits on"] });
    expect(await offerOf(h.context)).toMatchObject({ nextOffer: { key: `personal:${two}` }, leftOut: [{ id: one }] });
    await editListed(h.context, "personal", one, { waitsOn: "`2026-01-02`" });
    expect(await offerOf(h.context)).toMatchObject({ nextOffer: { key: `personal:${one}` } });
  });

  it("is passed over while a partial Errand in this clone works on it", async () => {
    const h = createInboxHarness(), root = await makeTempRoot("arc-offer-");
    onTestFinished(() => rm(root, { recursive: true, force: true }));
    await mkdir(join(root, ".git"));
    await writeWorktreeMarker(root, partialErrandMarker("fix-one", { originEntry: `personal:${one}`, originEntryVersion: ENTRY_VERSION }));
    await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
    await seedQueue(h.context, personal(one, two));
    const checkout = { root, exec: async () => { throw new Error("fatal: not a git repository"); } };
    expect(await offerOf({ ...h.context, checkout })).toMatchObject({ nextOffer: { key: `personal:${two}` }, leftOut: [{ id: one, reason: expect.stringContaining("partial Errand fix-one is open on it"), remedy: { text: expect.stringContaining("Leave it to fix-one") } }] });
  });
});

describe("while open work cannot be read", () => {
  it("passes over a member that waits on a name it cannot find, and says so, and offers one that does not depend on it", async () => {
    const h = createInboxHarness(), cohort = await seed(h.fixture, h.fixture.reference("cohort/document")), unit = nameOf(await h.workUnit());
    await h.inbox("personal", [waiting(one, "`gone-unit`"), waiting(two, `\`${unit}\``), entry(three, "Three")].join("\n\n"));
    await seedQueue(h.context, personal(one, two, three));
    await h.fixture.plant(cohort.reference, "family-unreadable");
    expect(await offerOf(h.context)).toMatchObject({ nextOffer: { key: `personal:${three}` }, leftOut: [
      { id: one, reason: expect.stringMatching(/`gone-unit` matches nothing open that could be read.*The metadata of .* cannot be read/u) },
      { id: two, reason: `The entry waits: \`${unit}\` is an open design unit.` }] });
  });

  it("passes over a member that has moved to a place it cannot find, whether it came back or is gone", async () => {
    const h = createInboxHarness(), saved = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}\n\n${entry(three, "Three")}`), unit = nameOf(await h.workUnit());
    for (const id of [one, two]) expect(await routeEntry(await moveRequest(h.context, "personal", id, unit), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, saved, content => content.replace("**One**", "**One, edited**"));
    await seedQueue(h.context, personal(one, two, three));
    const { store } = watchOpenWork(h.context.store, async () => ({ status: "refused", refusal: { code: "unsupported", class: "terminal", case: "open-work", condition: "Not here.", remedy: { text: "Look elsewhere." } } }));
    const report = { reason: "Whether this entry has moved to other open work could not be read. Not here.", remedy: { text: "Look elsewhere." } };
    expect(await offerOf({ ...h.context, store })).toMatchObject({ nextOffer: { key: `personal:${three}` }, leftOut: [{ id: one, ...report }, { id: two, ...report }] });
  });
});

describe("what an offer reads", () => {
  it("stops at the first ready member, and reads no open work for one that has no wait", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", entry(one, "One")); await h.inbox("project", waiting(two, "`gone-unit`"));
    await seedQueue(h.context, [...personal(one), { inbox: "project", id: two }]);
    const { context, asked, openWorkReads } = counted(h);
    expect(await offerOf(context)).toMatchObject({ nextOffer: { key: `personal:${one}` } });
    expect(asked()).not.toContain("list project-inbox/inbox");
    expect(openWorkReads()).toBe(0);
  });

  it("is each inbox, the receipts and open work once for all its members, and no finished work", async () => {
    const h = createInboxHarness(), [finished, open] = [await h.errand("finished"), await h.errand("open")];
    const saved = await h.inbox("personal", [entry(one, "One"), entry(two, "Two"), entry(three, "Three"), waiting(four, "`gone-unit`, `deadbeef`, `then this`"), waiting(five, "`gone-unit`")].join("\n\n"));
    for (const id of [one, two]) await start(h, finished, `personal:${id}`);
    await start(h, open, `personal:${three}`);
    await end(h, finished);
    // an edit from another clone brings back one entry that went to each Errand
    await saveLateEdit(h.context.store, saved, content => content.replace("**One**", "**One, edited**").replace("**Three**", "**Three, edited**"));
    await seedQueue(h.context, personal(two, three, four, five));
    const { context, asked, openWorkReads } = counted(h);
    expect(await offerOf(context)).toMatchObject({ nextOffer: { key: `personal:${five}` }, leftOut: [{ id: two, reason: expect.stringContaining("gone from its inbox") },
      { id: three, reason: expect.stringContaining(`Open Errand ${nameOf(open)} holds this entry`) }, { id: four }] });
    expect(openWorkReads()).toBe(1);
    const reads = asked();
    for (const single of ["read personal/inbox", "list project-inbox/inbox", "list personal/routing-receipt"]) expect(reads.filter(read => read === single), single).toHaveLength(1);
    // the one work item read is the open Errand that holds an entry
    expect(reads.filter(read => /work-item|cohort|lookup/u.test(read))).toEqual(["read work-item/record", "read work-item/description"]);
    await seedQueue(h.context, personal(one));
    const later = counted(h);
    expect(await offerOf(later.context), "it came back from an Errand that has ended").toMatchObject({ nextOffer: { key: `personal:${one}` }, leftOut: [] });
    expect(later.asked().filter(read => /work-item|cohort|lookup/u.test(read))).toEqual([]);
  });
});
