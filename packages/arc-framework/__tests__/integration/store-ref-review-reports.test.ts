/** the reports that come with a review, over two clones whose histories meet */
import { expect, it, onTestFinished, vi } from "vitest";
import { shareEntryReadings } from "../../src/lib/inbox/entry-readings.js";
import { rowsInList } from "../../src/lib/inbox/listing.js";
import { resolveEntryList } from "../../src/lib/inbox/lists.js";
import { readReviewReports } from "../../src/lib/inbox/review-reports.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { RecordReferenceSchema, type Store } from "../../src/lib/store/index.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { listContent, removalRecord } from "../helpers/store/removal-writes.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd";
const inbox = RecordReferenceSchema.parse({ kind: "project-inbox/inbox", owner: { type: "project", name: "project" } });
const march = (date: number) => new Date(Date.UTC(2026, 2, date, 12));

async function report(store: Store) {
  const context: InboxContext = { store, identity: "andrew", now: () => march(40) }, list = await resolveEntryList("project", context);
  if (list.status === "refused") throw new Error(list.refusal.condition);
  const rows = rowsInList(list.result);
  if (rows.status === "refused") throw new Error(rows.refusal.condition);
  return readReviewReports({ project: { list: list.result, rows: rows.result, malformed: [] }, work: shareEntryReadings(context) }, context);
}

it("count what another clone wrote long ago as arriving when it came in, and find that clone's declined entry", async () => {
  const h = await refSyncFixture();
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const on = (date: Date) => { vi.stubEnv("GIT_COMMITTER_DATE", date.toISOString()); };
  const save = async (store: Store, date: Date, ...ids: string[]) => {
    on(date);
    const current = await store.read({ reference: inbox });
    success(await store.write({ action: "put", reference: inbox, provenance: testProvenance, content: listContent("project-inbox/inbox", ids),
      expected: current.status === "ok" ? current.result.version : null }));
  };
  await save(h.a.store, march(1), A, D);
  success(await h.a.store.push());
  success(await h.b.store.pull());
  // newer than the merging clone's own last version from before the period, so a walk along both lines would find this one
  await save(h.b.store, march(4), A, B, D);
  on(march(30));
  success(await h.b.store.batch({ writes: [{ action: "put", reference: inbox, expected: success(await h.b.store.read({ reference: inbox })).version,
    content: listContent("project-inbox/inbox", [A, B]) }],
    provenance: { ...testProvenance, removals: [removalRecord(inbox, D, { capturedBy: "andrew", removedBy: "alice" })] } }));
  success(await h.b.store.push());
  await save(h.a.store, march(3), A, C, D);
  success(await h.a.store.write({ action: "put", expected: null, placement: { kind: "backlog", commitment: "planned" }, provenance: testProvenance,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "planned" } }), content: makeMetaFixture("planned", { state: "Planning" }) }));
  on(march(35));
  success(await h.a.store.pull());
  const { reports, warnings } = await report(h.a.store);
  // both B, written in the other clone before the period, and D's removal came in with the merge
  expect(reports.movement).toEqual({ arrived: 1, left: 1, comparedWith: { version: "period-start", savedAt: march(3).toISOString() } });
  expect(reports.declinedByOthers).toMatchObject([{ id: D, removedBy: "alice", removedAt: march(30).toISOString() }]);
  expect(reports.waitingOnUnstarted).toEqual({ count: 0, oldestDate: null, oldestAgeDays: null });
  expect(warnings).toEqual([]);
});
