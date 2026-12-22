/** Typed local coverage recovery derived from immutable predecessor evidence. */

import { canonicalize } from "../../../lib/kernel/index.js";
import type { RawGitExec } from "../../../lib/git/exec.js";
import { proveGitDeliveryContribution } from "../../../lib/delivery/git-contribution-proof.js";
import {
  candidateReviewApplicabilitySelections,
  type CandidateManagedRecordV1,
} from "../../../lib/work-unit/candidate-attestation.js";

import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewScopeMode } from "../core/review-primitives.js";
import {
  laneSubjectOwnerMatches,
  type LaneSubjectLineage,
} from "../core/lane-admission.js";
import {
  LocalReviewCoverageAdmissionSchema,
  LocalReviewCoverageSelectionActionSchema,
  type LocalReviewCoverageAdmission,
  type LocalReviewCoverageSelectionAction,
} from "../core/local-review-coverage.js";
import type {
  ApprovedDispositionRecordReader,
} from "../core/ports.js";
import type { LaneResponsePerformance } from "../core/operation-state-schema.js";
import type { ReviewResult } from "../core/review-result.js";
import { projectGitReviewContributionApplicability } from
  "./git-review-contribution-applicability.js";
import {
  reduceReviewApplicabilityAuthorityWithMechanicalCarry,
} from "./review-applicability-authority.js";
import {
  gitCandidateRecordAtHead,
  projectMechanicalReviewApplicabilityCarry,
} from "./mechanical-review-applicability-carry.js";
import {
  type IncrementalPredecessorApplicability,
} from "./incremental-coverage-basis.js";
import {
  readIncrementalPredecessorResponseEvidence,
} from "./review-policy-evidence.js";
import type { ReviewResolveEnvelope } from "./review-policy-driver.js";
import type { ReviewNextPassContext } from "./review-next-pass-schema.js";
import { nextPassConsiderations } from "./next-pass-offer-text.js";
import type { NextPassFacts } from "./next-pass-facts-schema.js";
import type { StandardReviewObligationProjection } from
  "./standard-review-projection-schema.js";
import { rethrowNativeRefusal } from "../../../lib/store/native-refusal.js";

export { confirmPrivateCandidateCorrectionBasis } from "./candidate-correction-proof.js";

export type LocalReviewCoverageSelectionResolution =
  | { readonly state: "ready"; readonly coverageSelected: boolean;
      readonly coverageAdmission: LocalReviewCoverageAdmission }
  | {
      readonly state: "coverage-required";
      readonly action: LocalReviewCoverageSelectionAction;
    };

export function localAttemptCoverageAdmission(input: {
  readonly requestedCoverage: "incremental" | "complete";
  readonly correctionScope?: LocalReviewCoverageAdmission["correctionScope"];
}): LocalReviewCoverageAdmission {
  return LocalReviewCoverageAdmissionSchema.parse({
    requestedCoverage: input.requestedCoverage,
    ...(input.correctionScope === undefined ? {} : { correctionScope: input.correctionScope }),
  });
}

/**
 * Keep the attempts that bind their logical pass's coverage at this head. One that failed at another head produced no
 * review of the current target, so the pass's next attempt may take whatever coverage the policy now admits.
 */
export function coverageBindingAttempts<Attempt extends { readonly outcome: string; readonly headSha: string }>(
  attempts: readonly Attempt[],
  headSha: string,
): Attempt[] {
  return attempts.filter((attempt) => attempt.outcome !== "terminal-failure" || attempt.headSha === headSha);
}

/** One logical pass has one exact requested scope across hosted and local evaluators. */
export function sharedLogicalPassCoverageMatches(
  attempts: readonly {
    readonly logicalPass: number;
    readonly hosted?: {
      readonly requestedCoverage: "incremental" | "complete";
      readonly admission: {
        readonly correctionScope?: LocalReviewCoverageAdmission["correctionScope"];
      };
    };
    readonly local?: {
      readonly requestedCoverage: "incremental" | "complete";
      readonly correctionScope?: LocalReviewCoverageAdmission["correctionScope"];
    };
  }[],
  logicalPass: number,
  coverageAdmission: LocalReviewCoverageAdmission,
): boolean {
  return attempts.every((attempt) => {
    if (attempt.logicalPass !== logicalPass) return true;
    const scope = attempt.hosted === undefined
      ? attempt.local === undefined ? null : localAttemptCoverageAdmission(attempt.local)
      : localAttemptCoverageAdmission({
          requestedCoverage: attempt.hosted.requestedCoverage,
          correctionScope: attempt.hosted.admission.correctionScope,
        });
    return scope === null || canonicalize(scope) === canonicalize(coverageAdmission);
  });
}

