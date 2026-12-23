/**
 * The `publish` verb — schedule publication for an `Active` WU (`Active → Integrating`).
 *
 * `publish` is the forward half of the `publish` ⊥ `reopen` phase-axis pair: it
 * marks the start of publication, not the merge — the integration-interlock owns
 * merge approval. A `set-phase`-only move — `Active → Integrating`, no
 * location move and no branch rotation (the working branch already carries its
 * `<type>/` prefix from `activate`) — that fires the render + `user-workspace`
 * side-effects and sets the integration orientation from caller inputs.
 *
 * The verb stays thin: it supplies the two soft-field `input` values the edge
 * requires — `Last Completed` (the work being published) and `Next Action` (the
 * integration pointer) — and dispatches through {@link executeTransition}; the
 * `set-phase` leg, the side-effects, and the soft-field disposition (resetting the
 * now-closed `Next Task`) are the table's. Neither value is invented: `Next Action`
 * is the pointer the transition's own publication boundary carries, and
 * `Last Completed` is read from the task list's terminal completed task. A caller may
 * override either, and an underivable `Last Completed` refuses before any mutation
 * rather than fabricating one. A non-`Active` source falls to the table's
 * illegal-edge lookup.
 *
 * @module
 */

import type { ReviewIntegrationBoundary } from "../../store/kinds/review/integration-boundary/schema.js";
import { HeadMergeGateRefusal, observeHeadMergeGate, type HeadMergeGateEvidence, type HeadMergeGatePort } from "../../checks/head-merge-gate.js";
import { readNamedVerificationTask, requireClosedVerificationTask, VerificationTaskRefusal, type VerificationTaskEvidence } from "../verification-task.js";
import type { Store } from "../../store/contract.js";
import type { Mutation, RecordObservation } from "../../store/write.js";
import type { ReviewReadinessBinding } from "../../store/kinds/review/integration-boundary/readiness.js";
import { IntegrationBoundaryLocusV2Schema, type IntegrationBoundaryLocusV2 } from "../../../scripts/review-gate/policy/integration-boundary-locus-v2.js";
import type { OwnerIdentity, RecordReference } from "../../store/identity.js";
import { usesOffBranchState } from "../../store/lifecycle-write.js";
import type { StoreRefusal } from "../../store/refusal.js";
import { runStorePublish } from "./publish-store.js";
import { join } from "node:path";

import { parseMetaRecord } from "../../active/meta-reader.js";
import { resolveTaskListPath } from "../../../commands/active/status.js";
import { resolveLastCompletedTask } from "../../task-list/cursor.js";
import { spineRemedy, type SpineRemedy } from "../../../scripts/integration/spine-refusal.js";
import {
  executeTransition,
  resumeTransitionFinalization,
  type ExecuteTransitionContext,
  type TransitionOutcome,
} from "../lifecycle-executor.js";
import type {
  CurrentWuReconcileHost,
  CurrentWuReconcileResult,
} from "../side-effects/discharge-dep-edges.js";
import { SlugSchema } from "../../kernel/index.js";
import { resolveArcPath } from "../../layout/index.js";
import {
  IntegrationBoundaryLocusSchema,
  parseIntegrationBoundaryLocus,
  projectPublicationBoundary,
  type IntegrationBoundaryLocus,

  type StandardReviewReservationV1,
} from "../../../scripts/review-gate/policy/integration-boundary-locus.js";

export type SubmissionAuthorization =
  | {
    status: "authorized";
    reservation: StandardReviewReservationV1 | null;
    terminus: ReviewIntegrationBoundary["terminus"];
  }
  | { status: "refused"; reason: string };

