/** decide whether a hosted read leaves a starting point */

import { checkpointUnrelatedBaseRemedy, type SpineRemedy } from "../../scripts/integration/spine-refusal.js";
import type { PathTreatmentContext } from "../evidence-applicability/path-treatment.js";
import { resolveSoleMergeBase, type SoleMergeBaseResult } from "./base-overlap.js";
import type { GitExec, RawGitExec } from "./exec.js";
import { readHistoryCompleteness } from "./history-completeness.js";
import { isGitObjectId } from "./object-id.js";
import { isGitProcessError } from "./process-error.js";
import { createExecaGitExec } from "./process-executor.js";
import { compareReviewToHead, type ReviewStartingPoint } from "./review-comparison.js";

/** a snapshot against the base being considered for admission */
export type HostedReviewObservation =
  | {
    readonly kind: "observed";
    readonly baseTipSha: string;
    readonly mergeBase: SoleMergeBaseResult;
    readonly pullRequestBase: string;
  }
  | { readonly kind: "unavailable"; readonly detail: string };

/** the head and base under consideration, with the earlier pair that still stands */
export interface HostedReviewRequest {
  readonly headSha: string;
  readonly admittedBase: string;
  readonly earlierStartingPoint: ReviewStartingPoint | null;
}

/** local Git access and projected-path classification for both observations */
export interface HostedReviewGitOptions {
  readonly cwd: string;
  readonly exec?: GitExec;
  readonly rawExec?: RawGitExec;
  readonly treatmentContext?: PathTreatmentContext;
}

/** the request snapshot retained for settlement */
export interface AdmittedHostedReviewRequest extends HostedReviewRequest {
  readonly observation: {
    readonly baseTipSha: string;
    readonly mergeBaseSha: string;
    readonly pullRequestBase: string;
  };
}

/** the admission outcome for a prospective request */
export type HostedReviewAdmission =
  | { readonly kind: "admitted"; readonly request: AdmittedHostedReviewRequest }
  | HostedReviewNotAdmitted;

type AdmissionRemedy =
  | { readonly kind: "retry" }
  | { readonly kind: "reconcile-base"; readonly base: string; readonly baseTipSha: string }
  | { readonly kind: "confirm-branch-base"; readonly instruction: SpineRemedy }
  | { readonly kind: "restore-admitted-base"; readonly base: string }
  | { readonly kind: "local-read-or-accepted-stop" };

export interface HostedReviewNotAdmitted {
  readonly kind: "not-admitted";
  readonly reason: "observation-unavailable" | "ambiguous-merge-base" | "base-unrelated"
    | "base-mismatch" | "earlier-coverage-changed";
  readonly detail: string;
  readonly remedy: AdmissionRemedy;
  readonly countsPass: false;
  readonly recordRequest: false;
}

function notAdmitted(
  reason: HostedReviewNotAdmitted["reason"],
  detail: string,
  remedy: AdmissionRemedy,
): HostedReviewNotAdmitted {
  return { kind: "not-admitted", reason, detail, remedy, countsPass: false, recordRequest: false };
}

/** the outcome of observing an admitted request's completion */
export type HostedReviewCompletion =
  | { readonly kind: "starting-point"; readonly startingPoint: ReviewStartingPoint; readonly countsPass: true }
  | RefusedHostedReviewCompletion
  | UnobservedHostedReviewCompletion;

export interface UnobservedHostedReviewCompletion {
  readonly kind: "completion-not-observed";
  readonly detail: string;
  readonly countsPass: false;
  readonly requestOpen: true;
  readonly providerRunSpent: true;
  readonly remedy: { readonly kind: "retry-completion" };
}

/** keep an acknowledged request open if the completion cannot be observed */
export function completionNotObserved(detail: string): UnobservedHostedReviewCompletion {
  return {
    kind: "completion-not-observed", detail, countsPass: false, requestOpen: true, providerRunSpent: true,
    remedy: { kind: "retry-completion" },
  };
}

function localGit(options: HostedReviewGitOptions): GitExec {
  const git = options.exec ?? createExecaGitExec();
  return (command, args, controls) => git(command, args, { ...controls, cwd: options.cwd, objectAccess: "local-only" });
}

type ObservedMergeBase = Exclude<SoleMergeBaseResult, { status: "unavailable" }>;
type ObservationFailure = Extract<HostedReviewObservation, { kind: "unavailable" }>;
type CheckedObservation = Extract<HostedReviewObservation, { kind: "observed" }> & {
  readonly mergeBase: ObservedMergeBase;
};

async function checkObservation(
  exec: GitExec,
  headSha: string,
  observation: HostedReviewObservation,
): Promise<CheckedObservation | ObservationFailure> {
  if (observation.kind === "unavailable") return observation;
  const failure = await checkObservationInputs(exec, headSha, observation.baseTipSha);
  if (failure !== null) return failure;
  const observedBase = observation.mergeBase;
  if (observedBase.status === "unavailable") return { kind: "unavailable", detail: observedBase.detail };
  const actualBase = await resolveSoleMergeBase({
    exec, leftRevision: observation.baseTipSha, rightRevision: headSha,
  });
  if (!sameMergeBase(observedBase, actualBase)) {
    return { kind: "unavailable", detail: "Could not verify the observed merge base for the request head and base tip." };
  }
  return { ...observation, mergeBase: observedBase };
}

