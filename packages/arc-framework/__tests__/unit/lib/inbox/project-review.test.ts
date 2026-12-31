/** the one read that a review of the project inbox asks from: which entries it returns, in which order, what it reports, and what it costs */
import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { resolveWorktreeMarkerPath } from "../../../../src/lib/git/worktree-marker.js";
import { resolveQueueExecutionOffer } from "../../../../src/lib/inbox/offer.js";
import { ProjectReviewResultSchema, readProjectReview } from "../../../../src/lib/inbox/project-review.js";
import { readProjectInbox } from "../../../../src/lib/inbox/project-inbox.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../../src/lib/store/limits.js";
import { removeListed } from "../../../helpers/entry-removal.js";
import { createInboxHarness } from "../../../helpers/inbox-harness.js";
import { personal, seedQueue } from "../../../helpers/inbox-queue.js";
import { listedEntry, moveRequest, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";
import { countReads, inPrimaryCheckout, setStoreClock } from "../../../helpers/inbox-triage.js";
import { partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";

type Harness = ReturnType<typeof createInboxHarness>;
const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd", E = "eeeeeeee", F = "ffffffff";
const project = (...ids: string[]) => ids.map(id => ({ inbox: "project" as const, id }));

/** an entry captured this many days before the harness's clock, or on no recorded day, with these fields beside its ID */
function aged(id: string, days: number | null, fields: Record<string, string> = {}, prose = "Prose"): string {
  const created = days === null ? {} : { Created: new Date(Date.UTC(2026, 1, 1 - days)).toISOString().slice(0, 10) };
  const lines = Object.entries({ ...created, ...fields }).map(([name, value]) => `- _${name}:_ ${name === "Waits on" ? value : `\`${value}\``}\n`).join("");
  return `### **Entry ${id}**\n${lines}- _Id:_ \`${id}\`\n\n${prose}`;
}
const by = (name: string) => ({ "Captured by": name });

/** the review read of a context with a period of 90 days, checked against its published schema */
async function review(context: InboxContext) {
  const result = assertSchemaAccepts(ProjectReviewResultSchema, JSON.parse(JSON.stringify(await readProjectReview({ reviewAfterDays: 90 }, context))));
  if (result.state !== "read") throw new Error(`${result.code}: ${result.reason}`);
  return result;
}
const idsIn = async (context: InboxContext): Promise<string[]> => (await review(context)).entries.map(({ id }) => id);

/** an open conflict about one entry, as two edits of one version leave it */
async function conflictOn(h: Harness, id: string): Promise<void> {
  const saved = success(await h.context.store.read({ reference: h.fixture.reference("project-inbox/inbox") }));
  for (const side of ["Local", "Incoming"]) await saveLateEdit(h.context.store, saved, content => content.replace(`Entry ${id}`, `${side} title`));
}

describe("a review returns", () => {
  it("every entry the view calls due, as the view judges it, and no other", async () => {
    const h = createInboxHarness(), unit = (await h.workUnit()).reference.owner.name;
    await h.inbox("project", [aged(A, 90, { Kind: "Decide" }), aged(B, 89), aged(C, 200, { Reviewed: "2026-01-31" }), aged(D, 95, { "Waits on": `\`${unit}\`` }), aged(E, null), aged(F, 91, { "Waits on": "a reply" })].join("\n\n"));
    const viewed = await readProjectInbox({ reviewAfterDays: 90 }, h.context), { entries } = await review(h.context);
    if (viewed.state !== "listed") throw new Error("Expected the view");
    const due = viewed.entries.filter(entry => entry.due);
    expect(due.map(({ id }) => id)).toEqual([A, D, E, F]);
    expect(entries).toEqual([E, D, F, A].map(id => ({ ...due.find(entry => entry.id === id), group: id === E ? "long-overdue" : "others", pastRemovals: [] })));
  });

  it("nothing while the inbox is empty, and says how full the list is", async () => {
    expect(await review(createInboxHarness().context)).toEqual({ schemaVersion: 1, mode: "inbox-review", state: "read", list: "project", entries: [],
      removalsSince: "2025-08-05T12:00:00.000Z", size: { bytes: 0, maxBytes: PROJECTED_RECORD_MAX_BYTES }, setApart: [],
      reports: { since: "2026-01-02T12:00:00.000Z", movement: { arrived: 0, left: 0, comparedWith: null }, declinedByOthers: [], waitingOnUnstarted: { count: 0, oldestDate: null, oldestAgeDays: null } } });
  });

  it("no entry the view sets apart, which it lists with why: in flight, in conflict, or edited after it moved", async () => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    // the review lists one set apart whether it is due or not
    const saved = await h.inbox("project", [aged(A, 1), aged(B, 100), aged(C, 100), aged(D, 100)].join("\n\n"));
    const { version } = await listedEntry(h.context, "project", A);
    expect(await routeEntry(await moveRequest(h.context, "project", B, "personal", { section: "Errand" }), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, saved, content => content.replace(`Entry ${B}`, "Late edit"));
    await conflictOn(h, C);
    const context = await inPrimaryCheckout(h.context, partialErrandMarker("tidy", { originEntry: `project:${A}`, originEntryVersion: version }));
    const { entries, setApart } = await review(context), viewed = await readProjectInbox({ reviewAfterDays: 90 }, context);
    expect(entries.map(({ id }) => id)).toEqual([D]);
    expect(setApart.map(({ id, due, setApart: reasons }) => [id, due, reasons.map(({ kind }) => kind)]).sort()).toEqual([[A, false, ["in-flight"]], [B, true, ["survivor"]], [C, true, ["conflict"]]]);
    expect(viewed.state === "listed" ? viewed.entries.filter(entry => "setApart" in entry) : null).toEqual(setApart);
  });

  it("the entries it can read beside a malformed one, which it names", async () => {
    const h = createInboxHarness();
    await h.inbox("project", `${aged(A, 100)}\n\n${aged(B, null, { Created: "soon" })}`);
    expect(await review(h.context)).toMatchObject({ entries: [{ id: A }], malformed: [{ id: B, title: `Entry ${B}` }] });
  });
});

describe("the order", () => {
  it("puts those more than 30 days overdue first, then the reader's own, then the rest, each oldest first", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [aged(A, 95, by("alice")), aged(B, 92, by("test-user")), aged(C, 121, by("alice")), aged(D, 120, by("test-user")), aged(E, 130, by("test-user")), aged(F, 110),
      aged("11111111", 119, by("alice"))].join("\n\n"));
    expect((await review(h.context)).entries.map(({ id, group }) => [id, group])).toEqual([[E, "long-overdue"], [C, "long-overdue"], [D, "own"], [B, "own"],
      ["11111111", "others"], [F, "others"], [A, "others"]]);
  });

  it("goes by the last answer, not by capture", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [aged(A, 95), aged(B, 400, { Reviewed: "2025-11-02" }), aged(C, 93)].join("\n\n"));
    expect((await review(h.context)).entries.map(({ id, group }) => [id, group])).toEqual([[A, "others"], [C, "others"], [B, "others"]]);
  });

  it("puts an entry that nothing dates before all others, and keeps the list's order between equals", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [aged(A, 500, by("test-user")), aged(B, 500), aged(C, null, by("alice")), aged(D, null, { Created: "last spring" })].join("\n\n"));
    const { entries, malformed } = await review(h.context);
    expect(entries.map(({ id, group }) => [id, group])).toEqual([[C, "long-overdue"], [A, "long-overdue"], [B, "long-overdue"]]);
    expect(malformed).toMatchObject([{ id: D }]);
  });
});

