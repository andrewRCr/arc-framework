/** bind one fresh local admission to its launch before publishing the attempt */
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import type { CanonicalDigest } from "../../../lib/kernel/index.js";
import { listReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewAttemptLaunchRequestId, reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunchCodeRead } from "../../../lib/store/kinds/review/launch/schema.js";
import { createLocalReviewAdmission, type LocalReviewAdmission, type LocalReviewAdmissionInput } from "../core/local-operation.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { allocateFreshReviewPass, pendingReviewPassBlocker, type ReviewPassClaim } from "../core/review-pass-allocation.js";
import { recordReviewLaunch } from "./review-launch-command.js";
import type { ReviewInvocationInput } from "./invocation.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
import type { LocalReviewAuthority } from "../core/local-review-authority.js";
import type { LocalPrepareDependencies, LocalPrepareRequest } from "./local-prepare.js";
import { LocalPrepareCommandError } from "./local-prepare-error.js";

/** a stored local launch selected for the next authorized preparation */
export interface LocalLaunchReplay {
  headSha: string;
  codeRead: Extract<ReviewLaunchCodeRead, { kind: "local" }>;
}

/** launch authority backed by a single exact owner's history */
export interface LocalLaunchAdmissionPort {
  readClaims(): Promise<readonly ReviewPassClaim[]>;
  read(id: string): Promise<LocalLaunchReplay>;
  requestIds(): Promise<ReadonlySet<string>>;
  publish(request: ReviewLaunchRequest, admission: LocalReviewAdmission, baseTipSha: string, supersedes?: string): Promise<void>;
}

/** open the launch writer and readers over the same invocation as the local operation */
export function createLocalLaunchAdmissionPort(input: ReviewInvocationInput & { store: Store; workItem: OwnerIdentity; projectId: () => Promise<string> },
  readClaims: () => Promise<readonly ReviewPassClaim[]>): LocalLaunchAdmissionPort {
  const readLaunches = async () => (await listReviewLaunches(input.store, input.workItem)).map(record => record.value);
  return {
    readClaims,
    read: async id => {
      const launches = await readLaunches();
      if (launches.some(launch => launch.supersedes === id)) {
        throw new LocalPrepareCommandError("the local request was superseded; use the new launch to retry preparation");
      }
      const launch = launches.find(value => value.id === id);
      if (launch?.codeRead?.kind !== "local" || launch.repositoryId !== await input.projectId()) {
        throw new LocalPrepareCommandError("the launch must name a local request of this review owner");
      }
      return { headSha: launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha,
        codeRead: launch.codeRead };
    },
    requestIds: async () => reviewLaunchRequestIds(await readLaunches()),
    publish: async (request, admission, baseTipSha, supersedes) => {
      const { logicalPass, retryGeneration, target } = admission;
      const requestId = localLaunchRequestId(admission);
      const launches = await readLaunches();
      const replaced = new Set(launches.map(launch => launch.supersedes));
      const matching = launches.find(launch => launch.codeRead?.requestId === requestId
        && !replaced.has(launch.id) && launch.id !== supersedes);
      if (matching !== undefined) {
        throw new LocalPrepareCommandError(`launch ${matching.id} already names this request; prepare using its exact launch ID`);
      }
      await recordReviewLaunch(request, input, { target, supersedes,
        codeRead: { kind: "local", requestId, baseTipSha, logicalPass, retryGeneration } });
    },
  };
}

/** derive the launch request ID from an already resolved local admission */
export function localLaunchRequestId(admission: LocalReviewAdmission): CanonicalDigest {
  const { operationId, carrier, logicalPass, retryGeneration } = admission;
  return reviewLaunchRequestId({ kind: "local", operationId,
    evaluatorRequestId: carrier.request.requestId, logicalPass, retryGeneration });
}

/** resolve a caller's exact launch before looking for replayable execution */
export async function bindLocalLaunchReplay(request: LocalPrepareRequest,
  launches: LocalLaunchAdmissionPort | undefined): Promise<LocalPrepareRequest> {
  if (request.launchId === undefined) return request;
  if (launches === undefined) throw new LocalPrepareCommandError("launch re-entry requires stored review state");
  return { ...request, launchReplay: await launches.read(request.launchId) };
}