/** Admit only the exact current Candidate's settled-or-reserved pre-publication boundary. */
export function authorizeSubmission(input: {
  expectedCandidateId: string;
  expectedCandidateSubjectDigest: string;
  boundary: ReviewIntegrationBoundary;
  currentStandardLaneOwnerVersion?: number;
  currentReadinessBinding?: ReviewReadinessBinding;
}): SubmissionAuthorization {
  const boundary = parsePublicationAuthorizationBoundary(input.boundary);
  if (boundary.candidateId !== input.expectedCandidateId) {
    return { status: "refused", reason: "Submission boundary does not match the current Candidate." };
  }
  // The reviewable subject rather than the head: what a pre-publication boundary settles is a review
  // of content, so only changed content can outdate it. Operational-only advances between the two
  // verbs — a reconcile, the convergence attestation, the staged boundary itself — leave it standing.
  if (boundary.candidateSubjectDigest !== input.expectedCandidateSubjectDigest) {
    return {
      status: "refused",
      reason: "Submission boundary was written for different reviewable content.",
    };
  }
  if (boundary.locus !== "candidate-publish-ready") {
    return {
      status: "refused",
      reason: `Candidate pre-publication obligations remain open (${boundary.locus}).`,
    };
  }
  const progressFailure = publicationProgressFailure(boundary, input.currentStandardLaneOwnerVersion,
    input.currentReadinessBinding, "publication readiness");
  if (progressFailure !== null) return { status: "refused", reason: progressFailure };
  return { status: "authorized", reservation: boundary.reservation, terminus: boundary.terminus };
}

/** Admit a current Candidate, including an already-recorded publication claim. */
export function authorizeActivePublication(input: {
  candidateId: string;
  candidateSubjectDigest: string;
} & ({ boundary: IntegrationBoundaryLocus; standardLaneOwnerVersion: number; currentReadinessBinding?: never }
  | { boundary: IntegrationBoundaryLocusV2; standardLaneOwnerVersion?: never; currentReadinessBinding?: ReviewReadinessBinding })): SubmissionAuthorization {
  const { candidateId, candidateSubjectDigest, standardLaneOwnerVersion } = input;
  const boundary = parsePublicationAuthorizationBoundary(input.boundary);
  if (boundary.locus !== "publication-pending") {
    return authorizeSubmission({
      expectedCandidateId: candidateId,
      expectedCandidateSubjectDigest: candidateSubjectDigest,
      boundary,
      currentStandardLaneOwnerVersion: standardLaneOwnerVersion,
      currentReadinessBinding: input.currentReadinessBinding,
    });
  }
  if (boundary.candidateId !== candidateId
    || boundary.candidateSubjectDigest !== candidateSubjectDigest) {
    return { status: "refused", reason: "Publication boundary does not match the current Candidate." };
  }
  const progressFailure = publicationProgressFailure(boundary, standardLaneOwnerVersion,
    input.currentReadinessBinding, "the publication claim");
  if (progressFailure !== null) return { status: "refused", reason: progressFailure };
  return { status: "authorized", reservation: boundary.reservation, terminus: boundary.terminus };
}

function parsePublicationAuthorizationBoundary(boundary: ReviewIntegrationBoundary): ReviewIntegrationBoundary {
  return boundary.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema.parse(boundary) : parseIntegrationBoundaryLocus(boundary);
}

function publicationProgressFailure(
  boundary: Extract<ReviewIntegrationBoundary, { locus: "candidate-publish-ready" | "publication-pending" }>,
  version: number | undefined, binding: ReviewReadinessBinding | undefined, recordedAt: string,
): string | null {
  if (boundary.schemaVersion === 1) return version !== undefined && boundary.standardLaneOwnerVersion !== version
    ? `Standard review progress changed after ${recordedAt} was recorded.` : null;
  if (binding?.status !== "complete") return `Standard review readiness is incomplete: ${binding?.condition
    ?? "the current binding is unavailable"}. Restore complete review listings and retry publication.`;
  if (boundary.readinessBinding === null) return "Publication readiness is unbound. Run pre-publication review again.";
  return boundary.readinessBinding === binding.digest ? null
    : `Standard review progress changed after ${recordedAt} was recorded. Run pre-publication review again.`;
}

