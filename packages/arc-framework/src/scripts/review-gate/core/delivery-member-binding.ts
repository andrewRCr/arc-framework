/** Root Candidate and selected member coordinates for a delivery review. */

import { z } from "zod";

import { DeliveryReviewMemberVehicleSchema } from "../../../lib/delivery/review-vehicle.js";
import { SlugSchema } from "../../../lib/kernel/schema/slug.js";
import { GitObjectIdSchema, ReviewCanonicalDigestSchema } from "./gate-contract-v2-schema.js";

export const CandidateIdentitySchema = z.strictObject({
  workUnit: SlugSchema,
  candidateId: ReviewCanonicalDigestSchema,
});

/** Public binding projected by pre-publication review for a private delivery member. */
export const DeliveryMemberBindingSchema = z.strictObject({
  candidate: CandidateIdentitySchema.extend({ head: GitObjectIdSchema }),
  deliveryMember: DeliveryReviewMemberVehicleSchema,
}).superRefine((binding, context) => {
  if (binding.candidate.workUnit !== binding.deliveryMember.workUnitId) {
    context.addIssue({
      code: "custom",
      path: ["deliveryMember", "workUnitId"],
      message: "must match the bound Candidate design unit",
    });
  }
});
export type DeliveryMemberBinding = z.infer<typeof DeliveryMemberBindingSchema>;
