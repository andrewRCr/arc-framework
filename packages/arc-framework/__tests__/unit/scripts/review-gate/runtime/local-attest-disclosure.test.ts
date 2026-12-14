/** In a chunked review every report an evaluator names as assigned from its pass has its writer's disclosure. */
import { describe, expect, it } from "vitest";

import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import type { EvaluatorDisclosure, EvaluatorStatements } from "../../../../../src/scripts/review-gate/core/evaluator-disclosure.js";
import { normalizeLocalReviewResult } from "../../../../../src/scripts/review-gate/core/local-review-result.js";
import type { ReviewScopeMode } from "../../../../../src/scripts/review-gate/core/review-primitives.js";
import { checkLocalAttestDisclosure } from "../../../../../src/scripts/review-gate/runtime/local-attest-disclosure.js";
import { answeredStatements } from "../../../../fixtures/evaluator-disclosure.js";

const digest = (value: string) => canonicalDigest({ value });
const RESULT_DIGEST = digest("result");

function attest(disclosure: EvaluatorDisclosure, scopeMode: ReviewScopeMode = "chunked") {
  const result = normalizeLocalReviewResult({ status: "complete", result: "clean", evaluatorIdentity: "evaluator-1",
    reviewRunId: "aggregate", applicabilityId: null, findings: [], disclosure }, {
    repositoryId: "repo-1", targetId: digest("target"), headSha: "a".repeat(40), headTree: "b".repeat(40),
    rubricVersion: "standard-review/v1", rubricDigest: digest("rubric"), sourceDigest: digest("source"),
    guidanceDigest: digest("guidance") });
  return checkLocalAttestDisclosure({ result, resultDigest: RESULT_DIGEST, activeIdentity: "author-1", scopeMode });
}

/** A report of this pass, handed to the evaluator naming it. */
const assigned = (run: string) => ({ name: `${run} report`, origins: ["assigned" as const], samePassRunId: run });

function contributor(reviewRunId: string, overrides: Partial<EvaluatorStatements> = {}) {
  return { reviewRunId, statements: answeredStatements(overrides) };
}

function aggregate(names: string[], contributors: ReturnType<typeof contributor>[]): EvaluatorDisclosure {
  return { statements: answeredStatements({ otherReviews: names.map(assigned) }), contributors };
}

