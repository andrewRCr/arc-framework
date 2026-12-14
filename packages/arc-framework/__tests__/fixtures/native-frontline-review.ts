/** Stored frontline producer facts for history and response reads. */
import { createReviewHarness } from "../helpers/store/review-harness.js";
import { createReviewCheckout } from "../helpers/store/review-checkout.js";
import { createFrontlineMappingFixture } from "./review-mapping.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { canonicalDigest, type CanonicalDigest } from "../../src/lib/kernel/index.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { frontlineOutcome, frontlineOutcomeFromFixture } from "./review-outcome.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { createNativeConditionalAdmissionFixture } from "./native-conditional-pass.js";
import { frontlineCleanOutcome } from "./stored-frontline/outcomes-and-decisions.js";

export async function seedNativeFrontlineOutcome(result: "clean" | "findings" = "findings", boundCandidateId?: CanonicalDigest) {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example"), checkout = await createReviewCheckout(h);
  try {
    const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
    const ports = bindNativeReviewPorts({ store: h.store, owner: primary.reference.owner,
      publisher, projectId: h.projectId });
    const { fixture } = await createFrontlineMappingFixture(projectId, result, boundCandidateId);
    const outcome = ReviewOutcomeSchema.parse(result === "clean"
      ? JSON.parse(frontlineCleanOutcome.bytes) as unknown
      : frontlineOutcomeFromFixture(fixture));
    await ports.outcomes.create(outcome);
    return { ...checkout, primary, fixture, ports, outcome };
  } catch (error) { await checkout.cleanup(); throw error; }
}

export async function seedFrontlineConditionalWindow(perform: boolean) {
  return createNativeConditionalAdmissionFixture("frontline", perform,
    { kind: "candidate", candidateId: canonicalDigest({ candidate: "conditional-review" }) }, 1);
}

export async function seedCompletedFrontlinePass(h: Awaited<ReturnType<typeof seedFrontlineConditionalWindow>>) {
  const outcome = ReviewOutcomeSchema.parse({ ...frontlineOutcome({ target: h.target, lineage: h.f.outcome.lineage,
    logicalPass: h.f.input.capture.nextPass }), admittedBy: h.authorizationId });
  await h.f.input.outcomes.create(outcome);
}
