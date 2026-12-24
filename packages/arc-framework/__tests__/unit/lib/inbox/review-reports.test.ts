/** the reports that come with a review: what each one counts, and what is said when one cannot be made */
import { describe, expect, it } from "vitest";
import { shareEntryReadings } from "../../../../src/lib/inbox/entry-readings.js";
import { rowsInList } from "../../../../src/lib/inbox/listing.js";
import { resolveEntryList } from "../../../../src/lib/inbox/lists.js";
import { readReviewReports, ReviewReportsSchema } from "../../../../src/lib/inbox/review-reports.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import type { MalformedListEntry } from "../../../../src/lib/store/kinds/entry-list.js";
import type { StoreRefusal } from "../../../../src/lib/store/refusal.js";
import { removeListed } from "../../../helpers/entry-removal.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { countReads, setStoreClock } from "../../../helpers/inbox-triage.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";
import { success, testProvenance, update } from "../../../helpers/store/suite-tools.js";

const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd", E = "eeeeeeee";
type Harness = ReturnType<typeof createInboxHarness>;
/** the harness's clock stands at noon on 1 February, so the period starts at noon on 2 January */
const january = (date: number, hour = 12) => new Date(Date.UTC(2026, 0, date, hour));
const refusal: StoreRefusal = { code: "namespace-corrupt", class: "terminal", namespace: "memory", condition: "The history is damaged.", remedy: { text: "Restore it." } };

/** the reports over readings made the way a review makes them, checked against their published shape */
async function report(context: InboxContext) {
  const list = await resolveEntryList("project", context);
  if (list.status === "refused") throw new Error(list.refusal.condition);
  const malformed: MalformedListEntry[] = [], rows = rowsInList(list.result, malformed);
  if (rows.status === "refused") throw new Error(rows.refusal.condition);
  const made = await readReviewReports({ project: { list: list.result, rows: rows.result, malformed }, work: shareEntryReadings(context) }, context);
  return { ...assertSchemaAccepts(ReviewReportsSchema, JSON.parse(JSON.stringify(made.reports))), warnings: made.warnings };
}

/** save the project inbox as a list of these entries, on a day */
async function saveInbox(h: Harness, date: Date, ...entries: string[]): Promise<void> {
  setStoreClock(h.context.store, date);
  const reference = h.fixture.reference("project-inbox/inbox"), current = await h.context.store.read({ reference });
  success(await h.context.store.write({ action: "put", reference, provenance: testProvenance, content: `## Inbox\n\n${entries.join("\n\n")}\n`,
    expected: current.status === "ok" ? current.result.version : null }));
}

const captured = (id: string, by: string) => entry(id, `Concern ${id}`).replace("- _Id:_", `- _Captured by:_ \`${by}\`\n- _Id:_`);
const as = (h: Harness, identity: string): InboxContext => ({ ...h.context, identity });

describe("movement in the project inbox", () => {
  it("compares it with its newest version as old as the period, so what came and went since counts in neither number", async () => {
    const h = createInboxHarness();
    await saveInbox(h, january(1), entry(E));
    await saveInbox(h, january(2), entry(A), entry(B));
    await saveInbox(h, january(10), entry(A), entry(C), entry(D));
    await saveInbox(h, january(20), entry(A, "Another title"), entry(C));
    const { since, movement, warnings } = await report(h.context);
    expect(since).toBe(january(2).toISOString());
    expect(movement).toEqual({ arrived: 1, left: 1, comparedWith: { version: "period-start", savedAt: january(2).toISOString() } });
    expect(warnings).toEqual([]);
  });

  it("compares a younger list with its first version, and says so", async () => {
    const h = createInboxHarness();
    await saveInbox(h, january(2, 13), entry(A), entry(B));
    await saveInbox(h, january(20), entry(B), entry(C), entry(D));
    expect((await report(h.context)).movement).toEqual({ arrived: 2, left: 1, comparedWith: { version: "first", savedAt: january(2, 13).toISOString() } });
  });

  it("counts everything as arrived in a list that had been removed when the period began", async () => {
    const h = createInboxHarness(), reference = h.fixture.reference("project-inbox/inbox");
    await saveInbox(h, january(1), entry(A));
    success(await h.context.store.write({ action: "remove", reference, provenance: testProvenance, expected: success(await h.context.store.read({ reference })).version }));
    await saveInbox(h, january(20), entry(A), entry(B));
    expect((await report(h.context)).movement).toEqual({ arrived: 2, left: 0, comparedWith: { version: "period-start", savedAt: january(1).toISOString() } });
  });

  it("is none in a list that was never saved, compared with nothing", async () => {
    expect((await report(createInboxHarness().context)).movement).toEqual({ arrived: 0, left: 0, comparedWith: null });
  });

  it("knows an entry that its grammar refuses, then or now, by its ID", async () => {
    const h = createInboxHarness(), broken = (id: string) => entry(id).replace("2026-01-01", "soon");
    await saveInbox(h, january(1), broken(A), entry(B), broken(C));
    await saveInbox(h, january(20), entry(A), broken(B), broken(D));
    expect((await report(h.context)).movement).toMatchObject({ arrived: 1, left: 1 });
  });
});