describe("an entry in the reader's queue", () => {
  it("is left out when an offer would not pass over it, wherever it stands, and returned when it would", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [aged(A, 100), aged(B, 100, { Kind: "Decide" }), aged(C, 100, { "Waits on": "`2026-03-01`" }), aged(D, 100, { "Waits on": "a reply" }), aged(E, 100, { "Waits on": "`2026-01-01`" }), aged(F, 100)].join("\n\n"));
    await h.inbox("personal", aged("11111111", 1));
    await seedQueue(h.context, [...personal("11111111"), ...project(B, C, D, A, E)]);
    expect(await idsIn(h.context)).toEqual([B, C, D, F]);
    // the member the offer stops at is the only one it takes, and the review judges those behind it alike
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ result: { nextOffer: { key: "personal:11111111" } } });
  });

  it("is returned when only the personal inbox's entry of its ID is queued, or another person queued it", async () => {
    const h = createInboxHarness(); await h.inbox("project", `${aged(A, 100)}\n\n${aged(B, 100)}`); await h.inbox("personal", aged(A, 1));
    await seedQueue(h.context, personal(A));
    await seedQueue({ ...h.context, identity: "alice" }, project(B));
    expect(await idsIn(h.context)).toEqual([A, B]);
  });

  it("is returned while its place in the queue is in conflict", async () => {
    const h = createInboxHarness(); await h.inbox("project", `${aged(A, 100)}\n\n${aged(B, 100)}`);
    const saved = await seedQueue(h.context, project(A, B));
    for (const side of ["Local", "Incoming"]) await saveLateEdit(h.context.store, saved, content => content.replace(`${A}**`, `${side}**`));
    expect(success(await h.context.store.read({ reference: saved.reference })).conflicts).toHaveLength(1);
    expect(await idsIn(h.context)).toEqual([A]);
  });

  it("is returned with a warning while the queue is damaged", async () => {
    const h = createInboxHarness(); await h.inbox("project", aged(A, 100));
    const saved = await seedQueue(h.context, project(A));
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, content: saved.content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"), provenance: testProvenance }));
    expect(await review(h.context)).toMatchObject({ entries: [{ id: A }], warnings: [{ code: "queue-unread", reason: expect.stringMatching(/may be one you have queued.*Malformed or duplicate queue reference/u) }] });
  });
});

