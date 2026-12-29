/** immutable inputs for one review launch */
import { z } from "zod";
import type { AdmittedHostedReviewRequest } from "../../../../git/hosted-review-starting-point.js";
import { ReviewFindingIdentitySchema } from "../../../../../scripts/review-gate/core/finding-records.js";
import { GitObjectIdSchema, ReviewIdentifierSchema } from "../../../../../scripts/review-gate/core/gate-contract-v2-schema.js";
import { StandardReviewSourceIdSchema } from "../../../../../scripts/review-gate/policy/review-source-id.js";
import { CanonicalDigestSchema } from "../../../../kernel/index.js";
import { ReviewPassSchema } from "../../../../../scripts/review-gate/core/review-pass.js";
import { ReviewLaunchArtifactsSchema } from "./artifacts.js";
import { ReviewLaunchBindingSchema } from "./binding.js";
import { ReviewLaunchCriterionSchema } from "./criteria.js";
import { OrderedLocalReadSchema } from "../../../../git/review-read-input.js";

const ReviewLaunchReadSkipSchema = z.strictObject({
  read: z.enum(["criteria", "code"]),
  reason: z.enum(["review-off", "no-reader", "owner-accepted"]),
});
export type ReviewLaunchReadSkip = z.infer<typeof ReviewLaunchReadSkipSchema>;

const codeRead = { requestId: CanonicalDigestSchema, logicalPass: ReviewPassSchema, heldPass: CanonicalDigestSchema.optional() };
const AdmittedHostedReviewRequestSchema = z.strictObject({
  headSha: GitObjectIdSchema,
  admittedBase: ReviewIdentifierSchema,
  earlierStartingPoint: z.strictObject({ diffBaseSha: GitObjectIdSchema, headSha: GitObjectIdSchema }).nullable(),
  observation: z.strictObject({
    baseTipSha: GitObjectIdSchema, mergeBaseSha: GitObjectIdSchema, pullRequestBase: ReviewIdentifierSchema,
  }),
}) satisfies z.ZodType<AdmittedHostedReviewRequest>;
const ReviewLaunchCodeReadSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...codeRead, kind: z.literal("local"), baseTipSha: GitObjectIdSchema,
    retryGeneration: z.number().int().nonnegative(), orderedRead: OrderedLocalReadSchema.nullable() }),
  z.strictObject({ ...codeRead, kind: z.literal("hosted"), retryGeneration: z.literal(0), admission: AdmittedHostedReviewRequestSchema }),
]);
export type ReviewLaunchCodeRead = z.infer<typeof ReviewLaunchCodeReadSchema>;

const header = {
  schemaVersion: z.literal(1),
  id: z.uuid(),
  repositoryId: ReviewIdentifierSchema,
  recordedAt: z.iso.datetime({ offset: true }),
  skippedReads: z.array(ReviewLaunchReadSkipSchema).min(1).refine(entries =>
    new Set(entries.map(entry => entry.read)).size === entries.length, "Each skipped read can have one reason").optional(),
  owedCodeRead: z.strictObject({ sources: z.array(StandardReviewSourceIdSchema).min(1) }).optional(),
  codeRead: ReviewLaunchCodeReadSchema.optional(),
  supersedes: z.uuid().optional(),
};
const [errand, singleton] = ReviewLaunchBindingSchema.options;

export const ReviewLaunchPostPublicationFixesSchema = z.array(z.strictObject({
  fixId: ReviewFindingIdentitySchema,
  shippedOutcomeChanged: z.boolean(),
  addsDeferral: z.boolean(),
})).min(1).refine(answers => new Set(answers.map(answer => answer.fixId)).size === answers.length,
  "Each post-publication fix must have one answer");

export const CriteriaPassNumberSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const criteriaObservation = { baseTipSha: GitObjectIdSchema, diffBaseSha: GitObjectIdSchema };
const CriteriaReadSchema = z.strictObject({ ...criteriaObservation, fixesOf: CriteriaPassNumberSchema.optional() });
const criteriaFixSelection = {
  pass: CriteriaPassNumberSchema,
  findingIds: z.array(z.string().trim().min(1)).min(1).refine(ids => new Set(ids).size === ids.length,
    "Each approved criteria fix can be named once"),
};
export const CriteriaFixSelectionSchema = z.strictObject(criteriaFixSelection);
const ReviewFixRoundApprovalSchema = z.strictObject({
  codeDispositionSetId: CanonicalDigestSchema.optional(),
  criteria: CriteriaFixSelectionSchema.optional(),
}).refine(approval => approval.codeDispositionSetId !== undefined || approval.criteria !== undefined,
  "A fix round names a code or criteria approval");
export type ReviewFixRoundApproval = z.infer<typeof ReviewFixRoundApprovalSchema>;

const CriteriaFixWitnessSchema = z.strictObject({
  ...criteriaFixSelection, ...criteriaObservation, readHeadSha: GitObjectIdSchema,
});
export type CriteriaFixWitness = z.infer<typeof CriteriaFixWitnessSchema>;

export const ReviewLaunchCriteriaMarkingSchema = z.enum(["carried", "re-mark-after-read", "re-mark-required", "re-marked", "accepted-unconfirmed"]);

export const ReviewLaunchSchema = z.union([
  z.strictObject({ ...header, binding: errand }),
  z.strictObject({ ...header, binding: singleton, artifacts: ReviewLaunchArtifactsSchema,
    criteria: z.array(ReviewLaunchCriterionSchema), postPublicationFixes: ReviewLaunchPostPublicationFixesSchema.optional(),
    fixRoundApproval: ReviewFixRoundApprovalSchema.optional(),
    criteriaMarking: ReviewLaunchCriteriaMarkingSchema.optional(),
    criteriaRead: CriteriaReadSchema.optional(), criteriaFixWitness: CriteriaFixWitnessSchema.optional() }),
]);
export type ReviewLaunch = z.infer<typeof ReviewLaunchSchema>;

/** decode a launch with the diagnostic retained for the registry */
export function decodeReviewLaunch(content: string): { success: true; data: ReviewLaunch } | { success: false; error: string } {
  try {
    const parsed = ReviewLaunchSchema.safeParse(JSON.parse(content));
    return parsed.success ? parsed : { success: false, error: z.prettifyError(parsed.error) };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
