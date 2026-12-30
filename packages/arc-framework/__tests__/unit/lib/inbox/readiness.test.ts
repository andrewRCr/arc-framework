/** an entry's one status: each kind and wait, what each value of a wait names, and what the readings cost */
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import type { GitExec } from "../../../../src/lib/git/exec.js";
import { writeWorktreeMarker, type WorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { shareEntryReadings, type EndedErrand } from "../../../../src/lib/inbox/entry-readings.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { describeWaitValues, readReadiness, readWait, type EntryReadiness, type WaitValue } from "../../../../src/lib/inbox/readiness.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { recordReferences, RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { removeListed } from "../../../helpers/entry-removal.js";
import { listedEntry, moveRequest, saveList } from "../../../helpers/inbox-route.js";
import { countReads } from "../../../helpers/inbox-triage.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { partialErrandMarker, ENTRY_VERSION } from "../../../helpers/primary-checkout-markers.js";
import { watchOpenWork } from "../../../helpers/store/open-work-watch.js";
import { fixtureRenameProvenance, seed, success, testProvenance } from "../../../helpers/store/suite-tools.js";
import { makeTempRoot } from "../../../helpers/temp-repo.js";

type Harness = ReturnType<typeof createInboxHarness>;
const one = "11111111", two = "22222222", three = "33333333";
const nameOf = ({ reference }: StoreRecord): string => reference.owner.name;
const noGit: GitExec = async () => { throw new Error("fatal: not a git repository"); };

function uidOf({ reference: { owner } }: StoreRecord): string {
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored item's UID");
  return owner.uid;
}

/** what the one value on a wait was found to be */
async function check(context: InboxContext, value: string, ended?: EndedErrand): Promise<WaitValue> {
  const { values: [found, ...rest] } = await readWait(`\`${value}\``, shareEntryReadings(context, ended));
  if (found === undefined || rest.length > 0) throw new Error(`Expected one value in ${value}`);
  return found;
}

const status = async (context: InboxContext, fields: Record<string, string>): Promise<EntryReadiness["status"]> =>
  (await readReadiness({ fields, raw: "" }, shareEntryReadings(context))).status;

async function end({ context }: Harness, { reference }: StoreRecord): Promise<void> {
  const record = success(await context.store.read({ reference }));
  success(await context.store.write({ ...recordPut(record, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } }), provenance: testProvenance }));
}

async function rename({ context }: Harness, record: StoreRecord, name: string): Promise<void> {
  success(await context.store.write({ ...recordPut(record), action: "put", provenance: fixtureRenameProvenance, content: record.content.replaceAll(nameOf(record), name),
    reference: RecordReferenceSchema.parse({ ...record.reference, owner: { ...record.reference.owner, name } }) }));
}

/** start the entry in an open Errand, as a full start does */
async function start({ context }: Harness, errand: StoreRecord, from: string): Promise<void> {
  const plan = await prepareErrandAdoption({ slug: nameOf(errand), from }, context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
}

/** the harness's context in a primary checkout that has this marker */
async function inClone({ context }: Harness, marker: WorktreeMarker): Promise<InboxContext> {
  const root = await makeTempRoot("arc-readiness-");
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".git"));
  await writeWorktreeMarker(root, marker);
  return { ...context, checkout: { root, exec: noGit } };
}