async function checkObservationInputs(exec: GitExec, headSha: string, baseTipSha: string): Promise<ObservationFailure | null> {
  const history = await readHistoryCompleteness({ exec });
  if (history.kind !== "complete") {
    return {
      kind: "unavailable",
      detail: history.kind === "shallow"
        ? "Fetch the complete history with git fetch --unshallow, then retry."
        : "Git could not establish whether the local history is complete.",
    };
  }
  if (!isGitObjectId(headSha) || !isGitObjectId(baseTipSha)) {
    return { kind: "unavailable", detail: "The head and observed base tip must be exact commit IDs." };
  }
  return null;
}

function sameMergeBase(expected: ObservedMergeBase, actual: SoleMergeBaseResult): boolean {
  switch (expected.status) {
    case "resolved": return actual.status === "resolved" && expected.mergeBase === actual.mergeBase;
    case "ambiguous": return actual.status === "ambiguous" && expected.count === actual.count;
    case "unrelated": return actual.status === "unrelated";
  }
}

/** determine whether a hosted request can proceed */
export async function admitHostedReview(
  options: HostedReviewGitOptions,
  request: HostedReviewRequest,
  snapshot: HostedReviewObservation,
): Promise<HostedReviewAdmission> {
  const observation = await checkObservation(localGit(options), request.headSha, snapshot);
  if (observation.kind === "unavailable") {
    return notAdmitted("observation-unavailable", observation.detail, { kind: "retry" });
  }
  if (observation.mergeBase.status === "ambiguous") {
    return notAdmitted("ambiguous-merge-base", observation.mergeBase.detail, {
      kind: "reconcile-base", base: request.admittedBase, baseTipSha: observation.baseTipSha,
    });
  }
  if (observation.mergeBase.status === "unrelated") {
    return notAdmitted("base-unrelated", observation.mergeBase.detail, {
      kind: "confirm-branch-base", instruction: checkpointUnrelatedBaseRemedy(observation.baseTipSha),
    });
  }
  if (observation.pullRequestBase !== request.admittedBase) {
    return notAdmitted("base-mismatch", "The pull request targets a different base.", {
      kind: "restore-admitted-base", base: request.admittedBase,
    });
  }
  const coverage = await checkEarlierCoverage(options, request, observation);
  if (coverage !== null) {
    return notAdmitted(coverage.reason, coverage.detail, {
      kind: coverage.reason === "earlier-coverage-changed" ? "local-read-or-accepted-stop" : "retry",
    });
  }
  return {
    kind: "admitted",
    request: {
      ...request,
      observation: {
        baseTipSha: observation.baseTipSha,
        mergeBaseSha: observation.mergeBase.mergeBase,
        pullRequestBase: observation.pullRequestBase,
      },
    },
  };
}

interface LiveHostedReviewHead {
  readonly pullRequestHeadSha: string;
  readonly pullRequestBase: string;
}

interface LiveHostedReviewObservation extends LiveHostedReviewHead {
  readonly kind: "live";
  readBaseTip(): Promise<string>;
}

type LiveHostedReviewCompletion =
  | UnobservedHostedReviewCompletion
  | (Exclude<HostedReviewCompletion, UnobservedHostedReviewCompletion> & {
    observation: LiveHostedReviewHead & { baseTipSha: string; mergeBase: ObservedMergeBase };
  })
  | (RefusedHostedReviewCompletion & {
    reason: "pull-request-head-changed" | "pull-request-base-changed"; observation: LiveHostedReviewHead;
  });

/** determine whether a hosted completion leaves a starting point */
export function completeHostedReview(options: HostedReviewGitOptions, request: AdmittedHostedReviewRequest,
  snapshot: HostedReviewObservation): Promise<HostedReviewCompletion>;
export function completeHostedReview(options: HostedReviewGitOptions, request: AdmittedHostedReviewRequest,
  snapshot: LiveHostedReviewObservation): Promise<LiveHostedReviewCompletion>;
export async function completeHostedReview(
  options: HostedReviewGitOptions,
  request: AdmittedHostedReviewRequest,
  snapshot: HostedReviewObservation | LiveHostedReviewObservation,
): Promise<HostedReviewCompletion | LiveHostedReviewCompletion> {
  const exec = localGit(options);
  if (snapshot.kind === "live") return completeLiveHostedReview(options, exec, request, snapshot);
  const observation = await checkObservation(exec, request.headSha, snapshot);
  if (observation.kind === "unavailable") {
    return completionNotObserved(observation.detail);
  }
  return completeCheckedHostedReview(options, exec, request, observation);
}

