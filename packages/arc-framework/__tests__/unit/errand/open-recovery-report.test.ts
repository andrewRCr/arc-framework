/** a start that failed and could not be undone still says why it failed */
import { expect, it } from "vitest";
import { reportFailedOpenEntry } from "../../../src/lib/errand/open-recovery-report.js";
import { createErrandOperationResult } from "../../../src/lib/errand/operation-result.js";

const failed = createErrandOperationResult({ outcome: "error", operation: "errand-open",
  error: { code: "locus.errand-open.rollback", message: "The checkout could not be made." }, recommendedPromptText: "Inspect the checkout." });

it("gives both reasons when a start without an inbox entry cannot be undone", () => {
  const reported = reportFailedOpenEntry(failed, { kind: "return-refused",
    refusal: { code: "record-conflicted", condition: "The description has a conflict.", remedy: { text: "Settle it." } } }, "repair-output", undefined, false);
  expect(reported).toMatchObject({ outcome: "error", error: {
    message: "The checkout could not be made. The description has a conflict. Settle it." } });
});

it("gives both reasons and the way on when undoing a start fails before anything is written", () => {
  const undo = { kind: "undo-failed", condition: "The state remote is unreachable" } as const;
  expect(reportFailedOpenEntry(failed, undo, "repair-output", undefined, false)).toMatchObject({ outcome: "error", error: {
    message: "The checkout could not be made. The start could not be undone. The state remote is unreachable. "
      + "Fix the start problem and restore what failed, then open the same Errand again with the options this start had." } });
  expect(reportFailedOpenEntry(failed, undo, "repair-output", { entry: "project:12345678", leftQueue: true }, false)).toEqual({ ...failed,
    entryRecovery: { entry: "project:12345678", errand: "repair-output", disposition: "retained",
      returnRefusal: { reason: "undo-failed", condition: "The state remote is unreachable." } },
    recommendedPromptText: "The start could not be undone. The state remote is unreachable. Errand repair-output keeps entry project:12345678. "
      + "Fix the start problem and restore what failed, then open the same Errand again with `arc errand open repair-output`." });
});
