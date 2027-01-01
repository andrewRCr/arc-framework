/** exact Errand base reconciliation and manual conflict continuation */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { atomicWriteJson } from "../../lib/fs.js";
import { resolveCheckoutGitDir } from "../../lib/git/exec.js";
import { readRemoteHeadSnapshot } from "../../lib/git/remote-ref-reader.js";
import { requireReviewRepository } from "../../handlers/review-handler.js";
import { createBaseMergePort, mergeInProgress, resolveBaseMergeParents } from "../base/merge-composition.js";
import { baseMergeCheckContinuation, BaseMergePrintedResultSchema } from "../base/merge-continuation.js";
import { ReviewContinuationSchema, reviewContinuation, type ContinuedResult, type ReviewContinuation } from "../review-gate/core/review-continuation.js";
import { stopOfferRemedy } from "../review-gate/core/review-stop-continuation.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "../review-gate/runtime/invocation.js";
import { openBeforeBaseMerge } from "../review-gate/runtime/errand-merge-act.js";
import { StandardReviewPolicyCommandRequestSchema } from "../review-gate/policy/review-policy-driver.js";
import { resolveAgain } from "../review-gate/review-resolve-continuations.js";
import { selectErrandStatus } from "../review-gate/status-errand.js";
import {
  BaseMergeInputSchema, BaseMergeResultSchema, blockedBaseMergeResult, mergeExpectedBase, readBaseMergeDependencyChange, type BaseMergeResult,
} from "../base/merge.js";
import { ErrandMergeRequestSchema, validateErrandMergeBinding, type ErrandMergeDependencies } from "./errand-merge.js";
import { planErrandConflictReview, ResolvedErrandConflictSchema } from "./errand-base-review.js";
import { performedReconcile, ReconcilePlanSchema, skippedReconcile, type ReconcilePlan } from "../base/reconcile-measure.js";
import { approvalAskedAgain, ERRAND_MERGE_PRODUCER, errandApprovalBinding } from "./merge-approval-measure.js";

const reconcileCommon = {
  request: ErrandMergeRequestSchema, expectedBase: BaseMergeInputSchema.shape.expectedBase,
  beforeApproval: z.literal(true).optional().describe("Set where nobody has approved this merge request yet"),
};
const ConflictResumeSchema = z.strictObject({
  ...reconcileCommon, kind: z.literal("continue-conflict"), conflictedPaths: z.array(z.string().min(1)).min(1),
});
const extendResume = { localCodeReaderUnavailable: z.literal(true).optional() };
const AfterConflictPushSchema = ConflictResumeSchema.extend({
  ...extendResume, kind: z.literal("after-conflict-push"), resolutionHead: BaseMergeInputSchema.shape.expectedHead,
});
const ConflictRecordSchema = z.strictObject({ version: z.literal(1), resume: ConflictResumeSchema });
type ConflictResume = z.infer<typeof ConflictResumeSchema>;
type ConflictContinue = Exclude<ErrandBaseReconcileInput, { kind: "reconcile-base" }>;
const reconcileStart = { ...reconcileCommon, kind: z.literal("reconcile-base"), plan: ReconcilePlanSchema.optional() };
export const ErrandBaseReconcileInputSchema = z.union([
  z.strictObject({ ...reconcileStart, manual: z.literal(false), beforeApproval: z.literal(true),
    mergeAct: StandardReviewPolicyCommandRequestSchema.refine(request => request.errandAct === "merge") }),
  z.strictObject({ ...reconcileStart, manual: z.literal(false), beforeApproval: z.undefined().optional() }),
  z.strictObject({ ...reconcileStart, manual: z.literal(true) }),
  ConflictResumeSchema.extend(extendResume),
  AfterConflictPushSchema,
]);
export type ErrandBaseReconcileInput = z.infer<typeof ErrandBaseReconcileInputSchema>;

export const ErrandBaseReconcileResultSchema = z.union([ResolvedErrandConflictSchema, BaseMergeResultSchema]);
export type ErrandBaseReconcileResult = z.infer<typeof ErrandBaseReconcileResultSchema>;
export const ErrandBaseReconcilePrintedResultSchema = z.union([
  ResolvedErrandConflictSchema.extend({ continuation: ReviewContinuationSchema.optional() }),
  BaseMergePrintedResultSchema,
]);

