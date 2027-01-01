/** Exact-effect Errand terminal merge contracts and operation. */

import { z } from "zod";
import { describeCheckpointReconciliation } from "./checkpoint-reconciliation-detail.js";

import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { CanonicalDigestSchema } from "../../lib/kernel/schema/vocabulary.js";
import { LocusTokenSchema } from "../../lib/locus/schema/index.js";
import { FinishedQueueEntriesSchema } from "../../lib/errand/terminal-result.js";
import { CommitShaSchema } from "../../lib/store/links.js";
import {
  RequiredCheckSchema,
  type RequiredCheck,
  type RequiredChecksObservationResult,
} from "../review-gate/checks-await.js";
import { HostRunTreeSchema, type HostRunTree } from "./checkpoint-host-runs.js";
import {
  hostAdmissionRefusalCorrection,
  type ChangeRequestMergeObservation,
} from "../review-gate/change-request.js";
import { ReviewCommandDiagnosticSchema } from "../review-gate/core/review-command-envelope.js";
import { ReviewClosureSchema, standingAcceptedRisk, type ReviewClosure } from "../review-gate/review-closure-schema.js";
import { AcceptedReviewRiskSchema, type AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { MergeLockReleaseEnvelope } from "../review-gate/merge-lock-command-envelope.js";
import { describeLockRefusal, lockAgainRemedy, lockRefusalChange, type LockDiagnostics } from "../review-gate/merge-lock-refusal.js";
import type { MergeLockTransitionRequest } from "../review-gate/merge-lock.js";
import type { MergeMethodResolveResult } from "../review-gate/merge-method.js";
import { BEHIND_HEAD_PLAN, CheckpointHostEvidenceSchema, type CheckpointHostMergePort } from "./checkpoint-host-merge.js";
import { CheckpointMovementObservationSchema, type CheckpointMovementObservation, type CheckpointMovementPlan } from "./checkpoint.js";
import {
  IntegrationBindingChangedError,
  IntegrationMergeTargetSchema,
  type IntegrationMergeTarget,
  type PinnedMergeResult,
} from "./merge.js";
import {
  askErrandHost, describeHeldErrandMerge, describeRefusedErrandMerge, errandMergeArgv, errandResultFrame, exactRetry, mergeAgain,
  type AskedErrandMerge, type ErrandMergeRun, type PlannedErrandMerge,
} from "./errand-merge-host.js";
import { approvalNeededShape, conditionsUnreadShape } from "./given-ahead-answers.js";
import { lastReadTarget, relockAfterAttempt, unreadPlanDetail } from "./merge-approval-kept.js";
import { boundedDetail, describeMovedTarget } from "./merge-host.js";
import { SpineRemedySchema, spineRemedy, type SpineRemedy } from "./spine-refusal.js";
import type { ReconcilePlan } from "../base/reconcile-measure.js";
import { approvalAskedAgain, ERRAND_MERGE_PRODUCER, ErrandApprovalAskedAgainSchema, errandApprovalAskedAgain,
  errandApprovalBinding, forbidsMethod, type ApprovalBindingMember } from "./merge-approval-measure.js";

const DigestSchema = CanonicalDigestSchema;
const ErrandMergeIdentitySchema = z.strictObject({
  slug: SlugSchema,
  claimId: LocusTokenSchema,
  branch: z.string().trim().min(1),
  generation: z.string().regex(/^errand-v1\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-f0-9]{32}$/u),
}).superRefine((identity, context) => {
  if (identity.generation !== `errand-v1/${identity.slug}/${identity.claimId}`) {
    context.addIssue({
      code: "custom",
      path: ["generation"],
      message: "Errand generation must match the approved slug and claim",
    });
  }
});

/** refuse a target whose branch is not the Errand's own, which every request to merge it has to name */
export function requireOwnBranch(request: { identity: { branch: string }; approvedTarget: { headRef: string } }, context: z.RefinementCtx): void {
  if (request.identity.branch === request.approvedTarget.headRef) return;
  context.addIssue({
    code: "custom",
    path: ["approvedTarget", "headRef"],
    message: "Approved target must name the current Errand branch",
  });
}

/** Strict input for one approved Errand merge effect. */
export const ErrandMergeRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  identity: ErrandMergeIdentitySchema,
  approvedTarget: IntegrationMergeTargetSchema,
  lane: z.literal("reviewed"),
  mergeMethod: z.strictObject({
    method: z.enum(["merge", "rebase", "squash"]),
    policyFingerprint: DigestSchema,
  }),
}).superRefine(requireOwnBranch);
export type ErrandMergeRequest = z.infer<typeof ErrandMergeRequestSchema>;

const resultCommon = {
  schemaVersion: z.literal(1),
  mode: z.literal("errand-merge"),
  identity: ErrandMergeIdentitySchema,
  approvedTarget: IntegrationMergeTargetSchema,
  lane: z.literal("reviewed"),
  approvalAskedAgain: ErrandApprovalAskedAgainSchema.optional(),
  hostRuns: z.array(HostRunTreeSchema).optional(),
};
const DETAIL_LIMIT = 4_096;
const DetailSchema = z.string().trim().min(1).max(DETAIL_LIMIT);
/** fit text the close returned to a result's detail, so that its length never costs the landing it is reported with */
const fitDetail = (text: string): string => text.trim().slice(0, DETAIL_LIMIT) || "The close gave no reason.";
const coordinates = z.strictObject({
  observedTarget: IntegrationMergeTargetSchema.nullable(),
  observedBaseOid: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u).nullable(),
});
const continuation = z.union([
  z.strictObject({ kind: z.literal("remedy"), remedy: SpineRemedySchema }),
  z.strictObject({ kind: z.literal("terminal-explanation"), terminalExplanation: DetailSchema }),
]);
const nonSuccess = {
  ...resultCommon,
  detail: DetailSchema,
  coordinates,
  continuation,
};
const HostEvidenceSchema = CheckpointHostEvidenceSchema.omit({ detail: true });
/** the host's answer, where a result always follows one */
const hostEvidence = HostEvidenceSchema.shape;
/** the host's answer, where a result can also follow a plan that never asked for one */
const hostEvidenceWhereRead = HostEvidenceSchema.partial().shape;

