/** Production composition for the typed pre-publication review procedure. */
import { StoreRefusalError } from "../../../lib/store/refusal-error.js";
import { rethrowNativeRefusal } from "../../../lib/store/native-refusal.js";
import { createPrePublicationRecordAccess } from "./pre-publication-record-access.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "../runtime/invocation.js";
import { readLaunchedPolicyOwner } from "../runtime/hosted-launch-admission.js";

import { confirmReviewCorrectionLeg } from "./review-next-pass.js";

import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { readWorkUnit, readLifecycleMetaFields } from "../../../lib/store/lifecycle-write.js";
import { describeRecordConflicts } from "../../../lib/store/conflict-diagnostics.js";
import { parseMetaRecord, toMetaRecord, type MetaRecord } from "../../../lib/active/meta-reader.js";
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import {
  compareGitNormalizedDeliveryTrees,
  inspectDeliveryCandidateCheckout,
  observeDeliveryEligibilityRef,
} from "../../../lib/delivery/git-eligibility.js";
import {
  readGitDeliveryLifecycleArtifactsAtRef,
  revalidateDeliveryLifecycleContribution,
} from "../../../lib/delivery/git-lifecycle-contribution.js";
import { CurrentDeliveryLifecycleContributionPathSource } from "../../../lib/delivery/lifecycle-contribution.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../../lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../../lib/delivery/plan.js";
import { RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import type { RawGitExec } from "../../../lib/git/exec.js";
import { analyzeRevisionOverlap, getCurrentBranch, type GitExec } from "../../../lib/git/index.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import { SlugSchema, validateManagedPath, type CanonicalDigest } from "../../../lib/kernel/index.js";
import { materializeArcPath, resolveArcPath } from "../../../lib/layout/index.js";
import { resolveReviewActiveWu, resolveNamedReviewWorkUnitInvocation } from "../runtime/review-work-unit.js";
import { resolveGitCommonDir } from "../../../lib/git/exec.js";
import {
  CandidateConvergenceProjectionSchema,
  candidateReviewResponses,
  reduceCandidateDurableBaseline,
  type CandidateSupersessionAncestor,
  type CandidateManagedRecordV1,
} from "../../../lib/work-unit/candidate-attestation.js";
import type { CandidateEffectiveTargetProjection } from
  "../../../lib/work-unit/candidate-effective-target.js";
import { readCandidateRecord, readCandidateRecordVersioned } from "../../../lib/store/kinds/review/candidate/access.js";
import type { CandidateApplicabilityDecisionResult } from "../../../lib/work-unit/candidate-applicability.js";
import {
  CandidateApplicabilityDecisionSelectionSchema,
  composeCandidateApplicabilityResolutionSelector,
  type CandidateApplicabilityResolutionSelector,
} from "../../../lib/work-unit/candidate-applicability-resolution.js";
import { collectGitCandidateSubject } from "../../../lib/work-unit/git-candidate-subject.js";
import { readRepositoryCandidateSupersessionChain } from "../../../lib/store/kinds/review/candidate/history.js";
import { readAncestry } from "../../../lib/work-unit/git-decomposition-object-readers.js";
import { projectGitCandidateEffectiveTarget } from "../../../lib/work-unit/git-candidate-effective-target.js";
import { resolveChangeRequest } from "../change-request.js";
import { laneSubjectOwnerMatches } from "../core/lane-admission.js";
import { createReviewCompositionContext } from "../runtime/composition-context.js";
import { compareStandingReviewEvidence } from "../runtime/standing-review-comparison.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewResult } from "../core/review-result.js";
import { bindNativeReviewOperationReference } from "../core/review-operation-reference.js";
import { resolveAcceptableDeliveryBaseRefs } from "../core/delivery-member-lookup.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { RepositoryDeliveryMemberLookup } from "../hosts/local/delivery-member-lookup.js";
import { resolveRepositoryIdentity } from "../hosts/local/git-common-state.js";
import {
  createLocalReviewMethodFilePort,
  createLocalReviewRubricBindingPort,
} from "../hosts/local/method-files.js";
import {
  composeDeliveryMemberTarget,
  deriveLocalReviewTargetFromCoordinates,
  bindReviewBaseTip,
  readLocalReviewBaseTip,
  resolveObservedReviewDiffBase,
} from "../hosts/local/repository-target.js";
import { createPrePublicationOwnerJudgments } from "./pre-publication-owner-judgments.js";
import { readStandingAcceptedStop } from "../runtime/accepted-stop-policy.js";
import {
  readLaneProgressAcrossLineage,
  readCandidateInheritedLaneProgress,
  readLaneResponsePerformance,
} from "../lane-progress.js";

import { composeWorkUnitReviewAssurance } from "./assurance.js";
import { resolveConfiguredLanePolicy } from "./lane-policy-config.js";
import {
  confirmDeliveryMemberIncrementalApplicability,
  confirmNonDeliveryIncrementalApplicability,
  confirmPrivateCandidateCorrectionBasis,
} from "./local-review-coverage-selection.js";
import type { IncrementalPredecessorApplicability } from "./incremental-coverage-basis.js";
import {
  composePreBindingDeliveryReviewTargets,
  type PreBindingDeliveryReviewTargetDependencies,
} from "./pre-publication-delivery-targets.js";
import type {
  AssuranceRead,
  CandidateRead,
  ImmutableTargetRead,
  PrePublicationCompositionDependencies,
  ReservationTargetRead,
  TargetRead,
} from "./pre-publication-request.js";
import {
  readPendingCandidateReviewFixAuthority,
  type PendingCandidateReviewFixAuthority,
} from "./candidate-review-fix-continuation.js";

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface NoPullRequestCandidateApplicabilityInput {
  predecessor: ReviewResult;
  currentTarget: ReviewTarget;
  currentLineage: Parameters<PrePublicationCompositionDependencies["confirmPriorProducerApplicability"]>[3];
  candidateId: CanonicalDigest;
  prior: CandidateEffectiveTargetProjection;
  current: CandidateEffectiveTargetProjection;
  observedCurrentTarget: ReviewTarget;
}

function sameLocalCandidateOwner(input: Pick<NoPullRequestCandidateApplicabilityInput,
  "predecessor" | "currentTarget" | "currentLineage" | "candidateId">): boolean {
  return input.predecessor.kind === "attested-local"
    && input.predecessor.target.kind === "change-set"
    && input.currentTarget.kind === "change-set"
    && input.currentLineage.kind === "candidate"
    && input.predecessor.repositoryId === input.currentTarget.repositoryId
    && laneSubjectOwnerMatches(input.predecessor.admission.lineage, input.currentLineage)
    && input.candidateId === input.currentLineage.candidateId;
}

async function confirmStoredSingletonProducer(input: ReviewInvocationInput & {
  workUnit: string;
  predecessor: ReviewResult;
  currentTarget: ReviewTarget;
  currentLineage: NoPullRequestCandidateApplicabilityInput["currentLineage"];
  readBaseTip: () => Promise<string>;
  observeTarget: () => Promise<ReviewTarget>;
}): Promise<IncrementalPredecessorApplicability> {
  const { workItem, currentTarget, currentLineage, predecessor } = input;
  if (workItem === undefined || !laneSubjectOwnerMatches(predecessor.admission.lineage, currentLineage)
    || predecessor.target.baseRef !== currentTarget.baseRef) return "unavailable";
  const { family, store } = createReviewCompositionContext(input);
  if (family.mode !== "stored" || (await input.observeTarget()).targetId !== currentTarget.targetId) return "unavailable";
  const { comparison, credited } = await compareStandingReviewEvidence({
    ...input, store, owner: workItem, repositoryId: currentTarget.repositoryId, outcomes: family.ports.outcomes,
    currentHeadSha: currentTarget.headSha, treatmentContext: workUnitPathTreatmentContext(input.workUnit),
  });
  if (credited?.attemptId !== predecessor.producerId) return "unavailable";
  return comparison.kind === "carries" ? "applicable"
    : comparison.kind === "difference" || comparison.kind === "conflicted-reapplication" ? "review-required" : "unavailable";
}

/** Retain a local prior-head producer only when both exact heads carry one recognized Candidate subject. */
export function noPullRequestCandidatePriorApplicability(
  input: NoPullRequestCandidateApplicabilityInput,
): IncrementalPredecessorApplicability {
  if (!sameLocalCandidateOwner(input)
    || input.observedCurrentTarget.targetId !== input.currentTarget.targetId
    || input.prior.state !== "current"
    || input.current.state !== "current"
    || input.prior.candidateId !== input.candidateId
    || input.current.candidateId !== input.candidateId
    || input.prior.recognizedTarget.revision !== input.predecessor.target.headSha
    || input.current.recognizedTarget.revision !== input.currentTarget.headSha) {
    return "unavailable";
  }
  return input.prior.recognizedTarget.subject.subjectDigest
    === input.current.recognizedTarget.subject.subjectDigest
    ? "applicable" : "review-required";
}

/** Read both pinned Candidate subjects and refuse reuse unless their live review target is unchanged. */
export async function confirmNoPullRequestCandidatePriorProducer(input: {
  cwd: string;
  workUnit: string;
  baseBranch: string;
  candidate: CandidateManagedRecordV1;
  predecessor: ReviewResult;
  currentTarget: ReviewTarget;
  currentLineage: Parameters<PrePublicationCompositionDependencies["confirmPriorProducerApplicability"]>[3];
  exec: GitExec;
  rawExec: RawGitExec;
  observeTarget: () => Promise<ReviewTarget>;
}): Promise<IncrementalPredecessorApplicability> {
  if (input.predecessor.kind !== "attested-local"
    || input.predecessor.target.kind !== "change-set"
    || input.currentTarget.kind !== "change-set"
    || input.currentLineage.kind !== "candidate"
    || input.candidate.attestation.candidateId !== input.currentLineage.candidateId
    || !laneSubjectOwnerMatches(input.predecessor.admission.lineage, input.currentLineage)) {
    return "unavailable";
  }
  try {
    const readAt = (revision: string, currentBase: string) =>
      projectGitCandidateEffectiveTarget({
        cwd: input.cwd,
        name: SlugSchema.parse(input.workUnit),
        baseBranch: input.baseBranch,
        record: input.candidate,
        exec: input.exec,
        rawExec: input.rawExec,
        target: { revision, currentBase },
      });
    const [prior, current] = await Promise.all([
      readAt(input.predecessor.target.headSha, input.predecessor.target.diffBaseSha),
      readAt(input.currentTarget.headSha, input.currentTarget.diffBaseSha),
    ]);
    const observedCurrentTarget = await input.observeTarget();
    return noPullRequestCandidatePriorApplicability({
      predecessor: input.predecessor,
      currentTarget: input.currentTarget,
      currentLineage: input.currentLineage,
      candidateId: input.candidate.attestation.candidateId,
      prior,
      current,
      observedCurrentTarget,
    });
  } catch {
    return "unavailable";
  }
}

/** Require the same sole best ancestor that canonical local review targets require. */
export async function resolvePrePublicationDiffBase(input: {
  exec: GitExec;
  cwd: string;
  baseTipSha: string;
  headSha: string;
}): Promise<string> {
  return resolveObservedReviewDiffBase(input);
}

/** The resolution selector composed for a bounded applicability decision, or why none could be. */
export type PrePublicationResolutionSelectorRead =
  | { readonly status: "composed"; readonly selector: CandidateApplicabilityResolutionSelector }
  | { readonly status: "unavailable"; readonly reason: string };

/**
 * Compose the resolution selector for the bounded decision pre-publication read.
 *
 * @param input - The checkout and Git boundary, the versioned record, and the decision projected from it.
 * @returns The selector, or the reason the current target's subject no longer binds to the decision.
 */
export async function readPrePublicationResolutionSelector(input: {
  cwd: string;
  name: string;
  baseBranch: string;
  exec: GitExec;
  record: CandidateManagedRecordV1;
  recordVersion: string;
  decision: CandidateApplicabilityDecisionResult;
}): Promise<PrePublicationResolutionSelectorRead> {
  const collected = await collectGitCandidateSubject({
    cwd: input.cwd,
    name: input.name,
    baseBranch: input.baseBranch,
    baseRevision: input.decision.currentBase,
    exec: input.exec,
    revision: input.decision.currentTarget.revision,
  });
  if (collected.status !== "collected") return { status: "unavailable", reason: collected.detail };
  const composed = composeCandidateApplicabilityResolutionSelector({
    record: input.record,
    recordVersion: input.recordVersion,
    decision: input.decision,
    currentTarget: collected.target,
  });
  return composed.status === "composed"
    ? composed
    : { status: "unavailable", reason: "the decision changed while its selector was composed" };
}

function canHavePendingReviewFix(effective: CandidateEffectiveTargetProjection): effective is Extract<
  CandidateEffectiveTargetProjection, { state: "changed" | "decision-required" | "staged-change" }
> {
  return effective.state === "changed" || effective.state === "decision-required" || effective.state === "staged-change";
}

function reviewResponsePriorSubject(record: CandidateManagedRecordV1, current: CanonicalDigest): CanonicalDigest | undefined {
  const last = record.transitions.filter(transition => transition.transitionKind !== "review-applicability-selection").at(-1);
  if (last?.transitionKind !== "review-response" || last.newTarget.subject.subjectDigest !== current) return undefined;
  const prior = last.oldTarget.subject.subjectDigest;
  return prior === current ? undefined : prior;
}

/**
 * Project the Candidate read used by prepublication, including an authorized pending fix re-entry.
 *
 * A Candidate it cannot recognize blocks with the continuation that clears it: the exact selector for a bounded
 * decision, the bound re-root for a subject outside the lineage, and a re-entry for every other condition.
 *
 * @param input - Managed Candidate, effective target, pending fix authority, and any decision's selector.
 * @returns A current Candidate projection or a fail-closed blocked read.
 */
export function projectPrePublicationCandidateRead(input: {
  record: CandidateManagedRecordV1;
  effective: CandidateEffectiveTargetProjection;
  pending: PendingCandidateReviewFixAuthority;
  supersessionAncestors?: readonly CandidateSupersessionAncestor[];
  resolutionSelector?: PrePublicationResolutionSelectorRead;
}): CandidateRead {
  const baseline = reduceCandidateDurableBaseline(input.record);
  if (input.effective.state === "current") {
    const convergence = CandidateConvergenceProjectionSchema.parse({
      convergenceVerification: input.effective.convergenceVerification,
      convergenceScope: input.effective.convergenceScope,
    });
    const reviewResponsePrior = reviewResponsePriorSubject(input.record, input.effective.recognizedTarget.subject.subjectDigest);
    return {
      status: "current",
      candidateId: input.effective.candidateId,
      ...(reviewResponsePrior === undefined ? {} : { reviewResponsePriorSubject: reviewResponsePrior }),
      headSha: input.effective.recognizedTarget.revision,
      subjectDigest: input.effective.recognizedTarget.subject.subjectDigest,
      implementationChanged: input.effective.implementationChanged,
      ...convergence,
      lineageHeadShas: [...new Set([
        input.record.attestation.baseRevision,
        ...candidateReviewResponses(input.record)
          .flatMap((response) => [response.oldTarget.revision, response.newTarget.revision]),
        ...input.record.lineageAttestations.map((attestation) => attestation.target.revision),
        input.effective.recognizedTarget.revision,
      ])],
      supersessionAncestors: input.supersessionAncestors ?? [],
    };
  }
  const authorizedPendingFix = canHavePendingReviewFix(input.effective);
  if (authorizedPendingFix && input.pending.status === "selected"
    && input.pending.candidateId === baseline.candidateId) {
    const convergence = CandidateConvergenceProjectionSchema.parse({
      convergenceVerification: baseline.convergenceVerification,
      convergenceScope: baseline.convergenceScope,
    });
    return {
      status: "current",
      candidateId: baseline.candidateId,
      headSha: input.pending.reviewedHead,
      subjectDigest: baseline.target.subject.subjectDigest,
      implementationChanged: baseline.implementationChanged,
      ...convergence,
      pendingReviewTarget: input.pending.reviewedTarget,
      pendingFixRootHeadSha: input.effective.currentTarget.revision,
      lineageHeadShas: [...new Set([
        input.record.attestation.baseRevision,
        ...candidateReviewResponses(input.record)
          .flatMap((response) => [response.oldTarget.revision, response.newTarget.revision]),
        ...input.record.lineageAttestations.map((attestation) => attestation.target.revision),
        input.pending.reviewedHead,
      ])],
      supersessionAncestors: input.supersessionAncestors ?? [],
    };
  }
  if (input.pending.status === "refused") {
    return {
      status: "blocked",
      reason: `Candidate review-fix authority is unavailable (${input.pending.reason}).`,
      continuation: { kind: "re-enter" },
    };
  }
  return projectBlockedPrePublicationCandidateRead(input.effective, input.resolutionSelector);
}

/** Project the corrective continuation of a Candidate whose target is unrecognized. */
export function projectBlockedPrePublicationCandidateRead(
  effective: Exclude<CandidateEffectiveTargetProjection, { state: "current" }>,
  selector: PrePublicationResolutionSelectorRead | undefined,
): Extract<CandidateRead, { status: "blocked" }> {
  if (effective.state === "changed" || effective.state === "staged-change") {
    return {
      status: "blocked",
      reason: "Run full design-unit verification to establish a new Candidate lineage root.",
      continuation: {
        kind: "establish-new-root",
        candidateId: effective.candidateId,
        subjectDigest: effective.currentTarget.subject.subjectDigest,
      },
    };
  }
  if (effective.state !== "decision-required") {
    return {
      status: "blocked",
      reason: `Candidate applicability could not recognize the current target (${effective.nextAction}).`,
      continuation: { kind: "re-enter" },
    };
  }
  if (selector?.status !== "composed") {
    return {
      status: "blocked",
      reason: "Candidate applicability requires an explicit selection, but its resolution selector is unavailable "
        + `(${selector?.reason ?? "not composed"}).`,
      continuation: { kind: "re-enter" },
    };
  }
  return {
    status: "blocked",
    reason: `${effective.selectionOfferText}\n${effective.recommendedActionText}`,
    continuation: {
      kind: "resolve-applicability",
      applicability: CandidateApplicabilityDecisionSelectionSchema.parse({
        ...effective,
        resolutionSelector: selector.selector,
      }),
    },
  };
}

async function readAssuranceMeta(input: ReviewInvocationInput, workUnit: string): Promise<
  { status: "resolved"; meta: MetaRecord } | { status: "refused"; reason: string }> {
  const missing = () => ({ status: "refused" as const, reason: `No active meta record exists for \`${workUnit}\`.` });
  let meta: MetaRecord | null;
  if (input.store?.capabilities.stateOffBranch === true) {
    const read = await readWorkUnit(input.store, workUnit, input.workItem);
    if (read.status === "refused") {
      if (read.refusal.code === "not-found") return missing();
      throw new StoreRefusalError(read.refusal, true);
    }
    if (read.result.conflicts.length > 0) return { status: "refused", reason:
      `The design-unit metadata has unresolved conflicts.${describeRecordConflicts(read.result.conflicts)}` };
    const fields = readLifecycleMetaFields(read.result);
    if (fields.status === "refused") return { status: "refused", reason: `${fields.refusal.condition} ${fields.refusal.remedy.text}` };
    meta = toMetaRecord(fields.result);
  } else {
    const metaPath = materializeArcPath(input.cwd, resolveArcPath({ kind: "work-unit-artifact",
      placement: { kind: "active", scope: { kind: "project" } }, slug: SlugSchema.parse(workUnit), artifact: "meta" }));
    let content: string;
    try { content = await readFile(metaPath, "utf8"); } catch { return missing(); }
    meta = toMetaRecord(parseMetaRecord(content));
  }
  return meta === null ? { status: "refused", reason: `The active meta record for \`${workUnit}\` is incomplete.` }
    : { status: "resolved", meta };
}

/**
 * Bind canonical delivery, Git eligibility, and exact review-target reads for private member projection.
 *
 * @param input - The originating work-unit checkout and its Git boundary.
 * @returns The production dependencies for `composePreBindingDeliveryReviewTargets`.
 */
export function createPreBindingDeliveryReviewTargetDependencies(options: ReviewInvocationInput): PreBindingDeliveryReviewTargetDependencies {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const publisher = new RepositoryGitCommonStatePublisher(input.exec, input.cwd);
  const plans = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  const states = new RepositoryDeliveryStateStore(publisher);
  const lookup = new RepositoryDeliveryMemberLookup(input);
  let repositoryIdPromise: Promise<string> | null = null;
  const repositoryId = () => {
    repositoryIdPromise ??= resolveRepositoryIdentity(publisher, undefined, input);
    return repositoryIdPromise;
  };
  return {
    resolveDelivery: (workUnitId, protectedBaseRef) => lookup.resolveReservationRecords(
      workUnitId,
      { status: "established", ref: protectedBaseRef },
    ),
    resolveGitCommonDir: () => resolveGitCommonDir(input.exec, input.cwd),
    resolveOriginatingTop: async (plan) => {
      const [active, branch] = await Promise.all([
        resolveReviewActiveWu(input),
        getCurrentBranch(input.exec),
      ]);
      return active.status === "resolved" && active.name === plan.workUnitId
        && active.branch !== null && active.branch === branch
        ? `refs/heads/${active.branch}`
        : null;
    },
    resolveLifecyclePaths: async ({ plan, protectedBaseRef, topRef }) => {
      const active = await resolveReviewActiveWu(input);
      if (active.status !== "resolved" || active.name !== plan.workUnitId) return null;
      const paths = await new CurrentDeliveryLifecycleContributionPathSource({
        stateOffBranch: input.store.capabilities.stateOffBranch,
        readDirectory: (path) => readdir(resolve(input.cwd, path)),
        readArtifactsAtRef: (ref, workUnitId) => readGitDeliveryLifecycleArtifactsAtRef(
          input.exec,
          ref,
          workUnitId,
          input.store.capabilities.stateOffBranch,
        ),
      }).resolve({
        workUnitId: plan.workUnitId,
        activeMetaPath: validateManagedPath(active.path),
        protectedBaseRef,
        topRef,
      });
      return paths.paths;
    },
    eligibility: {
      observeRef: (ref) => observeDeliveryEligibilityRef(input.exec, ref),
      readAncestry: (ancestor, descendant) => readAncestry(input.exec, ancestor, descendant),
      readOverlap: (coordinates) => analyzeRevisionOverlap({
        exec: input.exec,
        leftRevision: coordinates.leftRevision,
        rightRevision: coordinates.rightRevision,
        treatmentContext: workUnitPathTreatmentContext(coordinates.workUnitId),
      }),
      revalidateLifecycleContribution: (candidate) => revalidateDeliveryLifecycleContribution({
        exec: input.exec,
        ...candidate,
      }),
      compareNormalizedCompleteness: async (candidate) => {
        const compared = await compareGitNormalizedDeliveryTrees({
          exec: input.exec,
          protectedBaseTree: candidate.protectedBase.tree,
          chainBaseTree: candidate.chainBase.tree,
          topTree: candidate.top.tree,
          finalCandidateTree: candidate.finalCandidate.tree,
          lifecyclePaths: candidate.lifecyclePaths,
          regenerablePaths: candidate.regenerablePaths,
        });
        if (compared.status === "unavailable") {
          return { status: "refused" as const, reason: "unavailable" as const };
        }
        if (compared.status === "match") return compared;
        const reason = compared.droppedPaths.length > 0
          ? "dropped" as const
          : compared.inventedPaths.length > 0 ? "invented" as const : "mismatched" as const;
        return { status: "refused" as const, reason };
      },
      readCurrentPlan: async (planId) => {
        const current = await plans.readCurrent(planId);
        return current.status === "ok" ? current.value : null;
      },
      resolveMember: (head) => states.resolveMemberReadOnly({ selector: { kind: "head", objectId: head } }),
      inspectCheckout: (path) => inspectDeliveryCandidateCheckout(input.exec, path),
    },
    composeTarget: async ({ baseRef, base, head }) => composeDeliveryMemberTarget({
      exec: input.exec,
      cwd: input.cwd,
      baseRef,
      repositoryId: await repositoryId(),
      member: { base, head },
    }),
  };
}

/** Select the carried reservation marker from one coherent delivery-record read. */
export function selectPrePublicationReservationTarget(input: {
  workUnit: string;
  singleton: { repository: string; headSha: string };
  delivery:
    | { status: "absent" }
    | { status: "unavailable" }
    | { status: "planned" | "bound"; planId: string; workUnitId: string };
}): ReservationTargetRead {
  const workUnit = SlugSchema.parse(input.workUnit);
  if (input.delivery.status === "unavailable") {
    return {
      status: "refused",
      reason: "The pre-publication reservation target could not be resolved from delivery records.",
    };
  }
  if (input.delivery.status !== "absent" && input.delivery.workUnitId !== workUnit) {
    return {
      status: "refused",
      reason: "The resolved delivery plan does not belong to the requested design unit.",
    };
  }
  if (input.delivery.status !== "absent") {
    return {
      status: "resolved",
      target: {
        kind: "delivery",
        repository: input.singleton.repository,
        planId: input.delivery.planId,
        workUnitId: workUnit,
      },
    };
  }
  return {
    status: "resolved",
    target: { kind: "pinned-head", ...input.singleton },
  };
}

/** Bind private-member applicability to the live planned member, which has no PR selector. */
function createPrivateMemberApplicability(input: {
  settings: () => Promise<Awaited<ReturnType<typeof readConfigSettings>>["settings"]>;
  rawGit: RawGitExec;
  targetDependencies: PreBindingDeliveryReviewTargetDependencies;
}) {
  const readDeliveryTargets = async (workUnit: string) => composePreBindingDeliveryReviewTargets({
    workUnitId: workUnit,
    baseRef: (await input.settings())["branch.base"],
  }, input.targetDependencies);
  const confirm = async (
    workUnit: string,
    predecessor: ReviewResult,
    currentTarget: ReviewTarget,
    currentLineage: Extract<Parameters<PrePublicationCompositionDependencies["confirmPriorProducerApplicability"]>[3],
      { kind: "delivery-member" }>,
  ): Promise<IncrementalPredecessorApplicability> => confirmDeliveryMemberIncrementalApplicability({
    predecessor,
    currentTarget,
    currentLineage,
    exec: input.rawGit,
    observeTarget: async () => {
      const read = await readDeliveryTargets(workUnit);
      const matches = read.status === "composed" ? read.targets.filter(({ vehicle }) => (
        vehicle.planId === currentLineage.planId
        && vehicle.deliverableId === currentLineage.deliverableId
        && vehicle.workUnitId === currentLineage.workUnitId
      )) : [];
      const match = matches.length === 1 ? matches[0] : undefined;
      if (match === undefined) throw new Error("The current delivery-member target is unavailable.");
      return match.target;
    },
  });
  return { readDeliveryTargets, confirm };
}

/**
 * Bind the canonical Candidate, meta, host, identity, and durable-progress reads to the composition.
 *
 * @param input - The repository root, Git boundary, and optional invocation store.
 * @returns The dependency bundle `composePrePublicationReviewRequest` consumes.
 */
export function createPrePublicationCompositionDependencies(options: ReviewInvocationInput): PrePublicationCompositionDependencies {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const reviewRecordStore = input.store;
  const owner = input.workItem;
  const { publisher, operationStore: store, resultReader, dispositionStore } = createPrePublicationRecordAccess(input);
  let settingsPromise: ReturnType<typeof readConfigSettings> | null = null;
  const settings = async () => {
    settingsPromise ??= readConfigSettings(input.cwd);
    return (await settingsPromise).settings;
  };
  const rawGit = createRawGitExec(input.cwd);
  const deliveryMemberLookup = new RepositoryDeliveryMemberLookup(input);
  const deliveryReviewTargetDependencies = createPreBindingDeliveryReviewTargetDependencies(input);
  let repositoryIdPromise: Promise<string> | null = null;
  const repositoryId = () => {
    repositoryIdPromise ??= resolveRepositoryIdentity(publisher, undefined, input);
    return repositoryIdPromise;
  };
  const readBaseTip = bindReviewBaseTip(async () =>
    readLocalReviewBaseTip({ ...input, baseRef: (await settings())["branch.base"].trim() }));
  const deriveSingletonTarget = async (headSha: string, observedBaseTipSha?: string): Promise<ReviewTarget> => {
    const baseRef = (await settings())["branch.base"].trim();
    const diffBaseSha = await resolvePrePublicationDiffBase({
      exec: input.exec, cwd: input.cwd, baseTipSha: observedBaseTipSha ?? await readBaseTip(), headSha,
    });
    return deriveLocalReviewTargetFromCoordinates({
      exec: input.exec,
      cwd: input.cwd,
      repositoryId: await repositoryId(),
      coordinates: { kind: "change-set", baseRef, diffBaseSha, headSha },
    });
  };
  const observeTarget = async (observedBaseTipSha?: string): Promise<ReviewTarget> => deriveSingletonTarget(
    (await input.exec("git", ["rev-parse", "HEAD"], { cwd: input.cwd })).stdout.trim(),
    observedBaseTipSha,
  );
  const { readDeliveryTargets, confirm: confirmPrivateMemberApplicability } = createPrivateMemberApplicability({
    settings, rawGit,
    targetDependencies: deliveryReviewTargetDependencies,
  });
  const confirmPriorProducerApplicability:
    PrePublicationCompositionDependencies["confirmPriorProducerApplicability"] = async (
      workUnit, predecessor, currentTarget, currentLineage, policyTarget,
    ) => {
      if (currentLineage.kind === "delivery-member") {
        return confirmPrivateMemberApplicability(workUnit, predecessor, currentTarget, currentLineage);
      }
      if (reviewRecordStore.capabilities.stateOffBranch && input.workItem !== undefined) {
        return confirmStoredSingletonProducer({ ...input, workUnit, predecessor, currentTarget, currentLineage,
          readBaseTip, observeTarget });
      }
      const candidate = await readCandidateRecord(input.cwd, SlugSchema.parse(workUnit), { store: reviewRecordStore, owner: input.workItem });
      if (policyTarget.pullRequest === null) {
        if (candidate === null) return "unavailable";
        return confirmNoPullRequestCandidatePriorProducer({
          cwd: input.cwd,
          workUnit,
          baseBranch: (await settings())["branch.base"],
          candidate,
          predecessor,
          currentTarget,
          currentLineage,
          exec: input.exec,
          rawExec: rawGit,
          observeTarget,
        });
      }
      return confirmNonDeliveryIncrementalApplicability({
        stateOffBranch: reviewRecordStore.capabilities.stateOffBranch,
        predecessor,
        currentTarget,
        currentLineage,
        repository: policyTarget.repository,
        pullRequest: policyTarget.pullRequest,
        candidate,
        exec: rawGit,
        observeTarget,
      });
    };

  return {
    ...(reviewRecordStore.capabilities.stateOffBranch ? { stateOffBranch: true } : {}),
    pendingOperationReference: async attempt => {
      if (!reviewRecordStore.capabilities.stateOffBranch) return undefined;
      const operationId = attempt.local !== undefined ? attempt.local.operationId ?? attempt.attemptId
        : attempt.hosted?.handle?.admission.admissionId;
      if (operationId === undefined) return undefined;
      if (input.workItem === undefined) throw new Error("Select the exact work item before continuing its pending review, then retry.");
      return bindNativeReviewOperationReference({ repositoryId: await repositoryId(), workItem: input.workItem, operationId });
    },
    resultReader,
    dispositionStore,
    readResponsePerformance: (predecessor) => readLaneResponsePerformance(store, predecessor),
    readCandidateCorrectionProof: async (workUnit) => ({
      candidate: await readCandidateRecord(input.cwd, SlugSchema.parse(workUnit), { store: reviewRecordStore, owner: input.workItem }),
      cwd: input.cwd, exec: input.exec, baseRef: (await settings())["branch.base"], observeTarget, readObservedBaseTip: readBaseTip,
    }),
    confirmIncrementalApplicability: async (workUnit, predecessor, current, policyTarget) => {
      const candidate = await readCandidateRecord(input.cwd, SlugSchema.parse(workUnit), { store: reviewRecordStore, owner: input.workItem });
      const confirmGrounds = async () => {
        if (policyTarget.pullRequest === null && current.admission.lineage.kind === "candidate") {
          return confirmPrivateCandidateCorrectionBasis({
            predecessor,
            currentTarget: current.target,
            currentLineage: current.admission.lineage,
            currentResult: current,
            candidate,
            cwd: input.cwd,
            baseRef: (await settings())["branch.base"],
            exec: input.exec,
            observeTarget,
            readObservedBaseTip: readBaseTip,
            readResponsePerformance: (result) => readLaneResponsePerformance(store, result),
          });
        }
        return confirmPriorProducerApplicability(
          workUnit, predecessor, current.target, current.admission.lineage, policyTarget,
        );
      };
      return confirmReviewCorrectionLeg({ predecessor, currentTarget: current.target,
        currentLineage: current.admission.lineage, currentResult: current, dispositionStore,
        rangeProof: input,
        readResponsePerformance: result => readLaneResponsePerformance(store, result),
        candidateProof: { candidate, ...input, baseRef: (await settings())["branch.base"], observeTarget, readObservedBaseTip: readBaseTip },
        confirmGrounds });
    },
    confirmPriorProducerApplicability,
    readCandidate: async (workUnit): Promise<CandidateRead> => {
      const name = SlugSchema.parse(workUnit);
      Object.assign(input, await resolveNamedReviewWorkUnitInvocation(input, name));
      if (reviewRecordStore.capabilities.stateOffBranch && input.workItem === undefined) return { status: "missing" };
      const versioned = await readCandidateRecordVersioned(
        input.cwd, name, { store: reviewRecordStore, owner: input.workItem });
      const { record, version } = versioned;
      if (record === null || version === null) return { status: "missing" };
      let supersessionAncestors: readonly CandidateSupersessionAncestor[];
      try {
        supersessionAncestors = await readRepositoryCandidateSupersessionChain({
          ...input, workUnit: name, record,
        });
      } catch (error) {
        rethrowNativeRefusal(error);
        return {
          status: "blocked",
          reason: `Candidate supersession cannot be validated (${describe(error)}).`,
          continuation: { kind: "re-enter" },
        };
      }
      const effective = await projectGitCandidateEffectiveTarget({
        cwd: input.cwd,
        name,
        baseBranch: (await settings())["branch.base"],
        record,
        exec: input.exec,
        rawExec: rawGit,
      });
      let pending: PendingCandidateReviewFixAuthority = { status: "none" };
      if (canHavePendingReviewFix(effective)) {
        try {
          pending = await readPendingCandidateReviewFixAuthority({
            ...input,
            workUnitId: name,
            candidate: record,
          });
        } catch (error) {
          rethrowNativeRefusal(error);
          return {
            status: "blocked",
            reason: `Candidate review-fix authority could not be read (${describe(error)}).`,
            continuation: { kind: "re-enter" },
          };
        }
      }
      const resolutionSelector = effective.state === "decision-required"
        ? await readPrePublicationResolutionSelector({
            cwd: input.cwd,
            name,
            baseBranch: (await settings())["branch.base"],
            exec: input.exec,
            record,
            recordVersion: version,
            decision: effective,
          })
        : undefined;
      return projectPrePublicationCandidateRead({
        record, effective, pending, supersessionAncestors, ...(resolutionSelector === undefined ? {} : { resolutionSelector }),
      });
    },

    readAssurance: async (workUnit): Promise<AssuranceRead> => {
      const read = await readAssuranceMeta(input, workUnit);
      if (read.status === "refused") return read;
      const meta = read.meta;
      const composed = composeWorkUnitReviewAssurance(
        meta,
        createLocalReviewMethodFilePort({ cwd: input.cwd }),
        createLocalReviewRubricBindingPort({ cwd: input.cwd }),
      );
      if (composed.status === "refused") {
        return {
          status: "refused",
          reason: `The design unit's review rubric could not be bound: ${composed.diagnostics.join("; ")}`,
        };
      }
      return {
        status: "resolved",
        assurance: composed.assurance.assurance,
        activity: composed.assurance.activity,
      };
    },

    resolveTarget: async (headSha): Promise<TargetRead> => {
      const port = createGhChangeRequestResolutionPort(input.exec, input.cwd);
      let repository: string;
      try {
        repository = await port.resolveRepository();
      } catch (error) {
        return {
          status: "refused",
          reason: `The origin repository coordinates could not be resolved: ${describe(error)}`,
        };
      }
      const headRef = await getCurrentBranch(input.exec);
      if (headRef === null) {
        return { status: "refused", reason: "Pre-publication review requires an attached branch." };
      }
      // Only an open change request at this exact head binds a pull request. Every other
      // disposition — including a host the resolver could not reach — leaves the target unbound,
      // which reserves the hosted source rather than letting a lower-ranked local carrier take its
      // place.
      const changeRequest = await resolveChangeRequest({
        headRef,
        headSha,
        baseRef: (await settings())["branch.base"],
        acceptableBaseRefs: await resolveAcceptableDeliveryBaseRefs(deliveryMemberLookup, headSha),
      }, port);
      return {
        status: "resolved",
        target: {
          repository,
          pullRequest: changeRequest.state === "open" ? changeRequest.candidate.number : null,
          headSha,
        },
      };
    },

    readReservationTarget: async (workUnit, singleton): Promise<ReservationTargetRead> => {
      const base = (await settings())["branch.base"].trim();
      const delivery = await deliveryMemberLookup.resolveReservationRecords(
        workUnit,
        base === ""
          ? { status: "unestablished" }
          : { status: "established", ref: `refs/heads/${base}` },
      );
      return selectPrePublicationReservationTarget({
        workUnit,
        singleton,
        delivery: delivery.status === "planned" || delivery.status === "bound"
          ? {
              status: delivery.status,
              planId: delivery.plan.planId,
              workUnitId: delivery.plan.workUnitId,
            }
          : delivery,
      });
    },

    readDeliveryReviewTargets: readDeliveryTargets,

    deriveImmutableTarget: async (headSha): Promise<ImmutableTargetRead> => {
      try {
        // publication may intentionally keep operational projections staged
        return { status: "resolved", target: await deriveSingletonTarget(headSha) };
      } catch (error) {
        rethrowNativeRefusal(error);
        return { status: "unavailable", reason: describe(error) };
      }
    },

    ...createPrePublicationOwnerJudgments(input, store),
    ...(reviewRecordStore.capabilities.stateOffBranch && owner !== undefined ? {
      readHeadBoundStop: async (headSha: string) => readStandingAcceptedStop({ ...input, store: reviewRecordStore,
        owner, headSha, repositoryId: await repositoryId(), baseRef: (await settings())["branch.base"].trim(),
        readObservedBaseTip: readBaseTip }),
    } : {}),

    readLaneProgress: async (lane, headSha, lineageHeadShas, lineage, supersessionAncestors = []) => {
      const repository = await repositoryId();
      const selectOwner = lineage?.kind === "candidate"
        ? await readLaunchedPolicyOwner(input, repository) : undefined;
      const current = await readLaneProgressAcrossLineage(store, {
        lane, repositoryId: repository, headSha, lineageHeadShas, selectOwner,
        ...(lineage === undefined ? {} : { lineage }),
      });
      if (lineage?.kind !== "candidate" || supersessionAncestors.length === 0) return current;
      const inherited = await readCandidateInheritedLaneProgress(store, {
        lane, repositoryId: repository, headSha, ancestors: supersessionAncestors, selectOwner,
      });
      if (current.status === "unrecorded") {
        return inherited.inheritedCompletedPasses === 0 && inherited.inheritedCompletePasses === 0
          ? current
          : {
              status: "recorded", completedPasses: inherited.inheritedCompletedPasses,
              completePasses: inherited.inheritedCompletePasses, attempts: [],
            };
      }
      return {
        ...current,
        completedPasses: current.completedPasses + inherited.inheritedCompletedPasses,
        completePasses: current.completePasses + inherited.inheritedCompletePasses,
      };
    },
    readLanePolicy: async (lane) => resolveConfiguredLanePolicy({
      lane,
      settings: await settings(),
    }),
  };
}
