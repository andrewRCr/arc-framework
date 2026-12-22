/** store authority accompanying a committed changeset sizing result */
import { z } from "zod";
import { ReviewTargetSchema } from "./gate-contract-v2-schema.js";
import { ReviewDifferenceInputSchema } from "../../../lib/git/review-read-input.js";
import { OwnerIdentitySchema } from "../../../lib/store/identity.js";
import { ReviewLaunchArtifactsSchema } from "../../../lib/store/kinds/review/launch/artifacts.js";

const owner = OwnerIdentitySchema.refine(value => value.type === "work-item" && value.uid !== undefined);
const branch = z.string().min(1);

export const ReviewLaunchBasisSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("singleton"), owner, branch, artifacts: ReviewLaunchArtifactsSchema }),
  z.strictObject({ kind: z.literal("errand"), owner, branch }),
]);
export type ReviewLaunchBasis = z.infer<typeof ReviewLaunchBasisSchema>;

export const ReviewLaunchSizingBindingSchema = z.strictObject({
  headSha: ReviewTargetSchema.shape.headSha,
  repositoryId: ReviewTargetSchema.shape.repositoryId,
  basis: ReviewLaunchBasisSchema,
  reviewDifference: ReviewDifferenceInputSchema.optional(),
});
export type ReviewLaunchSizingBinding = z.infer<typeof ReviewLaunchSizingBindingSchema>;
