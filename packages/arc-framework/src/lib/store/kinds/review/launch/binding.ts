/** head-bound review vehicle identities shared by launches and evidence */
import { z } from "zod";
import { SlugSchema } from "../../../../kernel/schema/slug.js";
import { GitObjectIdSchema } from "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { StoredUidSchema } from "../../../identity.js";

/** the exact design-unit generation and head a singleton read concerns */
export const SingletonReviewBindingSchema = z.strictObject({
  workUnit: SlugSchema,
  uid: StoredUidSchema,
  headSha: GitObjectIdSchema,
});

/** the committed head and explicit vehicle of a launch */
export const ReviewLaunchBindingSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("errand"), headSha: GitObjectIdSchema }),
  z.strictObject({ kind: z.literal("singleton"), singleton: SingletonReviewBindingSchema }),
]);
