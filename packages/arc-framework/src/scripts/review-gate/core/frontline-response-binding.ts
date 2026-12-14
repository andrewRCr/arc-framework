/** Candidate authority retained for a frontline review of one private delivery member. */

import type { z } from "zod";

import { DeliveryReviewMemberVehicleSchema } from "../../../lib/delivery/review-vehicle.js";
import { StoredFrontlineResponseBindingSchema } from "../../../lib/store/kinds/review/stored-frontline.js";
import { ReviewTargetSchema, type ReviewTarget } from "./gate-contract-v2-schema.js";

/** Trusted durable binding after the public coordinates have been re-derived locally. */
export const BoundFrontlineResponseBindingSchema = StoredFrontlineResponseBindingSchema.safeExtend({
  candidate: StoredFrontlineResponseBindingSchema.shape.candidate.extend({ target: ReviewTargetSchema }),
  deliveryMember: DeliveryReviewMemberVehicleSchema,
});
export type BoundFrontlineResponseBinding = z.infer<typeof BoundFrontlineResponseBindingSchema>;

/**
 * Check whether one reviewed target is the private delivery member named by a durable response binding.
 *
 * @param target - Exact target recorded by the frontline outcome.
 * @param binding - Root Candidate and private-member binding retained for response settlement.
 * @returns Whether the outcome target and binding describe the same repository, base, and member head.
 */
export function frontlineResponseBindingMatchesTarget(
  target: ReviewTarget,
  binding: BoundFrontlineResponseBinding,
): boolean {
  return target.kind === "delivery-member"
    && target.repositoryId === binding.candidate.target.repositoryId
    && target.baseRef === binding.candidate.target.baseRef
    && target.headSha === binding.deliveryMember.head;
}