/** name the check after a local merge, or the review once the resolution is published */
export function continueErrandBaseReconcile(result: ErrandBaseReconcileResult): ContinuedResult<ErrandBaseReconcileResult> {
  if (result.state !== "merged") return result;
  if (result.nextAction === "run-quality-gates") return { ...result, continuation: baseMergeCheckContinuation(result) };
  const { review } = result;
  if ("continuation" in review) return { ...result, continuation: review.continuation };
  return review.kind === "accepted-stop" ? { ...result, continuation: stopOfferRemedy(review.detail) } : result;
}

type ReconcileContext = ReviewInvocationInput & {
  identity: string;
  authority: Pick<ErrandMergeDependencies, "readCurrentIdentity" | "refreshTarget" | "readClosure">;
};

function retry(input: ErrandBaseReconcileInput, invariant: string, correction: string): ReviewContinuation {
  const supply = input.kind === "continue-conflict" && input.localCodeReaderUnavailable !== true
    ? [{ path: ["localCodeReaderUnavailable"], detail: "An optional fact. Set it to true when the configured local reader cannot run." }]
    : undefined;
  return reviewContinuation({ invariant, correction, argv: ["arc", "errand", "merge", input.request.identity.slug, "-", "--json"],
    stdin: input, supply });
}

/** stop a reconcile over a condition to correct, with the command that repeats it from the same input */
export function blockedErrandBaseReconcile(input: ErrandBaseReconcileInput, detail: unknown, actualHead?: string): BaseMergeResult {
  return {
    ...blockedBaseMergeResult({
      reason: "operational-failure", detail, expectedBase: input.expectedBase,
      expectedHead: input.request.approvedTarget.headSha, actualHead,
    }),
    continuation: {
      kind: "remedy",
      remedy: retry(input, "A reconcile requires the exact Errand checkout, base and change request.",
        "Correct the reported condition, then retry"),
    },
  };
}

async function readReconcileBase(input: ErrandBaseReconcileInput, context: ReconcileContext) {
  const { cwd, exec } = context;
  await requireReviewRepository(exec, cwd);
  const { settings, warnings } = await readConfigSettings(cwd);
  const baseBranch = settings["branch.base"];
  if (warnings.some(warning => warning.startsWith("Unable to read arc-config.yml:"))
    || baseBranch !== input.request.approvedTarget.baseRef) {
    throw new Error("Restore the readable configuration matching the Errand's approved base, then retry.");
  }
  return baseBranch;
}

async function conflictRecordPath({ exec, cwd }: ReconcileContext): Promise<string> {
  return join(await resolveCheckoutGitDir(exec, cwd), "arc-errand-base-conflict.json");
}

/**
 * a merged reconcile names the overlap its plan observed and, where it moved an approved head, the approval asked again
 *
 * @param plan - the overlap the planning merge handed on, absent where it was not kept
 * @param unavailable - why the plan is absent
 */
function reconcileMeasures({ request, beforeApproval }: ErrandBaseReconcileInput, merged: { expectedBase: string; expectedHead: string;
  actualHead: string }, plan: ReconcilePlan | undefined, unavailable?: string) {
  return {
    overlappingReconcile: performedReconcile(ERRAND_MERGE_PRODUCER, { base: merged.expectedBase, head: merged.expectedHead,
      mergedHead: merged.actualHead }, plan, unavailable),
    approvalAskedAgain: approvalAskedAgain(ERRAND_MERGE_PRODUCER, errandApprovalBinding(request), beforeApproval ? [] : ["head"]),
  };
}

async function readConflictRecord(path: string): Promise<ConflictResume | null> {
  try {
    return ConflictRecordSchema.parse(JSON.parse(await readFile(path, "utf8"))).resume;
  } catch {
    return null;
  }
}

