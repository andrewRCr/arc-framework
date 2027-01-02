/** exact Errand base reconciliation and manual conflict continuation */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { atomicWriteJson } from "../../lib/fs.js";
import { EntryIdSchema } from "../../lib/store/identity.js";
import { resolveCheckoutGitDir } from "../../lib/git/exec.js";
import { readRemoteHeadSnapshot } from "../../lib/git/remote-ref-reader.js";
import { requireReviewRepository } from "../../handlers/review-handler.js";
import { createBaseMergePort, mergeInProgress, resolveBaseMergeParents } from "../base/merge-composition.js";
import { BASE_MERGE_KEPT, baseMergeCheckContinuation } from "../base/merge-continuation.js";
import { AutonomyGenerationShape, ReviewBreakOutShape } from "../review-gate/core/run-fields.js";
import { continuedResultSchema, ReviewContinuationSchema, reviewContinuation, type ContinuedResult, type ReviewContinuation } from "../review-gate/core/review-continuation.js";
import { stopOfferRemedy } from "../review-gate/core/review-stop-continuation.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "../review-gate/runtime/invocation.js";
import { openBeforeBaseMerge } from "../review-gate/runtime/errand-merge-act.js";
import { ReviewRunRefusalError } from "../review-gate/runtime/review-act.js";
import { readReviewRun, type ReviewRun } from "../review-gate/runtime/review-run.js";
import { StandardReviewPolicyCommandRequestSchema } from "../review-gate/policy/review-policy-driver.js";
import { resolveAgain } from "../review-gate/review-resolve-continuations.js";
import { selectErrandStatus } from "../review-gate/status-errand.js";
import {
  BaseMergeInputSchema, BaseMergeResultSchema, blockedBaseMergeResult, mergeExpectedBase, readBaseMergeDependencyChange, type BaseMergeResult,
} from "../base/merge.js";
import { ErrandMergeRequestSchema, validateErrandMergeBinding, type ErrandMergeDependencies, type ErrandMergeRequest } from "./errand-merge.js";
import { ConflictComparisonError, planErrandConflictReview, ResolvedErrandConflictSchema } from "./errand-base-review.js";
import { checkBaseMerge, enterBaseMerge, isAnswered, metBeforeRun, stopAtConflict } from "./errand-base-run.js";
import { printGeneration, readErrandRun, takeStep } from "./errand-run.js";
import { IntegrationBindingChangedError, type IntegrationMergeTarget } from "./merge.js";
import { stepForBaseMerge, stepForComparison, stepForResolution } from "./run-step.js";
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
const ConflictRecordSchema = z.strictObject({ version: z.literal(1), resume: ConflictResumeSchema,
  stop: EntryIdSchema.optional().describe("The stop the Errand's run made at this conflict, whose answer the two inputs after it wait for") });
type ConflictRecord = z.infer<typeof ConflictRecordSchema>;
type ConflictResume = z.infer<typeof ConflictResumeSchema>;
type ConflictContinue = Exclude<ErrandBaseReconcileInput, { kind: "reconcile-base" }>;
const reconcileStart = { ...reconcileCommon, kind: z.literal("reconcile-base"), plan: ReconcilePlanSchema.optional(), ...AutonomyGenerationShape };
export const ErrandBaseReconcileInputSchema = z.union([
  z.strictObject({ ...reconcileStart, manual: z.literal(false), beforeApproval: z.literal(true),
    mergeAct: StandardReviewPolicyCommandRequestSchema.refine(request => request.errandAct === "merge") }),
  z.strictObject({ ...reconcileStart, manual: z.literal(false), beforeApproval: z.undefined().optional() }),
  z.strictObject({ ...reconcileStart, manual: z.literal(true) }),
  ConflictResumeSchema.extend(extendResume),
  AfterConflictPushSchema,
]);
export type ErrandBaseReconcileInput = z.infer<typeof ErrandBaseReconcileInputSchema>;

const [merged, skippedClean, baseMoved, headMoved, headContained, conflict, blocked] = BaseMergeResultSchema.options;
/** a base merge of an Errand, where each result that can stop its run also carries that stop */
const ErrandBaseMergeResultSchema = z.discriminatedUnion("state", [merged, skippedClean, baseMoved, headMoved,
  headContained.extend(ReviewBreakOutShape), conflict.extend(ReviewBreakOutShape), blocked.extend(ReviewBreakOutShape)]);
