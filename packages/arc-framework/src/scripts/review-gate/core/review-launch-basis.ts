/** store authority accompanying a committed changeset sizing result */
import { z } from "zod";
import { OwnerIdentitySchema } from "../../../lib/store/identity.js";
import { ReviewLaunchArtifactsSchema } from "../../../lib/store/kinds/review/launch/artifacts.js";

const owner = OwnerIdentitySchema.refine(value => value.type === "work-item" && value.uid !== undefined);
const branch = z.string().min(1);

export const ReviewLaunchBasisSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("singleton"), owner, branch, artifacts: ReviewLaunchArtifactsSchema }),
  z.strictObject({ kind: z.literal("errand"), owner, branch }),
]);
export type ReviewLaunchBasis = z.infer<typeof ReviewLaunchBasisSchema>;
