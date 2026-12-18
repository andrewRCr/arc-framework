/** the exact offer and Owner answer carried by an accepted stop */
import { z } from "zod";
import { OwnerIdentitySchema } from "../../../identity.js";
import { GitObjectIdSchema, ReviewCanonicalDigestSchema, ReviewIdentifierSchema } from
  "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { CompletedReviewPassCountSchema, ReviewPassSchema } from "../../../../../scripts/review-gate/core/review-pass.js";
import { ReviewLaunchPostPublicationFixesSchema } from "../launch/schema.js";

const findingIds = z.array(ReviewIdentifierSchema).min(1).refine(ids => new Set(ids).size === ids.length,
  "Each finding can be named once");
const FixSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("code"), dispositionSetId: ReviewCanonicalDigestSchema, findingIds }),
  z.strictObject({ kind: z.literal("criteria"), pass: ReviewPassSchema, findingIds }),
]);

export const AcceptedStopTermsSchema = z.strictObject({
  fixes: z.array(FixSchema),
  withdrawals: z.array(FixSchema),
  heldPass: ReviewCanonicalDigestSchema.optional(),
});

const PairSchema = z.strictObject({ headSha: GitObjectIdSchema, diffBaseSha: GitObjectIdSchema });
export const AcceptedStopOfferSchema = AcceptedStopTermsSchema.extend({
  repositoryId: ReviewIdentifierSchema,
  owner: OwnerIdentitySchema.refine(owner => owner.type === "work-item" && owner.uid !== undefined),
  vehicle: z.enum(["singleton", "errand"]),
  branch: ReviewIdentifierSchema,
  baseRef: ReviewIdentifierSchema,
  baseTipSha: GitObjectIdSchema,
  pair: PairSchema,
  passCount: CompletedReviewPassCountSchema,
});
export type AcceptedStopOffer = z.infer<typeof AcceptedStopOfferSchema>;

const ownerWords = z.string().refine(value => value.trim().length > 0, "Give the Owner's exact words");
export const AcceptedStopAnswerSchema = z.strictObject({ covers: ownerWords, reason: ownerWords,
  postPublicationFixes: ReviewLaunchPostPublicationFixesSchema.optional() });
export const AcceptedStopChoiceSchema = AcceptedStopAnswerSchema.extend({
  kind: z.literal("accepted-stop"),
  offer: AcceptedStopOfferSchema,
  pair: PairSchema,
});