describe("an entry's status", () => {
  it.each([
    ["Decide", undefined, "needs-decision"], ["Decide", "`2026-03-01`", "needs-decision"], ["Decide", "`2026-01-01`", "needs-decision"], ["Decide", "a reply", "needs-decision"],
    [undefined, undefined, "ready"], ["Fix", undefined, "ready"], ["Find out", undefined, "ready"], ["Something newer", undefined, "ready"],
    ["Fix", "`2026-01-01`", "ready"], ["Fix", "`2026-01-01`, then `gone-unit`", "ready"],
    ["Fix", "`2026-03-01`", "waiting"], ["Fix", "`2026-01-01` and `2026-03-01`", "waiting"], ["Fix", "`a reply` and `2026-03-01`", "waiting"], [undefined, "`2026-03-01`", "waiting"],
    ["Fix", "`a reply`", "needs-look"], ["Fix", "`2026-01-01` and `a reply`", "needs-look"], ["Fix", "the vendor's next release", "needs-look"], ["Fix", "an open ` tick", "needs-look"],
  ] as const)("for kind %s and wait %s is %s", async (kind, wait, expected) => {
    const { context } = createInboxHarness();
    expect(await status(context, { ...(kind === undefined ? {} : { Kind: kind }), ...(wait === undefined ? {} : { "Waits on": wait }) })).toBe(expected);
  });

  it("comes with the whole line and each value on it, for a decision and for a wait that looks over too", async () => {
    const { context } = createInboxHarness(), line = "the note in ``a `b` c``, `2026-01-01`, and a call";
    const wait = { line, values: [expect.objectContaining({ value: "a `b` c", kind: "unchecked", state: "unknown" }), expect.objectContaining({ value: "2026-01-01", state: "over" })] };
    expect(await readReadiness({ fields: { Kind: "Decide", "Waits on": line }, raw: "" }, shareEntryReadings(context))).toEqual({ status: "needs-decision", wait });
    expect(await readReadiness({ fields: { "Waits on": "`2026-01-01` or so" }, raw: "" }, shareEntryReadings(context))).toMatchObject({ status: "ready", wait: { line: "`2026-01-01` or so" } });
    expect(await readReadiness({ fields: {}, raw: "" }, shareEntryReadings(context))).toEqual({ status: "ready", wait: null });
  });
});

it("waits for what every wait line of an entry names", async () => {
  const h = createInboxHarness();
  await h.inbox("project", entry(one).replace("- _Id:_", "- _Waits on:_ `2026-01-01`\n- _Waits on:_ `2026-03-01`, when the\n  release is out\n- _Id:_"));
  expect(await readReadiness(await listedEntry(h.context, "project", one), shareEntryReadings(h.context))).toMatchObject({ status: "waiting",
    wait: { line: "`2026-01-01`; `2026-03-01`, when the release is out", values: [{ state: "over" }, { state: "open" }] } });
});

describe("a wait line with nothing on it", () => {
  const blank = "- _Waits on:_", empty = "the `Waits on` line is empty";
  it.each([
    { where: "alone", lines: [blank], says: empty },
    { where: "with only a comment", lines: [`${blank} <!-- which release? -->`], says: empty },
    { where: "above a wait that is open", lines: [`${blank}  `, `${blank} \`2026-03-01\``], says: `\`2026-03-01\` is not over yet; ${empty}` },
    { where: "below a wait that is over", lines: [`${blank} \`2026-01-01\``, blank], says: `\`2026-01-01\` is past; ${empty}` },
  ])("needs a look $where, and says that it is empty", async ({ lines, says }) => {
    const h = createInboxHarness();
    await h.inbox("project", entry(one).replace("- _Id:_", `${lines.join("\n")}\n- _Id:_`));
    const { status, wait } = await readReadiness(await listedEntry(h.context, "project", one), shareEntryReadings(h.context));
    expect([status, describeWaitValues(wait?.values ?? [])]).toEqual(["needs-look", says]);
  });

  it("still needs a decision when its kind is Decide", async () => {
    const { context } = createInboxHarness();
    expect(await readReadiness({ fields: { Kind: "Decide" }, raw: blank }, shareEntryReadings(context))).toMatchObject({ status: "needs-decision", wait: { line: "", values: [{ value: "", reason: empty }] } });
  });
});

