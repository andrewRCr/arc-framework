/** the one read that a triage of the personal inbox plans from: what it returns, and what it costs */
import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { resolveWorktreeMarkerPath } from "../../../../src/lib/git/worktree-marker.js";
import { writeMetaState } from "../../../../src/lib/store/kinds/meta/writers.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { listErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { readInboxTriage } from "../../../../src/lib/inbox/triage.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { personal, seedQueue } from "../../../helpers/inbox-queue.js";
import { listedEntry, moveRequest, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";
import { countReads, inPrimaryCheckout, setStoreClock, triage } from "../../../helpers/inbox-triage.js";
import { removeListed } from "../../../helpers/entry-removal.js";
import { ENTRY_VERSION, partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { success, testProvenance, update } from "../../../helpers/store/suite-tools.js";

const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd";
type Harness = ReturnType<typeof createInboxHarness>;
const uidOf = (record: { reference: { owner: { type: string; uid?: unknown } } }): unknown => record.reference.owner.uid;

/** move an entry, then bring back the source as an edit made from the older copy leaves it */
async function survive(h: Harness, to: string, id = A): Promise<void> {
  const saved = success(await h.context.store.read({ reference: h.fixture.reference("personal/inbox") }));
  expect(await routeEntry(await moveRequest(h.context, "personal", id, to), h.context)).toMatchObject({ state: "routed" });
  await saveLateEdit(h.context.store, saved, content => content.replace("Prose", "Late edit"));
}

describe("undecided entries", () => {
  it("come with their version, fields and hold, and with their past removals from both inboxes", async () => {
    const h = createInboxHarness();
    setStoreClock(h.context.store, new Date("2026-01-20T12:00:00Z"));
    await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other")}`);
    await h.inbox("project", `${entry(A)}\n\n${entry(C, "Third")}`);
    await removeListed(h.context, "personal", A, { reason: "Not now" });
    await removeListed(h.context, "project", A, { reason: "Too small" });
    await removeListed(h.context, "project", C);
    await saveList(h.context.store, h.fixture.reference("personal/inbox"),
      content => `${content}\n${entry(A).replace("- _Id:_", "- _Hold:_ `true`\n- _Id:_")}\n`);
    const row = await listedEntry(h.context, "personal", A), read = await triage(h.context);
    expect(row.held).toBe(true);
    expect(read.undecided).toEqual([
      { ...await listedEntry(h.context, "personal", B), pastRemovals: [] },
      { ...row, pastRemovals: expect.arrayContaining([
        expect.objectContaining({ from: { list: "project" }, reason: "Too small", kind: "declined", removedAt: "2026-01-20T12:00:00.000Z" }),
        expect.objectContaining({ from: { list: "personal", identity: "test-user" }, reason: "Not now" })]) }]);
    expect(read.undecided[1]?.pastRemovals).toHaveLength(2);
    expect(read.setApart).toEqual([]);
  });

  it.each([{ days: 10, found: 0 }, { days: 11, found: 1 }, { days: Number.MAX_SAFE_INTEGER, found: 1 }])("search two periods of $days days for removals", async ({ days, found }) => {
    const h = createInboxHarness();
    setStoreClock(h.context.store, new Date("2026-01-11T12:00:00Z"));
    await h.inbox("personal"); await h.inbox("project");
    await removeListed(h.context, "project", "12345678");
    const read = await triage(h.context, days);
    expect(read.undecided[0]?.pastRemovals).toHaveLength(found);
    expect(read.removalsSince).toBe({ 10: "2026-01-12T12:00:00.000Z", 11: "2026-01-10T12:00:00.000Z" }[days] ?? "1970-01-01T00:00:00.000Z");
  });
});

describe("entries set apart", () => {
  it("name a place in the queue, beside every other reason that applies", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other")}`);
    await seedQueue(h.context, personal(B, A));
    const context = await inPrimaryCheckout(h.context, partialErrandMarker("tidy", { originEntry: `personal:${A}`, originEntryVersion: (await listedEntry(h.context, "personal", A)).version }));
    const read = await triage(context);
    expect(read.undecided).toEqual([]);
    expect(read.setApart).toEqual(expect.arrayContaining([expect.objectContaining({ id: B, reasons: [{ kind: "queued" }] }),
      expect.objectContaining({ id: A, reasons: [{ kind: "queued" }, { kind: "in-flight", errand: "tidy" }] })]));
  });

  it("name the Errand in flight that started before entries had IDs, matched by title", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other")}`);
    const read = await triage(await inPrimaryCheckout(h.context, partialErrandMarker("tidy", { originEntry: "Other", originEntrySourceDigest: `sha256:${"b".repeat(64)}` })));
    expect(read.setApart).toMatchObject([{ id: B, reasons: [{ kind: "in-flight", errand: "tidy" }] }]);
    expect(read.undecided).toMatchObject([{ id: A }]);
  });

  it("name where an entry edited after it moved had gone", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(A)); await h.inbox("project", "");
    await survive(h, "project");
    expect((await triage(h.context)).setApart).toMatchObject([{ id: A, reasons: [{ kind: "survivor", home: { list: "project" } }] }]);
  });

  it.each([{ state: "Active" as const, apart: true }, { state: "Integrating" as const, apart: false }])("judge a survivor's design unit from its own record while it is $state", async ({ state, apart }) => {
    const h = createInboxHarness(); await h.inbox("personal", entry(A));
    const unit = await h.workUnit(); await survive(h, unit.reference.owner.name);
    const stored = success(await h.context.store.read({ reference: unit.reference }));
    success(await h.context.store.write(update(h.fixture, stored, writeMetaState(stored.content, state))));
    const { store, reads } = countReads(h.context.store), read = await triage({ ...h.context, store });
    expect(read.setApart).toEqual(apart ? [expect.objectContaining({ id: A, reasons: [{ kind: "survivor",
      home: { list: uidOf(unit), section: "Inbound", state: "open", type: "work-unit", name: unit.reference.owner.name } }] })] : []);
    expect(read.undecided).toHaveLength(apart ? 0 : 1);
    expect(reads.filter(call => /openWork|work-item/u.test(call))).toEqual(["openWork ", `read work-item/meta of ${unit.reference.owner.name}`]);
  });

  it("name an open conflict, for its own entry only", async () => {
    const h = createInboxHarness(), saved = await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other")}`);
    for (const side of ["Local", "Incoming"]) await saveLateEdit(h.context.store, saved, content => content.replace("Concern", `${side} concern`));
    const read = await triage(h.context);
    expect(read.setApart).toEqual([expect.objectContaining({ id: A, reasons: [{ kind: "conflict", reason: expect.stringContaining("unresolved conflict") }] })]);
    expect(read.undecided).toMatchObject([{ id: B }]);
  });

  it("name what is wrong with a malformed one, and leave the rest readable", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other").replace("2026-01-01", "soon")}`);
    const read = await triage(h.context);
    expect(read.setApart).toEqual([{ id: B, title: "Other", section: "Work Unit", raw: expect.stringContaining("soon"), reasons: [{ kind: "malformed", reason: expect.any(String) }] }]);
    expect(read.undecided).toMatchObject([{ id: A }]);
  });

  it("name what else is known of a malformed one by its ID, and nothing of one without an ID", async () => {
    const h = createInboxHarness(), saved = await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other")}\n\n${entry(C, "Third")}`);
    for (const side of ["Local", "Incoming"]) await saveLateEdit(h.context.store, saved, content => content.replace("Concern", `${side} concern`));
    await seedQueue(h.context, personal(A));
    const context = await inPrimaryCheckout(h.context, partialErrandMarker("tidy", { originEntry: `personal:${A}`, originEntryVersion: ENTRY_VERSION }));
    const reasons = async () => Object.fromEntries((await triage(context)).setApart.map(row => [row.title.endsWith("oncern") ? A : row.title, row.reasons]));
    const known = [{ kind: "queued" }, { kind: "in-flight", errand: "tidy" }, { kind: "conflict", reason: expect.stringContaining("unresolved conflict") }];
    expect(await reasons()).toEqual({ [A]: known });
    await saveList(h.context.store, saved.reference, content => content.replaceAll("2026-01-01", "soon").replace(`\`${C}\``, "`no ID`"));
    const malformed = { kind: "malformed", reason: expect.any(String) };
    expect(await reasons()).toEqual({ [A]: [...known, malformed], Other: [malformed], Third: [malformed] });
  });
});

