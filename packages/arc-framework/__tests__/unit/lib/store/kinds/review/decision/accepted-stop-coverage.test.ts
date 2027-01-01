/** which launched fixes an accepted stop names, where two approvals share a finding's label */
import { expect, it } from "vitest";
import { stopEndsCriteriaRead, stopNamesEveryFix, type AcceptedStopChoice } from "../../../../../../../src/lib/store/kinds/review/decision/accepted-stop.js";

type Approval = Parameters<typeof stopEndsCriteriaRead>[2];

const set = (digit: string): `sha256:${string}` => `sha256:${digit.repeat(64)}`;
const label = "coverage:F1", unasked = "longer-limit";
const answers = [{ fixId: label }, { fixId: unasked }];
const stopFor = (fix: AcceptedStopChoice["offer"]["fixes"][number]) =>
  ({ offer: { fixes: [fix], withdrawals: [], unaskedFixes: [unasked] } }) as unknown as AcceptedStopChoice;

it.each<[string, AcceptedStopChoice, Approval, Approval]>([
  ["criteria pass", stopFor({ kind: "criteria", pass: 1, findingIds: [label] }),
    { criteria: { pass: 1, findingIds: [label] } }, { criteria: { pass: 2, findingIds: [label] } }],
  ["code response", stopFor({ kind: "code", dispositionSetId: set("a"), findingIds: [label] }),
    { codeDispositionSetId: set("a") }, { codeDispositionSetId: set("b") }],
])("covers a launch only for the %s the stop names", (_kind, stop, own, other) => {
  expect(stopEndsCriteriaRead(stop, answers, own)).toBe(true);
  expect(stopEndsCriteriaRead(stop, answers, other)).toBe(false);
  expect(stopNamesEveryFix(stop, answers, other)).toBe(false);
  // a launch that recorded no approval has only the labels to go by
  expect(stopEndsCriteriaRead(stop, answers)).toBe(true);
});
