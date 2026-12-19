/** a recorded result shows the Owner only what needs weighing; a stop shows the whole account */
import { describe, expect, it } from "vitest";

import {
  renderEvaluatorDisclosureLine,
  renderRecordedDisclosureLine,
} from "../../../../../src/scripts/review-gate/runtime/evaluator-disclosure-line.js";
import { acceptedDisclosure, answeredStatements, recordedDisclosure } from "../../../../fixtures/evaluator-disclosure.js";

describe("the line for a recorded result", () => {
  it.each<[string, Parameters<typeof recordedDisclosure>[0]]>([
    ["loaded nothing", {}],
    ["loaded instruction files, however they reached it", { sessionFiles: [
      { name: "~/.codex/AGENTS.md (instructions)", origins: ["harness"] },
      { name: "~/.codex/host/writing.md (instructions)", origins: ["found"] }] }],
    ["listed project instructions without marking them", { sessionFiles: [{ name: "AGENTS.md", origins: ["harness"] },
      { name: "~/.codex/AGENTS.md", origins: ["harness"] },
      { name: "C:\\work\\CLAUDE.md", origins: ["found"] }] }],
    ["read only what the review assigned it", {
      sessionFiles: [{ name: "AGENTS.md", origins: ["harness", "assigned"] }],
      otherReviews: [{ name: "chunk-a report", origins: ["assigned"], samePassRunId: "run-a" },
        { name: "pass-1.md", origins: ["found", "assigned"] }] }],
    ["worked elsewhere and was given permitted material", { workedIn: ["review-root", "/work/other"],
      given: [{ kind: "method-text" }, { kind: "review-scope" }] }],
  ])("has nothing to show for a reviewer that %s", (_case, statements) => {
    expect(renderRecordedDisclosureLine(recordedDisclosure(statements))).toBeNull();
  });

  it.each<[string, Parameters<typeof recordedDisclosure>[0], string]>([
    ["working memory its harness loaded", { sessionFiles: [{ name: "WORKING-MEMORY.md", origins: ["harness"] },
      { name: "AGENTS.md (instructions)", origins: ["harness"] }] },
    "The reviewer read WORKING-MEMORY.md, which may hold the author's notes."],
    ["a file it did not mark as instructions", { sessionFiles: [{ name: "~/rules.md", origins: ["found"] },
      { name: "notes.md", origins: ["found"] }] },
    "The reviewer read ~/rules.md and notes.md, which may hold the author's notes."],
    ["a review it found", { otherReviews: [{ name: "chunk-b report", origins: ["found"], samePassRunId: "run-b" },
      { name: "chunk-a report", origins: ["assigned"], samePassRunId: "run-a" }] },
    "The reviewer read a review it was not assigned (chunk-b report)."],
    ["notes whose name only resembles an instruction file", { sessionFiles: [{ name: "NOTES-AGENTS.md", origins: ["found"] }] },
      "The reviewer read NOTES-AGENTS.md, which may hold the author's notes."],
    ["notes described by the instruction file they change", { sessionFiles: [{ name: "Changes to AGENTS.md", origins: ["found"] }] },
      "The reviewer read Changes to AGENTS.md, which may hold the author's notes."],
    ["both", { sessionFiles: [{ name: "notes.md", origins: ["found"] }], otherReviews: [{ name: "one.md", origins: ["found"] },
      { name: "two.md", origins: ["harness"] }] },
    "The reviewer read notes.md, which may hold the author's notes, and read reviews it was not assigned (one.md and two.md)."],
  ])("says in one sentence that the reviewer read %s", (_case, statements, sentence) => {
    expect(renderRecordedDisclosureLine(recordedDisclosure(statements))).toBe(sentence);
  });

  it("says what author reasoning an accepted separation failure carried, and who accepted it", () => {
    const disclosure = acceptedDisclosure();
    expect(renderRecordedDisclosureLine({ ...disclosure, statements: { ...disclosure.statements,
      sessionFiles: [{ name: "notes.md (instructions)", origins: ["caller"], note: "The session's plan for the fix." }] } }))
      .toBe("The reviewer was directed to notes.md (instructions) by the session that launched it (\"The session's plan for "
        + "the fix.\"), and was given the author's preferred fixes (\"Keep the retry loop.\"). "
        + "owner-1 accepted this result at 2026-12-10T18:00:00Z.");
  });

  it("names the contributor that read something and leaves the ordinary ones out", () => {
    const { statements } = acceptedDisclosure();
    expect(renderRecordedDisclosureLine({ ...acceptedDisclosure(), statements: answeredStatements() as never,
      contributors: [{ reviewRunId: "chunk-1", statements: answeredStatements() as never },
        { reviewRunId: "seam-1", statements }] })).toBe(
      "Contributor seam-1 was given the author's preferred fixes (\"Keep the retry loop.\"). "
        + "owner-1 accepted this result at 2026-12-10T18:00:00Z.");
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

  it("opens a separation failure with what reached the reviewer, then gives the whole account", () => {
    expect(renderEvaluatorDisclosureLine({ statements: answeredStatements({
      given: [{ kind: "author-conclusions", note: "The retry is safe." }, { kind: "method-text" }] }) }).split("\n")).toEqual([
      "The reviewer was given the author's conclusions (\"The retry is safe.\").",
      "separation-failure. Session files: none. Other reviews: none. Worked in: review-root. "
        + "Given: author-conclusions (\"The retry is safe.\"), method-text.",
    ]);
  });

  it("says a result with no disclosure has none", () => {
    expect(renderEvaluatorDisclosureLine(undefined)).toBe("no disclosure");
  });
});