describe("the queue", () => {
  it("comes with its version and members, as its own command lists it", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(A)); await seedQueue(h.context, personal(A));
    const listed = await listErrandQueue(h.context);
    if (listed.state !== "listed") throw new Error("Expected the queue");
    expect((await triage(h.context)).queue).toEqual({ state: "listed", version: listed.version, members: listed.members, conflicts: [] });
  });

  it("says where each member's entry went when its inbox no longer has it", async () => {
    const h = createInboxHarness();
    setStoreClock(h.context.store, new Date("2026-01-31T12:00:00Z"));
    await h.inbox("personal", [entry(A), entry(B, "Other"), entry(C, "Third")].join("\n\n")); await h.inbox("project", entry(D, "Shared"));
    const unit = await h.workUnit(), ended = await h.workUnit("ended");
    await routeEntry(await moveRequest(h.context, "personal", A, unit.reference.owner.name), h.context);
    await routeEntry(await moveRequest(h.context, "personal", C, ended.reference.owner.name), h.context);
    success(await h.context.store.write({ action: "remove", reference: ended.reference, expected: ended.version, provenance: testProvenance }));
    await removeListed(h.context, "personal", B);
    await seedQueue(h.context, [...personal(A, B, C, "eeeeeeee"), { inbox: "project", id: D }]);
    const { queue, undecided } = await triage(h.context);
    expect(undecided).toEqual([]);
    if (queue.state !== "listed") throw new Error("Expected the queue");
    expect(queue.members.map(({ id, gone }) => [id, gone])).toEqual([
      [A, { removals: [], moved: { at: "2026-02-01T12:00:00.000Z", home: { list: uidOf(unit), section: "Inbound", state: "open", type: "work-unit", name: unit.reference.owner.name } } }],
      [B, { removals: [expect.objectContaining({ id: B, kind: "declined" })] }],
      [C, { removals: [], moved: { at: "2026-02-01T12:00:00.000Z", home: { list: uidOf(ended), section: "Inbound", state: "ended" } } }],
      ["eeeeeeee", { removals: [] }],
      [D, undefined]]);
  });

  it("stops no triage when it is damaged, and says that nothing is known to be queued", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(A));
    const saved = await seedQueue(h.context, personal(A));
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, content: saved.content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"), provenance: testProvenance }));
    const listed = await listErrandQueue(h.context);
    if (listed.state !== "refused") throw new Error("Expected a damaged queue");
    const read = await triage(h.context);
    expect(read.queue).toMatchObject({ state: "refused", code: listed.code, reason: listed.reason });
    expect(read.undecided).toMatchObject([{ id: A }]);
  });
});