/** The orientation inputs a `publish` supplies. */
export interface PublishParams {
  /** Exact already-selected subject, when the caller holds one. */
  reference?: RecordReference;
  /** Target WU name (the CLI defaults this to the current Active WU). */
  name: string;
  /** Override for `Last Completed`; absent reads the task list's terminal completed task. */
  lastCompleted?: string;
  /** Override for `Next Action`; absent uses the publication boundary's own pointer. */
  nextAction?: string;
  /** Exact current Candidate identity read from its managed record. */
  candidateId: string;
  /** Exact reviewable-subject digest the durable review boundary must have been written for. */
  candidateSubjectDigest: string;
  /** Opaque Candidate version read before asynchronous subject projection, when native. */
  candidateVersion?: string | null;
  /** Whether the managed Candidate lineage still matches the current reviewable subject. */
  candidateCurrent: boolean;
  /** Durable pre-publication boundary reduced from review evidence. */
  boundary: ReviewIntegrationBoundary;
  /** Re-read Candidate authority after reconcile has applied every current-WU write. */
  refreshCandidateAuthorization(): Promise<{
    candidateId: string;
    candidateSubjectDigest: string;
    candidateCurrent: boolean;
    candidateVersion?: string | null;
  }>;
  /** Re-read the live Candidate standard-lane owner before relying on saved readiness. */
  readStandardLaneOwnerVersion(): Promise<number>;
  /** Recompute native standard-lane records and pending attempts before publication. */
  readReadinessBinding?(): Promise<ReviewReadinessBinding>;
  /** Prepare the native publication claim for the lifecycle transition's atomic batch. */
  preparePublicationClaim?(boundary: IntegrationBoundaryLocusV2): Promise<Mutation>;
  /** Version-check and persist the exact publication claim before lifecycle mutation begins. */
  claimPublicationBoundary(boundary: ReviewIntegrationBoundary): Promise<void>;
  /** Normal merge gate and the commit being admitted to publication. */
  mergeGate?: HeadMergeGatePort & { approvedHead: string };
  requireClosedVerificationTask?: true;
  /** Explicit authority to retain advisory-only reconcile findings while entering review. */
  allowAdvisories?: boolean;
}

const NOT_ACTIVE_REMEDY = (name: string): SpineRemedy => spineRemedy(
  "Submission runs only from an Active design unit.",
  "Confirm the design unit's lifecycle state",
  ["arc", "status", name, "--json"],
);

const CANDIDATE_REMEDY = (name: string): SpineRemedy => spineRemedy(
  "Submission requires a current Candidate lineage matching the recorded attestation.",
  "Re-attest the candidate",
  ["arc", "attest", name],
);

const PRE_PUBLICATION_REMEDY = (name: string): SpineRemedy => spineRemedy(
  "Submission requires a pre-publication boundary written for the current reviewable content.",
  "Re-run pre-publication review",
  ["arc", "review", "pre-publication", name],
);

const RECONCILE_REMEDY = (name: string): SpineRemedy => spineRemedy(
  "Tracked references reconcile before the publication boundary is written.",
  "Apply the current design unit's reconcile",
  ["arc", "design-unit", "reconcile", name, "--apply", "--json"],
);

const LAST_COMPLETED_REMEDY = (name: string): SpineRemedy => spineRemedy(
  "The work being published is read from the task list's terminal completed task when no override is given.",
  "Name the completed work explicitly",
  ["arc", "publish", name, "--last-completed", "<work>"],
);

const PUBLISH_RESUME_REMEDY = (name: string): SpineRemedy => spineRemedy(
  "A refused submission leaves the design unit resumable at the same boundary.",
  "Resolve the reported failure, then re-run",
  ["arc", "publish", name],
);