/** Select one matching local replay without obscuring a conflicting pending operation. */
export function selectPendingLocalReplayAttempt<Attempt extends {
  readonly outcome: string;
  readonly local?: {
    readonly scopeMode: ReviewScopeMode;
    readonly requestedCoverage: "incremental" | "complete";
    readonly correctionScope?: LocalReviewCoverageAdmission["correctionScope"];
  };
}>(
  attempts: readonly Attempt[],
  scopeMode: ReviewScopeMode,
  coverageAdmission: LocalReviewCoverageAdmission,
): { readonly attempt: Attempt | null; readonly error: string | null } {
  const pending = attempts.filter((attempt) => attempt.outcome === "pending"
    && attempt.local !== undefined);
  if (pending.length > 1) {
    return { attempt: null, error: "local lane has multiple pending admissions" };
  }
  const local = pending[0]?.local;
  if (local?.scopeMode !== undefined && local.scopeMode !== scopeMode) {
    return { attempt: null, error: "local pending admission has a different review scope" };
  }
  if (local !== undefined
    && canonicalize(localAttemptCoverageAdmission(local)) !== canonicalize(coverageAdmission)) {
    return { attempt: null, error: "local pending admission has different review coverage" };
  }
  return { attempt: pending[0] ?? null, error: null };
}

function standardPredecessorSourceId(
  predecessor: ReviewResult,
): string {
  return predecessor.kind === "hosted" ? predecessor.sourceIdentity : "delegated-agent";
}

/** Prove a non-delivery predecessor against current contribution and exact Candidate authority. */
export async function confirmNonDeliveryIncrementalApplicability(input: {
  readonly stateOffBranch?: boolean;
  readonly predecessor: ReviewResult;
  readonly currentTarget: ReviewTarget;
  readonly currentLineage: LaneSubjectLineage;
  readonly repository: string;
  readonly pullRequest: number | null;
  readonly candidate: CandidateManagedRecordV1 | null;
  readonly exec: RawGitExec;
  readonly observeTarget: () => Promise<ReviewTarget>;
}): Promise<IncrementalPredecessorApplicability> {
  const { predecessor, currentTarget, currentLineage } = input;
  if (predecessor.repositoryId !== currentTarget.repositoryId
    || !laneSubjectOwnerMatches(predecessor.admission.lineage, currentLineage)
    || input.pullRequest === null
    || (currentLineage.kind === "candidate"
      && input.candidate?.attestation.candidateId !== currentLineage.candidateId)) {
    return "unavailable";
  }
  const selector = {
    schemaVersion: 1 as const,
    repositoryId: currentTarget.repositoryId,
    // Origin preserves the host's owner casing; selectors carry the canonical lowercase form.
    repository: input.repository.toLowerCase(),
    pullRequest: input.pullRequest,
    lane: "standard" as const,
    sourceId: standardPredecessorSourceId(predecessor),
    priorAttemptId: predecessor.producerId,
    priorHead: predecessor.target.headSha,
    currentHead: currentTarget.headSha,
    priorBase: predecessor.target.diffBaseSha,
    currentBase: currentTarget.diffBaseSha,
  };
  const projectSelector = (value: typeof selector) => projectGitReviewContributionApplicability({
    selector: value,
    exec: input.exec,
    observeEndpoints: async () => {
      const observed = await input.observeTarget();
      if (observed.targetId !== currentTarget.targetId) {
        throw new Error("The local review target moved during contribution proof.");
      }
      // A selected A→B leg is historical; its endpoints are pinned by the Candidate.
      // Check the live C target on every read, then prove the immutable B endpoint.
      return { head: value.currentHead, base: value.currentBase };
    },
  });
  const projection = await projectSelector(selector);
  if (currentLineage.kind !== "candidate") {
    return projection.state === "applicable"
      ? "applicable"
      : projection.state === "decision-required" ? "review-required" : "unavailable";
  }
  if (input.candidate === null) return "unavailable";
  const selections = candidateReviewApplicabilitySelections(input.candidate);
  const carried = projection.state !== "decision-required"
    ? []
    : await projectMechanicalReviewApplicabilityCarry({
        candidateId: currentLineage.candidateId,
        projection,
        selections,
        projectSelector,
        ownRecord: input.stateOffBranch === true ? undefined
          : gitCandidateRecordAtHead(input.exec, input.candidate.attestation.workUnit),
      });
  const authority = reduceReviewApplicabilityAuthorityWithMechanicalCarry(
    currentLineage.candidateId,
    projection,
    selections,
    carried,
  );
  return authority.state === "applicable"
    ? "applicable"
    : authority.state === "review-required"
      ? "review-required"
      : "unavailable";
}

