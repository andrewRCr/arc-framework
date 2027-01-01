/** bind an ordinary hosted admission to the launch's immutable request ID */
import { canonicalize } from "../../../lib/kernel/index.js";
import type { AdmittedHostedReviewRequest } from "../../../lib/git/hosted-review-starting-point.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { readConfirmedLocalResults } from "../../../lib/store/kinds/review/launch/local-confirmation.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { readStoppedHostedLaunches } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { reviewAttemptLaunchRequestId, reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { requireReviewWorkItem } from "../../../lib/store/kinds/review/access-shared.js";
import type { ReviewLaunchCodeRead } from "../../../lib/store/kinds/review/launch/schema.js";
import type { HostedAdmission } from "../hosted/request.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
import type { ReviewPassClaim } from "../core/review-pass-allocation.js";
import type { HostedRequestOwnerIndexRecord } from "../hosts/local/hosted-request-owner-index.js";
import type { ReviewCompositionContext } from "./composition-context.js";
import { hostedFollowUpLaunch, recordedHostedScope, HostedLaunchRepairError, HostedWholeTargetRequiredError, type HostedLaunchInput } from "./hosted-request-input.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { prepareReviewLaunch, recordedLaunchId } from "./review-launch-command.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { readAttestedLocalFailure, usesLaunchedReviewAuthority } from "./accepted-stop-policy.js";
import { ReviewOwnerSelectionError, ReviewRemarkingRequiredError } from "../../../lib/store/kinds/review/errors.js";

export type HostedLaunchRead = Extract<ReviewLaunchCodeRead, { kind: "hosted" }> & { id: string; stopped?: boolean };

class HostedLaunchError extends Error {
  readonly code = "invalid-input";
}

/** bind a fresh request to the launch that records its read, after any older admission has been replayed */
export async function bindFreshHostedLaunch(input: ReviewInvocationInput, lineage: LaneSubjectLineage,
  repositoryId: string, submitted: HostedLaunchInput): Promise<HostedLaunchInput> {
  if (submitted.launchId !== undefined) return submitted;
  const errand = lineage.kind === "head-bound" && lineage.vehicleKind === "errand";
  if (submitted.launch !== undefined) {
    return errand ? { launch: { ...submitted.launch, scope: "whole-target" } } : submitted;
  }
  if (!await usesLaunchedReviewAuthority(input, lineage)) return submitted;
  return { launch: hostedFollowUpLaunch({ wholeTarget: errand || await recordedHostedScope(input, repositoryId) }) };
}

/** require a fresh hosted pass owed by a held decision to have a launch */
export async function requireHeldHostedLaunch(
  context: Pick<ReviewCompositionContext, "workItem" | "store" | "family">,
  repositoryId: string, input: HostedLaunchInput,
): Promise<void> {
  if (input.launch !== undefined || input.launchId !== undefined || context.family.mode !== "stored"
    || context.workItem === undefined) return;
  const held = await readHeldAdditionalPass({ store: context.store, owner: context.workItem, repositoryId });
  if (held === undefined) return;
  throw new ReviewOwnerSelectionError("invalid-input", "The held additional pass requires an exact hosted launch.",
    { text: "Provide the launch input, using sizedAt from arc review changeset resolve if the author sized before marking, or replay the exact launch ID." });
}

/** select an exact hosted launch in the same owner generation as request admission */
export async function readHostedLaunch(
  input: Pick<ReviewCompositionContext, "workItem" | "store" | "family">,
  repositoryId: string, launch: HostedLaunchInput,
): Promise<HostedLaunchRead | undefined> {
  if (launch.launch === undefined && launch.launchId === undefined) return undefined;
  if (input.family.mode !== "stored") throw new HostedLaunchError("A hosted launch requires stored review state.");
  if (launch.launchId === undefined) return undefined;
  const owner = requireReviewWorkItem(input.workItem, "A hosted launch");
  const launches = await listLiveReviewLaunches(input.store, owner);
  const found = launches.find(({ value }) => value.id === launch.launchId && value.repositoryId === repositoryId);
  if (found?.value.codeRead?.kind !== "hosted" || launches.some(({ value }) => value.supersedes === launch.launchId)) {
    throw new HostedLaunchError("Select the exact current hosted launch of this review owner, then retry.");
  }
  const stopped = await readStoppedHostedLaunches({ ...input, owner, repositoryId }, [found.value]);
  return { ...found.value.codeRead, id: found.value.id, stopped: stopped.has(found.value.id) };
}

/** require the launch to describe the target and base tip observed for this request */
export function assertHostedLaunchObservation(launch: HostedLaunchRead, observed: AdmittedHostedReviewRequest): void {
  if (launch.admission.headSha !== observed.headSha || launch.admission.admittedBase !== observed.admittedBase
    || canonicalize(launch.admission.observation) !== canonicalize(observed.observation)) {
    throw new HostedLaunchError("The launch's head or base changed. Size the current change and launch the hosted read again.");
  }
}

/** tie a resumed launch to the exact runtime admission it names */
export function assertHostedLaunchRequest(launch: HostedLaunchRead, admission: HostedAdmission): void {
  if (launch.requestId !== hostedLaunchRequestId(admission)) {
    throw new HostedLaunchError("The hosted request differs from the exact launch. Retry with its original review terms.");
  }
}

function hostedLaunchRequestId(admission: HostedAdmission) {
  return reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
    logicalPass: admission.logicalPass, retryGeneration: 0 });
}

