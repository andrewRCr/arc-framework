/** Advisory report judgments live outside canonical approved dispositions. */
import { z } from "zod";

export const ReviewFixTagSchema = z.strictObject({
  findingId: z.string().trim().min(1), tag: z.enum(["new-design", "local-correction"]),
});
export const ReviewFixTagsSchema = z.array(ReviewFixTagSchema);
export type ReviewFixTags = z.infer<typeof ReviewFixTagsSchema>;

const TRIGGERS_HELP = "`report.triggers` takes one `{ findingId, class }` for each verified finding and none for an unsupported "
  + "one; `class` is `seen`, `normal-use`, `unusual` or `contrived`.";

/** how a verified finding's case comes about, most likely first */
export const ReviewTriggerClassSchema = z.enum(["seen", "normal-use", "unusual", "contrived"]);
const ReviewTriggersSchema = z.array(z.strictObject({
  findingId: z.string().trim().min(1), class: ReviewTriggerClassSchema,
}), { error: `${TRIGGERS_HELP} Add it, then retry the same request.` });
export type ReviewTriggers = z.infer<typeof ReviewTriggersSchema>;

export const ReviewEarlierFindingSchema = z.strictObject({
  findingId: z.string().trim().min(1),
  producerId: z.string().trim().min(1),
  earlierFindingId: z.string().trim().min(1),
  /** an earlier look declined it, that reason still holds, and its code, trigger and grade are unchanged since */
  declineHolds: z.literal(true).optional(),
});
export type ReviewEarlierFinding = z.infer<typeof ReviewEarlierFindingSchema>;

export const ReviewFindingGroupSchema = z.strictObject({
  groupId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u),
  title: z.string().trim().min(1),
  read: z.enum(["criteria", "code"]),
  findingIds: z.array(z.string().trim().min(1)).min(1),
});
export type ReviewFindingGroup = z.infer<typeof ReviewFindingGroupSchema>;

/** print only these write-ups from the same request: finding labels or IDs, group IDs, or `all` */
export const ReviewWriteUpsSchema = z.array(z.string().trim().min(1)).min(1);

/** the rubric item a finding fails, in the rubric's own terms, or `none` with its reason */
export const RubricAnchorSchema = z.string().trim().min(1)
  .refine(value => !/^none[\s\p{P}\p{S}]*$/iu.test(value), "`none` requires its reason, as in `none: <why no rubric item covers it>`");
/** where a review stands across its looks */
export const TrendReadingSchema = z.enum(["baseline", "converging", "discovering", "sustained non-convergence"]);

export const ReviewReportInputSchema = z.strictObject({
  tags: ReviewFixTagsSchema,
  fails: z.array(z.strictObject({ findingId: z.string().trim().min(1), fails: RubricAnchorSchema })),
  triggers: ReviewTriggersSchema,
  earlierFindings: z.array(ReviewEarlierFindingSchema).min(1).optional(),
  groups: z.array(ReviewFindingGroupSchema).min(1).optional(),
  successorRecommendation: z.string().trim().min(1),
  reading: z.strictObject({ kind: TrendReadingSchema, rationale: z.string().trim().min(1) }),
});
export type ReviewReportInput = z.infer<typeof ReviewReportInputSchema>;
export const ReviewFixQuestionSchema = z.strictObject({ read: z.enum(["code", "criteria"]), findingId: z.string().min(1) });
export type ReviewFixQuestion = z.infer<typeof ReviewFixQuestionSchema>;
export const ReviewFixAnswerSchema = ReviewFixQuestionSchema.extend({ shippedOutcomeChanged: z.boolean(), addsDeferral: z.boolean() });
export type ReviewFixAnswer = z.infer<typeof ReviewFixAnswerSchema>;

/** A recoverable mismatch between report notes and canonical finding identities. */
export class ReviewReportInputError extends Error {
  readonly code = "invalid-input";
  constructor(readonly correction: string) {
    super(correction);
    this.name = "ReviewReportInputError";
  }
}

/** require that the presentation identifies every member of a set once */
export function requireExactIdentities(
  field: string, expected: readonly string[], entries: readonly { findingId: string }[], help?: string,
): void {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.findingId, (counts.get(entry.findingId) ?? 0) + 1);
  const wanted = new Set(expected);
  const missing = expected.filter(identity => !counts.has(identity));
  const extra = [...counts.keys()].filter(identity => !wanted.has(identity));
  const duplicate = [...counts.entries()].filter(([, count]) => count > 1).map(([identity]) => identity);
  if (missing.length === 0 && extra.length === 0 && duplicate.length === 0) return;
  const detail = [missing.length === 0 ? "" : `missing: ${missing.join(", ")}`,
    extra.length === 0 ? "" : `extra: ${extra.join(", ")}`,
    duplicate.length === 0 ? "" : `duplicate: ${duplicate.join(", ")}`].filter(Boolean).join("; ");
  throw new ReviewReportInputError(`Correct ${field} (${detail}). Supply exactly one entry for each required finding `
    + `identity, remove extra and duplicate entries, then retry the same response request.${help === undefined ? "" : ` ${help}`}`);
}

/** Check fix tags against exactly the canonical set's FIX findings. */
export function validateReviewFixTags(
  findings: readonly { findingId: string; disposition: "fix" | "defer" | "reject" }[],
  tags: ReviewFixTags,
): void {
  requireExactIdentities("tags", findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId), tags);
}

/** check each report's tags, rubric anchors and trigger classes without adding them to the canonical disposition set */
export function validateReviewReportInput(
  findings: readonly { findingId: string; disposition: "fix" | "defer" | "reject"; sourceVerification: "verified" | "not-supported" }[],
  report: ReviewReportInput,
): void {
  validateReviewFixTags(findings, report.tags);
  requireExactIdentities("report.fails", findings.map(finding => finding.findingId), report.fails);
  requireExactIdentities("report.triggers", findings.filter(finding => finding.sourceVerification === "verified")
    .map(finding => finding.findingId), report.triggers, TRIGGERS_HELP);
}