/** Prove one private or hosted delivery member from exact, live member coordinates. */
export async function confirmDeliveryMemberIncrementalApplicability(input: {
  readonly predecessor: ReviewResult;
  readonly currentTarget: ReviewTarget;
  readonly currentLineage: LaneSubjectLineage;
  readonly exec: RawGitExec;
  readonly observeTarget: () => Promise<ReviewTarget>;
}): Promise<IncrementalPredecessorApplicability> {
  const { predecessor, currentTarget, currentLineage } = input;
  if (predecessor.target.kind !== "delivery-member"
    || currentTarget.kind !== "delivery-member"
    || currentLineage.kind !== "delivery-member"
    || predecessor.repositoryId !== currentTarget.repositoryId
    || !laneSubjectOwnerMatches(predecessor.admission.lineage, currentLineage)) {
    return "unavailable";
  }
  try {
    if ((await input.observeTarget()).targetId !== currentTarget.targetId) return "unavailable";
    const proof = await proveGitDeliveryContribution({
      exec: input.exec,
      before: {
        predecessor: {
          head: predecessor.target.diffBaseSha,
          tree: predecessor.target.diffBaseTree,
        },
        member: { head: predecessor.target.headSha, tree: predecessor.target.headTree },
      },
      after: {
        predecessor: { head: currentTarget.diffBaseSha, tree: currentTarget.diffBaseTree },
        member: { head: currentTarget.headSha, tree: currentTarget.headTree },
      },
    });
    if ((await input.observeTarget()).targetId !== currentTarget.targetId) return "unavailable";
    if (proof.status === "accepted") return "applicable";
    return (proof.reason === "contribution-diverged" || proof.reason === "contribution-conflicted")
      && proof.paths.length > 0 ? "review-required" : "unavailable";
  } catch (error) {
    rethrowNativeRefusal(error);
    return "unavailable";
  }
}

type ErrandFixApplicabilityInput = {
  readonly predecessor: ReviewResult;
  readonly currentTarget: ReviewTarget;
  readonly currentLineage: LaneSubjectLineage;
  readonly currentClaimId: string | null;
  readonly currentResult?: ReviewResult;
  readonly observeTarget: () => Promise<ReviewTarget>;
  readonly dispositionStore: ApprovedDispositionRecordReader;
  readonly readResponsePerformance: (
    predecessor: ReviewResult,
  ) => Promise<LaneResponsePerformance | null>;
};

function exactErrandClaimMatches(input: ErrandFixApplicabilityInput): boolean {
  const { predecessor, currentLineage, currentClaimId, currentResult } = input;
  if (currentClaimId === null || predecessor.kind !== "attested-local"
    || currentLineage.kind !== "head-bound") return false;
  const priorVehicle = predecessor.vehicle;
  const priorCarrier = predecessor.request.carrier;
  if (priorVehicle.kind !== "errand"
    || priorVehicle.claimId !== currentLineage.vehicleIdentity
    || priorVehicle.claimId !== currentClaimId
    || priorCarrier.kind !== "local-change-set"
    || priorCarrier.errandClaimId !== currentClaimId) return false;
  if (currentResult === undefined) return true;
  return currentResult.kind === "attested-local"
    && currentResult.vehicle.kind === "errand"
    && currentResult.vehicle.identity === priorVehicle.identity
    && currentResult.vehicle.claimId === currentClaimId
    && currentResult.request.carrier.kind === "local-change-set"
    && currentResult.request.carrier.errandClaimId === currentClaimId;
}