async function startReconcile(input: Extract<ErrandBaseReconcileInput, { kind: "reconcile-base" }>,
  context: ReconcileContext, baseBranch: string): Promise<BaseMergeResult> {
  const { authority, cwd, exec } = context;
  const { request } = input;
  const identity = await authority.readCurrentIdentity();
  const target = await authority.refreshTarget(request.approvedTarget);
  const mismatch = validateErrandMergeBinding(request, { identity, target, baseOid: null });
  if (mismatch !== null) throw new Error(mismatch.detail);
  if (input.beforeApproval && !input.manual) {
    const closure = await authority.readClosure(identity, target, input.expectedBase);
    const blocker = closure === undefined ? undefined : openBeforeBaseMerge(closure)?.blockers[0];
    if (blocker !== undefined) return {
      ...blockedBaseMergeResult({ reason: "operational-failure", detail: blocker.remedy,
        expectedBase: input.expectedBase, expectedHead: target.headSha }),
      continuation: { kind: "remedy", remedy: resolveAgain(blocker.remedy, "After settling the review, recheck the Errand merge", input.mergeAct) },
    };
  }
  const path = await conflictRecordPath(context);
  const previous = await readConflictRecord(path);
  const recordedConflictPaths = previous?.expectedBase === input.expectedBase && isDeepStrictEqual(previous.request, request)
    ? previous.conflictedPaths : undefined;
  const port = createBaseMergePort({
    cwd, exec, baseBranch, expectedBranch: request.identity.branch,
    conflictMode: input.manual ? "require" : "preserve", recordedConflictPaths,
  });
  const result = await mergeExpectedBase({ expectedBase: input.expectedBase,
    expectedHead: input.request.approvedTarget.headSha }, port);
  if (result.state === "blocked") return blockedErrandBaseReconcile(input, result.detail, result.actualHead ?? undefined);
  if (result.state === "merged") {
    return { ...result, ...reconcileMeasures(input, result, input.plan, "The reconcile's request names no plan.") };
  }
  if (result.state === "skipped-clean") {
    return { ...result, overlappingReconcile: skippedReconcile(ERRAND_MERGE_PRODUCER, result.expectedBase, result.expectedHead) };
  }
  if (result.state !== "conflict" || result.conflictedPaths === undefined) return result;
  const resume = ConflictResumeSchema.parse(conflictResume(input, result.conflictedPaths));
  await atomicWriteJson(path, ConflictRecordSchema.parse({ version: 1, resume }));
  return {
    ...result,
    continuation: {
      kind: "remedy",
      remedy: retry(resume, "The merge is in progress and requires the Owner's answer on the proposed resolution and alternatives.",
        "Resolve the named paths and commit the approved resolution by hand, then continue"),
    },
  };
}

async function bindConflictResume(input: ConflictContinue, context: ReconcileContext) {
  const { exec, cwd, identity } = context;
  const { request } = input;
  const currentBranch = (await exec("git", ["symbolic-ref", "--quiet", "HEAD"], { cwd })).stdout.trim();
  if (currentBranch !== `refs/heads/${request.identity.branch}`) {
    throw new Error("Return to the Errand worktree and branch where the merge began, then retry.");
  }
  const binding = { ...context, ...resolveReviewInvocation(context) };
  const selected = await selectErrandStatus(binding, identity, exec, request.approvedTarget);
  if (selected.kind !== "matched" || selected.record.claimId !== request.identity.claimId) {
    throw new Error(selected.kind === "blocked" ? selected.detail : "Return to the owning Errand claim, then retry.");
  }
  const path = await conflictRecordPath(context);
  const record = await readConflictRecord(path);
  if (!isDeepStrictEqual(record, conflictResume(input, input.conflictedPaths))) {
    throw new Error("The conflict continuation does not match this worktree's record. Retry with the original continuation, or preserve your work and restart the exact base reconcile.");
  }
  return selected.workItem;
}

/** what a conflict's continuation repeats from the reconcile that met it */
function conflictResume({ request, expectedBase, beforeApproval }: ErrandBaseReconcileInput, conflictedPaths: string[]): ConflictResume {
  return { request, expectedBase, kind: "continue-conflict", conflictedPaths, ...(beforeApproval && { beforeApproval }) };
}

