/** facts that settle the reads named by a review launch */
import { z } from "zod";
import { GitObjectIdSchema, ReviewCanonicalDigestSchema } from "./core/gate-contract-v2-schema.js";
import { AcceptedReviewRiskSchema, type AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { CodeBarSchema } from "./core/review-convergence.js";
import { LaterReviewSourceSchema } from "./policy/review-source-eligibility.js";
import { ReviewAdditionalPassJudgmentSchema } from "./policy/review-additional-pass.js";

const ReviewDifferenceShape = {
  trees: z.tuple([GitObjectIdSchema, GitObjectIdSchema]).readonly(),
  conflictedPaths: z.array(z.string()).readonly(),
  startingHeadSha: GitObjectIdSchema,
  currentHeadSha: GitObjectIdSchema,
};

export const ReviewComparisonSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("none") }),
  z.strictObject({ kind: z.literal("carries") }),
  z.strictObject({ kind: z.literal("difference"), ...ReviewDifferenceShape }),
  z.strictObject({ kind: z.literal("conflicted-reapplication"), ...ReviewDifferenceShape }),
  z.strictObject({ kind: z.literal("reconcile-first"), detail: z.string(), remedy: z.string() }),
  z.strictObject({
    kind: z.literal("could-not-run"),
    reason: z.enum(["unverified-endpoints", "base-unrelated", "ambiguous-merge-base", "git-failure",
      "merge-tree-write-tree-unsupported", "incomplete-history", "starting-point-lost"]),
    detail: z.string(),
    recovery: z.strictObject({ kind: z.enum(["retry", "repair", "new-starting-point"]), remedy: z.string() }),
  }),
]);

export const StandingAcceptedStopSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("holds"), decisionKey: ReviewCanonicalDigestSchema, risk: AcceptedReviewRiskSchema.optional() }),
  z.strictObject({ kind: z.literal("blocked"), decisionKey: ReviewCanonicalDigestSchema }),
  z.strictObject({ kind: z.literal("ended"), decisionKey: ReviewCanonicalDigestSchema,
    differenceKey: ReviewCanonicalDigestSchema, next: z.enum(["difference", "complete-pass"]) }),
  z.strictObject({ kind: z.literal("lost"), decisionKey: ReviewCanonicalDigestSchema }),
]);

const ClosureLookShape = { launchId: z.uuid(), headSha: GitObjectIdSchema };
const CriteriaReadBlockerSchema = z.strictObject({
  ...ClosureLookShape,
  kind: z.literal("criteria-read-unfinished"),
  remedy: z.string(),
});
const OwedCriteriaMarksBlockerSchema = CriteriaReadBlockerSchema.extend({
  kind: z.literal("criteria-marks-owed"),
});
const CriteriaLaunchBlockerSchema = CriteriaReadBlockerSchema.extend({
  launchId: ClosureLookShape.launchId.optional(),
  kind: z.literal("criteria-launch-required"),
});
const CodeFindingBlockerSchema = z.strictObject({
  ...ClosureLookShape,
  kind: z.literal("findings-undisposed"),
  producerId: z.string().min(1),
  remedy: z.string(),
});
const ResponseBlockerSchema = CodeFindingBlockerSchema.extend({
  kind: z.literal("response-unperformed"),
  dispositionSetId: ReviewCanonicalDigestSchema,
});
const CriteriaFixBlockerSchema = CriteriaReadBlockerSchema.extend({
  kind: z.enum(["criteria-fix-unperformed", "criteria-fix-read-owed"]),
  pass: z.number().int().positive(),
  findingIds: z.array(z.string()),
});
const PendingCodeBlockerSchema = CriteriaReadBlockerSchema.extend({
  kind: z.literal("code-read-pending"),
  requestId: ReviewCanonicalDigestSchema,
});
export const OpenCodeLookSchema = z.discriminatedUnion("kind", [
  PendingCodeBlockerSchema, CodeFindingBlockerSchema, ResponseBlockerSchema,
]);
export type OpenCodeLook = z.infer<typeof OpenCodeLookSchema>;
const OwedCodeBlockerSchema = CriteriaReadBlockerSchema.extend({
  launchId: ClosureLookShape.launchId.optional(),
  kind: z.enum(["code-read-owed", "code-reader-unavailable", "code-comparison-unavailable", "base-reconcile-owed"]),
  laterRead: LaterReviewSourceSchema.optional(),
});
const CodeFixReadSchema = z.strictObject({
  ...ClosureLookShape, dispositionSetId: ReviewCanonicalDigestSchema,
});
const CodeFixBlockerSchema = CodeFixReadSchema.extend({
  kind: z.literal("code-fix-read-owed"), remedy: z.string(), laterRead: LaterReviewSourceSchema.optional(),
  /** the approved fixes the read covers, which a stop in its place names */
  findingIds: z.array(z.string()).optional(),
});
const AdditionalPassBlockerSchema = CodeFindingBlockerSchema.extend({
  kind: z.literal("additional-pass-owed"),
  launchId: ClosureLookShape.launchId.optional(),
  decisionKey: ReviewCanonicalDigestSchema,
  producerId: CodeFindingBlockerSchema.shape.producerId.optional(),
  localAuthorization: ReviewAdditionalPassJudgmentSchema.optional(),
  /** the reader that can run a held pass whole; a pass approved before the hold existed names none */
  laterRead: LaterReviewSourceSchema.optional(),
});