describe("entries that others declined", () => {
  it("are the reader's captures, from the project inbox and from an open design unit's list", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [captured(A, "test-user"), captured(B, "alice"), entry(C)].join("\n\n"));
    const unit = await h.workUnit("open", "alice", "active", captured(D, "test-user"));
    setStoreClock(h.context.store, january(10));
    await removeListed(as(h, "alice"), unit.reference.owner.name, D, { reason: "Out of scope" });
    setStoreClock(h.context.store, january(11));
    for (const id of [A, B, C]) await removeListed(as(h, "alice"), "project", id, { reason: "Too small" });
    const { declinedByOthers, warnings } = await report(h.context);
    expect(declinedByOthers).toEqual([
      { id: A, title: `Concern ${A}`, from: { list: "project" }, kind: "declined", reason: "Too small", removedAt: january(11).toISOString(), removedBy: "alice", capturedBy: "test-user" },
      expect.objectContaining({ id: D, from: { list: unit.reference.owner.name, uid: expect.any(String) }, reason: "Out of scope" })]);
    expect(warnings).toEqual([]);
  });

  it("are not those the reader declined, nor those that left for another reason", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [A, B].map(id => captured(id, "test-user")).join("\n\n"));
    setStoreClock(h.context.store, january(10));
    await removeListed(h.context, "project", A);
    await removeListed(as(h, "alice"), "project", B, { as: "done", reason: "Fixed" });
    expect((await report(h.context)).declinedByOthers).toEqual([]);
  });

  it("are not those declined before the period", async () => {
    const h = createInboxHarness();
    await h.inbox("project", [A, B].map(id => captured(id, "test-user")).join("\n\n"));
    for (const [id, date] of [[A, january(2, 11)], [B, january(2)]] as const) {
      setStoreClock(h.context.store, date);
      await removeListed(as(h, "alice"), "project", id);
    }
    expect((await report(h.context)).declinedByOthers).toMatchObject([{ id: B }]);
  });

  it("are not from the list of a design unit that has been abandoned", async () => {
    const h = createInboxHarness(), unit = await h.workUnit("gone", "alice", "active", captured(A, "test-user"));
    setStoreClock(h.context.store, january(10));
    await removeListed(as(h, "alice"), unit.reference.owner.name, A);
    expect((await report(h.context)).declinedByOthers).toMatchObject([{ id: A }]);
    success(await h.context.store.write({ action: "remove", reference: unit.reference, expected: unit.version, provenance: testProvenance }));
    expect((await report(h.context)).declinedByOthers).toEqual([]);
  });
});

describe("entries that wait on unstarted design units", () => {
  it("are those on the lists of units whose own record says that nobody has started them", async () => {
    const h = createInboxHarness(), dated = (id: string, date: string) => entry(id).replace("2026-01-01", date);
    await h.workUnit("planned", "test-user", "backlog", `${dated(A, "2026-01-12")}\n\n${dated(B, "2026-01-20")}`, "Planning");
    const provisional = await h.workUnit("provisional", "alice", "backlog", dated(C, "2026-01-15"), "Planning");
    success(await h.context.store.write({ ...update(h.fixture, provisional, provisional.content), placement: { kind: "backlog", commitment: "provisional" } }));
    await h.workUnit("empty", "test-user", "backlog", "", "Planning");
    for (const [suffix, placement, state] of [["planning", "active", "Planning"], ["building", "active", "Active"], ["integrating", "active", "Integrating"],
      ["parked", "backlog", "Active"], ["shipped", "completed", "Shipped"]] as const) await h.workUnit(suffix, "test-user", placement, entry(D), state);
    const { waitingOnUnstarted, warnings } = await report(h.context);
    expect(waitingOnUnstarted).toEqual({ count: 3, oldestDate: "2026-01-12", oldestAgeDays: 20 });
    expect(warnings).toEqual([]);
  });

  it("are none where no unit is unstarted", async () => {
    expect((await report(createInboxHarness().context)).waitingOnUnstarted).toEqual({ count: 0, oldestDate: null, oldestAgeDays: null });
  });

  it("take in one that its list's grammar refuses", async () => {
    const h = createInboxHarness();
    await h.workUnit("planned", "test-user", "backlog", `${entry(A)}\n\n${entry(B).replace("2026-01-01", "soon")}`, "Planning");
    expect((await report(h.context)).waitingOnUnstarted).toEqual({ count: 2, oldestDate: "2026-01-01", oldestAgeDays: 31 });
  });

  it("leave out a unit that cannot be read, which a warning names", async () => {
    const h = createInboxHarness(), { store } = h.context, read = store.read.bind(store);
    await h.workUnit("sound", "test-user", "backlog", entry(A), "Planning");
    const [record, list] = [await h.workUnit("record", "test-user", "backlog", entry(B), "Planning"), await h.workUnit("list", "test-user", "backlog", entry(C), "Planning")];
    store.read = async input => input.reference.owner.name === record.reference.owner.name || input.reference.kind === "work-item/inbound" && input.reference.owner.name === list.reference.owner.name
      ? { status: "refused", refusal } : read(input);
    const { waitingOnUnstarted, warnings } = await report(h.context);
    expect(waitingOnUnstarted).toMatchObject({ count: 1 });
    expect(warnings).toEqual([{ code: "open-work-unread", reason: `Entries that wait on design unit ${record.reference.owner.name} are not counted. The history is damaged. Restore it.` },
      { code: "open-work-unread", reason: expect.stringContaining(list.reference.owner.name) }]);
  });
});