describe("a date", () => {
  const previousTimeZone = process.env.TZ;
  beforeAll(() => { process.env.TZ = "America/Chicago"; });
  afterAll(() => { if (previousTimeZone === undefined) delete process.env.TZ; else process.env.TZ = previousTimeZone; });

  it("is open to the end of its own day on the local calendar, and over the day after", async () => {
    const { context } = createInboxHarness();
    // 11:59 pm on 2026-12-03 in US Central, already 2026-12-04 in UTC, and then midnight
    expect(await check({ ...context, now: () => new Date("2026-12-04T05:59:00Z") }, "2026-12-03")).toMatchObject({ kind: "date", state: "open" });
    expect(await check({ ...context, now: () => new Date("2026-12-04T06:00:00Z") }, "2026-12-03")).toMatchObject({ kind: "date", state: "over" });
  });

  it("that no calendar has cannot be checked", async () => {
    const { context } = createInboxHarness();
    for (const value of ["2026-02-30", "2026-13-01"]) expect(await check(context, value)).toMatchObject({ kind: "unchecked", state: "unknown", reason: expect.stringContaining("calendar") });
  });
});

describe("a name", () => {
  it.each(["work-unit", "cohort", "errand"] as const)("is open while its %s is, and over once that has ended", async type => {
    const h = createInboxHarness();
    const item = type === "work-unit" ? await h.workUnit() : type === "errand" ? await h.errand() : await seed(h.fixture, h.fixture.reference("cohort/document"));
    expect(await check(h.context, nameOf(item))).toMatchObject({ kind: "name", state: "open", found: [{ type, name: nameOf(item) }] });
    await end(h, item);
    expect(await check(h.context, nameOf(item))).toEqual({ value: nameOf(item), kind: "name", state: "over", found: [], reason: "matches nothing open" });
  });

  it("finds a renamed design unit by its former name, and gives its present one", async () => {
    const h = createInboxHarness(), unit = await h.workUnit();
    await rename(h, unit, "present-name");
    for (const value of [nameOf(unit), "present-name"]) expect(await check(h.context, value)).toMatchObject({ state: "open", found: [{ type: "work-unit", name: "present-name" }] });
  });

  it("that fits two open items is unknown, and names both", async () => {
    const h = createInboxHarness(), unit = await h.workUnit("first"), errand = await h.errand("second");
    await rename(h, unit, "present-name");
    await rename(h, errand, nameOf(unit));
    expect(await check(h.context, nameOf(unit))).toMatchObject({ state: "unknown", found: expect.arrayContaining([{ type: "work-unit", name: "present-name" }, { type: "errand", name: nameOf(unit) }]),
      reason: expect.stringContaining("design unit present-name") });
  });

  it("finds the partial Errand open in this clone", async () => {
    const h = createInboxHarness();
    expect(await check(await inClone(h, partialErrandMarker("refresh-fixtures")), "refresh-fixtures")).toMatchObject({ state: "open", found: [{ type: "partial-errand", name: "refresh-fixtures" }] });
    expect(await check(h.context, "refresh-fixtures"), "a command that names no worktree sees none").toMatchObject({ state: "over" });
  });

  it("is never over while some open work cannot be read, and is still open when it is found", async () => {
    const h = createInboxHarness(), unit = await h.workUnit(), cohort = await seed(h.fixture, h.fixture.reference("cohort/document"));
    await h.fixture.plant(cohort.reference, "family-unreadable");
    expect(await check(h.context, "gone-unit")).toMatchObject({ state: "unknown", found: [], reason: expect.stringMatching(new RegExp(`The metadata of ${uidOf(cohort)} cannot be read\\. Restore the family from a saved state$`, "u")) });
    expect(await check(h.context, nameOf(unit))).toMatchObject({ state: "open" });
    expect(await status(h.context, { "Waits on": "`gone-unit`" })).toBe("needs-look");
  });

  it("is unknown when the store refuses to list open work", async () => {
    const h = createInboxHarness(), { store } = watchOpenWork(h.context.store, async () => ({ status: "refused",
      refusal: { code: "unsupported", class: "terminal", case: "open-work", condition: "Not here.", remedy: { text: "Elsewhere." } } }));
    expect(await check({ ...h.context, store }, "gone-unit")).toMatchObject({ state: "unknown", reason: expect.stringContaining("Not here.") });
  });
});

