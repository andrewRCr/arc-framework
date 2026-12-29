/** a settled review status names the checkpoint a design unit's own branch lands through, and nothing for a stack member */
import { describe, expect, it } from "vitest";
import { DeliveryReviewMemberVehicleSchema } from "../../../../src/lib/delivery/review-vehicle.js";
import {
  composeDeliveryReviewObligation,
  resolveReviewStatus,
  type ReviewStatusObservation,
  type ReviewStatusPort,
} from "../../../../src/scripts/review-gate/status.js";

const oid = (character: string): string => character.repeat(40);
const target = { repository: "owner/repo", headRef: "feat/example", headSha: oid("a") };

function port(overrides: Partial<ReviewStatusObservation> = {}): ReviewStatusPort {
  return {
    observe: () => Promise.resolve({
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

/** a delivery plan whose one member is discharged */
function dischargedDelivery() {
  const vehicle = DeliveryReviewMemberVehicleSchema.parse({ kind: "delivery-member",
    planId: "123e4567-e89b-12d3-a456-426614174000", deliverableId: `sha256:${"c".repeat(64)}`, workUnitId: "example",
    head: oid("c") });
  return composeDeliveryReviewObligation({
    targets: [{ repository: "owner/repo", pullRequest: 41, headSha: vehicle.head, vehicle, position: 1, memberCount: 1,
      chunkKey: "member-1", title: "Member 1" }],
    discharges: [{ discharged: true, detail: "member discharged", nextSource: null, completedPasses: 0, completePasses: 0,
      passCeiling: 2, attemptHistory: [] }],
  });
}

describe("a settled review status's continuation", () => {
  it("names the checkpoint for a design unit's own branch", async () => {
    await expect(resolveReviewStatus({ target }, port({ workUnitId: "example", singletonWorkUnitId: "example" })))
      .resolves.toMatchObject({ state: "settled", nextAction: "continue-reconcile",
        continuation: { argv: ["arc", "integrate", "checkpoint", "example"] } });
  });

  it("names nothing for a discharged delivery plan, whose reconcile names its own next step", async () => {
    const settled = await resolveReviewStatus({ target }, port({ workUnitId: "example", routedObligation: dischargedDelivery() }));
    expect(settled).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
    expect(settled).not.toHaveProperty("continuation");
  });

  it("names nothing where the target names no design unit's own branch", async () => {
    for (const observed of [{}, { workUnitId: "example" }]) {
      const settled = await resolveReviewStatus({ target }, port(observed));
      expect(settled).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
      expect(settled).not.toHaveProperty("continuation");
    }
  });
});
