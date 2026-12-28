/** a design unit's checkpoint, running the base merge it plans for a singleton */
import type { z } from "zod";
import { ReviewOwnerSelectionError } from "../../lib/store/kinds/review/errors.js";
import { mergeExpectedBase, type BaseMergePort, type BaseMergeResult } from "../base/merge.js";
import type { ReconcilePlan } from "../base/reconcile-measure.js";
import { criteriaRecordRemedy } from "../review-gate/core/criteria-record-remedy.js";
import type { ReviewClosure } from "../review-gate/review-closure-schema.js";
import {
  checkpointIntegration,
  composeCheckpointMovementPlan,
  checkpointOperationRefusal,
  IntegrationCheckpointResultSchema,
  type IntegrationCheckpointDependencies,
  type IntegrationCheckpointRequestSchema,
  type IntegrationCheckpointResult,
} from "./checkpoint.js";
import { owedHostedReadRemedy } from "./checkpoint-hosted-remedy.js";
import { handMergeRemedy, reconciledCheckpointResult, replanCheckpointResult } from "./checkpoint-reconcile-result.js";
import { checkpointResumeArgv, spineRemedy } from "./spine-refusal.js";
import { stateReviewFacts } from "./checkpoint-review-facts.js";

type SingletonPlan = Extract<IntegrationCheckpointResult, { state: "reconcile" }> & { payload: { approvedHead: string } };
type PlannedPair = { expectedBase: string; expectedHead: string };

/** the singleton's plan, which names the head it approves; a Candidate's names its Candidate head and runs apart */
function singletonPlan(result: IntegrationCheckpointResult): SingletonPlan | null {
  return result.state === "reconcile" && result.payload.approvedHead !== undefined ? result as SingletonPlan : null;
}

/** a merge that found the pair it was given no longer the pair to merge, which a fresh plan reads again */
function replans(merged: BaseMergeResult): merged is Extract<BaseMergeResult,
  { state: "base-moved" | "head-contained-by-base" | "skipped-clean" }> {
  return merged.state === "base-moved" || merged.state === "head-contained-by-base" || merged.state === "skipped-clean";
}

/** the merge Git cannot make by itself goes to the session's hand, and the checkpoint reads it at re-entry */
function handMergeStop(plan: SingletonPlan, paths: readonly string[], detail: string): IntegrationCheckpointResult {
  const { observation } = plan.payload;
  return IntegrationCheckpointResultSchema.parse({ schemaVersion: 1, mode: "integrate-checkpoint", workUnit: plan.workUnit,
    state: "blocked", nextAction: "stop", reason: "conflict", detail, coordinates: plan.coordinates,
    remedy: handMergeRemedy(plan.workUnit, observation.feasibility.base), payload: { observation, paths: [...paths] } });
}

/** the rule and overlap the merged plan observed, from the reducer that planned it over the observation it kept */
function executedPlan(plan: SingletonPlan): ReconcilePlan | undefined {
  const { observation } = plan.payload;
  const planned = composeCheckpointMovementPlan(observation);
  return planned.state === "reconcile" && planned.nextAction === "reconcile-base"
    ? { rule: planned.rule, movement: observation.movement } : undefined;
}

function mergedOutcome(plan: SingletonPlan, pair: PlannedPair, merged: BaseMergeResult): IntegrationCheckpointResult {
  const { workUnit } = plan;
  if (merged.state === "conflict") return handMergeStop(plan, merged.conflictedPaths ?? [], merged.detail);
  if (merged.state === "blocked") {
    return checkpointOperationRefusal(workUnit, merged.detail, plan.coordinates, spineRemedy(
      "The planned base merge needs a clean checkout at the observed head.",
      "Resolve the reported condition, then re-run", checkpointResumeArgv(workUnit)));
  }
  if (merged.state === "merged") {
    return reconciledCheckpointResult(workUnit, { ...pair, mergedHead: merged.actualHead,
      dependencyChange: merged.dependencyChange, merge: "made", plan: executedPlan(plan) });
  }
  return replanCheckpointResult(workUnit, { reason: merged.state, ...pair,
    actualBase: "actualBase" in merged ? merged.actualBase : null, actualHead: "actualHead" in merged ? merged.actualHead : null });
}