/** The outcome of a `publish` attempt, including reconcile stops before phase mutation. */
export type PublishResult<TBoundary = ReviewIntegrationBoundary> =
  | { status: "rejected"; reason: string; remedy: SpineRemedy; refusal?: StoreRefusal }
  | { status: "unchanged"; boundary: TBoundary; mergeGate?: HeadMergeGateEvidence; verificationTask?: VerificationTaskEvidence;
      continuation?: SpineRemedy }
  | {
      status: "published";
      outcome: TransitionOutcome;
      metaPath: string;
      reconcile: Extract<CurrentWuReconcileResult, { status: "clean" | "pending" | "applied" }>;
      boundary: TBoundary;
      mergeGate?: HeadMergeGateEvidence;
      verificationTask?: VerificationTaskEvidence;
      /** the verb that opens the change request once the published head is pushed */
      continuation?: SpineRemedy;
    }
  | {
      status: "reconcile-pending";
      reason: string;
      remedy: SpineRemedy;
      metaPath: string;
      reconcile: Extract<CurrentWuReconcileResult, { status: "pending" | "applied" }>;
    }
  | {
      status: "reconcile-failed";
      reason: string;
      remedy: SpineRemedy;
      metaPath: string;
      reconcile: Extract<CurrentWuReconcileResult, { status: "conflict" }>;
    };

type PublicationWitnessInput = Pick<PublishParams, "name" | "reference" | "mergeGate" | "requireClosedVerificationTask">;

async function verifyPublicationMergeGate(params: PublicationWitnessInput): Promise<
  { status: "ready"; mergeGate?: HeadMergeGateEvidence } | Extract<PublishResult, { status: "rejected" }>
> {
  if (params.mergeGate === undefined) return { status: "ready" };
  try {
    return { status: "ready", mergeGate: await observeHeadMergeGate(params.mergeGate, params.mergeGate.approvedHead) };
  } catch (error) {
    if (!(error instanceof HeadMergeGateRefusal)) throw error;
    return { status: "rejected", reason: error.condition,
      remedy: spineRemedy(error.condition, error.repair, ["arc", "publish", params.name]) };
  }
}

async function verifyPublicationTask(params: PublicationWitnessInput, store: Store | undefined, owner = params.reference?.owner): Promise<
  { status: "ready"; verificationTask?: VerificationTaskEvidence; taskObservation?: RecordObservation }
    | Extract<PublishResult, { status: "rejected" }>
> {
  if (params.requireClosedVerificationTask !== true) return { status: "ready" };
  try {
    if (store === undefined) throw new VerificationTaskRefusal("The verification task cannot be read.", "Restore the task-list store");
    const verified = requireClosedVerificationTask(await readNamedVerificationTask(store, params.name, owner));
    return { status: "ready", verificationTask: verified.task, taskObservation: verified.observation };
  } catch (error) {
    if (!(error instanceof VerificationTaskRefusal)) throw error;
    return { status: "rejected", reason: error.message, remedy: spineRemedy(error.message, error.repair, ["arc", "publish", params.name]) };
  }
}

/** Observe the publication witnesses and retain the task record version for the write. */
export async function verifyPublicationWitnesses(params: PublicationWitnessInput, store: Store | undefined, owner?: OwnerIdentity): Promise<
  { status: "ready"; mergeGate?: HeadMergeGateEvidence; verificationTask?: VerificationTaskEvidence; taskObservation?: RecordObservation }
    | Extract<PublishResult, { status: "rejected" }>
> {
  const gate = await verifyPublicationMergeGate(params);
  if (gate.status === "rejected") return gate;
  const task = await verifyPublicationTask(params, store, owner);
  if (task.status === "rejected") return task;
  return { ...gate, ...task };
}

/**
 * Read the work being published from the WU's own task list.
 *
 * Returns `null` for every unreadable case — no task list, an unreadable file, a malformed marker,
 * or nothing completed — leaving the caller to require the explicit override rather than publish
 * under an invented value.
 */
async function readLastCompletedWork(
  ctx: ExecuteTransitionContext,
  metaPath: string,
  taskList: string | null,
): Promise<string | null> {
  const taskListPath = resolveTaskListPath(metaPath, taskList);
  if (taskListPath === null) return null;
  let content: string;
  try {
    content = await ctx.indexFs.readFile(join(ctx.cwd, taskListPath));
  } catch {
    return null;
  }
  const result = resolveLastCompletedTask(content);
  return result.status === "found" ? `Task ${result.item.id} — ${result.item.title}` : null;
}