describe("the chunked checks", () => {
  it("stops a review whose aggregate names a report with no writer's disclosure in the list", () => {
    expect(attest(aggregate(["chunk-a", "chunk-b"], [contributor("chunk-a")]))).toMatchObject({
      state: "disclosure-missing", condition: expect.stringContaining("assigned run chunk-b") });
  });

  it("stops a review whose seam names a child's summary with no writer's disclosure in the list", () => {
    const seam = contributor("seam-1", { otherReviews: [{ ...assigned("chunk-b"), name: "chunk-b summary" }] });
    expect(attest(aggregate(["seam-1"], [seam]))).toMatchObject({
      state: "disclosure-missing", condition: expect.stringContaining("assigned run chunk-b") });
  });

  it.each([[[]], [[contributor("chunk-a")]]])("stops a chunked review whose aggregate names no report of its pass (list %#)",
    (contributors) => {
      expect(attest({ statements: answeredStatements(), contributors })).toMatchObject({
        state: "disclosure-missing", condition: expect.stringContaining("names no report of its own pass") });
      expect(attest({ statements: answeredStatements({ otherReviews: [{ name: "pass-1.md", origins: ["assigned"] }] }),
        contributors })).toMatchObject({ state: "disclosure-missing" });
    });

  it("applies the aggregate's own-pass check only to a review prepared as chunked", () => {
    expect(attest({ statements: answeredStatements() }, "whole-target")).toBeNull();
  });

  it.each([
    ["two disclosures of one run", [contributor("chunk-a"), contributor("chunk-a")], "two contributors report run chunk-a"],
    ["a disclosure of the aggregate's run", [contributor("chunk-a"), contributor("aggregate")],
      "a contributor reports the aggregate's run aggregate"],
  ])("stops a list holding %s", (_case, contributors, gap) => {
    const stopped = attest(aggregate(["chunk-a"], contributors));
    expect(stopped).toMatchObject({ state: "disclosure-missing", condition: expect.stringContaining(gap) });
    expect(stopped).not.toHaveProperty("resultDigest");
  });

  it.each<[string, EvaluatorDisclosure, RegExp[]]>([
    ["an aggregate that names no report of its pass", { statements: answeredStatements(), contributors: [contributor("chunk-a")] },
      [/name in `otherReviews` each report of this pass it was handed/u]],
    ["two disclosures of one run", aggregate(["chunk-a"], [contributor("chunk-a"), contributor("chunk-a")]),
      [/rerun one of them under a new `reviewRunId`/u]],
    ["a disclosure of the aggregate's run", aggregate(["chunk-a"], [contributor("chunk-a"), contributor("aggregate")]),
      [/out of the contributor list.*rerun the aggregate under a new one/u]],
    ["a named report whose writer is not listed", aggregate(["chunk-a", "chunk-b"], [contributor("chunk-a")]),
      [/^Add each missing contributor's disclosure/u, /rerun it and every report that read its report/u]],
  ])("gives %s the continuations that can repair it", (_case, disclosure, continuations) => {
    expect(attest(disclosure)?.continuations).toEqual(continuations.map(pattern => expect.stringMatching(pattern)));
  });

  it("gives each kind of gap its continuations once", () => {
    const stopped = attest(aggregate(["chunk-a", "chunk-b", "chunk-c"], [contributor("chunk-a"), contributor("chunk-a")]));
    expect(stopped?.continuations).toHaveLength(3);
    expect(stopped?.condition).toMatch(/two contributors report run chunk-a; no contributor disclosure for assigned run chunk-b; .*chunk-c/u);
  });

  it("records a seam that names its children's summary sections as assigned, each child listed", () => {
    const seam = contributor("seam-1", { otherReviews: [{ ...assigned("chunk-a"), name: "chunk-a summary" },
      { ...assigned("chunk-b"), name: "chunk-b summary" }] });
    expect(attest(aggregate(["seam-1", "chunk-a", "chunk-b"], [contributor("chunk-a"), contributor("chunk-b"), seam])))
      .toBeNull();
  });

  it("records a sibling's report a chunk found in the shared root without its writer's disclosure", () => {
    const sibling = { name: "chunk-b report", origins: ["found" as const], samePassRunId: "chunk-b" };
    expect(attest(aggregate(["chunk-a"], [contributor("chunk-a", { otherReviews: [sibling] })]))).toBeNull();
  });

  it("stops a contributor's separation failure, showing every contributor's disclosure", () => {
    const summary = { name: "summary of chunk reports", origins: ["caller" as const],
      note: "The session's account of what both chunks found." };
    const stopped = attest(aggregate(["seam-1", "chunk-a", "chunk-b"], [contributor("chunk-a"), contributor("chunk-b"),
      contributor("seam-1", { otherReviews: [summary] })]));
    expect(stopped).toMatchObject({ state: "separation-failure", resultDigest: RESULT_DIGEST });
    expect(stopped?.disclosureLine.split("\n")).toEqual([
      expect.stringMatching(/^separation-failure\. /u),
      expect.stringMatching(/^Contributor chunk-a: independent\. /u),
      expect.stringMatching(/^Contributor chunk-b: independent\. /u),
      expect.stringContaining("Contributor seam-1: separation-failure. Session files: none. Other reviews: summary of "
        + "chunk reports (caller: \"The session's account of what both chunks found.\")"),
    ]);
  });

  it("counts a listed disclosure no one names toward the worst label", () => {
    expect(attest(aggregate(["chunk-a"], [contributor("chunk-a"), contributor("chunk-c", { workedOnChange: true })])))
      .toMatchObject({ state: "author-run" });
  });
});
