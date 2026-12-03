/** Shared former-name protection over supplied state views. */
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema } from "../../../../../../src/lib/kernel/index.js";
import { checkFormerSlug } from "../../../../../../src/lib/store/kinds/work-item/former-slug.js";
import { ruleRecord, ruleView } from "../../../../../helpers/store/rule-view.js";
import type { WriteCheckInput } from "../../../../../../src/lib/store/write-check.js";
const own = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
function change(name: string, before = ruleView(), prior?: WriteCheckInput["prior"]): WriteCheckInput {
  const next = ruleRecord("work-item/record", name, own);
  return { reference: next.reference, ...(prior === undefined ? {} : { prior }), next: { content: "", fields: {} },
    observations: [], writer: { kind: "verb", verb: "create" }, before, after: ruleView([next]) };
}
describe("former slug rule", () => {
  it("admits a creation taking an unused slug", async () => {
    expect(await checkFormerSlug(change("unused"))).toEqual([]);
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
    expect(await checkFormerSlug(change("unused", before))).toMatchObject([{ rule: "work-item.former-slug" }]);
    expect(await checkFormerSlug(change("unused"))).toEqual([]);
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
    expect(await checkFormerSlug(change("shared", ruleView([generation(other, true), generation(third, true)])))).toEqual([]);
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