/** the merged generation's close, run by the merge for exactly the generation it landed */
const ErrandCloseStateSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("closed"), outcome: z.enum(["applied", "idempotent"]), notice: DetailSchema.optional(),
    finished: FinishedQueueEntriesSchema.optional() }),
  z.strictObject({ state: z.literal("not-run"), detail: DetailSchema, remedy: SpineRemedySchema }),
  z.strictObject({ state: z.literal("blocked"), detail: DetailSchema, remedy: SpineRemedySchema }),
]);
const mergedShape = {
  ...resultCommon,
  state: z.literal("merged"),
  providerMergeId: z.string().trim().min(1).nullable(),
  close: ErrandCloseStateSchema.optional(),
  acceptedRisk: AcceptedReviewRiskSchema.optional(),
  note: z.string().trim().min(1).optional(),
};

/** Closed result for one Errand terminal merge attempt. */
export const ErrandMergeResultSchema = z.discriminatedUnion("state", [
  z.discriminatedUnion("nextAction", [
    z.strictObject({ ...mergedShape, nextAction: z.literal("complete") }),
    z.strictObject({ ...mergedShape, nextAction: z.literal("retry"), detail: DetailSchema, continuation: SpineRemedySchema }),
  ]),
  z.strictObject({
    ...nonSuccess,
    ...hostEvidence,
    state: z.literal("awaiting-checks"),
    nextAction: z.literal("retry"),
    reason: z.enum(["checks-pending", "checks-unavailable"]),
    availabilityCause: z.enum(["provider", "aborted", "deadline"]).nullable(),
    checks: z.array(RequiredCheckSchema),
    diagnosticFailures: z.array(RequiredCheckSchema),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("reconcile-base"),
    nextAction: z.literal("reconcile-base"),
    reason: z.literal("base-reconcile-required"),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("reconcile-regenerable"),
    nextAction: z.literal("reconcile-regenerable"),
    reason: z.literal("regenerable-reconcile-required"),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("conflict"),
    nextAction: z.literal("stop"),
    reason: z.enum(["substantive-conflict", "unsafe-reconcile"]),
    paths: z.array(z.string().trim().min(1)),
  }),
  z.discriminatedUnion("nextAction", [
    z.strictObject({ ...nonSuccess, ...hostEvidence, state: z.literal("host-rules-unmet"), nextAction: z.literal("retry"),
      reason: z.enum(["host-rules-unmet", "checks-failed", "pull-request-draft"]) }),
    z.strictObject({ ...nonSuccess, ...hostEvidence, state: z.literal("host-rules-unmet"), nextAction: z.literal("stop"),
      reason: z.enum(["host-state-unrecognized", "rebase-unavailable"]) }),
  ]),
  z.strictObject({
    ...nonSuccess,
    ...hostEvidenceWhereRead,
    state: z.literal("host-pending"),
    nextAction: z.literal("retry"),
    reason: z.literal("host-admission-unresolved"),
  }),
  z.strictObject({
    ...nonSuccess,
    ...hostEvidenceWhereRead,
    state: z.literal("host-refused"),
    nextAction: z.enum(["retry", "stop"]),
    reason: z.literal("host-refused"),
    acceptedRisk: AcceptedReviewRiskSchema.optional(),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("invalidated"),
    nextAction: z.literal("request-approval"),
    reason: z.enum([
      "identity-moved",
      "target-moved",
      "base-moved",
      "merge-method-moved",
    ]),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("merge-retry"),
    nextAction: z.literal("retry"),
    reason: z.literal("base-observation-changed"),
    observation: CheckpointMovementObservationSchema,
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("merge-outcome-unknown"),
    nextAction: z.literal("retry"),
    reason: z.literal("mutation-outcome-unknown"),
    mutationDetail: DetailSchema,
    confirmationDetail: DetailSchema,
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("operation-failed"),
    diagnostics: z.array(ReviewCommandDiagnosticSchema).optional(),
    nextAction: z.enum(["retry", "stop"]),
    reason: z.enum([
      "identity-observation-failed",
      "drift-observation-failed",
      "merge-method-resolution-failed",
      "lock-operation-failed",
      "provider-operation-failed",
    ]),
  }),
  z.strictObject({
    ...nonSuccess,
    state: z.literal("review-closure-open"),
    nextAction: z.literal("retry"),
    closure: ReviewClosureSchema,
  }),
  z.strictObject({ ...nonSuccess, ...approvalNeededShape }),
  z.strictObject({ ...nonSuccess, ...conditionsUnreadShape }),
]);
export type ErrandMergeResult = z.infer<typeof ErrandMergeResultSchema>;
/** a result that says what stopped the merge */
type ErrandMergeStop = Exclude<ErrandMergeResult, { state: "merged" }>;

export type ErrandMergeFinalPlan =
  | {
      readonly status: "available";
      readonly target: IntegrationMergeTarget;
      readonly baseOid: string;
      /** the branch the base was fetched from, since two branches can sit at one commit */
      readonly baseBranch: string;
      readonly observation: CheckpointMovementObservation;
      readonly plan: CheckpointMovementPlan;
      /** whether the head already contains the base, where the movement read said */
      readonly headContainsBase?: boolean;
    }
  | {
      readonly status: "unavailable";
      readonly target: IntegrationMergeTarget | null;
      readonly baseOid: string | null;
      readonly detail: string;
    };

export interface ErrandMergeDependencies {
  readCurrentIdentity(): Promise<ErrandMergeRequest["identity"]>;
  readMerged(target: IntegrationMergeTarget): Promise<{
    merged: boolean;
    providerMergeId: string | null;
    confirmationDetail?: string;
  }>;
  refreshTarget(target: IntegrationMergeTarget): Promise<IntegrationMergeTarget>;
  observeChecks(target: IntegrationMergeTarget): Promise<RequiredChecksObservationResult>;
  /** the tree each host run the check read witnessed exercised, from the local history alone */
  observeHostRuns?(headSha: string, checks: readonly RequiredCheck[]): Promise<HostRunTree[]>;
  resolveMergeMethod(repository: string, baseRef: string): Promise<MergeMethodResolveResult>;
  readFinalPlan(
    target: IntegrationMergeTarget,
    admissionOverride?: { readonly state: "base-currentness-required" | "refused"; readonly detail: string },
  ): Promise<ErrandMergeFinalPlan>;
  readClosure(identity: ErrandMergeRequest["identity"], target: IntegrationMergeTarget, baseTipSha: string): Promise<ReviewClosure | undefined>;
  /** the host's own answer on the merge, read last before it is sent */
  readonly hostMerge: CheckpointHostMergePort;
  releaseLock(target: IntegrationMergeTarget, identity: ErrandMergeRequest["identity"]): Promise<LockReleaseResult>;
  holdLock(target: IntegrationMergeTarget): Promise<{ readonly state: string; readonly diagnostics?: LockDiagnostics }>;
  /** the request that `arc merge lock hold` reads for this target */
  createLockRequest(target: IntegrationMergeTarget): Promise<MergeLockTransitionRequest>;
  /**
   * close exactly this generation once its head landed, taking the merge's confirmed answer as the host's; absent where
   * the caller closes apart
   */
  closeGeneration?(identity: ErrandMergeRequest["identity"], landed: ConfirmedErrandLanding): Promise<
    { outcome: "applied" | "idempotent"; notice?: string; finished?: z.infer<typeof FinishedQueueEntriesSchema> } | { outcome: "refused" | "error" | "confirmation-required"; detail: string }>;
  /** whether the approved generation has no live Errand left to close */
  readGenerationClosed?(identity: ErrandMergeRequest["identity"]): Promise<boolean>;
  mergePinned(
    target: IntegrationMergeTarget,
    method: "merge" | "rebase" | "squash",
  ): Promise<PinnedMergeResult>;
}

