/** Shared former-name protection over supplied state views. */
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema, ArchiveSequenceSchema } from "../../../../../../src/lib/kernel/index.js";
import { checkFormerSlug } from "../../../../../../src/lib/store/kinds/work-item/former-slug.js";
import { recordReferences } from "../../../../../../src/lib/store/identity.js";
import { ruleRecord, ruleView, type RuleLookups } from "../../../../../helpers/store/rule-view.js";
import type { StoreRecord } from "../../../../../../src/lib/store/read.js";
import type { WriteCheckInput } from "../../../../../../src/lib/store/write-check.js";
const own = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
function change(name: string, before = ruleView(), prior?: WriteCheckInput["prior"],
  kind: "work-item/record" | "work-item/meta" = "work-item/record", after: readonly StoreRecord[] = []): WriteCheckInput {
  const next = ruleRecord(kind, name, own);
  return { reference: next.reference, ...(prior === undefined ? {} : { prior }), next: { content: "", fields: {} },
    observations: [], writer: { kind: "verb", verb: "create" }, before, after: ruleView([...after, next]) };
}
/** A creation over stored records, which the batch's after view holds beside the new record unless it changes them. */
function over(name: string, records: readonly StoreRecord[], lookups?: RuleLookups, after = records): WriteCheckInput {
  return change(name, ruleView(records, lookups), undefined, "work-item/record", after);
}
describe("former slug rule", () => {
  it("admits a creation taking an unused slug", async () => {
    expect(await checkFormerSlug(change("unused"))).toEqual([]);
  });
  it.each(["design-units", "errands"])("refuses %s, a folder grouping in-flight work items, on creation and rename", async (name) => {
    for (const kind of ["work-item/record", "work-item/meta"] as const) {
      expect(await checkFormerSlug(change(name, ruleView(), undefined, kind))).toMatchObject([{ rule: "work-item.former-slug",
        condition: `Slug \`${name}\` names the folder that groups in-flight work items of one kind.`,
        remedy: { text: "Choose another slug, then retry the write." } }]);
    }
    const original = ruleRecord("work-item/record", "repair", own);
    expect(await checkFormerSlug(change(name, ruleView([original]), { content: "" }))).toMatchObject([{ rule: "work-item.former-slug" }]);
  });
  it.each([other, "0198c0de-1234-7234-8234-123456789abc", "00000000-0000-0000-0000-000000000000"])(
    "refuses %s, a name with the form of a UID, on creation and rename", async (name) => {
      for (const kind of ["work-item/record", "work-item/meta"] as const) {
        expect(await checkFormerSlug(change(name, ruleView(), undefined, kind))).toMatchObject([{ rule: "work-item.former-slug",
          condition: expect.stringContaining(`\`${name}\` has the form of a UID`), remedy: { text: "Choose another slug, then retry the write." } }]);
      }
      const original = ruleRecord("work-item/record", "repair", own);
      expect(await checkFormerSlug(change(name, ruleView([original]), { content: "" }))).toMatchObject([{ rule: "work-item.former-slug" }]);
    });
  it("admits an edit to a record that already has the form of a UID as its name", async () => {
    const original = ruleRecord("work-item/record", other, own);
    expect(await checkFormerSlug(change(other, ruleView([original]), { content: "" }))).toEqual([]);
  });
  it("admits promoting an Errand that already has the form of a UID as its name", async () => {
    const errand = ruleRecord("work-item/record", other, own);
    const held: RuleLookups = new Map([[`slug:${other}`, { status: "ok", result: { reference: errand.reference } }]]);
    expect(await checkFormerSlug(change(other, ruleView([errand], held), undefined, "work-item/meta"))).toEqual([]);
  });
  it.each(["12345678-1234-4234-8234-123456789ab", "12345678-1234-9234-8234-123456789abc", "12345678"])("admits %s, which no command reads as a UID", async (name) => {
    expect(await checkFormerSlug(change(name))).toEqual([]);
  });
});