describe("eight hex digits", () => {
  it("name an entry that is in the project inbox or the reader's own", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", entry(one, "One")); await h.inbox("project", entry(two, "Two"));
    expect(await check(h.context, one)).toMatchObject({ kind: "entry", state: "open", found: [{ type: "inbox", name: "personal" }] });
    expect(await check(h.context, two)).toMatchObject({ kind: "entry", state: "open", found: [{ type: "inbox", name: "project" }] });
  });

  it("name an entry that its inbox sets aside as malformed", async () => {
    const h = createInboxHarness(), saved = await h.inbox("personal", entry(one, "One"));
    await saveList(h.context.store, saved.reference, content => `${content}\n### **Broken**\n- _Hold:_ \`maybe\`\n- _Id:_ \`${two}\`\n\nProse\n`);
    expect(await check(h.context, two)).toMatchObject({ state: "open", found: [{ type: "inbox", name: "personal" }] });
  });

  it("name an entry in an open Errand, until the Errand ends", async () => {
    const h = createInboxHarness(), errand = await h.errand();
    await h.inbox("personal", entry(one, "One"));
    await start(h, errand, `personal:${one}`);
    expect(await check(h.context, one)).toMatchObject({ state: "open", found: [{ type: "errand", name: nameOf(errand) }] });
    await end(h, errand);
    expect(await check(h.context, one)).toEqual({ value: one, kind: "entry", state: "unknown", found: [], reason: "is not found in either inbox or an open Errand" });
  });

  it("name an entry in an open Errand beside a malformed one, and stay unknown when the malformed one may be it", async () => {
    const h = createInboxHarness(), errand = await h.errand();
    await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
    for (const id of [one, two]) await start(h, errand, `personal:${id}`);
    const { owner } = errand.reference;
    if (owner.type === "person") throw new Error("Expected a stored item");
    const malform = (from: string, to: string) => saveList(h.context.store, recordReferences["work-item/description"](owner), content => content.replace(from, to));
    await malform(`- _Id:_ \`${two}\``, `- _WU_Target:_ \`Not A Slug\`\n- _Id:_ \`${two}\``);
    for (const id of [one, two]) expect(await check(h.context, id), id).toMatchObject({ state: "open", found: [{ type: "errand", name: nameOf(errand) }] });
    await malform(`- _Id:_ \`${two}\``, "- _Id:_ `not an ID`");
    expect(await check(h.context, one)).toMatchObject({ state: "open" });
    expect(await check(h.context, two)).toMatchObject({ state: "unknown", found: [], reason: expect.stringMatching(/not all of them could be read: Entry "Two" \(Description\): Invalid/u) });
  });

  it("are unknown once the entry has been removed from the open Errand", async () => {
    const h = createInboxHarness(), errand = await h.errand();
    await h.inbox("personal", entry(one, "One"));
    await start(h, errand, `personal:${one}`);
    expect(await removeListed(h.context, nameOf(errand), one)).toMatchObject({ entries: [{ outcome: "removed" }] });
    expect(await check(h.context, one)).toMatchObject({ state: "unknown", found: [] });
  });

  it("are unknown for an entry on a design unit's list, in another person's inbox, or in an Errand started from text", async () => {
    const h = createInboxHarness(), unit = await h.workUnit();
    await h.inbox("project", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
    await h.errand("typed", entry(three, "Three"));
    expect(await routeEntry(await moveRequest(h.context, "project", one, nameOf(unit)), h.context)).toMatchObject({ state: "routed" });
    const jane: InboxContext = { ...h.context, identity: "jane" };
    h.fixture.identity("jane");
    expect(await routeEntry(await moveRequest(jane, "project", two, "personal", { section: "Errand" }), jane)).toMatchObject({ state: "routed" });
    h.fixture.identity("test-user");
    for (const id of [one, two, three]) expect(await check(h.context, id), id).toMatchObject({ kind: "entry", state: "unknown", found: [] });
    expect(await check(jane, two), "its own reader still finds it").toMatchObject({ state: "open" });
  });

  it("name an entry even when an open design unit has them as its name", async () => {
    const h = createInboxHarness(), reference = h.fixture.reference("work-item/meta");
    await seed(h.fixture, RecordReferenceSchema.parse({ ...reference, owner: { ...reference.owner, name: one } }), makeMetaFixture(one, { state: "Active", owner: "test-user" }), { kind: "active" });
    expect(await check(h.context, one)).toMatchObject({ kind: "entry", state: "unknown", found: [] });
  });
});