type LockReleaseResult = Pick<MergeLockReleaseEnvelope, "state" | "diagnostics">;

/**
 * Name what clears a host refusal, keyed on its typed condition when the observation carries one. A correction that
 * moves the head leaves the approved request stale, so only an unchanged head retries it.
 */
function hostRefusalCorrection(admission: ChangeRequestMergeObservation): string {
  return `${hostAdmissionRefusalCorrection(admission) ?? "Resolve the refusal"}, then retry the same approved request `
    + "if the head is unchanged, or compose a new request and obtain fresh approval if the correction moved it";
}

/** check a stop against the result schema */
function parseStop(stop: object): ErrandMergeStop {
  const result = ErrandMergeResultSchema.parse(stop);
  if (result.state === "merged") throw new Error("Invalid Errand merge stop projection.");
  return result;
}

function failureDetail(error: unknown): string {
  const detail = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim();
  return detail.slice(0, 1_024) || "The operation failed without diagnostic detail.";
}

/** the host's confirmed merge commit for the exact approved request */
export interface ConfirmedErrandLanding {
  readonly target: IntegrationMergeTarget;
  readonly mergeCommitSha: string;
}

/** close the generation the merge landed, and never one claimed under the slug since */
async function closeMergedGeneration(run: AskedErrandMerge, providerMergeId: string | null,
  dependencies: ErrandMergeDependencies, confirmationDetail?: string): Promise<z.infer<typeof ErrandCloseStateSchema> | undefined> {
  if (dependencies.closeGeneration === undefined) return undefined;
  const { submitted: request } = run;
  // the close reads the landing from the host itself, so these stops don't need the merge run again. naming the landed
  // generation lets it finish from another checkout once the Errand's own is gone, and never close a later Errand of this name
  const closeApart = (invariant: string, correction: string) => spineRemedy(invariant,
    `The pull request has merged. ${correction}, then close the Errand from its own checkout, or from the primary one if it is gone`,
    ["arc", "errand", "close", request.identity.slug, "--confirm-foreign-generation", request.identity.generation, "--json"]);
  const landing = CommitShaSchema.safeParse(providerMergeId);
  if (!landing.success) {
    if (await dependencies.readGenerationClosed?.(request.identity).catch(() => false)) return { state: "closed", outcome: "idempotent" };
    return { state: "not-run", detail: confirmationDetail ?? "The host did not report the Errand's landing commit.",
      remedy: closeApart("The Errand closes only after the host confirms its landing commit.",
        "Resolve the reported confirmation condition") };
  }
  // a finalized Errand reads no current identity, and its close then answers idempotently
  const current = await dependencies.readCurrentIdentity().catch(() => null);
  if (current !== null && current.generation !== request.identity.generation) return { state: "not-run",
    detail: `The Errand's current generation is ${current.generation}, not the merged ${request.identity.generation}.`,
    remedy: exactRetry(run, "The merge closes only the generation it landed.",
      `Close the merged generation from its own checkout with \`arc errand close ${request.identity.slug}\`, or re-run the merge there`).remedy };
  const closed = await dependencies.closeGeneration(request.identity,
    { target: request.approvedTarget, mergeCommitSha: landing.data })
    .catch((error: unknown) => ({ outcome: "error" as const, detail: failureDetail(error) }));
  if (!("detail" in closed)) return { state: "closed", ...closed, ...(closed.notice === undefined ? {} : { notice: fitDetail(closed.notice) }) };
  return { state: "blocked", detail: fitDetail(closed.detail), remedy: closeApart("The merged Errand closes after its landing.",
    "Resolve the reported condition") };
}

type LandingFacts = { acceptedRisk?: AcceptedReviewRisk; note?: string };

async function mergedResult(
  run: AskedErrandMerge,
  providerMergeId: string | null,
  dependencies: ErrandMergeDependencies,
  facts: LandingFacts & { confirmationDetail?: string } = {},
): Promise<ErrandMergeResult> {
  const close = await closeMergedGeneration(run, providerMergeId, dependencies, facts.confirmationDetail);
  const pending = close !== undefined && close.state !== "closed" ? close : undefined, { submitted: request } = run;
  return ErrandMergeResultSchema.parse({
    schemaVersion: 1,
    mode: "errand-merge",
    state: "merged",
    ...(pending === undefined ? { nextAction: "complete" } : { nextAction: "retry",
      detail: `Errand close: ${pending.detail}`.slice(0, DETAIL_LIMIT), continuation: pending.remedy }),
    identity: request.identity,
    approvedTarget: request.approvedTarget,
    lane: request.lane,
    providerMergeId,
    ...(close === undefined ? {} : { close }),
    ...(facts.acceptedRisk === undefined ? {} : { acceptedRisk: facts.acceptedRisk }),
    ...(facts.note === undefined ? {} : { note: facts.note }),
  });
}

