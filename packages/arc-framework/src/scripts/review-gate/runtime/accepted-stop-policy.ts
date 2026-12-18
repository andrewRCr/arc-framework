/** bind an accepted stop to the unchanged head and observed base before policy reduces it */
import { readAcceptedStop } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { listReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { RepositoryDeliveryMemberLookup } from "../hosts/local/delivery-member-lookup.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { NativeOwnerAcceptedReviewTerminusSchema, type NativeOwnerAcceptedReviewTerminus } from "../policy/review-terminus.js";
import type { ReviewPolicyCommandRequest } from "../policy/review-policy-driver.js";

type ExactStopInput = Pick<ReviewInvocationInput, "cwd" | "exec"> & {
  store: Store; owner: OwnerIdentity; repositoryId: string; headSha?: string; baseTipSha?: string; baseRef?: string;
  readObservedBaseTip?: () => Promise<string>;
};

/** read the accepted stop that binds the current head and observed base */
export async function readExactAcceptedStopRecord(input: ExactStopInput): ReturnType<typeof readAcceptedStop> {
  const stop = await readAcceptedStop(input);
  if (stop === undefined) return undefined;
  const { offer } = stop.value.choice;
  const current = await readReviewLaunchHead(input);
  if (current.headSha !== offer.pair.headSha || current.branch !== offer.branch
    || (input.headSha !== undefined && input.headSha !== current.headSha)
    || (input.baseRef !== undefined && input.baseRef !== offer.baseRef)) return undefined;
  const observedTip = input.baseTipSha ?? await (input.readObservedBaseTip?.()
    ?? readLocalReviewBaseTip({ ...input, baseRef: offer.baseRef }));
  return observedTip === offer.baseTipSha ? stop : undefined;
}

/** project the driver authority for a stop at its offered coordinates */
export async function readExactAcceptedStop(input: ExactStopInput): Promise<NativeOwnerAcceptedReviewTerminus | undefined> {
  const stop = await readExactAcceptedStopRecord(input);
  if (stop === undefined) return undefined;
  const { value } = stop;
  return NativeOwnerAcceptedReviewTerminusSchema.parse({ schemaVersion: 2, semanticsVersion: "review-terminus/v2",
    kind: "owner-accepted", lane: "standard", decisionKey: reviewDecisionKey(value),
    acceptedBy: value.decidedBy, completedPasses: value.choice.offer.passCount });
}

/** recover the launched local failure which still owns review at this exact head */
export async function readAttestedLocalFailure(input: { store: Store; owner: OwnerIdentity; repositoryId: string; headSha: string }) {
  const { store, owner, repositoryId, headSha } = input;
  const launches = (await listReviewLaunches(store, owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === repositoryId);
  const requests = reviewLaunchRequestIds(launches);
  if (requests.size === 0) return undefined;
  const outcomes = await createReviewOutcomePort(store, owner).list();
  if (outcomes.status !== "complete") throw reviewFactListingError(outcomes);
  const latest = outcomes.records.map(record => record.value).filter(value => value.lane === "standard"
    && value.local !== undefined && value.lineage.kind !== "delivery-member"
    && value.target.repositoryId === repositoryId && value.target.headSha === headSha
    && requests.has(reviewOutcomeLaunchRequestId(value) ?? ""))
    .sort((a, b) => b.logicalPass - a.logicalPass || b.retryGeneration - a.retryGeneration)[0];
  return latest?.outcome === "terminal-failure" ? latest : undefined;
}

/** route a failed run through the driver even when the caller omitted it from the attempt list */
export async function readAcceptedStopFailure(input: Parameters<typeof readExactAcceptedStop>[0], request: ReviewPolicyCommandRequest,
  sources: readonly string[]) {
  if (sources.length === 0 || request.standardReview.obligation === "exempt") return undefined;
  const stop = await readExactAcceptedStop({ ...input, headSha: request.target.headSha });
  if (stop === undefined) return undefined;
  return readAttestedLocalFailure({ ...input, headSha: request.target.headSha });
}

/** read the same delivery intent used to select the pre-publication vehicle */
export async function hasDeliveryReviewPlan(input: Pick<ReviewInvocationInput, "cwd" | "exec" | "store"> & {
  owner: OwnerIdentity; baseRef: string;
}): Promise<boolean> {
  if (input.owner.type !== "work-item") return false;
  const plan = await new RepositoryDeliveryMemberLookup({ ...input, readOnly: true }).resolveReservationRecords(
    input.owner.name, { status: "established", ref: `refs/heads/${input.baseRef}` });
  if (plan.status === "unavailable") throw new ReviewOwnerSelectionError(
    "invalid-input", "The delivery plan could not be resolved for this review.",
    { text: "Restore the work unit's delivery records and retry." });
  return plan.status !== "absent";
}