it("shows why an entry that came back was removed before, over two review periods", async () => {
  const h = createInboxHarness(), reference = h.fixture.reference("project-inbox/inbox");
  await h.inbox("project", [A, B, C].map(id => aged(id, 300)).join("\n\n")); await h.inbox("personal", aged(A, 1));
  for (const [list, id, day] of [["project", B, "2025-08-04"], ["project", A, "2025-08-06"], ["personal", A, "2026-01-31"]] as const) {
    setStoreClock(h.context.store, new Date(`${day}T12:00:00Z`));
    await removeListed(h.context, list, id, { reason: `Too small on ${day}` });
  }
  await saveList(h.context.store, reference, content => `${content}\n${aged(A, 300)}\n\n${aged(B, 300)}\n`);
  const { entries, removalsSince } = await review(h.context);
  expect(removalsSince).toBe("2025-08-05T12:00:00.000Z");
  expect(entries.map(({ id, pastRemovals }) => [id, pastRemovals.map(({ from, kind, reason }) => [from.list, kind, reason])])).toEqual([[C, []],
    [A, [["personal", "declined", "Too small on 2026-01-31"], ["project", "declined", "Too small on 2025-08-06"]]], [B, []]]);
});

describe("the reports", () => {
  it("say how the list moved, what others declined, and what waits on units that nobody has started", async () => {
    const h = createInboxHarness(), unit = await h.workUnit("open", "alice", "active", aged(D, 5, by("test-user")));
    await h.workUnit("planned", "test-user", "backlog", `${aged(E, 12)}\n\n${aged(F, 3)}`, "Planning"); await h.workUnit("building", "test-user", "active", aged(E, 40));
    const at = (day: string): void => { setStoreClock(h.context.store, new Date(`${day}T12:00:00Z`)); }, alice = { ...h.context, identity: "alice" };
    at("2026-01-01"); await h.inbox("project", [aged(A, 100, by("test-user")), aged(B, 100, by("test-user")), aged(C, 10)].join("\n\n"));
    at("2026-01-10"); await removeListed(alice, "project", A, { reason: "Too small" });
    at("2026-01-11"); await removeListed(alice, unit.reference.owner.name, D, { reason: "Out of scope" });
    at("2026-01-12"); await removeListed(h.context, "project", B);
    at("2026-01-13"); await saveList(h.context.store, h.fixture.reference("project-inbox/inbox"), content => `${content}\n${aged(F, 1)}\n`);
    const { reports, warnings } = await review(h.context);
    expect(reports).toMatchObject({ since: "2026-01-02T12:00:00.000Z", movement: { arrived: 1, left: 2, comparedWith: { version: "period-start", savedAt: "2026-01-01T12:00:00.000Z" } },
      declinedByOthers: [{ id: D, reason: "Out of scope" }, { id: A, reason: "Too small" }], waitingOnUnstarted: { count: 2, oldestAgeDays: 12 } });
    expect(warnings).toBeUndefined();
  });

  it("stop no review when one cannot be made, which a warning names", async () => {
    const h = createInboxHarness(); await h.inbox("project", aged(A, 100));
    h.context.store.pastVersion = async () => ({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "memory", condition: "The history is damaged.", remedy: { text: "Restore it." } } });
    expect(await review(h.context)).toMatchObject({ entries: [{ id: A }], reports: { movement: null, declinedByOthers: [] }, warnings: [{ code: "report-unread", reason: expect.stringContaining("The history is damaged.") }] });
  });

  it("count an entry that the list's grammar refuses among those that arrived", async () => {
    const h = createInboxHarness();
    setStoreClock(h.context.store, new Date("2026-01-01T12:00:00Z")); await h.inbox("project", aged(A, 100));
    setStoreClock(h.context.store, new Date("2026-01-20T12:00:00Z")); await saveList(h.context.store, h.fixture.reference("project-inbox/inbox"), content => `${content}\n${aged(B, null, { Created: "soon" })}\n`);
    expect((await review(h.context)).reports.movement).toMatchObject({ arrived: 1, left: 0 });
  });
});