function invalidatedResult(
  run: AskedErrandMerge,
  reason: Extract<ErrandMergeResult, { state: "invalidated" }>["reason"],
  detail: string,
  observedTarget: IntegrationMergeTarget | null,
  observedBaseOid: string | null,
  shows: { observedMethod?: MergeMethodResolveResult; shown?: ApprovalBindingMember; remedy?: SpineRemedy } = {},
): Extract<ErrandMergeResult, { state: "invalidated" }> {
  const { observedMethod, shown, remedy } = shows;
  const result = ErrandMergeResultSchema.parse({
    ...errandResultFrame(run),
    // without its method there is no approval to compare yet, so nothing is counted
    ...(run.completed === undefined ? {}
      : { approvalAskedAgain: errandApprovalAskedAgain(run.completed, { reason, observedTarget, observedMethod, shown }) }),
    state: "invalidated",
    nextAction: "request-approval",
    reason,
    detail,
    coordinates: { observedTarget, observedBaseOid },
    continuation: remedy !== undefined ? { kind: "remedy", remedy } : {
      kind: "terminal-explanation",
      terminalExplanation: "Recompose the exact Errand merge request and obtain fresh approval.",
    },
  });
  if (result.state !== "invalidated") throw new Error("Invalid Errand merge invalidation projection.");
  return result;
}

/** the result for a step that failed without showing a change, which the same request can run again unless it says to stop */
function operationFailedResult(
  run: AskedErrandMerge,
  reason: Extract<ErrandMergeResult, { state: "operation-failed" }>["reason"],
  detail: string,
  observedTarget: IntegrationMergeTarget | null,
  observedBaseOid: string | null,
  { nextAction = "retry", diagnostics, remedy }: { nextAction?: "retry" | "stop"; diagnostics?: LockReleaseResult["diagnostics"];
    remedy?: SpineRemedy } = {},
): Extract<ErrandMergeResult, { state: "operation-failed" }> {
  const correction = diagnostics?.some(({ code }) => code === "errand-branch-mismatch")
    ? "Correct the Errand's project branch link, then retry the exact approved request"
    : "Resolve the reported failure, then retry the exact approved request";
  const retry = remedy !== undefined ? { kind: "remedy", remedy } : exactRetry(
    run,
    "The exact Errand merge attempt remains observable and retryable after an operational failure.",
    correction,
  );
  const result = ErrandMergeResultSchema.parse({
    ...errandResultFrame(run),
    state: "operation-failed",
    nextAction,
    reason,
    detail,
    ...(diagnostics === undefined ? {} : { diagnostics }),
    coordinates: { observedTarget, observedBaseOid },
    continuation: nextAction === "retry" ? retry : {
      kind: "terminal-explanation",
      terminalExplanation: "Resolve the reported operational failure before requesting fresh approval.",
    },
  });
  if (result.state !== "operation-failed") throw new Error("Invalid Errand merge failure projection.");
  return result;
}

/** the result for a read that threw: a change where the read shows one, and otherwise a failure the approval outlives */
export function observationFailureResult(
  run: AskedErrandMerge,
  error: unknown,
  reason: Extract<ErrandMergeResult, { state: "operation-failed" }>["reason"],
  target: IntegrationMergeTarget | null,
  baseOid: string | null,
  describe: (failure: string) => string = failure => failure,
): ErrandMergeStop {
  if (error instanceof IntegrationBindingChangedError) {
    return invalidatedResult(
      run,
      error.binding === "identity" ? "identity-moved" : "target-moved",
      error.message,
      target,
      baseOid,
    );
  }
  return operationFailedResult(run, reason, describe(failureDetail(error)), target, baseOid);
}

/** compose a typed failure for a valid request that never reached the merge, with that request as its step */
export function errandMergeOperationRefusal(
  submitted: AskedErrandMerge["submitted"],
  detail: string,
): ErrandMergeResult {
  const failed = operationFailedResult({ submitted }, "provider-operation-failed", detail, submitted.approvedTarget, null);
  if ("kind" in submitted) return failed;
  return { ...failed, approvalAskedAgain: approvalAskedAgain(ERRAND_MERGE_PRODUCER, errandApprovalBinding(ErrandMergeRequestSchema.parse(submitted)),
    { unavailable: "The merge stopped before it compared the approved binding." }) };
}

/** whether everything a final plan observed is of this target, at whichever base */
function finalPlanCovers({ target: planned, observation: { feasibility, admission } }: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  target: IntegrationMergeTarget): boolean {
  return planned.repository.toLowerCase() === target.repository.toLowerCase()
    && planned.pullRequest === target.pullRequest
    && planned.baseRef === target.baseRef
    && planned.headRef === target.headRef
    && planned.headSha === target.headSha
    && feasibility.head === target.headSha
    && admission.repository.toLowerCase() === target.repository.toLowerCase()
    && admission.changeRequest === target.pullRequest
    && admission.head === target.headSha;
}

/** whether a final plan and everything it observed describe exactly this target */
export function finalPlanIsExact(
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  target: IntegrationMergeTarget,
): boolean {
  return finalPlanCovers(final, target)
    && final.observation.feasibility.base === final.baseOid
    && final.observation.admission.base === final.baseOid;
}

/** put the draft lock back after an attempt that stopped, or return the result where it may still be off */
async function relock(run: AskedErrandMerge, dependencies: ErrandMergeDependencies, target: IntegrationMergeTarget, baseOid: string | null,
  stopped: { detail: string; diagnostics?: LockReleaseResult["diagnostics"]; observedTarget?: IntegrationMergeTarget }): Promise<ErrandMergeStop | undefined> {
  const leftOff = await relockAfterAttempt(dependencies, { followed: stopped.detail, lastRead: target });
  if (leftOff === undefined) return undefined;
  const { detail, lockRequest } = leftOff, { argv, stdin } = mergeAgain(run);
  return operationFailedResult(run, "lock-operation-failed", detail, stopped.observedTarget ?? target, baseOid,
    { diagnostics: stopped.diagnostics, remedy: lockRequest === null ? undefined : lockAgainRemedy(lockRequest, argv, stdin) });
}

async function withReheldTarget(
  run: AskedErrandMerge,
  dependencies: ErrandMergeDependencies,
  target: IntegrationMergeTarget,
  baseOid: string | null,
  result: ErrandMergeStop,
): Promise<ErrandMergeStop> {
  return await relock(run, dependencies, target, baseOid, { detail: result.detail,
    diagnostics: result.state === "operation-failed" ? result.diagnostics : undefined }) ?? result;
}

/** the command that starts one base merge, which carries the merge request it was planned for */
export function errandBaseReconcileCommand(
  request: Omit<ErrandMergeRequest, "mergeMethod">,
  expectedBase: string,
  manual: boolean,
  plan?: ReconcilePlan,
) {
  return {
    argv: errandMergeArgv(request),
    stdin: { kind: "reconcile-base", request, expectedBase, manual, ...(plan === undefined ? {} : { plan }) },
  };
}