describe("an open item whose metadata cannot be read", () => {
  it("still counts as open for a declined entry, and is named as one whose list is not counted", async () => {
    const h = createInboxHarness(), unit = await h.workUnit("damaged", "alice", "backlog", `${captured(A, "test-user")}\n\n${entry(B)}`, "Planning");
    setStoreClock(h.context.store, january(10));
    await removeListed(as(h, "alice"), unit.reference.owner.name, A);
    const { owner } = unit.reference, uid = owner.type === "person" ? "" : owner.uid ?? "";
    h.context.store.openWork = async () => ({ status: "ok", result: { items: [], unread: [{ family: "work-item", uid, refusal },
      { family: "cohort", uid: "c".repeat(8), refusal }] } });
    const { declinedByOthers, waitingOnUnstarted, warnings } = await report(h.context);
    expect(declinedByOthers).toMatchObject([{ id: A }]);
    expect(waitingOnUnstarted).toMatchObject({ count: 0 });
    expect(warnings).toEqual([{ code: "open-work-unread", reason: `Entries that wait on open item ${uid} are not counted. The history is damaged. Restore it.` }]);
  });
});

describe("the reports together", () => {
  it("read open work once, one record for each design unit, and one list for each that nobody has started", async () => {
    const h = createInboxHarness();
    await h.inbox("project");
    const names = [];
    for (const [suffix, placement, state] of [["planned", "backlog", "Planning"], ["building", "active", "Active"], ["shipped", "completed", "Shipped"]] as const) {
      names.push((await h.workUnit(suffix, "test-user", placement, entry(A), state)).reference.owner.name);
    }
    await h.errand("tidy", entry(B));
    const { store, reads } = countReads(h.context.store);
    await report({ ...h.context, store });
    expect(reads.sort()).toEqual(["list project-inbox/inbox", "openWork ", "pastRemovals ", `pastVersion project-inbox/inbox of ${h.fixture.reference("project-inbox/inbox").owner.name}`,
      `read work-item/inbound of ${names[0]}`, `read work-item/meta of ${names[0]}`, `read work-item/meta of ${names[1]}`].sort());
  });

  it("go on without one that cannot be made, and say which", async () => {
    const h = createInboxHarness(), { store } = h.context;
    await h.workUnit("planned", "test-user", "backlog", entry(A), "Planning");
    store.pastVersion = async () => ({ status: "refused", refusal });
    const { movement, declinedByOthers, waitingOnUnstarted, warnings } = await report(h.context);
    expect({ movement, declinedByOthers, waitingOnUnstarted }).toMatchObject({ movement: null, declinedByOthers: [], waitingOnUnstarted: { count: 1 } });
    expect(warnings).toEqual([{ code: "report-unread", reason: "The report on movement in the project inbox could not be made. The history is damaged. Restore it." }]);
    store.openWork = async () => ({ status: "refused", refusal });
    expect(await report(h.context)).toMatchObject({ movement: null, declinedByOthers: null, waitingOnUnstarted: null });
  });

  it("go on without movement when the older version cannot be read as a list", async () => {
    const h = createInboxHarness();
    await saveInbox(h, january(20), entry(A));
    h.context.store.pastVersion = async () => ({ status: "ok", result: { state: "saved", version: { savedAt: january(1),
      content: `## Inbox\n\n${entry(A)}\n\n${entry(A).replace("2026-01-01", "soon")}\n` } } });
    const { movement, warnings } = await report(h.context);
    expect(movement).toBeNull();
    expect(warnings).toMatchObject([{ code: "report-unread", reason: expect.stringContaining(january(1).toISOString()) }]);
  });

  it("name a part of the history that could not be searched for declined entries", async () => {
    const h = createInboxHarness();
    h.context.store.pastRemovals = async () => ({ status: "ok", result: { removals: [], unitsWithoutHistory: [], personalSearched: false,
      unread: [{ at: "commit", condition: "One commit is damaged.", remedy: { text: "Fetch it." } }] } });
    expect(await report(h.context)).toMatchObject({ declinedByOthers: [], warnings: [{ code: "removals-unread", reason: expect.stringContaining("One commit is damaged. Fetch it.") }] });
  });
});
