/** the results a design unit's checkpoint gives once it has run the base merge it planned */
import { z } from "zod";
import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { MergedBaseResultSchema } from "../base/merge.js";
import { OverlappingReconcileSchema, performedReconcile, type ReconcilePlan } from "../base/reconcile-measure.js";
import { approvalAskedAgain, CHECKPOINT_PRODUCER, CheckpointApprovalAskedAgainSchema } from "./merge-approval-measure.js";
import { CheckpointReviewFactsSchema } from "./checkpoint-review-facts.js";
import { SpineRemedySchema, checkpointResumeArgv, spineRemedy, type SpineRemedy } from "./spine-refusal.js";

const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);
const DetailSchema = z.string().trim().min(1).max(4_096);
const ArgvSchema = z.array(z.string().min(1)).min(1);
const CoordinatesSchema = z.strictObject({
  observedBaseOid: ObjectIdSchema.nullable(),
  observedHeadOid: ObjectIdSchema.nullable(),
});
const Base = {
  schemaVersion: z.literal(1),
  mode: z.literal("integrate-checkpoint"),
  workUnit: SlugSchema,
  reviewFacts: CheckpointReviewFactsSchema.optional(),
  detail: DetailSchema,
  coordinates: CoordinatesSchema,
};

/** the planned merge is made and not yet pushed: its check, its review and its push come before a fresh checkpoint */
export const CheckpointReconciledResultSchema = z.strictObject({
  ...Base,
  state: z.literal("reconciled"),
  nextAction: z.literal("run-quality-gates"),
  overlappingReconcile: OverlappingReconcileSchema.optional(),
  approvalAskedAgain: CheckpointApprovalAskedAgainSchema.optional(),
  payload: z.strictObject({
    expectedBase: ObjectIdSchema,
    expectedHead: ObjectIdSchema,
    mergedHead: ObjectIdSchema,
    dependencyChange: MergedBaseResultSchema.shape.dependencyChange,
    /** `made` by this run, or `unpublished`: made by an earlier one and not pushed yet */
    merge: z.enum(["made", "unpublished"]),
    /** the steps in order: the check at the merged head, its review before the push, and the checkpoint once pushed */
    release: z.strictObject({ check: ArgvSchema, review: ArgvSchema, reenter: ArgvSchema }),
  }),
});
export type CheckpointReconciledResult = z.infer<typeof CheckpointReconciledResultSchema>;

/** the planned pair moved under the merge, so the plan is read again before anything merges */
export const CheckpointReplanResultSchema = z.strictObject({
  ...Base,
  state: z.literal("replan-required"),
  nextAction: z.literal("rerun-checkpoint"),
  reason: z.enum(["base-moved", "head-moved", "head-contained-by-base", "skipped-clean"]),
  remedy: SpineRemedySchema,
  payload: z.strictObject({ expectedBase: ObjectIdSchema, expectedHead: ObjectIdSchema }),
});
export type CheckpointReplanResult = z.infer<typeof CheckpointReplanResultSchema>;

/** what a checkpoint's own merge of the planned pair establishes */
export interface CheckpointMergeFacts {
  readonly expectedBase: string;
  readonly expectedHead: string;
  readonly mergedHead: string;
  readonly dependencyChange: CheckpointReconciledResult["payload"]["dependencyChange"];
  readonly merge: CheckpointReconciledResult["payload"]["merge"];
  /** the rule and overlap of the plan this run merged by; a merge found already made carries none */
  readonly plan?: ReconcilePlan;
}

const UNPLANNED = "This run found the merge already made and not pushed, by an earlier checkpoint or by hand, and Git keeps "
  + "no plan with it, so the overlap is not observed here. A checkpoint's own merge carried it under this identity.";

/** the two landing counts a merge of the planned pair carries */
function reconcileCounts(workUnit: string, facts: CheckpointMergeFacts) {
  const { expectedBase, expectedHead, mergedHead } = facts;
  return {
    overlappingReconcile: performedReconcile(CHECKPOINT_PRODUCER, { base: expectedBase, head: expectedHead, mergedHead },
      facts.merge === "made" ? facts.plan : undefined, UNPLANNED),
    // a merge refusal that sent an approval here counted its re-ask already, and a first checkpoint follows no approval
    approvalAskedAgain: approvalAskedAgain(CHECKPOINT_PRODUCER, { workUnit, approvedHead: expectedHead }, { unavailable:
      `The merge moved the head from ${expectedHead} to ${mergedHead}. The checkpoint reads no approval; where a merge `
      + "refusal sent one here, that merge counted the re-ask under its checkpoint handle." }),
  };
}