function errandBaseReconcileRemedy(
  run: ErrandMergeRun,
  expectedBase: string,
  manual: boolean,
  invariant: string,
  correction: string,
  plan?: ReconcilePlan,
) {
  const { argv, stdin } = errandBaseReconcileCommand(run.completed, expectedBase, manual, plan);
  return spineRemedy(invariant, correction, argv, stdin);
}

/** say why the merge command does not act on a blocked plan */
export function describeBlockedErrandPlan({ reason, detail }: Extract<CheckpointMovementPlan, { state: "blocked" }>): string {
  if (detail !== undefined) return detail;
  switch (reason) {
    case "host-pending": return "Host admission remains unresolved for the exact approved target.";
    case "host-refused": return "The host refused the exact approved Errand merge.";
    case "conflict": return "The exact Errand merge has substantive conflicts.";
    case "unsafe-reconcile":
    case "base-unrelated":
      return "The exact evidence does not authorize a safe reconcile.";
  }
}

function manualBaseReconcile(
  run: ErrandMergeRun,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
): z.infer<typeof continuation> | null {
  const { observation, plan, baseOid } = final;
  const { feasibility } = observation;
  if (plan.state !== "blocked" || plan.reason !== "conflict" || feasibility.state !== "substantive-conflict"
    || feasibility.paths.length === 0 || feasibility.base !== baseOid
    || feasibility.head !== run.completed.approvedTarget.headSha) return null;
  return {
    kind: "remedy",
    remedy: errandBaseReconcileRemedy(run, baseOid, true,
      "A manual reconcile must preserve the observed base and approved Errand head.",
      "Reproduce the exact conflict in the Errand checkout"),
  };
}

function reconcileResult(
  run: ErrandMergeRun,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  plan: Extract<CheckpointMovementPlan, { state: "reconcile" }>,
): ErrandMergeStop {
  const { nextAction } = plan;
  const regenerable = nextAction === "reconcile-regenerable";
  return parseStop({
    ...errandResultFrame(run),
    state: regenerable ? "reconcile-regenerable" : "reconcile-base",
    nextAction,
    reason: regenerable ? "regenerable-reconcile-required" : "base-reconcile-required",
    detail: describeCheckpointReconciliation(plan.rule),
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid },
    continuation: {
      kind: "remedy",
      remedy: errandBaseReconcileRemedy(run, final.baseOid, regenerable,
        "The base reconcile must preserve the exact observed base and approved Errand head.",
        regenerable ? "Reproduce the exact conflict in the Errand checkout"
          : "Apply the typed reconcile, then compose a fresh approved merge request",
        // the reconcile hands the plan's overlap on, so its result can join it to the endpoints it merges
        plan.rule === "regenerable-conflict" ? undefined : { rule: plan.rule, movement: final.observation.movement }),
    },
  });
}

/** Execute one approved direct Errand merge effect. */
export async function mergeErrand(
  requestInput: ErrandMergeRequest,
  dependencies: ErrandMergeDependencies,
): Promise<ErrandMergeResult> {
  const request = ErrandMergeRequestSchema.parse(requestInput), run = { submitted: request, completed: request };
  return answerErrandMerge(run, dependencies, observing => runErrandMerge(run, observing));
}

/**
 * make one attempt at a merge whose method is known, and add what each of its results carries: the trees its checks ran
 * on and the approvals asked again
 */
export async function answerErrandMerge(run: ErrandMergeRun, dependencies: ErrandMergeDependencies,
  attempt: (observing: ErrandMergeDependencies) => Promise<ErrandMergeResult>): Promise<ErrandMergeResult> {
  let hostRuns: HostRunTree[] | undefined;
  // the runs come from the check read the merge already makes, so a run that reads no checks states no trees
  const result = await attempt({ ...dependencies, observeChecks: async target => {
    const checks = await dependencies.observeChecks(target);
    if ("checks" in checks) hostRuns = await dependencies.observeHostRuns?.(target.headSha, checks.checks);
    return checks;
  } })
    // the steps from the lock on answer their own failures, so nothing that reaches this has left it off
    .catch((error: unknown) => observationFailureResult(run, error, "provider-operation-failed", null, null));
  return ErrandMergeResultSchema.parse({ ...result, ...(hostRuns === undefined ? {} : { hostRuns }),
    approvalAskedAgain: result.approvalAskedAgain ?? errandApprovalAskedAgain(run.completed) });
}

/** what one step found, or the result that stops the merge there */
type Step<T> = ({ stopped: ErrandMergeStop } & { [K in keyof T]?: undefined }) | ({ stopped?: undefined } & T);

/** read the Errand and its pull request as they are now, where both are still what was approved */
async function readApproved(run: ErrandMergeRun, dependencies: ErrandMergeDependencies):
Promise<Step<{ identity: ErrandMergeRequest["identity"]; target: IntegrationMergeTarget }>> {
  const { approvedTarget } = run.completed;
  let identity: ErrandMergeRequest["identity"];
  try {
    identity = await dependencies.readCurrentIdentity();
  } catch (error) {
    return { stopped: observationFailureResult(run, error, "identity-observation-failed", null, null) };
  }
  const identityMoved = compareErrandMergeBinding(run, { identity, target: approvedTarget, baseOid: null });
  if (identityMoved !== null) return { stopped: identityMoved };
  const target = IntegrationMergeTargetSchema.parse(await dependencies.refreshTarget(approvedTarget));
  const targetMoved = compareErrandMergeBinding(run, { identity, target, baseOid: null });
  return targetMoved === null ? { identity, target } : { stopped: targetMoved };
}

/** resolve the merge method, where it is still the approved one */
async function resolveApprovedMethod(run: ErrandMergeRun, target: IntegrationMergeTarget, dependencies: ErrandMergeDependencies):
Promise<Step<Pick<PlannedErrandMerge, "method" | "policyFingerprint">>> {
  const resolved = await dependencies.resolveMergeMethod(target.repository, target.baseRef);
  if (resolved.state === "blocked" && !forbidsMethod(resolved)) {
    return { stopped: operationFailedResult(run, "merge-method-resolution-failed",
      boundedDetail(resolved.detail, "The merge method's rules could not be read."), target, null) };
  }
  if (resolved.state === "blocked") {
    return { stopped: invalidatedResult(run, "merge-method-moved",
      boundedDetail(resolved.detail, "The target branch does not allow the approved merge method."), target, null,
      { observedMethod: resolved, remedy: resolved.remedy }) };
  }
  if (resolved.repository?.toLowerCase() !== target.repository.toLowerCase() || resolved.stackPosition !== "non-delivery"
    || resolved.method !== run.completed.mergeMethod.method) {
    return { stopped: invalidatedResult(run, "merge-method-moved", "The configured merge method is no longer the approved one.", target, null,
      { observedMethod: resolved }) };
  }
  return { method: resolved.method, policyFingerprint: resolved.policyFingerprint };
}

