/** compare the current landing tree against the owner's newest credited read */
import { compareReviewToHead, type ReviewComparisonOptions, type ReviewComparisonVerdict, type ReviewStartingPoint } from "../../../lib/git/review-comparison.js";
import { readLatestReviewStartingPointEvidence } from "../../../lib/store/kinds/review/launch/starting-point.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { LocalTargetDerivationError, readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { createReviewCompositionContext } from "./composition-context.js";
import type { ReviewInvocationInput } from "./invocation.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import { laneSubjectOwnerMatches, type LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewResultReader } from "../core/ports.js";
import type { ReviewPolicyCommandRequest } from "../policy/review-policy-driver.js";
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";

type StandingComparison = ReviewComparisonVerdict | { kind: "none" };
type ComparisonInput = Parameters<typeof readLatestReviewStartingPointEvidence>[0]
  & Omit<ReviewComparisonOptions, "startingPoint" | "baseTipSha" | "observedMergeBase">
  & { baseTipSha?: string; readBaseTip?: () => Promise<string> };

/** derive the comparison freshly, preserving the difference between absent and unreadable evidence */
export async function compareStandingReview(input: ComparisonInput): Promise<StandingComparison> {
  return (await compareStandingReviewEvidence(input)).comparison;
}

/** bind the verdict to its original read so that callers can verify a carried producer */
export async function compareStandingReviewEvidence(input: ComparisonInput):
Promise<{ comparison: StandingComparison; credited?: ReviewOutcome; startingPoint?: ReviewStartingPoint }> {
  let observedTip: Promise<string | undefined> | undefined;
  const readTip = () => observedTip ??= observeComparisonTip(input);
  const standing = await readLatestReviewStartingPointEvidence({ ...input, beforeMergeBase: readTip });
  if (standing.kind === "unavailable") {
    return { comparison: { kind: "could-not-run", reason: "git-failure", detail: standing.detail,
      recovery: { kind: "retry", remedy: "Restore access to the reviewed commits and retry the comparison." } } };
  }
  if (standing.startingPoint === null) return { comparison: { kind: "none" } };
  const baseTipSha = await readTip();
  if (baseTipSha === undefined) {
    return { comparison: { kind: "could-not-run", reason: "unverified-endpoints", detail: "The live base tip is unavailable.",
      recovery: { kind: "retry", remedy: "Fetch the base branch and retry the comparison." } } };
  }
  const comparison = await compareReviewToHead({ ...input, baseTipSha, startingPoint: standing.startingPoint,
    observedMergeBase: standing.observedMergeBase });
  return { comparison, credited: standing.outcome, startingPoint: standing.startingPoint };
}

async function observeComparisonTip(input: ComparisonInput): Promise<string | undefined> {
  return input.baseTipSha ?? await input.readBaseTip?.().catch((error: unknown) => {
    if (error instanceof LocalTargetDerivationError && error.reason === "unavailable-base-tip") return undefined;
    throw error;
  });
}

/** project which earlier singleton producer may retain review coverage */
export async function compareSingletonReviewProducer(input: ComparisonInput):
Promise<{ kind: "observed"; producerId: string | null } | { kind: "unavailable"; detail: string }> {
  const { comparison, credited } = await compareStandingReviewEvidence({
    ...input, treatmentContext: workUnitPathTreatmentContext(input.owner.name),
  });
  if (comparison.kind === "could-not-run") return { kind: "unavailable",
    detail: `${comparison.detail} ${comparison.recovery.remedy}` };
  if (comparison.kind === "reconcile-first") return { kind: "unavailable", detail: `${comparison.detail} ${comparison.remedy}` };
  return { kind: "observed", producerId: comparison.kind === "carries" ? credited?.attemptId ?? null : null };
}

/** retain an Errand's carried predecessor with the exact target that produced its result */
export async function readCarriedErrandPredecessor(input: ReviewInvocationInput & {
  target: ReviewTarget;
  lineage: LaneSubjectLineage;
  policyTarget: ReviewPolicyCommandRequest["target"];
  resultReader: ReviewResultReader;
  baseTipSha?: string;
  readBaseTip?: () => Promise<string>;
}): Promise<ReviewResult | null> {
  const { workItem, lineage, target, policyTarget } = input;
  if (workItem === undefined || input.store?.capabilities.stateOffBranch !== true
    || lineage.kind !== "head-bound" || lineage.vehicleKind !== "errand"
    || target.headSha !== policyTarget.headSha) return null;
  const { family, store } = createReviewCompositionContext(input);
  if (family.mode !== "stored") return null;
  const { comparison, credited } = await compareStandingReviewEvidence({ ...input, store, owner: workItem,
    repositoryId: target.repositoryId, outcomes: family.ports.outcomes, currentHeadSha: target.headSha, treatmentContext: {},
    readBaseTip: input.readBaseTip ?? (() => readLocalReviewBaseTip({ ...input, baseRef: target.baseRef })) });
  if (comparison.kind !== "carries" || credited === undefined || credited.target.headSha === target.headSha
    || credited.target.baseRef !== target.baseRef || !laneSubjectOwnerMatches(credited.lineage, lineage)) return null;
  const result = await input.resultReader.readResult(credited.attemptId);
  return result.kind === "hosted" && (result.hostedTarget.repository.toLowerCase() !== policyTarget.repository.toLowerCase()
    || result.hostedTarget.pullRequest !== policyTarget.pullRequest) ? null : result;
}