/** the merged head's check, with the reinstall a changed lockfile needs first */
export function reconciledCheckRemedy(facts: Pick<CheckpointMergeFacts, "expectedHead" | "dependencyChange">):
{ invariant: string; correction: string; argv: string[] } {
  return {
    invariant: "The observed base is merged into the head, which is not pushed yet.",
    correction: facts.dependencyChange === null ? "Check the merged head" : "Reinstall dependencies, then check the merged head",
    argv: ["arc", "check", "new-head", "--from", facts.expectedHead],
  };
}

/** compose the result for a merge this checkpoint made, or found made and not yet pushed */
export function reconciledCheckpointResult(workUnit: string, facts: CheckpointMergeFacts): CheckpointReconciledResult {
  const review = ["arc", "review", "pre-publication", workUnit];
  const made = facts.merge === "made" ? "The checkpoint merged" : "An earlier checkpoint merged";
  return CheckpointReconciledResultSchema.parse({
    schemaVersion: 1, mode: "integrate-checkpoint", workUnit,
    detail: `${made} the observed base ${facts.expectedBase} into ${facts.expectedHead} as ${facts.mergedHead}, which is not `
      + `pushed. ${facts.dependencyChange === null ? "" : `${facts.dependencyChange.detail} `}Check the merged head, review it `
      + `with \`${review.join(" ")}\` before its push, push it under the push interlock, then re-run the checkpoint.`,
    coordinates: { observedBaseOid: facts.expectedBase, observedHeadOid: facts.mergedHead },
    state: "reconciled", nextAction: "run-quality-gates", ...reconcileCounts(workUnit, facts),
    payload: { expectedBase: facts.expectedBase, expectedHead: facts.expectedHead, mergedHead: facts.mergedHead,
      dependencyChange: facts.dependencyChange, merge: facts.merge,
      release: { check: reconciledCheckRemedy(facts).argv, review, reenter: [...checkpointResumeArgv(workUnit)] } },
  });
}

const REPLAN_DETAILS: Record<CheckpointReplanResult["reason"], string> = {
  "base-moved": "The configured base moved again before the planned merge.",
  "head-moved": "The local head moved before the planned merge.",
  "head-contained-by-base": "The refreshed base already contains the head.",
  "skipped-clean": "The head already contains the planned base.",
};

function replanRemedy(workUnit: string, reason: CheckpointReplanResult["reason"]): SpineRemedy {
  return reason === "head-moved"
    ? spineRemedy("The planned merge extends the head the checkpoint observed.",
      "Return the checkout to the published head, or publish the new head under the push interlock, then re-run",
      checkpointResumeArgv(workUnit))
    : spineRemedy("The planned merge appends the base the checkpoint observed.",
      "Re-run the checkpoint, which plans against the base it observes then", checkpointResumeArgv(workUnit));
}

/** compose the stop for a planned pair that moved again after one fresh plan */
export function replanCheckpointResult(workUnit: string, input: {
  reason: CheckpointReplanResult["reason"]; expectedBase: string; expectedHead: string;
  actualBase?: string | null; actualHead?: string | null;
}): CheckpointReplanResult {
  return CheckpointReplanResultSchema.parse({
    schemaVersion: 1, mode: "integrate-checkpoint", workUnit, state: "replan-required", nextAction: "rerun-checkpoint",
    reason: input.reason, detail: REPLAN_DETAILS[input.reason],
    coordinates: { observedBaseOid: input.actualBase ?? input.expectedBase, observedHeadOid: input.actualHead ?? input.expectedHead },
    remedy: replanRemedy(workUnit, input.reason),
    payload: { expectedBase: input.expectedBase, expectedHead: input.expectedHead },
  });
}

/**
 * the stop for a base merge Git cannot make by itself, which the session makes by hand and the checkpoint reads.
 *
 * whether the resolution is a design question is the session's to judge, so the remedy states the whole condition under
 * which the commit needs no approval, and the Owner's place everywhere else.
 */
export function handMergeRemedy(workUnit: string, baseOid: string): SpineRemedy {
  return spineRemedy("The planned base merge conflicts, so it is made by hand and read before its push.",
    `Merge ${baseOid} into the branch without rebasing, resolving the named paths. Commit it without the Owner's approval only where `
    + "the design unit's review has settled, the host's admission evidence is complete and the resolution is not a design question, "
    + "and show the Owner the resolution before the commit otherwise. Then re-run", checkpointResumeArgv(workUnit));
}