/** the result for a plan the merge command does not act on */
function blockedPlanResult(run: ErrandMergeRun, final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  plan: Extract<CheckpointMovementPlan, { state: "blocked" }>): ErrandMergeStop {
  const common = {
    ...errandResultFrame(run),
    detail: describeBlockedErrandPlan(plan),
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid },
  };
  if (plan.reason === "host-pending") {
    return parseStop({
      ...common,
      state: "host-pending",
      nextAction: "retry",
      reason: "host-admission-unresolved",
      continuation: exactRetry(
        run,
        "Host admission must resolve for the exact approved Errand target.",
        "Retry the same approved request",
      ),
    });
  }
  if (plan.reason === "host-refused") {
    return parseStop({
      ...common,
      state: "host-refused",
      nextAction: "retry",
      reason: "host-refused",
      continuation: exactRetry(
        run,
        "The host must accept the exact approved Errand target under its configured policy.",
        hostRefusalCorrection(final.observation.admission),
      ),
    });
  }
  return parseStop({
    ...common,
    state: "conflict",
    nextAction: "stop",
    reason: plan.reason === "conflict" ? "substantive-conflict" : "unsafe-reconcile",
    paths: plan.reason === "conflict" ? plan.paths ?? [] : [],
    continuation: manualBaseReconcile(run, final) ?? {
      kind: "terminal-explanation",
      terminalExplanation: "Repair the base or merge evidence, then recompose the exact Errand merge request.",
    },
  });
}

/** plan the merge against its base, where the plan lets it go ahead */
async function planApproved(run: ErrandMergeRun, target: IntegrationMergeTarget, dependencies: ErrandMergeDependencies):
Promise<Step<Pick<PlannedErrandMerge, "final">>> {
  const final = await dependencies.readFinalPlan(target);
  const unread = unreadPlanDetail(final);
  if (final.status === "unavailable" || (unread !== null && finalPlanCovers(final, target))) {
    return { stopped: operationFailedResult(run, "drift-observation-failed", boundedDetail(unread, "The base could not be read."),
      final.target, final.baseOid) };
  }
  if (!finalPlanIsExact(final, target)) {
    return { stopped: invalidatedResult(run, "target-moved", "The final merge evidence no longer describes the exact approved Errand target.",
      final.target, final.baseOid) };
  }
  if (final.plan.state === "blocked") return { stopped: blockedPlanResult(run, final, final.plan) };
  // a reconcile replaces this head, so closure is read when the reconciled head is considered for merge
  return final.plan.state === "reconcile" ? { stopped: reconcileResult(run, final, final.plan) } : { final };
}

/** what the merge command has read by the time it would lift the draft lock */
export interface ApprovedErrandMerge {
  readonly merge: PlannedErrandMerge;
  /** the Errand as it was read last, after the host answered */
  readonly identity: ErrandMergeRequest["identity"];
  readonly closure: ReviewClosure | undefined;
  /** the check reading the host's answer went by, which can be later than the command's own */
  readonly checks?: RequiredChecksObservationResult;
  readonly note?: string;
}

/** make every read of an approved merge that comes before its lock is lifted, where none of them stops it */
export async function readApprovedMerge(run: ErrandMergeRun, dependencies: ErrandMergeDependencies,
  observeAfterBaseMove = false): Promise<Step<ApprovedErrandMerge>> {
  const { stopped: changed, identity: approved, target } = await readApproved(run, dependencies);
  if (changed !== undefined) return { stopped: changed };
  const { stopped: unresolved, method, policyFingerprint } = await resolveApprovedMethod(run, target, dependencies);
  if (unresolved !== undefined) return { stopped: unresolved };
  const { stopped: unplanned, final } = await planApproved(run, target, dependencies);
  if (unplanned !== undefined) return { stopped: unplanned };
  const closure = await dependencies.readClosure(approved, final.target, final.baseOid);
  if (closure !== undefined && closure.blockers.length > 0) return { stopped: errandClosureRefusal(run, final, closure) };
  if (observeAfterBaseMove) return { stopped: errandBaseObservationRetry(run, final) };
  const merge = { run, target, method, policyFingerprint, final };
  const { stopped, note, checks } = await stopOnHostAnswer(merge, { lockLifted: false, checks: await dependencies.observeChecks(target) }, dependencies);
  if (stopped !== undefined) return { stopped };
  let identity: ErrandMergeRequest["identity"];
  try {
    identity = await dependencies.readCurrentIdentity();
  } catch (error) {
    return { stopped: observationFailureResult(run, error, "identity-observation-failed", final.target, final.baseOid) };
  }
  const moved = compareErrandMergeBinding(run, { identity, target: final.target, baseOid: final.baseOid });
  return moved === null ? { merge, identity, closure, checks, note } : { stopped: moved };
}

/**
 * close a merge that already landed. it is looked for first, because a close after it retires the identity a replay would
 * otherwise need.
 */
export async function closeLandedMerge(run: AskedErrandMerge, dependencies: ErrandMergeDependencies): Promise<ErrandMergeResult | undefined> {
  const existing = await dependencies.readMerged(run.submitted.approvedTarget);
  return existing.merged ? mergedResult(run, existing.providerMergeId, dependencies, existing) : undefined;
}

async function runErrandMerge(run: ErrandMergeRun, dependencies: ErrandMergeDependencies): Promise<ErrandMergeResult> {
  const landed = await closeLandedMerge(run, dependencies);
  if (landed !== undefined) return landed;
  const { stopped, merge, identity, closure, note } = await readApprovedMerge(run, dependencies);
  return stopped ?? sendErrandMerge(merge, identity, { acceptedRisk: standingAcceptedRisk(closure), note }, dependencies);
}