function exactErrandResponseContext(input: ErrandFixApplicabilityInput): boolean {
  const { predecessor, currentTarget, currentLineage } = input;
  return predecessor.kind === "attested-local"
    && predecessor.originalOutcome === "findings"
    && predecessor.target.kind === "change-set"
    && currentTarget.kind === "change-set"
    && predecessor.admission.lineage.kind === "head-bound"
    && predecessor.admission.lineage.vehicleKind === "errand"
    && currentLineage.kind === "head-bound"
    && currentLineage.vehicleKind === "errand"
    && predecessor.repositoryId === currentTarget.repositoryId
    && laneSubjectOwnerMatches(predecessor.admission.lineage, currentLineage)
    && exactErrandClaimMatches(input)
    && predecessor.target.baseRef === currentTarget.baseRef
    && predecessor.target.diffBaseSha === currentTarget.diffBaseSha
    && predecessor.target.diffBaseTree === currentTarget.diffBaseTree;
}

/** Carry one Candidate-free Errand across its exact approved and performed fix commit. */
export async function confirmErrandFixResponseApplicability(
  input: ErrandFixApplicabilityInput,
): Promise<IncrementalPredecessorApplicability> {
  const { predecessor, currentTarget } = input;
  if (!exactErrandResponseContext(input)) return "unavailable";
  try {
    const historicalSuccessor = input.currentResult !== undefined;
    if (historicalSuccessor
      ? canonicalize(input.currentResult.target) !== canonicalize(currentTarget)
      : canonicalize(await input.observeTarget()) !== canonicalize(currentTarget)) return "unavailable";
    const performance = await input.readResponsePerformance(predecessor);
    if (performance === null
      || performance.producerId !== predecessor.producerId
      || performance.originatingHeadSha !== predecessor.target.headSha
      || performance.producedHeadSha !== currentTarget.headSha) return "unavailable";
    const response = await readIncrementalPredecessorResponseEvidence(
      predecessor,
      input.dispositionStore,
      () => Promise.resolve(performance),
    );
    if (response.status !== "performed") return "unavailable";
    return historicalSuccessor || canonicalize(await input.observeTarget()) === canonicalize(currentTarget)
      ? "applicable" : "unavailable";
  } catch (error) {
    rethrowNativeRefusal(error);
    return "unavailable";
  }
}

function localCoverageInteractionText(incrementalOffered: boolean, convergence: ReviewNextPassContext["convergence"],
  facts: NextPassFacts, retrigger: StandardReviewObligationProjection["retrigger"],
  ordered = false): string {
  const convergedOffer = incrementalOffered && retrigger === "full-final" && convergence === "converged";
  const bounds = ordered
    ? "The comparison orders a read of the whole tree difference and every conflicted path. A complete pass also reads "
      + "the whole change and is subject to its ceiling. "
    : convergedOffer
    ? "A local fix check is offered for the converged look's minor fixes, which were approved at the `full` "
      + "verification scope. A local complete pass is also offered, subject to its ceiling; weigh the fix check "
      + "beside it. "
    : incrementalOffered
    ? "A local fix check is offered first to verify the approved fixes. "
      + "A local complete pass is also offered, subject to its ceiling, but does not replace the fix check. "
    : "Only a local complete pass is admitted because the fix-check chain is not proven. "
      + "Check why the approved response, subject lineage, or live base and target do not prove the fix-check chain. ";
  return bounds + "After the Owner approves a listed coverage admission, re-run `arc review local prepare`. "
    + "Only a complete pass counts toward the ceiling; fix checks run outside it. This choice grants no next-pass authority.\n"
    + nextPassConsiderations(facts, retrigger).map(text => `- ${text}`).join("\n") + "\n"
    + "Give an advisory recommendation for the admitted next step. "
    + "Decide on any successor complete pass only after fix checks converge. "
    + "What do you recommend, why, and what would change your recommendation?";
}

/** A converged `full-final` look leaves only the complete pass, unless a fix check of behavior-changing fixes is offered. */
function convergedCompleteOnly(input: Pick<Parameters<typeof resolveLocalReviewCoverageSelection>[0],
  "standardReview" | "nextPassContext" | "coverageAdmission"> & { readonly policy: { readonly state: string } },
): LocalReviewCoverageSelectionResolution | null {
  const { nextPassContext } = input;
  if (input.standardReview.retrigger !== "full-final" || nextPassContext.convergence !== "converged"
    || nextPassContext.responseDue || nextPassContext.incremental !== null) return null;
  if (input.coverageAdmission?.requestedCoverage === "incremental") {
    throw new Error("Local review coverage selection does not match a current offered choice.");
  }
  return { state: "ready", coverageSelected: input.policy.state === "coverage-required",
    coverageAdmission: input.coverageAdmission ?? { requestedCoverage: "complete" } };
}