/** find the launch that records an admitted hosted request, for a request found again with no launch named */
export async function findHostedLaunchId(input: Pick<ReviewCompositionContext, "workItem" | "store">,
  admission: HostedAdmission): Promise<string | undefined> {
  const launches = await listLiveReviewLaunches(input.store, requireReviewWorkItem(input.workItem, "A hosted launch"));
  const requestId = hostedLaunchRequestId(admission);
  return launches.find(({ value }) => value.codeRead?.requestId === requestId)?.value.id;
}

/**
 * publish the launch before reserving its request so an interruption leaves a retry reference
 * @param reserve - takes the admission with its request's identity and the launch that records it, stored by then
 */
export function hostedLaunchWriter(input: ReviewInvocationInput & { sources: readonly string[] }, requested: HostedLaunchInput,
  replay: HostedLaunchRead | undefined, observe: () => AdmittedHostedReviewRequest | undefined,
  reserve: (admission: HostedAdmission, requestId: HostedLaunchRead["requestId"], launchId: string | undefined) => Promise<void>,
) {
  let published: { requestId: string; launchId: string } | undefined;
  return async (admission: HostedAdmission) => {
    const observed = observe();
    if (observed === undefined) throw new Error("Missing hosted request observation.");
    if (replay !== undefined) {
      assertHostedLaunchRequest(replay, admission);
      if (canonicalize(replay.admission) !== canonicalize(observed)) {
        throw new HostedLaunchError("The launch's earlier starting point changed. Size the current change and launch the hosted read again.");
      }
    }
    const requestId = hostedLaunchRequestId(admission);
    const write = requested.launch === undefined || published?.requestId === requestId ? undefined
      : await prepareHostedLaunch(requested.launch, input, admission, observed, requestId);
    if (write !== undefined) {
      await requireNoFailedLocalLook(input, admission);
      published = { requestId, launchId: recordedLaunchId(await write()) };
    }
    await reserve(admission, requestId, replay?.id ?? published?.launchId);
  };
}

async function requireNoFailedLocalLook(input: ReviewInvocationInput, admission: HostedAdmission): Promise<void> {
  const { store, workItem: owner } = input;
  if (store?.capabilities.stateOffBranch !== true || owner === undefined || admission.lineage.kind === "delivery-member") return;
  const failed = await readAttestedLocalFailure({ store: input.reads?.live ?? store, owner,
    repositoryId: admission.repositoryId, headSha: admission.reviewTarget.headSha });
  if (failed !== undefined) throw new HostedLaunchError(`The local review ${failed.attemptId} failed at this head. `
    + "Run arc review local prepare with a new launch and retryOfLaunchId naming the failed look, then retry the review.");
}