/** keep the host's note and the check reading it went by if the merge can go ahead, or restore the draft lock before reporting a stop */
async function stopOnHostAnswer(merge: PlannedErrandMerge, reading: { lockLifted: boolean; checks?: RequiredChecksObservationResult },
  dependencies: ErrandMergeDependencies): Promise<{ stopped?: ErrandMergeStop } & Pick<ApprovedErrandMerge, "checks" | "note">> {
  const { run, target, final } = merge;
  const { outcome, mergeLock, checks } = await askErrandHost(merge, reading, dependencies.hostMerge);
  if (outcome.outcome === "proceed") return { note: outcome.note, checks };
  if (outcome.outcome === "target-moved") {
    const { liveTarget, detail } = describeMovedTarget(target, outcome);
    const stopped = invalidatedResult(run, "target-moved", boundedDetail(detail, "The pull request moved after the approval."), liveTarget, final.baseOid);
    const reheld = reading.lockLifted ? await relock(run, dependencies, lastReadTarget(target, liveTarget), final.baseOid,
      { detail: stopped.detail, observedTarget: liveTarget }) : undefined;
    return { stopped: reheld ?? stopped };
  }
  const result = outcome.outcome === "reconcile" ? reconcileResult(run, final, BEHIND_HEAD_PLAN)
    : parseStop(describeHeldErrandMerge(merge, { outcome, mergeLock }, reading.checks));
  return { stopped: reading.lockLifted ? await withReheldTarget(run, dependencies, target, final.baseOid, result) : result };
}

/** lift the lock, read the host once more and send the merge; every stop from here on puts the lock back */
export async function sendErrandMerge(merge: PlannedErrandMerge, identity: ErrandMergeRequest["identity"], facts: LandingFacts,
  dependencies: ErrandMergeDependencies): Promise<ErrandMergeResult> {
  const { run, target, final: { baseOid } } = merge;
  const reheld = (result: ErrandMergeStop) => withReheldTarget(run, dependencies, target, baseOid, result);
  let release: LockReleaseResult;
  try {
    release = await dependencies.releaseLock(target, identity);
  } catch (error) {
    return reheld(operationFailedResult(run, "lock-operation-failed", failureDetail(error), target, baseOid));
  }
  if (release.state !== "released" && release.state !== "no-lock") return reheld(refusedLockResult(merge, release.diagnostics));
  try {
    const answer = release.state === "released" ? await stopOnHostAnswer(merge, { lockLifted: true }, dependencies) : {};
    return answer.stopped ?? await settleErrandMerge(merge, { ...facts, note: answer.note ?? facts.note }, dependencies);
  } catch (error) {
    return reheld(observationFailureResult(run, error, "provider-operation-failed", target, baseOid));
  }
}

/** the result for a lock that could not be lifted, which ends the approval only where the refusal shows a change */
function refusedLockResult({ run, target, final: { baseOid } }: PlannedErrandMerge, diagnostics: LockReleaseResult["diagnostics"]): ErrandMergeStop {
  const shown = lockRefusalChange(diagnostics);
  if (shown === null) {
    return operationFailedResult(run, "lock-operation-failed", "The exact Errand merge lock could not be released.", target, baseOid, { diagnostics });
  }
  // the refusal says which part differs, not what the pull request is now
  return invalidatedResult(run, "target-moved", boundedDetail(describeLockRefusal(diagnostics), "The pull request moved after the approval."),
    null, baseOid, { shown });
}

function unknownOutcomeResult(run: ErrandMergeRun, observedTarget: IntegrationMergeTarget, observedBaseOid: string,
  unknown: { mutationDetail: string; confirmationDetail: string }): ErrandMergeStop {
  return parseStop({
    ...errandResultFrame(run),
    state: "merge-outcome-unknown",
    nextAction: "retry",
    reason: "mutation-outcome-unknown",
    detail: "The exact Errand merge effect could not be confirmed.",
    coordinates: { observedTarget, observedBaseOid },
    mutationDetail: unknown.mutationDetail,
    confirmationDetail: unknown.confirmationDetail,
    continuation: exactRetry(
      run,
      "An ambiguous mutating request is confirmed before another merge attempt.",
      "Retry the exact approved request to confirm or resume",
    ),
  });
}

/** send the merge once, and give the result its answer leaves */
async function settleErrandMerge(merge: PlannedErrandMerge, facts: LandingFacts,
  dependencies: ErrandMergeDependencies): Promise<ErrandMergeResult> {
  const { run, target, method, final: { baseOid } } = merge;
  let merged: PinnedMergeResult;
  try {
    merged = await dependencies.mergePinned(target, method);
  } catch (error) {
    const mutationDetail = failureDetail(error);
    let confirmed: Awaited<ReturnType<ErrandMergeDependencies["readMerged"]>>;
    try {
      confirmed = await dependencies.readMerged(target);
    } catch (confirmationError) {
      return unknownOutcomeResult(run, target, baseOid, { mutationDetail, confirmationDetail: failureDetail(confirmationError) });
    }
    return confirmed.merged
      ? mergedResult(run, confirmed.providerMergeId, dependencies, { ...facts, confirmationDetail: confirmed.confirmationDetail })
      : withReheldTarget(run, dependencies, target, baseOid, operationFailedResult(run, "provider-operation-failed", mutationDetail, target, baseOid));
  }
  switch (merged.state) {
    case "merged": return mergedResult(run, merged.providerMergeId, dependencies, facts);
    case "merge-outcome-unknown":
      // the close this prints reads the landing, base included, from the host before it removes anything
      return merged.hostMerged ? mergedResult(run, null, dependencies, { ...facts, confirmationDetail: merged.confirmationDetail })
        : unknownOutcomeResult(run, merged.target, baseOid, merged);
    case "head-moved": {
      const movedTarget = { ...merged.target, headSha: merged.actualHead };
      return withReheldTarget(run, dependencies, movedTarget, baseOid,
        invalidatedResult(run, "target-moved", merged.detail, movedTarget, baseOid));
    }
    case "refused":
    case "base-currentness-required": return settleRefusedMerge(merge, merged, facts.acceptedRisk, dependencies);
    case "operation-failed": return withReheldTarget(run, dependencies, merged.target, baseOid,
      operationFailedResult(run, "provider-operation-failed", boundedDetail(merged.detail, "The merge request failed."), merged.target, baseOid));
  }
}