describe("where an entry went", () => {
  it("is looked at only when it is an open Errand, so no design unit is read", async () => {
    const h = createInboxHarness(), unit = await h.workUnit();
    await h.inbox("project", entry(one, "One"));
    expect(await routeEntry(await moveRequest(h.context, "project", one, nameOf(unit)), h.context)).toMatchObject({ state: "routed" });
    const { store, reads } = countReads(h.context.store);
    expect(await check({ ...h.context, store }, one)).toEqual({ value: one, kind: "entry", state: "unknown", found: [], reason: "is not found in either inbox or an open Errand" });
    expect(reads.filter(read => read.includes("work-item"))).toEqual([]);
  });
});

describe("an Errand that a caller treats as ended", () => {
  it("takes its name and its entry with it, and no other's", async () => {
    const h = createInboxHarness(), closing = await h.errand("closing"), other = await h.errand("other"), ended = { uid: uidOf(closing) };
    await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
    await start(h, closing, `personal:${one}`);
    await start(h, other, `personal:${two}`);
    expect([await check(h.context, nameOf(closing)), await check(h.context, one)]).toMatchObject([{ state: "open" }, { state: "open" }]);
    expect([await check(h.context, nameOf(closing), ended), await check(h.context, one, ended)]).toMatchObject([{ state: "over" }, { state: "unknown" }]);
    expect([await check(h.context, nameOf(other), ended), await check(h.context, two, ended)]).toMatchObject([{ state: "open" }, { state: "open" }]);
  });

  it("can be the partial one open in this clone, whose entry its close removes from the inbox", async () => {
    const h = createInboxHarness(), ended = { partial: "closing" };
    await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
    const context = await inClone(h, partialErrandMarker("closing", { originEntry: `personal:${one}`, originEntryVersion: ENTRY_VERSION }));
    expect([await check(context, "closing"), await check(context, one)]).toMatchObject([{ state: "open" }, { state: "open" }]);
    expect([await check(context, "closing", ended), await check(context, one, ended), await check(context, two, ended)]).toMatchObject([{ state: "over" }, { state: "unknown" }, { state: "open" }]);
    expect(await check(context, "closing", { partial: "another" })).toMatchObject({ state: "open" });
  });
});

describe("the read of open work", () => {
  it("happens once for everything asked with the same readings, and only for a name or an ID", async () => {
    const h = createInboxHarness(), errand = await h.errand(), unit = await h.workUnit();
    await h.inbox("personal", entry(one, "One"));
    await start(h, errand, `personal:${one}`);
    const { store, reads } = watchOpenWork(h.context.store), readings = shareEntryReadings({ ...h.context, store });
    const without: Record<string, string>[] = [{}, { Kind: "Decide" }, { "Waits on": "a reply" }, { "Waits on": "`2026-01-01`" }, { "Waits on": "`a reply`" }];
    for (const fields of without) await readReadiness({ fields, raw: "" }, readings);
    expect(reads()).toBe(0);
    await Promise.all([nameOf(unit), "gone-unit", one, nameOf(errand)].map(value => readReadiness({ fields: { "Waits on": `\`${value}\`` }, raw: "" }, readings)));
    expect(reads()).toBe(1);
  });
});