export const ReviewClosureSchema = z.strictObject({
  blockers: z.array(z.discriminatedUnion("kind", [
    CriteriaReadBlockerSchema, CriteriaFixBlockerSchema, PendingCodeBlockerSchema, CodeFindingBlockerSchema,
    ResponseBlockerSchema, OwedCodeBlockerSchema, CodeFixBlockerSchema, AdditionalPassBlockerSchema, OwedCriteriaMarksBlockerSchema, CriteriaLaunchBlockerSchema,
  ])),
  retired: z.array(z.strictObject(ClosureLookShape)),
  cancelled: z.array(z.strictObject({ ...ClosureLookShape, operationId: z.string().min(1) })).optional(),
  comparison: ReviewComparisonSchema.optional(),
  creditedLook: z.strictObject({ producerId: z.string().min(1), headSha: GitObjectIdSchema, sourceId: z.string().min(1).optional() }).optional(),
  acceptedStop: StandingAcceptedStopSchema.optional(),
  codeBar: CodeBarSchema.optional(),
  owedOnPullRequest: z.union([
    z.strictObject({ ...ClosureLookShape, sources: z.array(z.string()).min(1) }),
    z.strictObject({ decisionKey: ReviewCanonicalDigestSchema, headSha: GitObjectIdSchema, sources: z.array(z.string()).min(1) }),
  ]).optional(),
  skippedCodeFixReads: z.array(CodeFixReadSchema.extend({ reason: z.enum(["review-off", "owner-accepted"]) })).optional(),
});
export type ReviewClosure = z.infer<typeof ReviewClosureSchema>;

/** the read a launch at this head owes on the pull request; a held pass is owed by no launch, and another head's launch owes none here */
export function launchOwedReadAt(owed: ReviewClosure["owedOnPullRequest"], headSha: string) {
  return owed !== undefined && "launchId" in owed && owed.headSha === headSha ? owed : undefined;
}

/** a blocker whose remedy is the base merge its caller is about to make */
export function waitsForBase(blocker: ReviewClosure["blockers"][number], comparison: ReviewClosure["comparison"]): boolean {
  return blocker.kind === "base-reconcile-owed" || (blocker.kind === "code-fix-read-owed"
    && comparison?.kind === "reconcile-first" && blocker.remedy === comparison.remedy);
}

export const ReviewProposalClosureSchema = ReviewClosureSchema.pick({ cancelled: true, codeBar: true });
export type ReviewProposalClosure = z.infer<typeof ReviewProposalClosureSchema>;

/** extract the decision carried by an accepted review at this landing */
export function standingAcceptedRisk(closure: ReviewClosure | undefined): AcceptedReviewRisk | undefined {
  const stop = closure?.acceptedStop;
  return stop?.kind === "holds" ? stop.risk : undefined;
}