async function prepareHostedLaunch(launch: NonNullable<HostedLaunchInput["launch"]>,
  input: ReviewInvocationInput & { sources: readonly string[] },
  admission: HostedAdmission, observed: AdmittedHostedReviewRequest, requestId: HostedLaunchRead["requestId"]) {
  const held = input.store === undefined || input.workItem === undefined || admission.requestedCoverage !== "complete"
    ? undefined : await readHeldAdditionalPass({
    store: input.store, owner: input.workItem, repositoryId: admission.repositoryId,
  });
  return prepareReviewLaunch(launch, input, { target: admission.reviewTarget, codeRead: {
    kind: "hosted", logicalPass: admission.logicalPass, retryGeneration: 0, requestId, admission: observed,
    ...(held === undefined ? {} : { heldPass: reviewDecisionKey(held.value) }),
  } }).catch((error: unknown) => {
    if (error instanceof ReviewRemarkingRequiredError || error instanceof HostedWholeTargetRequiredError) {
      throw new HostedLaunchRepairError(error, launch, input.sources);
    }
    throw error;
  });
}

/** a resumed launch can reuse its pass while only its own intent and reservation hold the slot */
export function assertHostedLaunchPass(launch: HostedLaunchRead | undefined,
  reserved: HostedRequestOwnerIndexRecord | null, claims: readonly ReviewPassClaim[]): void {
  if (launch === undefined) return;
  const occupied = claims.some(claim => claim.lineage.kind !== "delivery-member" && claim.logicalPass === launch.logicalPass
    && claim.pendingOperationId === undefined && claim.hostedIntent !== launch.requestId
    && (reserved?.phase !== "reserved" || claim.hostedReservation !== reserved.fingerprint));
  if (occupied) {
    throw new HostedLaunchError("The hosted launch's pass is already held. Use the admitted request or size and launch the current change.");
  }
}

/** read the owner's exact current launch request identities */
export async function readHostedLaunchRequestIds(input: Pick<ReviewCompositionContext, "workItem" | "store">):
Promise<ReadonlySet<string>> {
  const launches = await listLiveReviewLaunches(input.store, requireReviewWorkItem(input.workItem, "A hosted launch"));
  return reviewLaunchRequestIds(launches.map(({ value }) => value));
}

/** admit a fresh pass with earlier launches that count, hold the lane, or determine provider fallback */
export function selectHostedLaunchPolicyProgress(progress: LaneProgressState, ids: ReadonlySet<string>): LaneProgressState {
  const attempts = progress.attempts.filter(attempt => ids.has(reviewAttemptLaunchRequestId(attempt) ?? "")
    && (attempt.terminalProducer || attempt.outcome === "pending" || attempt.outcome === "ambiguous-delivery"
      || attempt.outcome === "rate-limited" || attempt.outcome === "transient-unavailable"));
  const completedPasses = new Set(attempts.filter(attempt => attempt.terminalProducer).map(attempt => attempt.logicalPass)).size;
  return { ...progress, attempts, completedPasses };
}

/** read whether the owner has a live launch, with the selection of the attempts its launches name, from one launch read */
export async function readLaunchedPolicyView(input: Pick<ReviewInvocationInput, "workItem" | "store">, repositoryId: string):
Promise<{ hasLaunch: boolean; select: (owner: LaneProgressState) => LaneProgressState } | undefined> {
  const { store, workItem } = input;
  if (store?.capabilities.stateOffBranch !== true || workItem === undefined) return undefined;
  const [launches, confirmed] = await Promise.all([
    listLiveReviewLaunches(store, workItem), readConfirmedLocalResults(createReviewDecisionPort(store, workItem)),
  ]);
  const ids = reviewLaunchRequestIds(launches.filter(record => record.value.repositoryId === repositoryId).map(record => record.value));
  return { hasLaunch: launches.length > 0, select: owner => {
    const attempts = owner.attempts.filter(attempt => ids.has(reviewAttemptLaunchRequestId(attempt) ?? "")
      && (attempt.local === undefined || !attempt.terminalProducer || confirmed.has(attempt.attemptId)));
    return { ...owner, attempts, completedPasses: new Set(attempts.filter(attempt => attempt.terminalProducer)
      .map(attempt => attempt.logicalPass)).size };
  } };
}

/** select the attempts that may count toward a head-bound lane's bar */
export async function readLaunchedPolicyOwner(input: Pick<ReviewInvocationInput, "workItem" | "store">, repositoryId: string):
Promise<((owner: LaneProgressState) => LaneProgressState) | undefined> {
  return (await readLaunchedPolicyView(input, repositoryId))?.select;
}
