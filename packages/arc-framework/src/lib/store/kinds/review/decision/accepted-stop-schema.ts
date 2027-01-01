/** the exact offer and Owner answer carried by an accepted stop */
import { z } from "zod";
import { OwnerIdentitySchema } from "../../../identity.js";
import { ReviewFindingIdentitySchema } from "../../../../../scripts/review-gate/core/finding-records.js";
import { GitObjectIdSchema, ReviewCanonicalDigestSchema, ReviewIdentifierSchema } from
  "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { CompletedReviewPassCountSchema, ReviewPassSchema } from "../../../../../scripts/review-gate/core/review-pass.js";
import { ReviewLaunchPostPublicationFixesSchema } from "../launch/schema.js";
import { ReviewLaunchCriterionIdentitySchema } from "../launch/criteria.js";

const findingIds = z.array(ReviewFindingIdentitySchema).min(1).refine(ids => new Set(ids).size === ids.length,
  "Each finding can be named once");
const FixSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("code"), dispositionSetId: ReviewCanonicalDigestSchema, findingIds }),
  z.strictObject({ kind: z.literal("criteria"), pass: ReviewPassSchema, findingIds }),
]);

const unaskedFixes = z.array(ReviewFindingIdentitySchema).min(1).refine(ids => new Set(ids).size === ids.length,
  "Each fix can be named once").describe("Fixes made after publication that no finding asked for, each by the fixId of its "
  + "two answers. The stop ends the criteria read of each one it names.");

export const AcceptedStopTermsSchema = z.strictObject({
  fixes: z.array(FixSchema),
  withdrawals: z.array(FixSchema),
  heldPass: ReviewCanonicalDigestSchema.optional(),
  unaskedFixes: unaskedFixes.optional(),
});
export type AcceptedStopTerms = z.infer<typeof AcceptedStopTermsSchema>;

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
  unconfirmedCriteria: z.array(ReviewLaunchCriterionIdentitySchema).optional(),
});

export const acceptedStopDisclosure = { laterHostedFindings: "excluded", anotherCompletePass: "available" } as const;
export const AcceptedStopDisclosureSchema = z.strictObject({
  laterHostedFindings: z.literal(acceptedStopDisclosure.laterHostedFindings),
  anotherCompletePass: z.literal(acceptedStopDisclosure.anotherCompletePass),
});

export const AcceptedReviewRiskSchema = AcceptedStopDisclosureSchema.extend({
  outcome: z.literal("accepted-risk"),
  decisionKey: ReviewCanonicalDigestSchema,
  acceptedPassCount: CompletedReviewPassCountSchema,
  covers: ownerWords,
  reason: ownerWords,
  fixes: AcceptedStopTermsSchema.shape.fixes,
  withdrawals: AcceptedStopTermsSchema.shape.withdrawals,
  unaskedFixes: AcceptedStopTermsSchema.shape.unaskedFixes,
  unconfirmedCriteria: AcceptedStopChoiceSchema.shape.unconfirmedCriteria,
  criteriaMarks: z.literal("accepted-unconfirmed").optional(),
});
export type AcceptedReviewRisk = z.infer<typeof AcceptedReviewRiskSchema>;

/** render the accepted review outcome and the future review options */
export function describeAcceptedReviewRisk(risk: AcceptedReviewRisk): string {
  const criteria = risk.unconfirmedCriteria?.map(({ locus }) => locus) ?? [];
  const withdrawn = risk.withdrawals.flatMap(({ findingIds }) => findingIds);
  return [
    `Owner accepted review risk. ${risk.reason}`,
    ...(risk.criteriaMarks !== undefined && criteria.length === 0 ? ["Criteria marks are retained as accepted unconfirmed."] : []),
    ...(criteria.length === 0 ? [] : [`Criteria accepted unconfirmed — ${criteria.join(", ")}.`]),
    ...(risk.unaskedFixes === undefined ? [] : [`This stop waives the criteria read of these fixes — ${risk.unaskedFixes.join(", ")}.`]),
    ...(withdrawn.length === 0 ? [] : [`Withdrawn fixes — ${withdrawn.join(", ")}.`]),
    "Later hosted findings stay on the pull request, outside this review. Another complete pass is available.",
  ].join("\n");
}
