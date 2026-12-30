/** Caller-approved adversarial pass input and its durable recording result. */
import { z } from "zod";
import { SlugSchema } from "../../../lib/kernel/index.js";
import { RecordVersionSchema } from "../../../lib/store/identity.js";
import { RemedySchema } from "../../../lib/store/refusal.js";
import { ReviewAdversarialActivitySchema, ReviewAdversarialPassHeaderShape, validateReviewAdversarialPassHeader } from "../../../lib/store/kinds/review/adversarial-pass/schema.js";
import { ReviewLaunchCriterionIdentitySchema } from "../../../lib/store/kinds/review/launch/criteria.js";
import { ReviewLaunchArtifactsSchema } from "../../../lib/store/kinds/review/launch/artifacts.js";
import { ReviewCommandHeaderShape, reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { GitObjectIdSchema } from "./gate-contract-v2-schema.js";
import { ReviewCopyInDiffSchema } from "./review-primitives.js";
import { refineCriteriaFindings, ReportedFindingSchema } from "./review-report-command-schema.js";

export const ReviewAdversarialRecordRequestSchema = z.strictObject({
  ...ReviewAdversarialPassHeaderShape, workUnit: SlugSchema, activity: ReviewAdversarialActivitySchema,
  launchId: z.uuid().optional(),
}).refine(value => value.launchId === undefined || value.activity === "criteria", {
  path: ["launchId"], message: "only a criteria pass can name a launch",
}).superRefine((value, context) => {
  validateReviewAdversarialPassHeader(value, context, value.launchId === undefined);
});
export type ReviewAdversarialRecordRequest = z.infer<typeof ReviewAdversarialRecordRequestSchema>;
export const CriteriaResponseProposalSchema = z.strictObject({
  launchId: z.uuid(),
  findings: z.array(ReportedFindingSchema),
  record: z.strictObject({
    rubric: ReviewAdversarialPassHeaderShape.rubric,
    pass: ReviewAdversarialPassHeaderShape.pass,
    stopReason: ReviewAdversarialPassHeaderShape.stopReason,
    overCapApproval: ReviewAdversarialPassHeaderShape.overCapApproval,
    report: ReviewAdversarialPassHeaderShape.report,
  }),
}).superRefine(({ findings }, context) => {
  refineCriteriaFindings(findings, (path, message) => { context.addIssue({ code: "custom", path, message }); });
});
export type CriteriaResponseProposal = z.infer<typeof CriteriaResponseProposalSchema>;

/** each criteria finding as its pass record keeps it: the decision, and one account of the fault, the answer and the evidence */
export function criteriaPassDispositions({ findings }: Pick<CriteriaResponseProposal, "findings">): ReviewAdversarialRecordRequest["dispositions"] {
  return findings.map(({ findingId, disposition, title, issue, recommendation, rationale }) =>
    ({ findingId, action: disposition, account: [title, issue, recommendation, rationale].join("\n\n") }));
}
/** a clean criteria read's result returned to the ask after it, before that ask's approval writes its record */
export const ReturnedCriteriaResultSchema = z.strictObject({
  schemaVersion: z.literal(1),
  launchId: z.uuid(),
  rubric: ReviewAdversarialPassHeaderShape.rubric,
  pass: ReviewAdversarialPassHeaderShape.pass,
  stopReason: ReviewAdversarialPassHeaderShape.stopReason,
  overCapApproval: ReviewAdversarialPassHeaderShape.overCapApproval,
  report: ReviewAdversarialPassHeaderShape.report,
});
export type ReturnedCriteriaResult = z.infer<typeof ReturnedCriteriaResultSchema>;
/** the publication act's input: the returned clean result and the Owner's approval of the ask that showed it */
export const PublicationCriteriaActSchema = ReturnedCriteriaResultSchema.extend({
  approval: z.strictObject({ approvedBy: ReviewAdversarialPassHeaderShape.approvedBy, approvedAt: ReviewAdversarialPassHeaderShape.approvedAt }),
});
export type PublicationCriteriaAct = z.infer<typeof PublicationCriteriaActSchema>;
const passIdentity = { launchId: z.uuid(), attemptId: z.string().min(1) };
export const EarlierCodePassSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...passIdentity, kind: z.literal("local"), design: ReviewLaunchArtifactsSchema.shape.design,
    comparison: z.strictObject({ diffBaseSha: GitObjectIdSchema, headSha: GitObjectIdSchema }).optional() }),
  z.strictObject({ ...passIdentity, kind: z.literal("hosted"), reviewCopyInDiff: ReviewCopyInDiffSchema }),
]);
export type EarlierCodePass = z.infer<typeof EarlierCodePassSchema>;

export const ReviewAdversarialRecordPayloadSchema = z.strictObject({
  key: z.strictObject({ activity: ReviewAdversarialActivitySchema, number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  version: RecordVersionSchema,
  criteriaReadScope: z.array(ReviewLaunchCriterionIdentitySchema).min(1).optional(),
  earlierCodePasses: z.array(EarlierCodePassSchema).min(1).optional(),
});
export const ReviewAdversarialRecordEnvelopeSchema = reviewCommandEnvelopeVariant(
  "review-adversarial-record", "recorded", "none", ReviewAdversarialRecordPayloadSchema,
);
export type ReviewAdversarialRecordEnvelope = z.infer<typeof ReviewAdversarialRecordEnvelopeSchema>;
export const ReviewAdversarialUnsupportedEnvelopeSchema = z.strictObject({
  ...ReviewCommandHeaderShape, mode: z.literal("review-adversarial-record"),
  error: z.strictObject({ code: z.literal("unsupported"), message: z.string().trim().min(1) }),
  remedy: RemedySchema,
});