/**
 * Run `publish`: flip the WU's phase `Active → Integrating` and set the
 * integration orientation soft fields. Rejects when the source is not an `Active`
 * WU (the table's illegal-edge lookup), and when `Last Completed` is neither supplied
 * nor readable from the task list.
 *
 * @param ctx - The executor seams (the render + `user-workspace` handlers are registered by the caller).
 * @param params - The target WU and any overrides for the integration orientation inputs.
 * @returns A pre-transition reconcile stop, a rejection, or the integrating meta path.
 */
export async function runPublish(
  ctx: ExecuteTransitionContext & CurrentWuReconcileHost,
  params: PublishParams,
): Promise<PublishResult> {
  if (ctx.store !== undefined && usesOffBranchState(ctx.store)) return runStorePublish({ ...ctx, store: ctx.store }, params);
  return runRepositoryPublish(ctx, { ...params, boundary: parseIntegrationBoundaryLocus(params.boundary) });
}

/** Read the repository work unit's publication metadata from its active path. */
export async function readRepositoryPublicationMeta(
  ctx: Pick<ExecuteTransitionContext, "cwd" | "indexFs">,
  metaPath: string,
) {
  return parseMetaRecord(await ctx.indexFs.readFile(join(ctx.cwd, metaPath)));
}

async function runRepositoryPublish(ctx: ExecuteTransitionContext & CurrentWuReconcileHost,
  params: PublishParams & { boundary: IntegrationBoundaryLocus }): Promise<PublishResult> {
  const {
    name,
    lastCompleted,
    nextAction,
    candidateId,
    candidateSubjectDigest,
    candidateCurrent,
    boundary,
    allowAdvisories,
  } = params;
  let branch: string | null;
  let taskList: string | null;
  let currentWorkflow: string | null;
  let lifecycle: "Active" | "Integrating";
  const slug = SlugSchema.safeParse(name);
  if (!slug.success) {
    return {
      status: "rejected",
      reason: `\`${name}\` is not an active design unit — nothing to publish.`,
      remedy: NOT_ACTIVE_REMEDY(name),
    };
  }
  const metaPath = resolveArcPath({
    kind: "work-unit-artifact",
    placement: { kind: "active", scope: { kind: "project" } },
    slug: slug.data,
    artifact: "meta",
  });
  try {
    const meta = await readRepositoryPublicationMeta(ctx, metaPath);
    if (meta.state !== "Active" && meta.state !== "Integrating") {
      return {
        status: "rejected",
        reason: `\`${name}\` is not an active design unit — nothing to publish.`,
        remedy: NOT_ACTIVE_REMEDY(name),
      };
    }
    if (meta.candidateId === null || meta.candidateId !== candidateId) {
      return {
        status: "rejected",
        reason: `Cannot publish \`${name}\`: the current Candidate identity is absent or stale.`,
        remedy: CANDIDATE_REMEDY(name),
      };
    }
    branch = meta.branch;
    taskList = meta.taskList;
    currentWorkflow = meta.currentWorkflow;
    lifecycle = meta.state;
  } catch {
    return {
      status: "rejected",
      reason: `\`${name}\` is not an active design unit — nothing to publish.`,
      remedy: NOT_ACTIVE_REMEDY(name),
    };
  }
  if (branch === null) {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: the active design unit does not name its branch.`,
      remedy: NOT_ACTIVE_REMEDY(name),
    };
  }
  if (!candidateCurrent) {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: the Candidate lineage is not current.`,
      remedy: CANDIDATE_REMEDY(name),
    };
  }
  if (lifecycle === "Integrating"
    && (boundary.locus === "publication-pending"
      || boundary.locus === "hosted-review-pending"
      || boundary.locus === "delivery-status-required")) {
    if (boundary.candidateId !== candidateId || boundary.candidateSubjectDigest !== candidateSubjectDigest) {
      return {
        status: "rejected",
        reason: `Cannot publish \`${name}\`: the publication boundary belongs to a different Candidate.`,
        remedy: PRE_PUBLICATION_REMEDY(name),
      };
    }
    return resumeRepositoryPublication(ctx, params, { boundary, currentWorkflow, metaPath, taskList });
  }
  const authorization = authorizeActivePublication({
    candidateId,
    candidateSubjectDigest,
    boundary,
    standardLaneOwnerVersion: await params.readStandardLaneOwnerVersion(),
  });
  if (authorization.status === "refused") {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: ${authorization.reason}`,
      remedy: PRE_PUBLICATION_REMEDY(name),
    };
  }
  if (lifecycle === "Integrating") {
    const publicationBoundary = projectPublicationBoundary({
      workUnit: name,
      branch,
      candidateId,
      candidateSubjectDigest,
      reservation: authorization.reservation,
      terminus: authorization.terminus,
      ...("standardLaneOwnerVersion" in boundary
        ? { standardLaneOwnerVersion: boundary.standardLaneOwnerVersion }
        : {}),
      changeRequest: null,
    }, 1);
    return resumeRepositoryPublication(ctx, params, { boundary: publicationBoundary, currentWorkflow, metaPath, taskList });
  }
  const observedTask = await verifyPublicationTask(params, ctx.store);
  if (observedTask.status === "rejected") return observedTask;
  const resolvedLastCompleted = lastCompleted ?? await publicationLastCompleted(ctx, metaPath, taskList, observedTask.verificationTask);
  if (resolvedLastCompleted === null) {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: no completed task is readable from the design unit's task list.`,
      remedy: LAST_COMPLETED_REMEDY(name),
    };
  }
  const reconcile = await ctx.currentWuReconcile.prepare({ slug: name, metaPath });
  if (reconcile.status === "conflict") {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: current design-unit reconcile refused (${reconcile.reason}).`,
      remedy: RECONCILE_REMEDY(name),
    };
  }
  const applied = await ctx.currentWuReconcile.apply(reconcile.prepared);
  if (applied.status === "conflict") {
    return {
      status: "reconcile-failed",
      reason:
        `Submission preflight for \`${name}\` became stale before mutation (${applied.reason}). `
        + `Rerun \`arc publish\` after reconciling the current branch.`,
      remedy: RECONCILE_REMEDY(name),
      metaPath,
      reconcile: applied,
    };
  }
  const advisories = applied.prepared.plan.advisories;
  if (applied.status !== "clean" && advisories.length > 0 && allowAdvisories !== true) {
    return {
      status: "reconcile-pending",
      reason:
        `Cannot publish \`${name}\`: current design-unit reconcile has `
        + `${advisories.length} advisory reference(s) requiring review.`,
      remedy: RECONCILE_REMEDY(name),
      metaPath,
      reconcile: applied,
    };
  }

  const refreshed = await params.refreshCandidateAuthorization();
  if (refreshed.candidateId !== candidateId || !refreshed.candidateCurrent) {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: reconcile changed or invalidated the Candidate lineage.`,
      remedy: CANDIDATE_REMEDY(name),
    };
  }
  const refreshedAuthorization = authorizeActivePublication({
    candidateId: refreshed.candidateId,
    candidateSubjectDigest: refreshed.candidateSubjectDigest,
    boundary,
    standardLaneOwnerVersion: await params.readStandardLaneOwnerVersion(),
  });
  if (refreshedAuthorization.status === "refused") {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: ${refreshedAuthorization.reason}`,
      remedy: PRE_PUBLICATION_REMEDY(name),
    };
  }
  const publicationBoundary = projectPublicationBoundary({
    workUnit: name,
    branch,
    candidateId: refreshed.candidateId,
    candidateSubjectDigest: refreshed.candidateSubjectDigest,
    reservation: refreshedAuthorization.reservation,
    terminus: refreshedAuthorization.terminus,
    ...("standardLaneOwnerVersion" in boundary
      ? { standardLaneOwnerVersion: boundary.standardLaneOwnerVersion }
      : {}),
    // Submission fires at the head of the publication step, before the change request exists, so a
    // carried reservation has nothing to run against yet.
    changeRequest: null,
  }, 1);

  const verified = await verifyPublicationWitnesses(params, ctx.store);
  if (verified.status === "rejected") return verified;
  try {
    await params.claimPublicationBoundary(publicationBoundary);
  } catch (error) {
    return {
      status: "rejected",
      reason: `Cannot publish \`${name}\`: the durable publication claim failed (${error instanceof Error ? error.message : String(error)}).`,
      remedy: PUBLISH_RESUME_REMEDY(name),
    };
  }

  const movedTask = await recheckRepositoryPublicationTask(ctx.store, params, verified.taskObservation);
  if (movedTask !== null) return movedTask;
  const outcome = await executeTransition(ctx, {
    verb: "publish",
    slug: name,
    inputs: {
      softFields: {
        lastCompleted: resolvedLastCompleted,
        nextAction: nextAction ?? publicationBoundary.nextAction.interactionText,
      },
    },
  });

  if (outcome.status !== "ok") {
    return { status: "rejected", reason: outcome.message, remedy: PUBLISH_RESUME_REMEDY(name) };
  }
  return {
    status: "published",
    outcome,
    metaPath,
    reconcile: applied,
    boundary: publicationBoundary,
    mergeGate: verified.mergeGate,
    verificationTask: verified.verificationTask,
  };
}


