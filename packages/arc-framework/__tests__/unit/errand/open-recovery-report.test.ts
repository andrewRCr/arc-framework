/** a start that failed and could not be undone still says why it failed */
import { expect, it } from "vitest";
import { reportFailedOpenEntry } from "../../../src/lib/errand/open-recovery-report.js";
import { createErrandOperationResult } from "../../../src/lib/errand/operation-result.js";

it("gives both reasons when a start without an inbox entry cannot be undone", () => {
  const failed = createErrandOperationResult({ outcome: "error", operation: "errand-open",
    error: { code: "locus.errand-open.rollback", message: "The checkout could not be made." }, recommendedPromptText: "Inspect the checkout." });
  const reported = reportFailedOpenEntry(failed, { kind: "return-refused",
    refusal: { code: "record-conflicted", condition: "The description has a conflict.", remedy: { text: "Settle it." } } }, "repair-output", undefined, false);
  expect(reported).toMatchObject({ outcome: "error", error: {
    message: "The checkout could not be made. The description has a conflict. Settle it." } });
});
