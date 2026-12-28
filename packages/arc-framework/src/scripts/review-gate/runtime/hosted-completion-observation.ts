/** observe a launched hosted completion against its recorded admission */
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import { completeHostedReview, completionNotObserved,
  type UnobservedHostedReviewCompletion } from "../../../lib/git/hosted-review-starting-point.js";
import { isLiveReviewVehicle, readLiveReviewVehicle } from "../../../lib/store/kinds/review/live-vehicle.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { HostedAwaitResult } from "../hosted/await.js";
import type { GhHostedReviewPort } from "../hosted/gh-process.js";
import { hostedAwaitAction, type HostedRequestHandle } from "../hosted/request.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import type { ReviewCompositionContext } from "./composition-context.js";
import type { ReviewInvocationInput } from "./invocation.js";

type CompletionContext = ReviewInvocationInput & Pick<ReviewCompositionContext, "family" | "store">;

async function readHostedCompletionLaunch(input: CompletionContext, handle: HostedRequestHandle) {
  if (input.family.mode !== "stored" || input.workItem === undefined || handle.vehicle?.kind === "delivery-member") {
    return undefined;
  }
  const { repositoryId, admissionId, logicalPass } = handle.admission;
  const requestId = reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admissionId, logicalPass, retryGeneration: 0 });
  const launches = await listReviewLaunches(input.reads?.live ?? input.store, input.workItem);
  return launches.map(record => record.value).find(({ repositoryId: repository, codeRead }) =>
    repository === repositoryId && codeRead?.kind === "hosted" && codeRead.requestId === requestId);
}

/** add the fresh observation only after the provider supplies a receipt */
export async function observeHostedCompletion(input: CompletionContext,
  host: Pick<GhHostedReviewPort, "readPullRequestCoordinates">, result: HostedAwaitResult): Promise<HostedAwaitResult> {
  if (result.state !== "clean" && result.state !== "findings") return result;
  const launch = await readHostedCompletionLaunch(input, result.handle);
  if (launch?.codeRead?.kind !== "hosted") return result;
  if (input.workItem !== undefined) {
    const current = await readLiveReviewVehicle(input.reads?.live ?? input.store, input.workItem);
    if (current !== undefined && !isLiveReviewVehicle(current, launch.binding.kind)) return result;
  }
  const request = launch.codeRead.admission;
  const { handle } = result;
  const { reviewTarget } = handle.admission;
  if (request.headSha !== reviewTarget.headSha || request.admittedBase !== reviewTarget.baseRef
    || request.observation.mergeBaseSha !== reviewTarget.diffBaseSha) {
    throw new Error("Restore the hosted launch to its admitted head and base, then retry the original await.");
  }
  const coords = await host.readPullRequestCoordinates(handle.target)
    .catch((error: unknown) => completionNotObserved(error instanceof Error ? error.message : String(error)));
  if ("kind" in coords) return unobservedResult(handle, coords);
  const observe = () => completeHostedReview({ ...input, rawExec: input.reads?.rawExec(),
    ...(launch.binding.kind === "singleton" && input.workItem !== undefined
      ? { treatmentContext: workUnitPathTreatmentContext(input.workItem.name) } : {}),
  }, request, { ...coords, kind: "live", readBaseTip: () => readLocalReviewBaseTip({ ...input, baseRef: request.admittedBase }) });
  const verdict = await (input.reads?.withLiveObjects(observe) ?? observe());
  if (verdict.kind === "completion-not-observed") return unobservedResult(handle, verdict);
  return result.state === "clean" && verdict.kind === "refused-completion"
    ? { ...result, nextAction: "review-again", completion: verdict } : { ...result, completion: verdict };
}

function unobservedResult(handle: HostedRequestHandle, completion: UnobservedHostedReviewCompletion): HostedAwaitResult {
  return { schemaVersion: 1, mode: "review-hosted-await", state: completion.kind,
    handle, nextAction: "await", completion, action: hostedAwaitAction(handle) };
}
