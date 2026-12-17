/** bind an ordinary hosted admission to the launch's immutable request ID */
import { canonicalize } from "../../../lib/kernel/index.js";
import type { AdmittedHostedReviewRequest } from "../../../lib/git/hosted-review-starting-point.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { requireReviewWorkItem } from "../../../lib/store/kinds/review/access-shared.js";
import type { ReviewLaunchCodeRead } from "../../../lib/store/kinds/review/launch/schema.js";
import type { HostedAdmission } from "../hosted/request.js";
import type { ReviewPassClaim } from "../core/review-pass-allocation.js";
import type { HostedRequestOwnerIndexRecord } from "../hosts/local/hosted-request-owner-index.js";
import type { ReviewCompositionContext } from "./composition-context.js";
import type { HostedLaunchInput } from "./hosted-request-input.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { prepareReviewLaunch } from "./review-launch-command.js";

export type HostedLaunchRead = Extract<ReviewLaunchCodeRead, { kind: "hosted" }>;

class HostedLaunchError extends Error {
  readonly code = "invalid-input";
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
  const launches = await listReviewLaunches(input.store, owner);
  const found = launches.find(({ value }) => value.id === launch.launchId && value.repositoryId === repositoryId);
  if (found?.value.codeRead?.kind !== "hosted" || launches.some(({ value }) => value.supersedes === launch.launchId)) {
    throw new HostedLaunchError("Select the exact current hosted launch of this review owner, then retry.");
  }
  return found.value.codeRead;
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

/** validate the launch, reserve the runtime admission, then publish the launch before pending state */
export function hostedLaunchWriter(input: ReviewInvocationInput, requested: HostedLaunchInput,
  replay: HostedLaunchRead | undefined, observe: () => AdmittedHostedReviewRequest | undefined, reserve: (admission: HostedAdmission) => Promise<void>,
) {
  let published: string | undefined;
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
    const write = requested.launch === undefined || published === requestId ? undefined
      : await prepareReviewLaunch(requested.launch, input, { target: admission.reviewTarget,
        codeRead: { kind: "hosted", logicalPass: admission.logicalPass, retryGeneration: 0, requestId, admission: observed } });
    await reserve(admission);
    if (write !== undefined) {
      await write();
      published = requestId;
    }
  };
}

/** a resumed launch can reuse its pass while only its own terms reservation holds the slot */
export function assertHostedLaunchPass(launch: HostedLaunchRead | undefined,
  reserved: HostedRequestOwnerIndexRecord | null, claims: readonly ReviewPassClaim[]): void {
  if (launch === undefined) return;
  const occupied = claims.some(claim => claim.lineage.kind !== "delivery-member" && claim.logicalPass === launch.logicalPass
    && claim.pendingOperationId === undefined && (reserved?.phase !== "reserved" || claim.hostedReservation !== reserved.fingerprint));
  if (occupied) {
    throw new HostedLaunchError("The hosted launch's pass is already held. Use the admitted request or size and launch the current change.");
  }
}
