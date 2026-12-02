/** Actual admitted frontline execution over portable facts and checkout-local pending storage. */
import { createReviewHarness } from "../helpers/store/review-harness.js";
import { createReviewCheckout } from "../helpers/store/review-checkout.js";
import { createFrontlineMappingFixture } from "./review-mapping.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { recordLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { executeFrontlineRun } from "../../src/scripts/review-gate/policy/frontline-operation.js";
import type { CanonicalDigest } from "../../src/lib/kernel/index.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";

export async function nativeFrontlineReview(result: "clean" | "findings" = "findings", boundCandidateId?: CanonicalDigest) {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example"), checkout = await createReviewCheckout(h);
  try {
    const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
    const ports = bindNativeReviewPorts({ store: h.store, owner: primary.reference.owner,
      publisher, projectId: h.projectId });
    const { inFlight: operations, outcomes } = ports;
    const { fixture } = await createFrontlineMappingFixture(projectId, result, boundCandidateId);
    const { admission } = fixture;
    await recordLaneAttempt(operations, { lane: "frontline", repositoryId: projectId, changeRequestId: null,
      headSha: admission.target.headSha, lineage: admission.lineage, logicalPass: admission.logicalPass,
      retryGeneration: admission.retryGeneration, attemptId: admission.operationId,
      sourceId: fixture.outcomeRecord.sourceIdentity, outcome: "pending", consumedPass: false,
      frontline: { admission, effectiveCoverage: null }, now: "2026-10-20T12:00:00Z" });
    return { ...checkout, primary, publisher, outcomes, operations, fixture, ports };
  } catch (error) { await checkout.cleanup(); throw error; }
}

/** Complete a stored frontline run through the run command's immutable outcome writer. */
export async function completeNativeFrontlineReview(h: Awaited<ReturnType<typeof nativeFrontlineReview>>) {
  const { admission, outcomeRecord } = h.fixture;
  await executeFrontlineRun({ operationStore: h.operations, outcomes: h.outcomes,
    withOperationLock: async (_id, _wait, action) => action(),
    execute: async () => ({ outcome: outcomeRecord.outcome, executableIdentity: outcomeRecord.executableIdentity }),
    now: () => "2026-10-20T12:01:00Z" }, { admission, responseBinding: outcomeRecord.responseBinding, lockWaitMs: 1 });
  const stored = await h.outcomes.read(admission.operationId);
  if (stored === null) throw new Error("Expected the completed frontline outcome");
  return stored.value;
}
