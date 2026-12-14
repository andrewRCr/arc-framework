/** Stored frontline producer facts for history and response reads. */
import { createReviewHarness } from "../helpers/store/review-harness.js";
import { createReviewCheckout } from "../helpers/store/review-checkout.js";
import { createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { DeliveryReviewMemberVehicleSchema } from "../../src/lib/delivery/review-vehicle.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { type CanonicalDigest } from "../../src/lib/kernel/index.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { frontlineOutcome } from "./review-outcome.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { frontlineCleanOutcome } from "./stored-frontline/outcomes-and-decisions.js";

export async function seedNativeFrontlineOutcome(result: "clean" | "findings" = "findings", boundCandidateId?: CanonicalDigest) {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example"), checkout = await createReviewCheckout(h);
  try {
    const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
    const ports = bindNativeReviewPorts({ store: h.store, owner: primary.reference.owner,
      publisher, projectId: h.projectId });
    const saved = frontlineCleanOutcome.expected;
    const { targetId: _targetId, ...coordinates } = saved.target;
    void _targetId;
    const root = createReviewTarget({ ...coordinates, repositoryId: projectId });
    const target = createReviewTarget({ ...coordinates, repositoryId: projectId, kind: "delivery-member" });
    const member = DeliveryReviewMemberVehicleSchema.parse({ kind: "delivery-member", workUnitId: "example",
      planId: "123e4567-e89b-42d3-a456-426614174002", deliverableId: `sha256:${"7".repeat(64)}`, head: target.headSha });
    const { head: _head, ...lineage } = member;
    void _head;
    const outcome = ReviewOutcomeSchema.parse(result === "clean" ? JSON.parse(frontlineCleanOutcome.bytes) as unknown
      : frontlineOutcome({ target, lineage, responseBinding: { candidate: {
        workUnit: member.workUnitId, candidateId: boundCandidateId ?? `sha256:${"8".repeat(64)}`, target: root,
      }, deliveryMember: member }, findings: [{ findingId: "frontline-finding", severity: "minor",
        locus: "src/example.ts:2", evidenceUrlOrId: "frontline-finding", sourceOrdinal: 1 }] }));
    await ports.outcomes.create(outcome);
    return { ...checkout, primary, ports, outcome, member };
  } catch (error) { await checkout.cleanup(); throw error; }
}