function withoutCorrectionSelection(coverageAdmission: LocalReviewCoverageAdmission | undefined): LocalReviewCoverageSelectionResolution {
  if (coverageAdmission?.requestedCoverage === "incremental") {
    throw new Error("Incremental local review coverage requires a current correction selection.");
  }
  return { state: "ready", coverageSelected: false, coverageAdmission: { requestedCoverage: "complete" } };
}

function admitIncrementalCoverage(scope: NonNullable<LocalReviewCoverageAdmission["correctionScope"]>,
  supplied: LocalReviewCoverageAdmission | undefined, coverageSelected: boolean): LocalReviewCoverageSelectionResolution {
  const incremental = { requestedCoverage: "incremental" as const, correctionScope: scope };
  const coverageAdmission = supplied ?? incremental;
  if (![incremental, { requestedCoverage: "complete" }].some(choice => canonicalize(choice) === canonicalize(coverageAdmission))) {
    throw new Error("Local review coverage selection does not match a current offered choice.");
  }
  return { state: "ready", coverageSelected, coverageAdmission };
}

/**
 * Resolve an optional local coverage selection against current immutable predecessor evidence.
 *
 * @param input - Current policy result, local target, and optional caller-returned coverage choice.
 * @returns A typed selection action, or a validated signal that policy may admit the operation.
 */
export function resolveLocalReviewCoverageSelection(input: {
  readonly policy: ReviewResolveEnvelope;
  readonly target: ReviewTarget;
  readonly sourceId: string;
  readonly standardReview: StandardReviewObligationProjection;
  readonly nextPassContext: ReviewNextPassContext;
  readonly facts: NextPassFacts;
  readonly completedPasses?: number;
  readonly predecessorOperationId?: string;
  readonly coverageAdmission?: LocalReviewCoverageAdmission;
}): LocalReviewCoverageSelectionResolution {
  if (input.policy.state !== "coverage-required" && input.policy.state !== "ready") {
    return withoutCorrectionSelection(input.coverageAdmission);
  }
  const { nextPassContext } = input;
  if (nextPassContext.incremental !== null
    && (nextPassContext.incremental.basis === "delta-check" || nextPassContext.laterRead === "fix")) {
    return admitIncrementalCoverage(nextPassContext.incremental.scope, input.coverageAdmission,
      input.policy.state === "coverage-required");
  }
  const completeOnly = convergedCompleteOnly(input);
  if (completeOnly !== null) return completeOnly;
  const terminal = input.policy.payload.attemptedSources.at(-1);
  const predecessorOperationId = input.policy.state === "coverage-required"
    && terminal !== undefined && "reviewOperationId" in terminal
    ? terminal.reviewOperationId : input.predecessorOperationId;
  if (predecessorOperationId === undefined && nextPassContext.convergence === "none") {
    return withoutCorrectionSelection(input.coverageAdmission);
  }
  const correctionScope = nextPassContext.incremental?.scope ?? null;
  const choices: LocalReviewCoverageAdmission[] = [
    ...(correctionScope === null ? [] : [{ requestedCoverage: "incremental" as const, correctionScope }]),
    { requestedCoverage: "complete" },
  ];
  const completedPasses = input.policy.state === "coverage-required"
    ? input.policy.payload.completedPasses : input.completedPasses ?? input.policy.payload.pass - 1;
  const action = LocalReviewCoverageSelectionActionSchema.parse({
    schemaVersion: 1, kind: "local-review-coverage-selection", sourceId: input.sourceId,
    target: input.target, pass: input.policy.payload.pass, completedPasses, consumedPass: true, choices,
    interactionText: localCoverageInteractionText(correctionScope !== null, nextPassContext.convergence, input.facts,
      input.standardReview.retrigger, nextPassContext.incremental?.basis === "ordered-read"),
  });
  if (input.coverageAdmission === undefined) return { state: "coverage-required", action };
  if (!choices.some(choice => canonicalize(choice) === canonicalize(input.coverageAdmission))) {
    throw new Error("Local review coverage selection does not match a current offered choice.");
  }
  return { state: "ready", coverageSelected: input.policy.state === "coverage-required",
    coverageAdmission: input.coverageAdmission };
}
