import { expect, it } from "vitest";
import { CHECK_REQUEST_SCHEMA_VERSION } from "../../../../../src/lib/checks/usage.js";
import { CI_ONLY_UNSELECTED_REASON } from "../../../../../src/lib/checks/selection.js";
import { readFixCheckEvidence } from "../../../../../src/scripts/review-gate/runtime/fix-check-evidence.js";

const tree = "a".repeat(40);
const base = "b".repeat(40);
const passed = { id: "lint", kind: "enforcement", outcome: "passed" };

function report(checks: object[], form = "new-head", status = "completed") {
  return { schemaVersion: CHECK_REQUEST_SCHEMA_VERSION, request: { form, scoped: false, dryRun: false },
    result: { tree, base, status, checks } };
}

it.each([
  { reason: "inputs unchanged" },
  { reason: "no files to check" },
  { reason: CI_ONLY_UNSELECTED_REASON },
  { reason: "every changed file was merged in unchanged", mergedIn: ["src/incoming.ts"] },
])("accepts a full-range check whose only row was automatically excluded with $reason", explanation => {
  const evidence = report([{ ...passed, outcome: "not selected", ...explanation }]);
  expect(readFixCheckEvidence(evidence, tree, base)).toEqual({ reference: `arc-check:new-head:${tree}` });
});

it.each([
  ["empty", report([])],
  ["selected scope", { ...report([passed]), request: { form: "new-head", scoped: true, dryRun: false } }],
  ["wrong base", { ...report([passed]), result: { tree, base: tree, status: "completed", checks: [passed] } }],
  ["wrong tree", { ...report([passed]), result: { tree: base, base, status: "completed", checks: [passed] } }],
  ["unexplained exclusion", report([passed, { id: "other", kind: "enforcement", outcome: "not selected" }])],
  ["skipped", report([passed, { id: "other", kind: "feedback", outcome: "skipped" }])],
  ["unread", report([passed, { id: "other", kind: "feedback", outcome: "couldn't run" }])],
  ["failed feedback", report([passed, { id: "other", kind: "feedback", outcome: "failed" }], "new-head")],
  ["failed feedback after a fixer", report([{ ...passed, rewritten: ["a.ts"] },
    { id: "other", kind: "feedback", outcome: "failed" }], "increment")],
  ["empty commit gate", report([], "gate-commit", "none declared")],
  ["empty push gate", report([], "gate-push", "none declared")],
])("refuses %s as fix evidence", (_name, evidence) => {
  expect(readFixCheckEvidence(evidence, tree, base)).toHaveProperty("condition");
});