describe("past half of what the list can hold", () => {
  /** save a list of these entries, filled up to exactly this many stored bytes by a character of more than one */
  async function filled(h: Harness, bytes: number, entries: readonly string[]): Promise<void> {
    const text = `## Inbox\n\n${entries.join("\n\n")}\n\n${aged(F, 0, {}, "@")}\n`, room = bytes - Buffer.byteLength(text) + 1;
    await saveList(h.context.store, h.fixture.reference("project-inbox/inbox"), () => text.replace("@", `${"é".repeat(Math.floor(room / 2))}${"x".repeat(room % 2)}`));
  }
  const half = PROJECTED_RECORD_MAX_BYTES / 2, entries = [aged(A, 10), aged(B, 100), aged(C, 80), aged(D, 89, { Kind: "Decide" }), aged(E, 300, { Reviewed: "2026-01-02" })];

  it.each([{ bytes: half, ids: [B] }, { bytes: half + 1, ids: [B, D, C, E, A, F] }])("a list of $bytes bytes gives $ids, those not yet due after the due ones and closest to their date first", async ({ bytes, ids }) => {
    const h = createInboxHarness(); await filled(h, bytes, entries);
    const read = await review(h.context);
    expect(read.size).toEqual({ bytes, maxBytes: PROJECTED_RECORD_MAX_BYTES });
    expect(read.entries.map(({ id, due, group }) => [id, due, group])).toEqual(ids.map(id => id === B ? [B, true, "others"] : [id, false, "not-due"]));
  });

  it("leaves out an entry not yet due that is set apart or that the reader has queued", async () => {
    const h = createInboxHarness(); await filled(h, half + 100, entries);
    await conflictOn(h, C); await seedQueue(h.context, project(A, D));
    expect(await idsIn(h.context)).toEqual([B, D, E, F]);
  });
});

