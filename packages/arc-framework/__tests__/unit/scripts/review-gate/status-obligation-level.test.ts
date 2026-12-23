/** the obligation level a review status states where it says review is owed */
import { describe, expect, it } from "vitest";
import { resolveReviewStatus, ReviewStatusResultSchema, type ReviewStatusObservation, type ReviewStatusPort }
  from "../../../../src/scripts/review-gate/status.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

const oid = (character: string): string => character.repeat(40);
const target = { repository: "owner/repo", headRef: "feat/example", headSha: oid("a") };
const owed = { state: "review-required" as const, detail: "Standard review is owed at this head." };

function port(overrides: Partial<ReviewStatusObservation> = {}): ReviewStatusPort {
  return {
    observe: async () => ({
      actualHeadSha: target.headSha,
      requiredChecks: "green",
      routedObligation: { state: "settled", detail: "The routed review obligation is settled." },
      currentBaseOid: oid("b"),
      baseContained: true,
      baseMovement: {
        coordinates: { repository: target.repository, changeRequest: 42, base: oid("b"), head: target.headSha },
        overlap: { status: "available", substantivePaths: [], regenerablePaths: [] },
      },
      ...overrides,
    }),
  };
}

describe("the obligation level on review status", () => {
  it("states the level the review terms set where review is owed", async () => {
    await expect(resolveReviewStatus({ target }, port({ routedObligation: owed, obligationLevel: "recommended" })))
      .resolves.toMatchObject({ state: "review-required", nextAction: "run-review", obligationLevel: "recommended" });
  });

  it("states the level on an owed pass that needs the Owner's ceiling approval", async () => {
    const consequence = { target: { repository: target.repository, pullRequest: 42, headSha: target.headSha },
      exhaustedPassCount: 3, nextPass: 4, lane: "standard" as const };
    await expect(resolveReviewStatus({ target }, port({ obligationLevel: "required",
      routedObligation: { state: "approval-required", scope: "singleton", detail: "The ceiling is reached.", consequence } })))
      .resolves.toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override", obligationLevel: "required" });
  });

  it("states no level where nothing is owed", async () => {
    const result = await resolveReviewStatus({ target }, port({ obligationLevel: "required" }));
    expect(result).toMatchObject({ state: "settled" });
    expect(result).not.toHaveProperty("obligationLevel");
  });

  it("says the terms are unbound where an owed status read none", async () => {
    await expect(resolveReviewStatus({ target }, port({ routedObligation: owed })))
      .resolves.toMatchObject({ state: "review-required", obligationLevel: "unbound" });
  });

  it("still routes a local read ahead of the remote to run-review, with its level", async () => {
    const result = await resolveReviewStatus({ target }, port({ actualHeadSha: oid("f"), requiredChecks: "unavailable",
      localRead: { headSha: target.headSha, required: true }, routedObligation: owed, obligationLevel: "required" }));
    expect(result).toMatchObject({ state: "review-required", nextAction: "run-review", localReadRequired: true,
      obligationLevel: "required", routedObligation: owed });
  });

  it("requires the level on an owed status and refuses it on one that owes nothing", async () => {
    const settled = await resolveReviewStatus({ target }, port());
    const runReview = await resolveReviewStatus({ target }, port({ routedObligation: owed, obligationLevel: "required" }));
    assertSchemaAccepts(ReviewStatusResultSchema, runReview);
    assertSchemaRefuses(ReviewStatusResultSchema, { ...settled, obligationLevel: "required" });
    const { obligationLevel, ...unstated } = runReview as typeof runReview & { obligationLevel?: string };
    expect(obligationLevel).toBe("required");
    assertSchemaRefuses(ReviewStatusResultSchema, unstated);
  });
});
