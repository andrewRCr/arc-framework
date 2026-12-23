/** the launched model's reads behind a hosted reservation: the owner's launched looks, the stop that binds and the code bar */
import type { DeliveryReviewMemberVehicle } from "../../../lib/delivery/review-vehicle.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
import { readAcceptedStopComparison, readAttestedLocalFailure } from "../runtime/accepted-stop-policy.js";
import { readLaunchedPolicyView } from "../runtime/hosted-launch-admission.js";
import type { ReviewInvocationInput } from "../runtime/invocation.js";
import { readReviewClosure } from "../runtime/review-closure.js";
import type { HostedReservationDischargeReaderArgs } from "./hosted-reservation-support.js";

/** narrow an owner's lane progress to the looks a launch names */
export type LaunchOwnerSelection = (owner: LaneProgressState) => LaneProgressState;

/** an owner's launches as a reservation's discharge reads them */
export interface ReservationLaunchView {
  /** whether the target is an older record, a Candidate whose owner has no launch, which keeps today's review */
  readonly keepsTodaysReview: boolean;
  readonly selectOwner?: LaunchOwnerSelection;
}

/**
 * read how a reservation target's looks count. a Candidate whose owner has no launch is an older record, which keeps
 * today's review: every recorded look counts, and the Candidate's own applicability decides what carries. any other
 * target counts only the looks a launch names and carries them by the head comparison. an explicit selection from a
 * launched request stands for the launch it was made from, so it needs no read.
 *
 * @param input - the invocation's owner and store, with any selection the caller made for a launched request
 * @param repositoryId - the repository whose launches name the looks the selection keeps
 */
export async function readReservationLaunchView(
  input: Pick<ReviewInvocationInput, "workItem" | "store"> & { selectLaunchOwner?: LaunchOwnerSelection },
  repositoryId: string,
  target: Pick<HostedReservationDischargeReaderArgs, "candidate">,
): Promise<ReservationLaunchView> {
  if (input.selectLaunchOwner !== undefined) return { keepsTodaysReview: false, selectOwner: input.selectLaunchOwner };
  const view = await readLaunchedPolicyView(input, repositoryId);
  return target.candidate !== undefined && view?.hasLaunch !== true ? { keepsTodaysReview: true }
    : { keepsTodaysReview: false, ...(view === undefined ? {} : { selectOwner: view.select }) };
}

/** tell whether the Owner's accepted stop still holds at the head, with no attested local failure since */
export async function hasAcceptedReservationStop(input: ReviewInvocationInput & {
  store: NonNullable<ReviewInvocationInput["store"]>; repositoryId: string; headSha: string; readObservedBaseTip(): Promise<string>;
}): Promise<boolean> {
  const { workItem: owner, store, headSha } = input;
  if (owner === undefined || !store.capabilities.stateOffBranch) return false;
  const stop = await readAcceptedStopComparison({ ...input, owner });
  return stop?.acceptedStop.kind === "holds" && await readAttestedLocalFailure({ ...input, owner, headSha }) === undefined;
}

/** tell whether a singleton's lane has ended on its code bar, with closure unblocked and nothing owed on the pull request */
export async function readReservationCodeBar(input: ReviewInvocationInput & {
  store: NonNullable<ReviewInvocationInput["store"]>; repositoryId: string; approvedHead: string;
  singletonOwnerUid?: string; vehicle?: DeliveryReviewMemberVehicle; observedBaseTipSha?: string;
}): Promise<boolean> {
  const { workItem: owner } = input;
  if (owner === undefined || !input.store.capabilities.stateOffBranch
    || input.singletonOwnerUid === undefined || input.vehicle !== undefined) return false;
  const closure = await readReviewClosure({ ...input, owner, expectedHeadSha: input.approvedHead,
    compareForSelection: true, hasPullRequest: true, readOnly: true, baseTipSha: input.observedBaseTipSha });
  const bar = closure.codeBar;
  return closure.blockers.length === 0 && closure.owedOnPullRequest === undefined
    && bar !== undefined && bar.throughProducerId !== bar.completeProducerId && bar.critical + bar.major === 0;
}