async function requirePublishedResolution(input: z.infer<typeof AfterConflictPushSchema>, context: ReconcileContext) {
  const { branch } = input.request.identity;
  const live = await readRemoteHeadSnapshot({ ...context, scope: { kind: "exact", branch } });
  if (live.kind === "unreachable") throw new Error("Could not observe the published Errand branch. Restore remote access and retry.");
  if (live.tips[branch] !== input.resolutionHead) {
    throw new Error(`The resolution ${input.resolutionHead} is not published as the exact head of ${branch}. Use the push interlock and retry, or recompose the Errand checkpoint if the remote moved.`);
  }
  const target = await context.authority.refreshTarget(input.request.approvedTarget);
  if (target.headSha !== input.resolutionHead) {
    throw new Error("The open change request has not reported the published resolution as its exact head. Confirm its head and retry.");
  }
  return target;
}

async function continueConflict(input: ConflictContinue, context: ReconcileContext, baseBranch: string): Promise<ErrandBaseReconcileResult> {
  const workItem = await bindConflictResume(input, context);
  const { cwd, exec } = context;
  const expectedHead = input.request.approvedTarget.headSha;
  const port = createBaseMergePort({ cwd, exec, baseBranch });
  const actualHead = await port.refreshHead();
  if (await mergeInProgress(exec, cwd)) {
    return blockedErrandBaseReconcile(input, "Resolve and commit the in-progress merge by hand after the Owner's answer, then retry.", actualHead);
  }
  const parents = await resolveBaseMergeParents(exec, cwd, actualHead);
  if (parents.length !== 2 || parents[0] !== expectedHead || parents[1] !== input.expectedBase) {
    return blockedErrandBaseReconcile(input, `Commit ${actualHead} does not have the expected parents ${expectedHead} and ${input.expectedBase} in order. Preserve any work, restore the original Errand head and restart the pinned reconcile, then commit the approved merge and retry.`, actualHead);
  }
  const { stdout } = await exec("git", ["status", "--porcelain=v1"], { cwd, objectAccess: "local-only" });
  if (stdout !== "") return blockedErrandBaseReconcile(input, "Restore a clean worktree at the approved resolution commit, then retry.", actualHead);
  const afterPush = input.kind === "after-conflict-push";
  if (afterPush && input.resolutionHead !== actualHead) {
    return blockedErrandBaseReconcile(input, `The checkout moved from the resolution ${input.resolutionHead}. Restore that exact head or restart review for the new head.`, actualHead);
  }
  const target = afterPush ? await requirePublishedResolution(input, context) : { ...input.request.approvedTarget, headSha: actualHead };
  const observedBase = await port.refreshBase();
  const review = await planErrandConflictReview({
    target, conflictedPaths: input.conflictedPaths, localCodeReaderUnavailable: input.localCodeReaderUnavailable,
    afterPush: afterPush ? undefined : retry({ ...input, kind: "after-conflict-push", resolutionHead: actualHead },
      "Hosted review requires this exact resolution on the open change request.",
      "After the quality gates and the push interlock release its push, continue at the published resolution"),
  }, { ...context, workItem, baseTipSha: observedBase, currentHeadSha: actualHead });
  if (await port.refreshHead() !== actualHead) throw new Error("The Errand branch moved during comparison. Restore the resolution commit and retry.");
  return {
    schemaVersion: 1, mode: "base-merge", state: "merged", nextAction: afterPush ? "continue-review" : "run-quality-gates",
    expectedHead, expectedBase: input.expectedBase, actualHead, observedBase, target, conflictedPaths: input.conflictedPaths,
    qualityGate: ["arc", "check", "new-head", "--from", expectedHead], review,
    dependencyChange: await readBaseMergeDependencyChange(port, expectedHead, actualHead),
    ...reconcileMeasures(input, { expectedBase: input.expectedBase, expectedHead, actualHead }, undefined,
      "The stored conflict keeps no plan across its hand resolution, so the overlap it answers is not observed here."),
  };
}

/** start the pinned merge or resume from the commit produced by its hand resolution */
export async function runErrandBaseReconcile(input: ErrandBaseReconcileInput, context: ReconcileContext): Promise<ErrandBaseReconcileResult> {
  try {
    const baseBranch = await readReconcileBase(input, context);
    return input.kind === "reconcile-base" ? await startReconcile(input, context, baseBranch)
      : await continueConflict(input, context, baseBranch);
  } catch (error) {
    return blockedErrandBaseReconcile(input, error);
  }
}