async function publicationLastCompleted(ctx: ExecuteTransitionContext, metaPath: string, taskList: string | null,
  verificationTask?: VerificationTaskEvidence): Promise<string | null> {
  return verificationTask === undefined ? readLastCompletedWork(ctx, metaPath, taskList)
    : `Task ${verificationTask.id} — ${verificationTask.title}`;
}

async function recheckRepositoryPublicationTask(store: Store | undefined, params: PublishParams, task?: RecordObservation):
  Promise<Extract<PublishResult, { status: "rejected" }> | null> {
  if (store === undefined || task === undefined) return null;
  const current = await store.read({ reference: task.reference });
  return current.status === "ok" && current.result.version === task.expected?.version && current.result.conflicts.length === 0 ? null
    : { status: "rejected", reason: "The verification task record changed during publication.", remedy: PUBLISH_RESUME_REMEDY(params.name) };
}

async function resumeRepositoryPublication(ctx: ExecuteTransitionContext, params: PublishParams, resume: {
  boundary: IntegrationBoundaryLocus;
  currentWorkflow: string | null;
  metaPath: string;
  taskList: string | null;
}): Promise<PublishResult> {
  const { boundary, currentWorkflow, metaPath, taskList } = resume;
  const unchanged = { status: "unchanged" as const, boundary: IntegrationBoundaryLocusSchema.parse(boundary) };
  if (boundary.locus !== "publication-pending" && currentWorkflow === "integrate-work-unit") return unchanged;
  const verified = await verifyPublicationWitnesses(params, ctx.store);
  if (verified.status === "rejected") return verified;
  const result = { ...unchanged, mergeGate: verified.mergeGate, verificationTask: verified.verificationTask };
  if (currentWorkflow === "integrate-work-unit") return result;
  const lastCompleted = params.lastCompleted ?? await publicationLastCompleted(ctx, metaPath, taskList, verified.verificationTask);
  if (lastCompleted === null) return {
    status: "rejected", reason: `Cannot publish \`${params.name}\`: no completed task is readable from the design unit's task list.`,
    remedy: LAST_COMPLETED_REMEDY(params.name),
  };
  const resumed = await resumeTransitionFinalization(ctx, { verb: "publish", slug: params.name,
    inputs: { softFields: { lastCompleted, nextAction: params.nextAction ?? boundary.nextAction.interactionText } } });
  return resumed?.status === "ok" ? result : {
    status: "rejected", reason: resumed?.message ?? "Publication finalization could not be resumed.", remedy: PUBLISH_RESUME_REMEDY(params.name),
  };
}