describe("what it reads", () => {
  it("is each record once, for any number of entries and members", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry(A), entry(B, "Other"), entry(C, "Third")].join("\n\n")); await h.inbox("project", entry(D, "Shared"));
    const unit = await h.workUnit(); await h.workUnit("done", "test-user", "completed");
    const saved = success(await h.context.store.read({ reference: h.fixture.reference("personal/inbox") }));
    for (const id of [A, B]) await routeEntry(await moveRequest(h.context, "personal", id, unit.reference.owner.name), h.context);
    await saveLateEdit(h.context.store, saved, content => content.replaceAll("Prose", "Late edit"));
    await seedQueue(h.context, [...personal(C, "eeeeeeee"), { inbox: "project", id: D }]);
    const { store, reads } = countReads(h.context.store);
    const read = await triage({ ...h.context, store });
    expect(read.setApart).toHaveLength(3);
    expect([...reads].sort()).toEqual(["list personal/routing-receipt", "list project-inbox/routing-receipt", "list project-inbox/inbox", "openWork ",
      "pastRemovals ", "read personal/errand-queue of test-user", "read personal/inbox of test-user", `read work-item/meta of ${unit.reference.owner.name}`].sort());
  });

  it("is the queue, the receipts and the search for removals while the inbox is empty", async () => {
    const h = createInboxHarness(), { store, reads } = countReads(h.context.store);
    expect(await triage({ ...h.context, store })).toMatchObject({ undecided: [], setApart: [], queue: { state: "listed", version: null, members: [] } });
    expect([...reads].sort()).toEqual(["list personal/routing-receipt", "list project-inbox/routing-receipt", "pastRemovals ",
      "read personal/errand-queue of test-user", "read personal/inbox of test-user"]);
  });

  it("leaves the plain listing's own reads and result alone", async () => {
    const h = createInboxHarness(); await h.inbox("personal", entry(A)); await seedQueue(h.context, personal(A));
    const { store, reads } = countReads(h.context.store), listed = await listInbox({ list: "personal" }, { ...h.context, store });
    expect(listed).toEqual({ schemaVersion: 1, mode: "inbox", state: "listed", list: "personal", entries: [await listedEntry(h.context, "personal", A)] });
    expect(reads).toEqual(["read personal/inbox of test-user", "list personal/routing-receipt", "list project-inbox/routing-receipt"]);
  });
});

it("warns that an entry may be in flight when the marker cannot be read, and refuses nothing", async () => {
  const h = createInboxHarness(); await h.inbox("personal", entry(A));
  const context = await inPrimaryCheckout(h.context, partialErrandMarker("tidy"));
  await writeFile(resolveWorktreeMarkerPath(context.checkout?.root ?? ""), "{ damaged");
  expect(await triage(context)).toMatchObject({ undecided: [{ id: A }], warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining("may hold one of these entries") }] });
});

it("refuses where its records cannot be read", async () => {
  const h = createInboxHarness(); await h.inbox("personal", entry(A));
  const refusal = { code: "refused", class: "terminal", message: "Down", condition: "The store is down.", remedy: { text: "Restore it." } } as const;
  const store: typeof h.context.store = Object.create(h.context.store);
  store.pastRemovals = async () => ({ status: "refused", refusal });
  expect(await readInboxTriage({ reviewAfterDays: 90 }, { ...h.context, store })).toEqual({ schemaVersion: 1, mode: "inbox-triage", state: "refused",
    code: "refused", reason: "The store is down.", remedy: { text: "Restore it." }, provenance: refusal });
});