async function readRetryOfLaunch(request: LocalPrepareRequest, launches: LocalLaunchAdmissionPort, owner: LaneProgressState | null) {
  if (request.retryOfLaunchId === undefined) return undefined;
  const { codeRead } = await launches.read(request.retryOfLaunchId);
  const attempt = owner?.attempts.filter(attempt => attempt.logicalPass === codeRead.logicalPass).at(-1);
  if (attempt === undefined || reviewAttemptLaunchRequestId(attempt) !== codeRead.requestId
    || (attempt.outcome !== "stale-target" && attempt.outcome !== "terminal-failure")) {
    throw new LocalPrepareCommandError("retry must name the last failed local request in its logical pass");
  }
  return { attempt, codeRead };
}

function readReusableLocalIntent(replay: LocalLaunchReplay | undefined, target: ReviewTarget, baseTipSha: string,
  claims: readonly ReviewPassClaim[]) {
  if (replay?.headSha !== target.headSha || replay.codeRead.baseTipSha !== baseTipSha) return undefined;
  const { logicalPass, retryGeneration } = replay.codeRead;
  return claims.some(claim => claim.lineage.kind !== "delivery-member"
    && claim.logicalPass === logicalPass && claim.retryGeneration >= retryGeneration) ? undefined : replay.codeRead;
}

/** select launched progress and check the observation before reusing unadmitted intent */
export async function localLaunchProgress(input: {
  request: LocalPrepareRequest;
  dependencies: Pick<LocalPrepareDependencies, "launches" | "readBaseTip" | "operationStore">;
  target: ReviewTarget;
  authority: LocalReviewAuthority;
}, owner: LaneProgressState | null) {
  const { launch: request, launchReplay } = input.request;
  if (request === undefined && launchReplay === undefined) return { owner, allocation: undefined };
  const { launches, readBaseTip } = input.dependencies;
  if (launches === undefined || readBaseTip === undefined || input.authority.vehicle.kind === "delivery-member") {
    throw new LocalPrepareCommandError("a launched read requires the stored review owner and its observed target");
  }
  const claims = await launches.readClaims();
  const blocker = pendingReviewPassBlocker(claims);
  if (blocker !== undefined) {
    throw new LocalPrepareCommandError(`review operation ${blocker} holds the lane; finish or cancel it, then retry this launch`);
  }
  const { target } = input;
  const baseTipSha = await readBaseTip(target.baseRef);
  const reused = readReusableLocalIntent(launchReplay, target, baseTipSha, claims);
  if (reused === undefined && request === undefined) {
    throw new LocalPrepareCommandError("the unadmitted launch's head or base tip changed, or another request holds its pass; size the observed change set and launch it again");
  }
  const retry = await readRetryOfLaunch(input.request, launches, owner);
  const allocation = reused ?? (retry === undefined ? allocateFreshReviewPass(claims)
    : { logicalPass: retry.attempt.logicalPass, retryGeneration: retry.attempt.retryGeneration + 1 });
  const launched = await launches.requestIds();
  const attempts = owner?.attempts.filter(attempt => launched.has(reviewAttemptLaunchRequestId(attempt) ?? "")) ?? [];
  const completedPasses = new Set(attempts.filter(attempt => attempt.terminalProducer).map(attempt => attempt.logicalPass)).size;
  const counts = await input.dependencies.operationStore.nativeFacts?.readLaunchedPassProgress?.();
  return { allocation, counts, retry: retry?.attempt, owner: owner === null ? null : { ...owner, attempts, completedPasses },
    publish: async (admission: LocalReviewAdmissionInput) => {
      const resolved = createLocalReviewAdmission(admission);
      if (retry !== undefined && localLaunchRequestId(createLocalReviewAdmission({
        ...admission, retryGeneration: retry.attempt.retryGeneration,
      })) !== retry.codeRead.requestId) {
        throw new LocalPrepareCommandError("the replacement changes the failed review's terms; retry the original terms or launch a fresh review");
      }
      if (reused !== undefined) {
        if (localLaunchRequestId(resolved) !== reused.requestId) {
          throw new LocalPrepareCommandError("the requested local review does not match the launch; retry its original review terms");
        }
        return;
      }
      if (request === undefined) throw new Error("Missing review launch request");
      await launches.publish(request, resolved, baseTipSha, input.request.launchId);
    } };
}
