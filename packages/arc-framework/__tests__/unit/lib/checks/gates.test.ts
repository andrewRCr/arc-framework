/** Request membership and kind share one cumulative deadline model. */
import { expect, it } from "vitest";
import { CheckDeclarationSchema } from "../../../../src/lib/checks/declaration.js";
import { checkRequestDeadline, checkResultKind, selectIncrementDeferredChecks, selectRequestChecks } from "../../../../src/lib/checks/gates.js";
import type { CheckForm } from "../../../../src/lib/checks/request.js";
const checks = CheckDeclarationSchema.parse({ checks: {
  selected: { command: ["check"], mode: "selection" },
  commit: { command: ["check"], gate: "commit" }, push: { command: ["check"], gate: "push" },
  files: { command: ["check"], gate: "push", mode: "files" }, merge: { command: ["check"], gate: "merge" }, manual: { command: ["check"] },
  related: { command: ["check"], mode: "files", increment: true },
} }).checks;
it.each([
  { form: { kind: "gate", gate: "commit" }, ids: ["commit"] },
  { form: { kind: "gate", gate: "push" }, ids: ["commit", "push", "files"] },
  { form: { kind: "gate", gate: "merge" }, ids: ["commit", "push", "files", "merge"] },
  { form: { kind: "increment" }, ids: ["selected", "commit", "files", "related"] },
  { form: { kind: "segment" }, ids: ["selected", "commit", "push", "files"] },
  { form: { kind: "new-head", from: "HEAD" }, ids: ["commit", "push", "files"] },
  { form: { kind: "pre-push", ref: "refs/heads/main", tip: "HEAD" }, ids: ["commit", "push", "files"] },
  { form: { kind: "pre-commit" }, ids: ["commit"] },
] satisfies { form: CheckForm; ids: string[] }[])("selects $ids for $form", ({ form, ids }) => {
  expect(selectRequestChecks(checks, form).map(([id]) => id)).toEqual(ids);
});
it.each([
  { form: { kind: "increment" }, ids: ["push"] },
  { form: { kind: "segment" }, ids: [] },
  { form: { kind: "pre-commit" }, ids: [] },
  { form: { kind: "gate", gate: "commit" }, ids: [] },
  { form: { kind: "run", ids: ["commit"] }, ids: [] },
] satisfies { form: CheckForm; ids: string[] }[])("leaves $ids to the push for $form", ({ form, ids }) => {
  expect(selectIncrementDeferredChecks(checks, form).map(([id]) => id)).toEqual(ids);
});
it("labels early files feedback separately from enforcement and gives named runs no deadline", () => {
  expect(checkResultKind({ kind: "increment" }, checks.commit!)).toBe("enforcement");
  expect(checkResultKind({ kind: "increment" }, checks.files!)).toBe("feedback");
  expect(checkResultKind({ kind: "segment" }, checks.files!)).toBe("enforcement");
  const named: CheckForm = { kind: "run", ids: ["manual", "commit"] };
  expect(checkRequestDeadline(named)).toBeUndefined();
  expect(selectRequestChecks(checks, named).map(([id]) => id)).toEqual(["commit", "manual"]);
  expect(checkResultKind(named, checks.commit!)).toBe("feedback");
  expect(checkResultKind(named, checks.manual!)).toBe("feedback");
});

it("runs a check declared for the increment only there, as feedback", () => {
  expect(checkResultKind({ kind: "increment" }, checks.related!)).toBe("feedback");
  expect(selectRequestChecks(checks, { kind: "run", ids: ["related"] }).map(([id]) => id)).toEqual(["related"]);
});

it("runs explicitly named selection checks only as feedback", () => {
  expect(selectRequestChecks(checks, { kind: "run", ids: ["selected"] }).map(([id]) => id)).toEqual(["selected"]);
  const check = checks.selected;
  expect(check).toBeDefined();
  if (check) expect(checkResultKind({ kind: "increment" }, check)).toBe("feedback");
});
