/** Review source identities and caller-owned source selections. */
import { z } from "zod";

const sourceIdPattern = "[a-z][a-z0-9]*(?:-[a-z0-9]+)*";

export const ReviewSourceIdSchema = z.string().regex(new RegExp(`^${sourceIdPattern}$`, "u"));
export const StandardReviewSourceIdSchema = z.string().regex(new RegExp(`^(?!coderabbit-cli$)${sourceIdPattern}$`, "u"), {
  error: issue => issue.input === "coderabbit-cli" ? "coderabbit-cli is no longer a review source" : undefined,
});

export const STANDARD_LANE_SKIP_MESSAGE = "skip invocation cannot be applied to the standard lane";

export const ReviewSourceInvocationSchema = z.strictObject({
  mode: z.literal("force"),
  sourceId: ReviewSourceIdSchema,
}).readonly();

export const StandardReviewSourceInvocationSchema = ReviewSourceInvocationSchema.unwrap().extend({
  mode: z.literal("force", { error: issue => issue.input === "skip" ? STANDARD_LANE_SKIP_MESSAGE : undefined }),
  sourceId: StandardReviewSourceIdSchema,
}).readonly();