function formerView(holderUid = other, withPrior = false) {
  const holder = ruleRecord("work-item/record", "current", holderUid);
  const original = ruleRecord("work-item/record", "previous", own);
  return ruleView(withPrior ? [holder, original] : [holder], new Map([
    ["slug:former", { status: "ok" as const, result: { reference: holder.reference } }],
  ]));
}
describe("former slug acquisition", () => {
  it.each([false, true])("refuses another generation's former slug on rename=%s", async (rename) => {
    const result = await checkFormerSlug(change("former", formerView(other, rename), rename ? { content: "" } : undefined));
    expect(result).toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining("current") }]);
  });
  it("admits a generation renamed back onto its own former slug", async () => {
    expect(await checkFormerSlug(change("former", formerView(own), { content: "" }))).toEqual([]);
  });
  it("admits an edit that acquires no new name", async () => {
    const original = ruleRecord("work-item/record", "former", own);
    expect(await checkFormerSlug(change("former", ruleView([original]), { content: "" }))).toEqual([]);
  });
  it("retains an unavailable lookup as a refusal and admits retry after repair", async () => {
    const before = ruleView([], new Map([["slug:unused", { status: "refused", refusal: {
      code: "namespace-corrupt", class: "terminal", namespace: "work-item",
      condition: "Index unreadable.", remedy: { text: "Restore the index." },
    } }]]));
    expect(await checkFormerSlug(change("unused", before)))
      .toMatchObject([{ rule: "work-item.former-slug", remedy: { text: "Restore the index." } }]);
    expect(await checkFormerSlug(change("unused"))).toEqual([]);
  });
  it("keeps the store's remedy when a rename's prior primary cannot be read", async () => {
    const before = ruleView();
    before.read = async () => ({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", rule: "fixture",
      condition: "Prior unreadable.", remedy: { text: "Repair the prior primary." } } });
    expect(await checkFormerSlug(change("renamed", before, { content: "" })))
      .toMatchObject([{ rule: "work-item.former-slug", condition: "Prior unreadable.", remedy: { text: "Repair the prior primary." } }]);
  });
  it("admits a removal without acquiring a name", async () => {
    const input = change("unused");
    delete input.next;
    expect(await checkFormerSlug(input)).toEqual([]);
  });
});

function generation(uid: string, completed: boolean) {
  return ruleRecord("work-item/record", "shared", uid, "", {}, completed
    ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" });
}
const third = "00000000-0000-4000-8000-000000000003";
describe("former slug over several generations of the name", () => {
  it("admits a new generation over several completed ones still holding the name", async () => {
    expect(await checkFormerSlug(over("shared", [generation(other, true), generation(third, true)]))).toEqual([]);
  });
  it("refuses while several live generations hold the name", async () => {
    expect(await checkFormerSlug(change("shared", ruleView([generation(other, false), generation(third, false)]))))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining("Cannot resolve the prior slug") }]);
  });
  it("refuses a name several completed generations hold as a former name", async () => {
    const holders = [generation(other, true), generation(third, true)];
    const before = ruleView(holders, new Map([["slug:shared", { status: "refused" as const, refusal: { code: "ambiguous-match" as const,
      class: "recoverable" as const, candidates: holders.map(({ reference }) => reference), tie: { liveness: "completed" as const, name: "former" as const },
      condition: "The lookup matches more than one record generation.", remedy: { text: "Name the intended owner by UID, then repeat the lookup." } } }]]));
    expect(await checkFormerSlug(change("shared", before))).toMatchObject([{ rule: "work-item.former-slug" }]);
  });
});
describe("former slug over a completed tie holding a cohort", () => {
  it("refuses, since a cohort's name is not work-item history", async () => {
    const holder = generation(other, true), cohort = ruleRecord("cohort/document", "shared", third);
    const before = ruleView([holder], new Map([["slug:shared", { status: "refused" as const, refusal: { code: "ambiguous-match" as const,
      class: "recoverable" as const, candidates: [holder.reference, cohort.reference], tie: { liveness: "completed" as const, name: "current" as const },
      condition: "The lookup matches more than one record generation.", remedy: { text: "Name the intended owner by UID, then repeat the lookup." } } }]]));
    expect(await checkFormerSlug(change("shared", before))).toMatchObject([{ rule: "work-item.former-slug" }]);
  });
});