/** plan a refused merge again, and give the result for what the plan shows, with the lock put back */
async function settleRefusedMerge(merge: PlannedErrandMerge, refused: Extract<PinnedMergeResult, { state: "refused" | "base-currentness-required" }>,
  acceptedRisk: AcceptedReviewRisk | undefined, dependencies: ErrandMergeDependencies): Promise<ErrandMergeResult> {
  const { run, target, final: { baseOid } } = merge;
  const said = boundedDetail(refused.detail, "The host refused the exact approved Errand merge.");
  const unplanned = (failure: string) => boundedDetail(`${said} ARC could not plan the merge again: ${failure}`, said);
  let replan: ErrandMergeFinalPlan;
  try {
    replan = await dependencies.readFinalPlan(target, { state: refused.state, detail: said });
  } catch (error) {
    return withReheldTarget(run, dependencies, refused.target, baseOid,
      observationFailureResult(run, error, "drift-observation-failed", refused.target, baseOid, unplanned));
  }
  const at = replan.target ?? refused.target;
  const reheld = (result: ErrandMergeStop) => withReheldTarget(run, dependencies, at, replan.baseOid, result);
  const unread = unreadPlanDetail(replan);
  if (replan.status === "unavailable") {
    return reheld(operationFailedResult(run, "drift-observation-failed", unplanned(replan.detail), replan.target, replan.baseOid));
  }
  if (unread === null ? !finalPlanIsExact(replan, target) : !finalPlanCovers(replan, target)) {
    return reheld(invalidatedResult(run, "target-moved", "The target moved while the host's refusal was being classified.", at, replan.baseOid));
  }
  if (replan.baseOid !== baseOid) return reobserveErrandAfterBaseMove(run, dependencies, replan);
  if (unread !== null) return reheld(operationFailedResult(run, "drift-observation-failed", unplanned(unread), at, baseOid));
  if (refused.state === "base-currentness-required") return reheld(currentBaseResult(run, replan));
  if (replan.plan.state !== "blocked" || replan.plan.reason !== "host-refused") {
    return reheld(operationFailedResult(run, "provider-operation-failed",
      boundedDetail(`${said} ARC could not match this refusal to a plan.`, said), at, baseOid));
  }
  // the lock goes back before the host is asked, so that this read cannot leave the pull request unlocked
  return await relock(run, dependencies, at, baseOid, { detail: said })
    ?? parseStop(await describeRefusedErrandMerge(merge, { detail: said, acceptedRisk }, dependencies.hostMerge));
}

/** the result for a host that requires the current base: the base merge, or why it cannot be made */
function currentBaseResult(run: ErrandMergeRun, replan: Extract<ErrandMergeFinalPlan, { status: "available" }>): ErrandMergeStop {
  if (replan.plan.state === "reconcile") return reconcileResult(run, replan, replan.plan);
  return operationFailedResult(
    run,
    "provider-operation-failed",
    "The host requires the current base, but ARC could not safely merge it in: "
      + ((replan.plan.state === "blocked" ? replan.plan.detail : undefined)
        ?? "the base or the merge could not be read, the two share no history, or they conflict."),
    replan.target,
    replan.baseOid,
    { nextAction: "stop" },
  );
}

/**
 * look once more after the base moved, with the lock back on. it never sends, whatever it finds, since what let this
 * attempt send was read at the base as it was.
 */
async function reobserveErrandAfterBaseMove(run: ErrandMergeRun, dependencies: ErrandMergeDependencies,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>): Promise<ErrandMergeResult> {
  const reheld = await withReheldTarget(run, dependencies, final.target, final.baseOid, errandBaseObservationRetry(run, final));
  if (reheld.state !== "merge-retry") return reheld;
  return await closeLandedMerge(run, dependencies) ?? (await readApprovedMerge(run, dependencies, true)).stopped ?? reheld;
}

function errandBaseObservationRetry(run: ErrandMergeRun,
  final: Extract<ErrandMergeFinalPlan, { status: "available" }>): ErrandMergeStop {
  return parseStop({
    ...errandResultFrame(run),
    state: "merge-retry", nextAction: "retry", reason: "base-observation-changed",
    detail: "The base moved while classifying the host response.",
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid }, observation: final.observation,
    continuation: exactRetry(run, "The target and merge method still bind the approved Errand merge.",
      "Retry the approved request against the newly observed base"),
  });
}

function errandClosureRefusal(run: ErrandMergeRun, final: Extract<ErrandMergeFinalPlan, { status: "available" }>,
  closure: ReviewClosure): ErrandMergeStop {
  const detail = closure.blockers[0]?.remedy ?? "Finish the launched review before merging.";
  return parseStop({
    ...errandResultFrame(run),
    state: "review-closure-open", nextAction: "retry", closure, detail,
    coordinates: { observedTarget: final.target, observedBaseOid: final.baseOid },
    continuation: exactRetry(run, "The launched reviews must be settled before merging.", detail),
  });
}

/** Compare a fresh Errand identity and target with one approved merge request. */
export function validateErrandMergeBinding(
  requestInput: ErrandMergeRequest,
  observed: {
    readonly identity: ErrandMergeRequest["identity"];
    readonly target: ErrandMergeRequest["approvedTarget"];
    readonly baseOid: string | null;
  },
): Extract<ErrandMergeResult, { state: "invalidated" }> | null {
  const request = ErrandMergeRequestSchema.parse(requestInput);
  return compareErrandMergeBinding({ submitted: request, completed: request }, observed);
}

function compareErrandMergeBinding(run: ErrandMergeRun, observed: Parameters<typeof validateErrandMergeBinding>[1]):
ReturnType<typeof validateErrandMergeBinding> {
  const { completed: request } = run;
  const identityMatches = observed.identity.slug === request.identity.slug
    && observed.identity.claimId === request.identity.claimId
    && observed.identity.branch === request.identity.branch
    && observed.identity.generation === request.identity.generation;
  const targetMatches = observed.target.repository.toLowerCase()
      === request.approvedTarget.repository.toLowerCase()
    && observed.target.pullRequest === request.approvedTarget.pullRequest
    && observed.target.baseRef === request.approvedTarget.baseRef
    && observed.target.headRef === request.approvedTarget.headRef
    && observed.target.headSha === request.approvedTarget.headSha;
  const reason = !identityMatches ? "identity-moved" as const
    : !targetMatches ? "target-moved" as const
      : null;
  if (reason === null) return null;
  const detail = reason === "identity-moved"
    ? "The current Errand identity no longer matches the approved generation."
    : "The current change-request target no longer matches the approved target.";
  return invalidatedResult(run, reason, detail, observed.target, observed.baseOid);
}