type ErrandBaseMergeResult = z.infer<typeof ErrandBaseMergeResultSchema>;
const ResolvedConflictSchema = ResolvedErrandConflictSchema.extend(ReviewBreakOutShape);
export const ErrandBaseReconcileResultSchema = z.union([ResolvedConflictSchema, ErrandBaseMergeResultSchema]);
export type ErrandBaseReconcileResult = z.infer<typeof ErrandBaseReconcileResultSchema>;
export const ErrandBaseReconcilePrintedResultSchema = z.union([
  ResolvedConflictSchema.extend({ continuation: ReviewContinuationSchema.optional() }),
  continuedResultSchema(ErrandBaseMergeResultSchema, { kept: BASE_MERGE_KEPT }),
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
/** the run of the Errand in hand, which is read once, and not before the checkout is known to be that Errand's */
type RunHolder = { run?: ReviewRun | null };

/** the host or the remote gave no answer, so the run halts there and keeps its command */
class HostUnreadError extends Error {}

/** tell a host that did not answer from one that says the change request is another one now */
async function readHost<T>(read: () => Promise<T>): Promise<T> {
  try { return await read(); }
  catch (error) {
    if (error instanceof IntegrationBindingChangedError) throw error;
    throw new HostUnreadError(error instanceof Error ? error.message : String(error), { cause: error });
  }
}

function retry(input: ErrandBaseReconcileInput, invariant: string, correction: string): ReviewContinuation {
  const supply = input.kind === "continue-conflict" && input.localCodeReaderUnavailable !== true
    ? [{ path: ["localCodeReaderUnavailable"], detail: "An optional fact. Set it to true when the configured local reader cannot run." }]
    : undefined;
  return reviewContinuation({ invariant, correction, argv: ["arc", "errand", "merge", input.request.identity.slug, "-", "--json"],
    stdin: input, supply });
}

/** stop a reconcile over a condition to correct, with the command that repeats it from the same input */
export function blockedErrandBaseReconcile(input: ErrandBaseReconcileInput, detail: unknown, actualHead?: string): Extract<BaseMergeResult, { state: "blocked" }> {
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

async function readConflictRecord(path: string): Promise<ConflictRecord | null> {
  try {
    return ConflictRecordSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch {
    return null;
  }
}

type ReconcileStart = Extract<ErrandBaseReconcileInput, { kind: "reconcile-base" }>;

/** the review that a merge before the approval still waits for, or null where the merge can start */
async function findOwedReview(input: ReconcileStart, { authority }: ReconcileContext, identity: ErrandMergeRequest["identity"],
  target: IntegrationMergeTarget): Promise<Extract<BaseMergeResult, { state: "blocked" }> | null> {
  if (!input.beforeApproval || input.manual) return null;
  const closure = await authority.readClosure(identity, target, input.expectedBase);
  const blocker = closure === undefined ? undefined : openBeforeBaseMerge(closure)?.blockers[0];
  return blocker === undefined ? null : {
    ...blockedBaseMergeResult({ reason: "operational-failure", detail: blocker.remedy, expectedBase: input.expectedBase, expectedHead: target.headSha }),
    continuation: { kind: "remedy", remedy: resolveAgain(blocker.remedy, "After settling the review, recheck the Errand merge", input.mergeAct) },
  };
}

/** make the base merge, with its entry in the run's log before the commit, so that no merge that stands is missing from it */
async function mergeLogged(input: ReconcileStart, { cwd, exec }: ReconcileContext, baseBranch: string, recordedConflictPaths: string[] | undefined,
  enter: () => Promise<void>): Promise<BaseMergeResult> {
  const { request: { identity: { branch: expectedBranch }, approvedTarget: { headSha: expectedHead } }, expectedBase, manual } = input;
  const entry: { failed?: Error } = {};
  const result = await mergeExpectedBase({ expectedBase, expectedHead }, createBaseMergePort({ cwd, exec, baseBranch, expectedBranch,
    conflictMode: manual ? "require" : "preserve", recordedConflictPaths,
    beforeCommit: () => enter().catch((error: unknown) => { throw entry.failed = error instanceof Error ? error : new Error(String(error)); }) }));
  // the merge reports any failure as its own, and only the entry's own error names the boundary to ask
  if (entry.failed !== undefined) throw entry.failed;
  if (result.state === "blocked" && result.actualBase === null) throw new HostUnreadError(result.detail);
  return result;
}

/** stop the run at a conflict, and keep what its two next inputs are checked against */
async function keepConflict(input: ReconcileStart, conflict: Extract<BaseMergeResult, { state: "conflict" }>, conflictedPaths: string[], path: string,
  run: ReviewRun | null, stopped: string | undefined): Promise<ErrandBaseMergeResult> {
  const resume = ConflictResumeSchema.parse(conflictResume(input, conflictedPaths));
  // a stop that can't be logged leaves no record, so the conflict can't go on before the same call has made one
  const breakOut = stopped === undefined ? await stopAtConflict(run, conflict) : undefined, stop = stopped ?? breakOut?.entry;
  await atomicWriteJson(path, ConflictRecordSchema.parse({ version: 1, resume, stop }));
  const resolve = stop === undefined ? "Resolve the named paths and commit the approved resolution by hand, then continue"
    : `Resolve the named paths without committing, show the person the stop's ask with that resolution and each alternative set aside, and log their answer to ${stop}. `
      + "Then commit the approved resolution by hand, and continue";
  return { ...conflict, ...(breakOut && { breakOut }), continuation: { kind: "remedy",
    remedy: retry(resume, "The merge is in progress and requires the Owner's answer on the proposed resolution and alternatives.", resolve) } };
}

async function startReconcile(input: ReconcileStart, context: ReconcileContext, baseBranch: string, holder: RunHolder): Promise<ErrandBaseMergeResult> {
  const { authority } = context;
  const { request } = input;
  const identity = await authority.readCurrentIdentity();
  const run = holder.run = await readErrandRun(context);
  const target = await readHost(() => authority.refreshTarget(request.approvedTarget));
  const mismatch = validateErrandMergeBinding(request, { identity, target, baseOid: null });
  if (mismatch !== null) throw new Error(mismatch.detail);
  const owed = await findOwedReview(input, context, identity, target);
  if (owed !== null) return owed;
  const admission = await checkBaseMerge(run, { expectedBase: input.expectedBase, head: request.approvedTarget.headSha, plan: input.plan,
    generation: input.autonomyGeneration, namedBy: input.beforeApproval ? "arc review resolve" : "arc errand merge" });
  const path = await conflictRecordPath(context);
  const previous = await readConflictRecord(path);
  const recorded = previous?.resume.expectedBase === input.expectedBase && isDeepStrictEqual(previous.resume.request, request) ? previous : undefined;
  // an answer covers the resolution that was shown with its stop, so a merge started over asks anew. Git is asked only where a stop is recorded
  const stopped = recorded?.stop !== undefined && await mergeInProgress(context.exec, context.cwd) ? recorded.stop : undefined;
  const result = await mergeLogged(input, context, baseBranch, recorded?.resume.conflictedPaths, () => enterBaseMerge(run, admission));
  if (result.state === "blocked") return blockedErrandBaseReconcile(input, result.detail, result.actualHead ?? undefined);
  if (result.state === "merged") {
    return { ...result, ...reconcileMeasures(input, result, input.plan, "The reconcile's request names no plan.") };
  }
  if (result.state === "skipped-clean") {
    return { ...result, overlappingReconcile: skippedReconcile(ERRAND_MERGE_PRODUCER, result.expectedBase, result.expectedHead) };
  }
  return result.state !== "conflict" || result.conflictedPaths === undefined ? result
    : keepConflict(input, result, result.conflictedPaths, path, run, stopped);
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
  if (record === null || !isDeepStrictEqual(record.resume, conflictResume(input, input.conflictedPaths))) {
    throw new Error("The conflict continuation does not match this worktree's record. Retry with the original continuation, or preserve your work and restart the exact base reconcile.");
  }
  return { workItem: selected.workItem, record, path };
}

/**
 * hold a conflict until the run's stop at it has its answer. one that was met before the run was given stops the run now
 * @returns the answer that holds it, or null where it can go on
 */
async function holdForAnswer(input: ConflictContinue, run: ReviewRun | null, { record, path }: { record: ConflictRecord; path: string },
  actualHead: string): Promise<ErrandBaseMergeResult | null> {
  const breakOut = record.stop === undefined ? await metBeforeRun(run, { ...input, head: actualHead }) : undefined, stop = record.stop ?? breakOut?.entry;
  if (breakOut !== undefined) await atomicWriteJson(path, ConflictRecordSchema.parse({ ...record, stop }));
  if (stop === undefined || isAnswered(run, stop)) return null;
  return { ...blockedErrandBaseReconcile(input, `The run stopped at this conflict, and the log holds no answer to that stop, ${stop}. `
    + `Show the person the resolution, log their word with arc autonomy answer ${stop}, then retry.`, actualHead), ...(breakOut && { breakOut }) };
}

/** what a conflict's continuation repeats from the reconcile that met it */
function conflictResume({ request, expectedBase, beforeApproval }: ErrandBaseReconcileInput, conflictedPaths: string[]): ConflictResume {
  return { request, expectedBase, kind: "continue-conflict", conflictedPaths, ...(beforeApproval && { beforeApproval }) };
}

async function requirePublishedResolution(input: z.infer<typeof AfterConflictPushSchema>, context: ReconcileContext) {
  const { branch } = input.request.identity;
  const live = await readRemoteHeadSnapshot({ ...context, scope: { kind: "exact", branch } });
  if (live.kind === "unreachable") throw new HostUnreadError("Could not observe the published Errand branch. Restore remote access and retry.");
  if (live.tips[branch] !== input.resolutionHead) {
    throw new Error(`The resolution ${input.resolutionHead} is not published as the exact head of ${branch}. Use the push interlock and retry, or recompose the Errand checkpoint if the remote moved.`);
  }
  const target = await readHost(() => context.authority.refreshTarget(input.request.approvedTarget));
  if (target.headSha !== input.resolutionHead) {
    throw new Error("The open change request has not reported the published resolution as its exact head. Confirm its head and retry.");
  }
  return target;
}

async function continueConflict(input: ConflictContinue, context: ReconcileContext, baseBranch: string, holder: RunHolder): Promise<ErrandBaseReconcileResult> {
  const { workItem, ...saved } = await bindConflictResume(input, context);
  const run = holder.run = await readReviewRun({ ...context, workItem });
  const { cwd, exec } = context;
  const expectedHead = input.request.approvedTarget.headSha;
  const port = createBaseMergePort({ cwd, exec, baseBranch });
  const actualHead = await port.refreshHead();
  const held = await holdForAnswer(input, run, saved, actualHead);
  if (held !== null) return held;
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
  const observedBase = await readHost(() => port.refreshBase());
  const review = await planErrandConflictReview({
    target, conflictedPaths: input.conflictedPaths, localCodeReaderUnavailable: input.localCodeReaderUnavailable,
    afterPush: afterPush ? undefined : retry({ ...input, kind: "after-conflict-push", resolutionHead: actualHead },
      "Hosted review requires this exact resolution on the open change request.",
      "After the quality gates and the push interlock release its push, continue at the published resolution"),
  }, { ...context, workItem, baseTipSha: observedBase, currentHeadSha: actualHead, run });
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
  const holder: RunHolder = {};
  try {
    const baseBranch = await readReconcileBase(input, context);
    const result = input.kind === "reconcile-base" ? await startReconcile(input, context, baseBranch, holder)
      : await continueConflict(input, context, baseBranch, holder);
    // a conflict has made its own stop, and the saved conflict names it
    if (result.state === "conflict") return printGeneration(result, holder.run);
    const step = "review" in result ? stepForResolution(result.review, result.actualHead) : stepForBaseMerge(result, false);
    return printGeneration(await takeStep(result, holder.run, step), holder.run);
  } catch (error) {
    const stopped = blockedErrandBaseReconcile(input, error);
    if (error instanceof ReviewRunRefusalError) return printGeneration({ ...stopped, continuation: { kind: "remedy", remedy: error.remedy } }, holder.run);
    const step = error instanceof ConflictComparisonError ? stepForComparison(error.comparison, error.headSha) : stepForBaseMerge(stopped, error instanceof HostUnreadError);
    return printGeneration(await takeStep(stopped, holder.run, step), holder.run);
  }
}