function conflicted(record: StoreRecord): StoreRecord {
  return { ...record, conflicts: [recordReferences["work-item/conflict-record"](record.reference.owner, "review-conflict")] };
}
const shipped = (uid: string) => ruleRecord("work-item/meta", "shared", uid, "", {},
  { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4"), sequence: ArchiveSequenceSchema.parse("01") });
describe("former slug over completed history with open conflicts", () => {
  it("refuses a name whose one completed generation has open conflicts, and admits it once they are resolved", async () => {
    const ended = generation(other, true);
    expect(await checkFormerSlug(over("shared", [conflicted(ended)])))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining("unresolved conflicts") }]);
    expect(await checkFormerSlug(over("shared", [ended]))).toEqual([]);
  });
  it("reads the conflicts as the batch leaves them: one it records refuses, and one it resolves admits", async () => {
    const ended = generation(other, true);
    expect(await checkFormerSlug(over("shared", [ended], undefined, [conflicted(ended)])))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining("unresolved conflicts") }]);
    expect(await checkFormerSlug(over("shared", [conflicted(ended)], undefined, [ended]))).toEqual([]);
  });
  it("refuses over a conflicted completed Errand the lookup did not select beside a shipped work unit", async () => {
    const unit = shipped(other), ended = conflicted(generation(third, true));
    expect(await checkFormerSlug(over("shared", [unit, ended], new Map([["slug:shared", { status: "ok" as const, result: { reference: unit.reference } }]]))))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining(third) }]);
  });
  it("refuses over a completed tie when one generation has open conflicts", async () => {
    expect(await checkFormerSlug(over("shared", [generation(other, true), conflicted(generation(third, true))])))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining(third) }]);
  });
  it("retains an unreadable history as a refusal with the store's remedy", async () => {
    const input = over("shared", [generation(other, true)]);
    input.after.list = async () => ({ status: "ok", result: { status: "unreadable", condition: "Archive unreadable.",
      remedy: { text: "Restore the archive." } } });
    expect(await checkFormerSlug(input)).toMatchObject([{ rule: "work-item.former-slug",
      condition: expect.stringContaining("Archive unreadable"), remedy: { text: "Restore the archive." } }]);
  });
  it("drops a completed generation the batch removes, and still reads the rest", async () => {
    expect(await checkFormerSlug(over("shared", [generation(other, true)], undefined, []))).toEqual([]);
    const kept = conflicted(generation(third, true));
    expect(await checkFormerSlug(over("shared", [generation(other, true), kept], undefined, [kept])))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining(third) }]);
  });
  it("retains a completed generation the batch leaves unreadable as a refusal with the store's remedy", async () => {
    const input = over("shared", [generation(other, true)]);
    input.after.read = async () => ({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", rule: "fixture",
      condition: "Generation unreadable.", remedy: { text: "Repair the generation." } } });
    expect(await checkFormerSlug(input)).toMatchObject([{ rule: "work-item.former-slug",
      condition: expect.stringContaining("Generation unreadable"), remedy: { text: "Repair the generation." } }]);
  });
  it("names a completed design unit with open conflicts as one", async () => {
    expect(await checkFormerSlug(over("shared", [conflicted(shipped(other))])))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining("Completed design unit `shared`") }]);
  });
  it("retains an unreadable holder as a refusal with the store's remedy", async () => {
    const input = over("shared", [generation(other, true)]);
    input.before.read = async () => ({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", rule: "fixture",
      condition: "Holder unreadable.", remedy: { text: "Repair the holder." } } });
    expect(await checkFormerSlug(input)).toMatchObject([{ rule: "work-item.former-slug",
      condition: expect.stringContaining("Holder unreadable"), remedy: { text: "Repair the holder." } }]);
  });
});
describe("former slug over a lone completed cohort", () => {
  it.each(["work-item/record", "work-item/meta"] as const)("refuses a %s taking the cohort's name", async (kind) => {
    const cohort = ruleRecord("cohort/document", "shared", third);
    const before = ruleView([], new Map([["slug:shared", { status: "ok" as const, result: { reference: cohort.reference } }]]));
    expect(await checkFormerSlug(change("shared", before, undefined, kind)))
      .toMatchObject([{ rule: "work-item.former-slug", condition: expect.stringContaining("cohort") }]);
  });
});
