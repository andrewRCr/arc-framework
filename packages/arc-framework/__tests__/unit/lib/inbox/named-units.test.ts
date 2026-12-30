/** what a triage says of the open work that entries name as their target */
import { expect, it } from "vitest";
import type { MetaRenderOverrides } from "../../../../src/lib/active/meta-reader.js";
import type { MetaPause } from "../../../../src/lib/active/meta-schema.js";
import { writeMetaPause } from "../../../../src/lib/store/kinds/meta/writers.js";
import type { WritePlacement } from "../../../../src/lib/store/placement.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../../src/lib/kernel/index.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { countReads, inPrimaryCheckout, triage } from "../../../helpers/inbox-triage.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { seed } from "../../../helpers/store/suite-tools.js";

type Harness = ReturnType<typeof createInboxHarness>;
const PAUSE: MetaPause = { pausedBy: SlugSchema.parse("test-user"), since: "2026-01-02T00:00:00Z", reason: "Later", waitsOn: null, resumeNotes: null, open: false };
const naming = (id: string, target: string): string => entry(id, `Concern ${id}`).replace("- _Id:_", `- _WU_Target:_ \`${target}\`\n- _Id:_`);
const uidOf = ({ owner }: { owner: { type: string; uid?: unknown } }): unknown => owner.uid;

/** seed entries that name these targets, one entry each */
async function capture(h: Harness, ...targets: string[]): Promise<void> {
  await h.inbox("personal", targets.map((target, index) => naming(String(index + 1).repeat(8), target)).join("\n\n"));
}

async function unit(h: Harness, suffix: string, meta: MetaRenderOverrides, placement: WritePlacement = { kind: "active" }, pause: MetaPause | null = null) {
  const reference = h.fixture.reference("work-item/meta", suffix);
  const content = makeMetaFixture(reference.owner.name, { owner: "alice", ...meta });
  return (await seed(h.fixture, reference, pause === null ? content : writeMetaPause(content, pause), placement)).reference;
}

it.each<{ now: string; why: string; meta: MetaRenderOverrides; placement?: WritePlacement; pause?: MetaPause; state: string; window: string | null; ask?: true }>([
  { now: "in the backlog", why: "in the backlog", meta: { state: "Planning" }, placement: { kind: "backlog", commitment: "planned" }, state: "planned", window: "open" },
  { now: "in planning", why: "planning", meta: { state: "Planning" }, state: "planning", window: "open" },
  { now: "paused", why: "paused", meta: { state: "Active" }, pause: PAUSE, state: "active", window: null },
  { now: "being built", why: "without its checkout", meta: { state: "Active" }, state: "active", window: null, ask: true },
  { now: "integrating", why: "integrating", meta: { state: "Integrating" }, state: "integrating", window: "closed" },
])("gives a design unit $now with its owner, state and window", async ({ why, meta, placement, pause, state, window, ask }) => {
  const h = createInboxHarness(), reference = await unit(h, "target", meta, placement, pause), { name } = reference.owner;
  await capture(h, name);
  expect((await triage(h.context)).units).toEqual([{ name, entries: ["11111111"], state: "open", items: [{ type: "work-unit", name, uid: uidOf(reference), owner: "alice",
    state, scopeWindow: { window, basis: "lifecycle", reason: expect.stringContaining(why) }, ...(ask ? { ask: `arc status ${name} --json` } : {}) }] }]);
});

it("finds a design unit by a former name, and under either mark, and gives its name now", async () => {
  const h = createInboxHarness(), reference = await unit(h, "target", { state: "Active" }), { name } = reference.owner;
  await capture(h, "old-name", `${name} (planned)`, `${name} (provisional)`, name);
  const store: typeof h.context.store = Object.create(h.context.store);
  store.openWork = async () => {
    const read = await h.context.store.openWork?.();
    if (read?.status !== "ok") throw new Error("Expected open work");
    return { ...read, result: { ...read.result, items: read.result.items.map(item => ({ ...item, formerNames: ["old-name" as typeof item.name] })) } };
  };
  expect((await triage({ ...h.context, store })).units).toMatchObject([{ name: "old-name", entries: ["11111111"], state: "open", items: [{ name }] },
    { name, entries: ["22222222", "33333333", "44444444"], state: "open", items: [{ name }] }]);
});