describe("what it reads", () => {
  it("is each record once, for any number of queued, waiting and conflicted entries and for the reports, and nothing finished", async () => {
    const h = createInboxHarness(), unit = (await h.workUnit()).reference.owner.name; await h.workUnit("done", "test-user", "completed");
    const planned = (await h.workUnit("planned", "test-user", "backlog", aged("11111111", 20), "Planning")).reference.owner.name;
    const saved = await h.inbox("project", [aged(A, 100), aged(B, 100, { "Waits on": `\`${unit}\`` }), aged(C, 100, { "Waits on": `\`${unit}\`, \`99999999\` and \`22222222\`` }), aged(D, 100), aged(E, 100), aged(F, 100), aged("22222222", 100)].join("\n\n"));
    expect(await routeEntry(await moveRequest(h.context, "project", D, unit), h.context)).toMatchObject({ state: "routed" });
    expect(await routeEntry(await moveRequest(h.context, "project", "22222222", planned), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, saved, content => content.replace(`Entry ${D}`, "Late edit"));
    await conflictOn(h, E);
    await seedQueue(h.context, project(A, B, C, D, E, F));
    const { store, reads } = countReads(h.context.store);
    expect(await idsIn({ ...h.context, store })).toEqual([B, C]);
    const conflicts = reads.filter(read => read.includes("conflict-record"));
    expect(conflicts).toHaveLength(1);
    expect(reads.filter(read => !conflicts.includes(read)).sort()).toEqual(["list personal/routing-receipt", "list project-inbox/inbox", "list project-inbox/routing-receipt", "openWork ",
      // the entries' own removals and the declines are searches of different lists and periods
      "pastRemovals ", "pastRemovals ", `pastVersion project-inbox/inbox of ${saved.reference.owner.name}`, `read work-item/inbound of ${planned}`, `read work-item/meta of ${planned}`,
      "read personal/errand-queue of test-user", "read personal/inbox of test-user", `read work-item/meta of ${unit}`].sort());
  });

  it("asks nothing of a queued entry that is not in the review", async () => {
    const h = createInboxHarness(), { reads, store } = countReads(h.context.store);
    await h.inbox("project", aged(A, 1)); const saved = await seedQueue(h.context, project(A));
    for (const side of ["One", "Two"]) await saveLateEdit(h.context.store, saved, content => content.replace(`${A}**`, `${side}**`));
    expect(await idsIn({ ...h.context, store })).toEqual([]);
    expect(reads.filter(read => read.includes("conflict-record"))).toEqual([]);
  });
});

it("warns that an entry may be in flight when the marker cannot be read", async () => {
  const h = createInboxHarness(); await h.inbox("project", aged(A, 100));
  const context = await inPrimaryCheckout(h.context, partialErrandMarker("tidy"));
  await writeFile(resolveWorktreeMarkerPath(context.checkout?.root ?? ""), "{ damaged");
  expect(await review(context)).toMatchObject({ entries: [{ id: A }], warnings: [{ code: "partial-errand-unread" }] });
});

it("refuses without an identity, and where its records or the history of removals cannot be read", async () => {
  const h = createInboxHarness(); await h.inbox("project", aged(A, 100));
  const refusal = { code: "refused", class: "terminal", message: "Down", condition: "The store is down.", remedy: { text: "Restore it." } } as const;
  expect(await readProjectReview({ reviewAfterDays: 90 }, { ...h.context, identity: "" })).toMatchObject({ mode: "inbox-review", state: "refused", code: "identity-missing" });
  for (const operation of ["pastRemovals", "list"] as const) {
    const store: typeof h.context.store = Object.create(h.context.store);
    store[operation] = async () => ({ status: "refused", refusal });
    expect(await readProjectReview({ reviewAfterDays: 90 }, { ...h.context, store })).toEqual({ schemaVersion: 1, mode: "inbox-review", state: "refused",
      code: "refused", reason: "The store is down.", remedy: { text: "Restore it." }, provenance: refusal });
  }
});
