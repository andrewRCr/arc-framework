/** Evidence binding preserves diagnostics for a closed frontline window. */
import { expect, it, onTestFinished } from "vitest";
import { createReviewHarness } from "../../../../helpers/store/review-harness.js";
import { createReviewCheckout } from "../../../../helpers/store/review-checkout.js";
import { createHostedHandleFixture } from "../../../../fixtures/hosted-review.js";
import { localOutcome } from "../../../../fixtures/review-outcome.js";
import { createReviewCompositionContext } from "../../../../../src/scripts/review-gate/runtime/composition-context.js";

import { createRepositoryReviewResultReader } from "../../../../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { resolveEvidenceBoundReviewPolicy, resolveEvidenceBoundReviewPolicyContinuation } from "../../../../../src/scripts/review-gate/policy/review-policy-evidence.js";
import { ReviewPolicyCommandRequestSchema } from "../../../../../src/scripts/review-gate/policy/review-policy-driver.js";

it.each(["direct", "continuation"] as const)("retains the native closed-window diagnostic through %s evidence binding", async route => {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example"), checkout = await createReviewCheckout(h);
  onTestFinished(checkout.cleanup);
  const invocation = { ...checkout, workItem: primary.reference.owner };
  const { family, publisher } = createReviewCompositionContext(invocation);
  const target = createHostedHandleFixture({ repositoryId: projectId }).admission.reviewTarget;
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = localOutcome({ target }).requirement;
  const request = { schemaVersion: 1, lane: "frontline", frontlineActive: true,
    target: { repository: "owner/repo", pullRequest: 42, headSha: target.headSha },
    standardReview: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count }, completedPasses: 0, attempts: [] };
  const dependencies = { sources: ["coderabbit-cli"], maxPasses: 2, stateOffBranch: true as const,
    resultReader: createRepositoryReviewResultReader(publisher, invocation), dispositionStore: family.ports.dispositions,
    confirmTarget: async () => target };
  const result = route === "direct" ? await resolveEvidenceBoundReviewPolicy(request, dependencies)
    : await resolveEvidenceBoundReviewPolicyContinuation(request, { terminalResponsePerformed: false }, dependencies);
  expect(result).toMatchObject({ state: "skipped", payload: { reason: "phase-closed" },
    diagnostics: [{ code: "frontline-window-closed" }] });
  const { stateOffBranch: ignored, ...repository } = dependencies;
  void ignored;
  expect(await resolveEvidenceBoundReviewPolicy(request, repository)).toMatchObject({ state: "skipped",
    payload: { reason: "phase-closed" }, diagnostics: [{ code: "frontline-phase-closed" }] });
  expect(ReviewPolicyCommandRequestSchema.safeParse({ ...request, stateOffBranch: true }).success).toBe(false);
});
