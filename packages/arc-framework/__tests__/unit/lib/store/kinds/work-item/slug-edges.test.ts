/** Reused slug guards inspect old targets and the batch's surviving edges. */
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema, ArchiveSequenceSchema } from "../../../../../../src/lib/kernel/index.js";
import { LineageRecordSchema, writeLineageRecord } from "../../../../../../src/lib/store/kinds/lineage/index.js";
import { checkSlugEdges } from "../../../../../../src/lib/store/kinds/work-item/slug-edges.js";
import { ruleRecord, ruleView } from "../../../../../helpers/store/rule-view.js";
import { makeMetaFixture } from "../../../../../helpers/meta-fixture.js";
import { parseMetaRecord } from "../../../../../../src/lib/active/meta-reader.js";
import type { StoreRecord } from "../../../../../../src/lib/store/read.js";
import type { WriteCheckInput } from "../../../../../../src/lib/store/write-check.js";
const own = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const dependentUid = "00000000-0000-4000-8000-000000000003";
function meta(name: string, uid: string, edges: string[] = [], completed = false): StoreRecord {
  const content = makeMetaFixture(name, { dependsOn: edges, state: completed ? "Shipped" : "Active" });
  return ruleRecord("work-item/meta", name, uid, content, parseMetaRecord(content), completed
    ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4"), sequence: ArchiveSequenceSchema.parse("01") } : { kind: "active" });
}
function change(beforeRecords: StoreRecord[], afterRecords: StoreRecord[], prior?: WriteCheckInput["prior"]): WriteCheckInput {
  const next = meta("reused", own);
  return { reference: next.reference, next: { content: next.content, fields: next.fields },
    ...(prior === undefined ? {} : { prior }), observations: [], writer: { kind: "verb", verb: "create" },
    before: ruleView(beforeRecords), after: ruleView([next, ...afterRecords]) };
}
const retirement = LineageRecordSchema.parse({
  schemaVersion: 2, origin: { name: "reused", uid: other }, kind: "abandon", successors: [], incoming: [],
});
const retired = ruleRecord("lineage/transition", "reused", other, writeLineageRecord(retirement), retirement);
describe("slug edge protection", () => {
  it("refuses an edge left naming a completed generation's reused slug", async () => {
    const dependent = meta("dependent", dependentUid, ["reused"]);
    const result = await checkSlugEdges(change([meta("reused", other, [], true), dependent], [dependent]));
    expect(result).toMatchObject([{ rule: "work-item.slug-edges", condition: expect.stringContaining("dependent") }]);
    expect(result[0]?.remedy.text).toContain("arc design-unit reconcile --apply");
    expect(result[0]?.remedy.text).toContain("arc resume");
  });
  it("admits an edge the batch settled", async () => {
    expect(await checkSlugEdges(change([meta("reused", other, [], true), meta("dependent", dependentUid, ["reused"])],
      [meta("dependent", dependentUid)]))).toEqual([]);
  });
  it("admits edges in archived records", async () => {
    const archived = meta("dependent", dependentUid, ["reused"], true);
    expect(await checkSlugEdges(change([meta("reused", other, [], true), archived], [archived]))).toEqual([]);
  });
  it("refuses an undisposed edge naming a retired origin even with no primary", async () => {
    const dependent = meta("dependent", dependentUid, ["reused"]);
    expect(await checkSlugEdges(change([retired, dependent], [dependent]))).toMatchObject([{ rule: "work-item.slug-edges" }]);
  });
  it("admits a rename once its own edge is settled", async () => {
    const prior = meta("previous", own, ["reused"]);
    expect(await checkSlugEdges(change([meta("reused", other, [], true), prior], [],
      { content: prior.content, fields: prior.fields }))).toEqual([]);
  });
  it("admits an unused name without treating a missing primary as retirement proof", async () => {
    const dependent = meta("dependent", dependentUid, ["reused"]);
    expect(await checkSlugEdges(change([dependent], [dependent]))).toEqual([]);
  });
  it("admits an edge settled by archiving or removing its dependent in the same batch", async () => {
    const before = [meta("reused", other, [], true), meta("dependent", dependentUid, ["reused"])];
    expect(await checkSlugEdges(change(before, [meta("dependent", dependentUid, ["reused"], true)]))).toEqual([]);
    expect(await checkSlugEdges(change(before, []))).toEqual([]);
  });
  it("refuses incomplete enumeration and admits retry with complete evidence", async () => {
    const input = change([meta("reused", other, [], true)], []);
    input.before = { ...input.before, list: async () => ({ status: "ok", result: {
      status: "complete", records: [], missed: true, diagnostics: [{ kind: "unreadable", key: "dependent",
        condition: "Unreadable entry.", remedy: { text: "Repair the entry." } }],
    } }) };
    expect(await checkSlugEdges(input)).toMatchObject([{ rule: "work-item.slug-edges" }]);
    expect(await checkSlugEdges(change([meta("reused", other, [], true)], []))).toEqual([]);
  });
});

it("refuses taking another generation's slug while a pause waits on it", async () => {
  const base = meta("dependent", dependentUid);
  const content = base.content.replace("---\n", "## Pause\n\n- **Paused By:** `andrew`\n- **Since:** `2026-10-13T12:00:00Z`\n- **Reason:** Waiting.\n- **Waits On:** `reused`\n\n---\n");
  const dependent = { ...base, content, fields: parseMetaRecord(content) };
  const result = await checkSlugEdges(change([meta("reused", other, [], true), dependent], [dependent]));
  expect(result).toMatchObject([{ rule: "work-item.slug-edges" }]);
  for (const remedy of ["arc pause dependent --waits-on", "--waits-on-note", "--no-waits-on"]) expect(result[0]?.remedy.text).toContain(remedy);
});

function completedErrand(uid: string): StoreRecord {
  return ruleRecord("work-item/record", "reused", uid, "", {}, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
}
describe("slug edge protection over several completed generations", () => {
  const generations = [completedErrand(other), completedErrand("00000000-0000-4000-8000-000000000004")];
  it("refuses an edge still naming the reused slug", async () => {
    const dependent = meta("dependent", dependentUid, ["reused"]);
    expect(await checkSlugEdges(change([...generations, dependent], [dependent])))
      .toMatchObject([{ rule: "work-item.slug-edges", condition: expect.stringContaining("dependent") }]);
  });
  it("admits the reuse when no surviving edge names the slug", async () => {
    expect(await checkSlugEdges(change(generations, []))).toEqual([]);
  });
});
describe("slug edge protection over a completed tie holding a cohort", () => {
  it("keeps the unresolvable prior owner a refusal", async () => {
    const holder = completedErrand(other), cohort = ruleRecord("cohort/document", "reused", "00000000-0000-4000-8000-000000000005");
    const lookups = new Map([["slug:reused", { status: "refused" as const, refusal: { code: "ambiguous-match" as const, class: "recoverable" as const,
      candidates: [holder.reference, cohort.reference], tie: { liveness: "completed" as const, name: "current" as const },
      condition: "The lookup matches more than one record generation.", remedy: { text: "Name the intended owner by UID, then repeat the lookup." } } }]]);
    expect(await checkSlugEdges({ ...change([holder], []), before: ruleView([holder], lookups) })).toMatchObject([{ rule: "work-item.slug-edges" }]);
  });
});
