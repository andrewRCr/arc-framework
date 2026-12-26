/** Production cohort registration collects every applicable integrity violation. */
import { CohortReadPlacementSchema } from "../../../../../../src/lib/store/placement.js";
import { expect, it } from "vitest";
import { createKindRegistry } from "../../../../../../src/lib/store/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../../../../../src/lib/store/kinds/registrations.js";
import { COHORT_RULE_UID, cohortDoc as doc, cohortMember as member, cohortRuleInput as input } from "../../../../../helpers/store/cohort-rule-input.js";
import { ruleRecord } from "../../../../../helpers/store/rule-view.js";
import type { StoreRecord } from "../../../../../../src/lib/store/read.js";
function check() {
  const registered = createKindRegistry(PRODUCTION_REGISTRATIONS)["cohort/document"].check;
  if (registered === null) throw new Error("A cohort check must be registered.");
  return registered;
}
it("returns all three applicable cohort rules", async () => {
  const next = doc("group", "missing", "—", CohortReadPlacementSchema.parse({ kind: "completed", quarter: "2026-q4", sequence: "01", closeout: "a" }));
  expect((await check()(input(next, doc(), [member("group")]))).map(({ rule }) => rule).sort())
    .toEqual(["cohort.open-members", "cohort.parent", "cohort.purpose"]);
});
it("returns two creation violations together", async () => {
  expect((await check()(input(doc("group", "missing", "—")))).map(({ rule }) => rule).sort()).toEqual(["cohort.parent", "cohort.purpose"]);
});
it("refuses a cohort name with the form of a UID on creation and rename, and admits an edit that keeps one", async () => {
  const named = (record: StoreRecord): StoreRecord => ruleRecord("cohort/document", "12345678-1234-4234-8234-123456789abc", COHORT_RULE_UID, record.content, record.fields);
  const refused = [{ rule: "cohort.name", condition: expect.stringContaining("has the form of a UID"),
    remedy: { text: "Choose another slug, then retry the write." } }];
  expect(await check()(input(named(doc())))).toMatchObject(refused);
  expect(await check()(input(named(doc()), doc()))).toMatchObject(refused);
  expect(await check()(input(named(doc()), named(doc())))).toEqual([]);
});
it("admits a valid cohort creation through the production registration", async () => {
  expect(await check()(input(doc("group", "parent"), null, [doc("parent"), member("parent/group")]))).toEqual([]);
});