/** a blocker whose remedy is the base merge this checkpoint is about to make */
function waitsForBase(blocker: ReviewClosure["blockers"][number], comparison: ReviewClosure["comparison"]): boolean {
  return blocker.kind === "base-reconcile-owed" || (blocker.kind === "code-fix-read-owed"
    && comparison?.kind === "reconcile-first" && blocker.remedy === comparison.remedy);
}

async function reviewBeforeReconcile(plan: SingletonPlan, pair: PlannedPair, dependencies: IntegrationCheckpointDependencies):
Promise<IntegrationCheckpointResult | undefined> {
  const { workUnit, coordinates } = plan;
  const retry = checkpointResumeArgv(workUnit);
  try {
    const closure = await dependencies.readClosure?.(workUnit, pair.expectedBase, pair.expectedHead);
    if (closure === undefined) {
      return checkpointOperationRefusal(workUnit, "Review closure is unavailable at the head planned for the base merge.", coordinates,
        spineRemedy("The planned base merge requires settled review.", "Restore the review evidence, then re-run", retry));
    }
    const blockers = closure.blockers.filter(blocker => !waitsForBase(blocker, closure.comparison));
    const [blocker] = blockers;
    if (blocker !== undefined) {
      const open = { ...closure, blockers };
      const sources = blocker.kind === "code-read-owed" ? await dependencies.readHostedReviewSources?.() : undefined;
      const remedy = owedHostedReadRemedy(open, plan.payload.observation.admission, pair.expectedHead, sources)
        ?? (blocker.kind === "criteria-read-unfinished" ? criteriaRecordRemedy(workUnit, blocker)
          : spineRemedy("Review closure remains open.", blocker.remedy, retry));
      return IntegrationCheckpointResultSchema.parse({ schemaVersion: 1, mode: "integrate-checkpoint", workUnit,
        state: "blocked", nextAction: "stop", reason: "review-closure-open", detail: blocker.remedy, coordinates, remedy,
        payload: { closure: open } });
    }
    const singleton = await dependencies.readSingleton?.(workUnit);
    if (await singleton?.readBoundary(pair.expectedHead)) return undefined;
    return checkpointOperationRefusal(workUnit, "The publication record does not establish readiness at the planned head.", coordinates,
      spineRemedy("The planned base merge requires current publication readiness.", "Resolve pre-publication, then retry the checkpoint",
        ["arc", "review", "pre-publication", workUnit]));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const remedy = error instanceof ReviewOwnerSelectionError ? spineRemedy(error.condition, error.remedy.text, retry)
      : spineRemedy("The planned base merge requires current review evidence.", "Resolve the reported condition, then re-run", retry);
    return checkpointOperationRefusal(workUnit, detail, coordinates, remedy);
  }
}

/** compose the checkpoint, running the singleton's planned base merge where it plans one */
export async function runIntegrationCheckpoint(
  input: z.input<typeof IntegrationCheckpointRequestSchema>,
  dependencies: IntegrationCheckpointDependencies,
): Promise<IntegrationCheckpointResult> {
  const result = await reconcileCheckpoint(input, dependencies);
  // the fixes after publication are a ready singleton's to state, before the merge it asks approval for
  const singletonReady = result.state === "ready" && result.payload.approvedBase !== undefined;
  return stateReviewFacts(result, { landingFixes: singletonReady ? await dependencies.readLandingFixes?.() : undefined });
}

async function reconcileCheckpoint(
  input: z.input<typeof IntegrationCheckpointRequestSchema>,
  dependencies: IntegrationCheckpointDependencies,
): Promise<IntegrationCheckpointResult> {
  let port: BaseMergePort | undefined;
  // one fresh plan after a pair that moved; a pair that moves again is the rerun's to plan
  for (let attempt = 1; ; attempt++) {
    const result = await checkpointIntegration(input, dependencies);
    const plan = singletonPlan(result);
    if (plan === null || dependencies.openBaseMerge === undefined) return result;
    const pair = { expectedBase: plan.payload.observation.feasibility.base, expectedHead: plan.payload.approvedHead };
    const refusal = await reviewBeforeReconcile(plan, pair, dependencies);
    if (refusal !== undefined) return refusal;
    port ??= await dependencies.openBaseMerge(plan.workUnit);
    const merged = await mergeExpectedBase(pair, port);
    if (!replans(merged) || attempt > 1) return mergedOutcome(plan, pair, merged);
  }
}