it("finds each name that a target field gives, on its own line or the next, with its bullet or without", async () => {
  const h = createInboxHarness(), { name } = (await unit(h, "target", { state: "Active" })).owner;
  const lines = [`- _WU_Target:_ \`${name}\``, `- _WU_Target:_\n  \`${name}\``, `_WU_Target:_ \`${name} (planned)\``, `- WU_Target: ${name}\n- WU_Target: never-was\n- _WU_Target:_\n  \`wrapped-too\``];
  await h.inbox("personal", lines.map((line, index) => entry(String(index + 1).repeat(8), `Concern ${index}`).replace("- _Id:_", `${line}\n- _Id:_`)).join("\n\n"));
  expect((await triage(h.context)).units).toMatchObject([{ name, entries: ["11111111", "22222222", "33333333", "44444444"], state: "open" }, { name: "never-was", entries: ["44444444"], state: "not-open" },
    { name: "wrapped-too", entries: ["44444444"], state: "not-open" }]);
});

it("reports an ended design unit and a name nothing has as not open", async () => {
  const h = createInboxHarness();
  const ended = await unit(h, "ended", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") });
  await capture(h, ended.owner.name, "never-was");
  expect((await triage(h.context)).units).toEqual([{ name: ended.owner.name, entries: ["11111111"], state: "not-open", items: [] },
    { name: "never-was", entries: ["22222222"], state: "not-open", items: [] }]);
});

it("calls no name over while some open work cannot be read", async () => {
  const h = createInboxHarness(), cohort = await seed(h.fixture, h.fixture.reference("cohort/document"));
  await h.fixture.plant(cohort.reference, "family-unreadable");
  await capture(h, "never-was");
  expect(await triage(h.context)).toMatchObject({ units: [{ name: "never-was", state: "unknown", items: [] }], warnings: [{ code: "open-work-unread", reason: expect.stringContaining("cannot be read") }] });
});

it("names a cohort, an Errand and the clone's partial Errand as what they are, with the owner where one is recorded", async () => {
  const h = createInboxHarness(), cohort = await seed(h.fixture, h.fixture.reference("cohort/document")), errand = await h.errand();
  await capture(h, cohort.reference.owner.name, errand.reference.owner.name, "tidy-notes");
  const { units } = await triage(await inPrimaryCheckout(h.context, partialErrandMarker("tidy-notes")));
  expect(units.map(({ items }) => items)).toEqual([[{ type: "cohort", name: cohort.reference.owner.name, uid: uidOf(cohort.reference), owner: null }],
    [{ type: "errand", name: errand.reference.owner.name, uid: uidOf(errand.reference), owner: "test-user" }], [{ type: "partial-errand", name: "tidy-notes", owner: null }]]);
});

it("says why a design unit's record could not be read, in place of its state", async () => {
  const h = createInboxHarness(), reference = await unit(h, "target", { state: "Active" });
  await capture(h, reference.owner.name);
  const store: typeof h.context.store = Object.create(h.context.store);
  store.read = async input => input.reference.kind !== "work-item/meta" ? h.context.store.read(input)
    : { status: "refused", refusal: { code: "refused", class: "terminal", message: "Damaged", condition: "It is damaged.", remedy: { text: "Repair it." } } };
  expect((await triage({ ...h.context, store })).units).toMatchObject([{ state: "open", items: [{ type: "work-unit", owner: null, unread: "It is damaged. Repair it." }] }]);
});

it("reads one record for each unit named, however many entries name it, and no open work for TBD", async () => {
  const h = createInboxHarness(), one = await unit(h, "one", { state: "Active" }), two = await unit(h, "two", { state: "Planning" });
  await unit(h, "unnamed", { state: "Active" });
  await capture(h, one.owner.name, `${one.owner.name} (planned)`, two.owner.name, "TBD");
  const { store, reads } = countReads(h.context.store);
  expect((await triage({ ...h.context, store })).units).toHaveLength(2);
  expect(reads.filter(call => /openWork|work-item/u.test(call)).sort()).toEqual(["openWork ", `read work-item/meta of ${one.owner.name}`, `read work-item/meta of ${two.owner.name}`]);
  const idle = createInboxHarness(), counted = countReads(idle.context.store); await capture(idle, "TBD");
  expect((await triage({ ...idle.context, store: counted.store })).units).toEqual([]);
  expect(counted.reads.filter(call => call.startsWith("openWork"))).toEqual([]);
});
