/** One line shows the Owner what reached a review's evaluator, recorded or stopped. */
import { describe, expect, it } from "vitest";

import {
  renderEvaluatorDisclosureLine,
  renderRecordedDisclosureLine,
} from "../../../../../src/scripts/review-gate/runtime/evaluator-disclosure-line.js";
import { acceptedDisclosure, answeredStatements, recordedDisclosure } from "../../../../fixtures/evaluator-disclosure.js";

describe("the line for a recorded result", () => {
  it("names each file and report with its origins, where the evaluator worked and the kinds it was given", () => {
    expect(renderRecordedDisclosureLine(recordedDisclosure({
      sessionFiles: [{ name: "AGENTS.md", origins: ["harness"] }, { name: "WORKING-MEMORY.md", origins: ["found"] }],
      otherReviews: [{ name: "chunk-a report", origins: ["assigned"], samePassRunId: "run-a" },
        { name: "pass-1.md", origins: ["found", "assigned"] }],
      workedIn: ["review-root", "/work/other"],
      given: [{ kind: "method-text" }, { kind: "review-scope" }],
    }))).toBe("independent. Session files: AGENTS.md (harness), WORKING-MEMORY.md (found). Other reviews: chunk-a "
      + "report (assigned, run run-a), pass-1.md (found, assigned). Worked in: review-root, /work/other. "
      + "Given: method-text, review-scope.");
  });

  it("says where a statement named nothing", () => {
    expect(renderRecordedDisclosureLine(recordedDisclosure())).toBe(
      "independent. Session files: none. Other reviews: none. Worked in: review-root. Given: nothing.");
  });

  it("shows a separation failure's notes, its acceptor and when it was accepted", () => {
    const disclosure = acceptedDisclosure();
    expect(renderRecordedDisclosureLine({ ...disclosure, statements: { ...disclosure.statements,
      sessionFiles: [{ name: "notes.md", origins: ["caller"], note: "The session's plan for the fix." }] } }))
      .toBe("separation-failure, accepted by owner-1 at 2026-12-10T18:00:00Z. Session files: notes.md (caller: "
        + "\"The session's plan for the fix.\"). Other reviews: none. Worked in: review-root. "
        + "Given: preferred-fixes (\"Keep the retry loop.\").");
  });

  it("shows each contributor's disclosure under its run", () => {
    const { statements } = acceptedDisclosure();
    expect(renderRecordedDisclosureLine({ ...acceptedDisclosure(), statements: answeredStatements() as never,
      contributors: [{ reviewRunId: "chunk-1", statements: answeredStatements() as never },
        { reviewRunId: "seam-1", statements }] })).toBe([
      "separation-failure, accepted by owner-1 at 2026-12-10T18:00:00Z. Session files: none. Other reviews: none. "
        + "Worked in: review-root. Given: nothing.",
      "Contributor chunk-1: independent. Session files: none. Other reviews: none. Worked in: review-root. Given: nothing.",
      "Contributor seam-1: separation-failure. Session files: none. Other reviews: none. Worked in: review-root. "
        + "Given: preferred-fixes (\"Keep the retry loop.\").",
    ].join("\n"));
  });

  it("says a receipt recorded without a disclosure has none", () => {
    expect(renderRecordedDisclosureLine(undefined)).toBe("disclosure not recorded");
  });
});

describe("the line for a stopped result", () => {
  it("shows what was missing and what an evaluator could not say", () => {
    const { workedIn: _omitted, ...statements } = answeredStatements({ given: "cannot-say", workedOnChange: true });
    void _omitted;
    expect(renderEvaluatorDisclosureLine({ statements })).toBe("no label. Session files: none. Other reviews: none. "
      + "Worked in: not answered. Given: cannot say. Worked on the change: yes.");
  });

  it("shows an author's run", () => {
    expect(renderEvaluatorDisclosureLine({ statements: answeredStatements({ workedOnChange: true }) })).toBe(
      "author-run. Session files: none. Other reviews: none. Worked in: review-root. Given: nothing. "
        + "Worked on the change: yes.");
  });

  it("says a result with no disclosure has none", () => {
    expect(renderEvaluatorDisclosureLine(undefined)).toBe("no disclosure");
  });
});
