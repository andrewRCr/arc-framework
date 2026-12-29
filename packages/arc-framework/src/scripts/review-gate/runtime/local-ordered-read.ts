/** prepare the local read called for by one exact comparison */
import { isDeepStrictEqual } from "node:util";
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import { requireUnreplacedGitObjects } from "../../../lib/git/replacement-refs.js";
import type { ReviewStartingPoint } from "../../../lib/git/review-comparison.js";
import {
  buildReviewDifferenceInput, type OrderedLocalRead, type ReviewDifferenceInput, type ReviewReadVerdict,
} from "../../../lib/git/review-read-input.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { IncrementalReviewFindingInstruction } from "../core/incremental-review-scope.js";
import type { LocalReviewCoverageAdmission } from "../core/local-review-coverage.js";
import type { ReviewOutcomePort } from "../core/ports.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { selectLaterReviewSource } from "../policy/review-source-eligibility.js";
import { LocalPrepareCommandError } from "./local-prepare-error.js";
import { compareStandingReviewEvidence } from "./standing-review-comparison.js";
import { readAcceptedStopComparison } from "./accepted-stop-policy.js";
import type { ReviewNextPassContext } from "../policy/review-next-pass-schema.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { corroborateLocalReviewOwner, readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { createReviewCompositionContext } from "./composition-context.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import type { LocalPrepareRequest } from "./local-prepare-request.js";

export interface LocalComparisonOrder {
  startingPoint: ReviewStartingPoint;
  comparison: ReviewReadVerdict;
  predecessor?: ReviewOutcome;
}

/** bind narrower coverage to the credited producer without a commit range or a performed fix */
export function orderedLocalNextPass(order: LocalComparisonOrder, completePasses: number,
  requiredFindings: readonly IncrementalReviewFindingInstruction[], boundedFindings = false): ReviewNextPassContext {
  const { predecessor, comparison } = order;
  if (predecessor === undefined) return { completePasses, convergence: "none", responseDue: false, incremental: null };
  const previousScope = predecessor.correctionScope;
  return { completePasses, convergence: "none", responseDue: false, incremental: { basis: "ordered-read", scope: {
    schemaVersion: 1, predecessorProducerId: predecessor.attemptId, predecessorHeadSha: predecessor.target.headSha,
    headSha: comparison.currentHeadSha, basisHeadSha: previousScope?.basisHeadSha ?? predecessor.target.headSha,
    requiredFindings: [...(boundedFindings ? [] : previousScope?.requiredFindings ?? []), ...requiredFindings],
  } } };
}

/** read the order from the standing pair and the base observation used for admission */
export async function readLocalComparisonOrder(
  input: Omit<Parameters<typeof compareStandingReviewEvidence>[0], "baseTipSha" | "currentHeadSha" | "repositoryId" | "outcomes">
    & { sizing?: true },
  target: ReviewTarget,
  outcomes: ReviewOutcomePort,
): Promise<LocalComparisonOrder | undefined> {
  if (target.kind !== "change-set") return undefined;
  const { settings } = await readConfigSettings(input.cwd);
  if (target.baseRef !== settings["branch.base"]) return undefined;
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  if (sources.length === 0 || (input.sizing === true && selectLaterReviewSource({ sources, hasPullRequest: false }).kind !== "local")) {
    return undefined;
  }
  await requireUnreplacedGitObjects(input.exec, input.cwd, "local review comparison");
  const stop = await readAcceptedStopComparison({ ...input, repositoryId: target.repositoryId, headSha: target.headSha,
    baseRef: target.baseRef, readObservedBaseTip: input.readBaseTip });
  const { comparison, startingPoint, credited } = stop ?? await compareStandingReviewEvidence({
    ...input, outcomes, repositoryId: target.repositoryId, currentHeadSha: target.headSha,
  });
  if (comparison.kind === "could-not-run") {
    throw new LocalPrepareCommandError(`${comparison.detail} ${comparison.recovery.remedy}`);
  }
  if (comparison.kind === "reconcile-first") {
    throw new LocalPrepareCommandError(`${comparison.detail} ${comparison.remedy}`);
  }
  if (comparison.kind !== "difference" && comparison.kind !== "conflicted-reapplication") return undefined;
  if (startingPoint === undefined) throw new Error("Missing the starting point of the compared review.");
  return { comparison, startingPoint, predecessor: credited };
}

/** size a committed checkout's live review difference using its selected owner's facts */
export async function readCommittedReviewDifference(input: ReviewInvocationInput & ReviewInvocationContext,
  target: ReviewTarget, observation?: { headSha: string; baseTipSha?: string }): Promise<ReviewDifferenceInput | undefined> {
  if (target.kind !== "change-set" || !input.store.capabilities.stateOffBranch) return undefined;
  if ((observation?.headSha ?? (await readReviewLaunchHead(input)).headSha) !== target.headSha) return undefined;
  const live = await readLocalReviewLiveContext(input);
  const owner = corroborateLocalReviewOwner(input.workItem, live);
  if (owner === undefined) return undefined;
  const { family, store } = createReviewCompositionContext({ ...input, workItem: owner });
  if (family.mode !== "stored") return undefined;
  const order = await readLocalComparisonOrder({ ...input, store, owner, sizing: true,
    treatmentContext: localComparisonTreatment(owner, live.meta !== null),
    readBaseTip: async () => observation?.baseTipSha ?? readLocalReviewBaseTip({ ...input, baseRef: target.baseRef }) }, target, family.ports.outcomes);
  return order === undefined ? undefined : buildReviewDifferenceInput(order.comparison);
}

/** bind the exact tree order to the coverage the evaluator was admitted to read */
export function bindOrderedLocalRead(
  target: ReviewTarget, order: LocalComparisonOrder, coverage: LocalReviewCoverageAdmission,
): OrderedLocalRead {
  const difference = buildReviewDifferenceInput(order.comparison);
  return {
    startingPoint: order.startingPoint,
    input: coverage.requestedCoverage === "complete"
      ? { wholeChange: [target.diffBaseSha, target.headSha], difference }
      : difference,
  };
}

/** refuse a chunk selection made for different comparison trees or paths */
export function confirmLocalComparisonSelection(request: LocalPrepareRequest, order: LocalComparisonOrder | undefined): void {
  const launch = request.launch;
  if (launch?.sizedAt === undefined || (launch.scope === undefined && launch.sizedAt.reviewDifference === undefined)) return;
  const current = order === undefined ? undefined : buildReviewDifferenceInput(order.comparison);
  if (!isDeepStrictEqual(launch.sizedAt.reviewDifference, current)) {
    throw new LocalPrepareCommandError("The selected scope no longer matches the current review difference. "
      + "Run arc review changeset resolve again and retry local prepare with the new sizedAt binding.");
  }
}

/** use the design unit's projected-path context only for that vehicle */
export function localComparisonTreatment(owner: Parameters<typeof compareStandingReviewEvidence>[0]["owner"], workUnit: boolean) {
  return workUnit ? workUnitPathTreatmentContext(owner.name) : {};
}