async function completeLiveHostedReview(options: HostedReviewGitOptions, exec: GitExec,
  request: AdmittedHostedReviewRequest, snapshot: LiveHostedReviewObservation): Promise<LiveHostedReviewCompletion> {
  const { pullRequestHeadSha, pullRequestBase } = snapshot;
  const head = { pullRequestHeadSha, pullRequestBase };
  if (!isGitObjectId(pullRequestHeadSha)) return completionNotObserved("Could not observe the exact pull request head.");
  if (pullRequestHeadSha !== request.headSha) {
    const reason = "pull-request-head-changed";
    return { ...refusedCompletion(reason, "The pull request head changed during the hosted review."), reason, observation: head };
  }
  if (pullRequestBase !== request.admittedBase) {
    const reason = "pull-request-base-changed";
    return { ...refusedCompletion(reason, "The pull request now targets a different base."), reason, observation: head };
  }
  let baseTipSha: string;
  try {
    baseTipSha = await snapshot.readBaseTip();
  } catch (error) {
    return completionNotObserved(error instanceof Error ? error.message : String(error));
  }
  const failure = await checkObservationInputs(exec, request.headSha, baseTipSha);
  if (failure !== null) return completionNotObserved(failure.detail);
  const mergeBase = await resolveSoleMergeBase({ exec, leftRevision: baseTipSha, rightRevision: request.headSha });
  if (mergeBase.status === "unavailable") return completionNotObserved(mergeBase.detail);
  const observation = { ...head, baseTipSha, mergeBase };
  const verdict = await completeCheckedHostedReview(options, exec, request, { ...observation, kind: "observed" });
  return verdict.kind === "completion-not-observed" ? verdict : { ...verdict, observation };
}

async function completeCheckedHostedReview(options: HostedReviewGitOptions, exec: GitExec,
  request: AdmittedHostedReviewRequest, observation: CheckedObservation): Promise<HostedReviewCompletion> {
  const difference = changedMergeBase(request, observation);
  if (difference !== null) return difference;
  const tipMovement = await checkTipMovement(exec, request.observation.baseTipSha, observation.baseTipSha);
  if (tipMovement !== null) return tipMovement;
  if (observation.pullRequestBase !== request.admittedBase) {
    return refusedCompletion("pull-request-base-changed", "The pull request now targets a different base.");
  }
  const coverage = await checkEarlierCoverage(options, request, observation);
  if (coverage?.reason === "observation-unavailable") {
    return completionNotObserved(coverage.detail);
  }
  if (coverage !== null) return refusedCompletion(coverage.reason, coverage.detail);
  return {
    kind: "starting-point",
    startingPoint: { diffBaseSha: request.observation.mergeBaseSha, headSha: request.headSha },
    countsPass: true,
  };
}

interface RefusedHostedReviewCompletion {
  readonly kind: "refused-completion";
  readonly reason: "pull-request-head-changed" | "merge-base-changed" | "base-tip-not-descendant" | "pull-request-base-changed"
    | "earlier-coverage-changed";
  readonly detail: string;
  readonly countsPass: true;
  readonly remedy: { readonly kind: "fresh-read" } | { readonly kind: "local-read-or-accepted-stop" };
}

function refusedCompletion(
  reason: RefusedHostedReviewCompletion["reason"],
  detail: string,
): RefusedHostedReviewCompletion {
  return {
    kind: "refused-completion", reason, detail, countsPass: true,
    remedy: { kind: reason === "earlier-coverage-changed" ? "local-read-or-accepted-stop" : "fresh-read" },
  };
}

function changedMergeBase(
  request: AdmittedHostedReviewRequest,
  observation: CheckedObservation,
): HostedReviewCompletion | null {
  const base = observation.mergeBase;
  if (base.status !== "resolved") return refusedCompletion("merge-base-changed", base.detail);
  return base.mergeBase === request.observation.mergeBaseSha
    ? null
    : refusedCompletion("merge-base-changed", "The head has a different merge base with the observed tip.");
}

async function checkTipMovement(exec: GitExec, before: string, after: string): Promise<HostedReviewCompletion | null> {
  if (before === after) return null;
  try {
    await exec("git", ["merge-base", "--is-ancestor", before, after]);
    return null;
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) {
      return refusedCompletion("base-tip-not-descendant", "The observed base tip does not descend from the request tip.");
    }
    return completionNotObserved("Could not verify the movement of the observed base tip.");
  }
}

async function checkEarlierCoverage(
  options: HostedReviewGitOptions,
  request: HostedReviewRequest,
  observation: CheckedObservation,
): Promise<{ reason: "earlier-coverage-changed" | "observation-unavailable"; detail: string } | null> {
  const startingPoint = request.earlierStartingPoint;
  if (startingPoint === null) return null;
  const { cwd, exec, rawExec, treatmentContext } = options;
  const comparison = await compareReviewToHead({
    cwd, exec, rawExec, treatmentContext, startingPoint,
    baseTipSha: observation.baseTipSha,
    currentHeadSha: startingPoint.headSha,
  });
  if (comparison.kind === "carries") return null;
  if (comparison.kind === "could-not-run") {
    return { reason: "observation-unavailable", detail: `${comparison.detail} ${comparison.recovery.remedy}` };
  }
  return { reason: "earlier-coverage-changed", detail: "The observed base changed what the earlier read covered." };
}
