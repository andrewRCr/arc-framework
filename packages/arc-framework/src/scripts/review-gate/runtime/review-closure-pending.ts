/** inspect and retire exact pending admissions belonging to launched reads */
import { cancelledLocalOutcome, finishLocalCancellation, readLocalCancellation } from "../../../lib/store/kinds/review/decision/local-cancellation.js";
import { reviewAttemptLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import type { LaneProgressState, LocalReviewState } from "../core/operation-state-schema.js";
import type { ReviewOutcomePort } from "../core/ports.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { publishEndedLaneOutcome } from "../lane-progress-outcomes.js";
import type { ReviewClosure } from "../review-closure-schema.js";
import type { GitExec } from "../../../lib/git/exec.js";
import { withRepositoryLocalReviewLock, withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import { HostedRequestOwnerIndex } from "../hosts/local/hosted-request-owner-index.js";
import type { HostedAdmission, HostedRequestEnvelope } from "../hosted/request.js";
import { laneContinuationOperationId, recordLaneAttempt } from "../lane-progress.js";
import type { ReviewCompositionContext } from "./composition-context.js";
import type { StoredReviewFamilyPorts } from "./family-ports.js";

type LaneAttempt = LaneProgressState["attempts"][number];
type Lane = { state: LaneProgressState; attempt: LaneAttempt };
type Look = { launchId: string; headSha: string; requestId: `sha256:${string}`; kind: "local" | "hosted" };
type Context = Pick<ReviewCompositionContext, "publisher" | "workItem" | "reads"> & {
  cwd: string; exec: GitExec; ports: StoredReviewFamilyPorts; readHead(): Promise<string>;
};

type PendingContext = Context & { readOnly?: boolean; dropsEarlierReads?: boolean };

/** join clone-local admissions to the immutable launch request identities */
export async function readPendingCodeLooks(input: PendingContext, repositoryId: string,
  looks: readonly Look[], head: string, stoppedLaunches: ReadonlySet<string>): Promise<ReviewClosure> {
  const closure: ReviewClosure = { blockers: [], retired: [] };
  if (looks.length === 0) return closure;
  const admissions = await readAdmissions(input, repositoryId);
  for (const look of looks) await readPendingLook(input, closure, look, head, stoppedLaunches.has(look.launchId), admissions.get(look.requestId));
  return closure;
}

async function readAdmissions(input: Context, repositoryId: string) {
  const { inFlight } = input.ports;
  const snapshot = await inFlight.readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error(snapshot.reason);
  return new Map(snapshot.records.flatMap(({ state }) => state.kind === "lane-progress"
    && state.lane === "standard" && state.repositoryId === repositoryId && state.lineage.kind !== "delivery-member"
    ? state.attempts.map(attempt => [reviewAttemptLaunchRequestId(attempt), { state, attempt }] as const) : []));
}

/** retire only pending launched attempts that existed at the accepted head when the stop was recorded */
export async function retireStopPendingLooks(input: Context, repositoryId: string, launches: readonly ReviewLaunch[],
  headSha: string, decidedAt: string): Promise<void> {
  const requests = launches.flatMap(launch => launch.repositoryId === repositoryId && launch.codeRead !== undefined
    && (launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha) === headSha
    && Date.parse(launch.recordedAt) <= Date.parse(decidedAt) ? [launch.codeRead.requestId] : []);
  if (requests.length === 0) return;
  const admissions = await readAdmissions(input, repositoryId);
  for (const id of requests) {
    const lane = admissions.get(id);
    if (lane?.attempt.outcome === "pending" && lane.attempt.headSha === headSha) await retire(input, lane, true);
  }
}

async function readPendingLook(input: PendingContext, closure: ReviewClosure, look: Look, head: string,
  stopped: boolean, lane?: Lane): Promise<void> {
  const outcome = lane?.attempt.outcome;
  const cancellation = lane === undefined ? undefined : await lookCancellation(input, lane);
  if (cancellation !== undefined) {
    if (outcome === "pending") closure.blockers.push({ launchId: look.launchId, headSha: look.headSha, requestId: look.requestId, kind: "code-read-pending", remedy: finishLocalCancellation(cancellation) });
    else (closure.cancelled ??= []).push({ launchId: look.launchId, headSha: look.headSha, operationId: cancellation });
    return;
  }
  if (outcome === "stale-target") {
    if (look.headSha !== head || lane?.attempt.terminalProducer !== true) {
      closure.retired.push({ launchId: look.launchId, headSha: look.headSha });
    }
    return;
  }
  if (outcome !== undefined && outcome !== "pending" && outcome !== "ambiguous-delivery") return;
  const cannotEndAttempt = lane === undefined || outcome === "ambiguous-delivery";
  const retired = cannotEndAttempt ? stopped || look.headSha !== head : look.headSha !== head
    && (input.dropsEarlierReads === true || (input.readOnly !== true && await retire(input, lane)));
  if (retired) closure.retired.push({ launchId: look.launchId, headSha: look.headSha });
  else closure.blockers.push({ launchId: look.launchId, headSha: look.headSha, requestId: look.requestId,
    kind: "code-read-pending", remedy: pendingRemedy(look.kind, lane?.attempt) });
}

async function lookCancellation(input: Context, { state, attempt }: Lane): Promise<string | undefined> {
  const { local } = attempt;
  if (local === undefined) return undefined;
  const { decisions, outcomes } = input.ports;
  const lineage = state.lineage.kind === "head-bound" ? { ...state.lineage, headSha: attempt.headSha } : state.lineage;
  if (attempt.outcome === "pending" && await readLocalCancellation(decisions, {
    ...attempt, ...local, lineage,
  })) return local.operationId;
  if (attempt.outcome !== "terminal-failure" && attempt.outcome !== "stale-target") return undefined;
  const stored = await outcomes.read(local.operationId);
  return stored !== null && await cancelledLocalOutcome(decisions, stored.value) ? local.operationId : undefined;
}

function pendingRemedy(kind: Look["kind"], attempt?: LaneAttempt): string {
  if (attempt?.local !== undefined) return "Finish the pending local look with arc review local attest or arc review local cancel.";
  if (attempt?.hosted?.handle !== undefined) return "Finish the pending hosted look with arc review hosted await.";
  return kind === "local" ? "Resume the exact launch with arc review local prepare."
    : "Resume the exact launch with arc review hosted request.";
}

/** restore the request terms that determine the hosted admission lock */
export function retirementHostedRequest(admission: HostedAdmission): HostedRequestEnvelope {
  const { target, sourceId, requestedCoverage, correctionScope, vehicle } = admission;
  return { schemaVersion: 1, target, provider: sourceId, coverage: requestedCoverage,
    ...(correctionScope === undefined ? {} : { correctionScope }),
    ...(vehicle === undefined ? {} : {
      vehicle: vehicle.kind === "errand" ? { kind: "errand", standardReview: vehicle.standardReview } : vehicle,
    }) };
}

async function retire(input: Context, lane: Lane, atAcceptedHead = false): Promise<boolean> {
  const { state, attempt } = lane;
  const { inFlight } = input.ports;
  const { exec, cwd } = input;
  const admission = attempt.hosted?.admission;
  const retireCurrent = () => retireIfPending(input, lane, atAcceptedHead);
  const ownerLock = inFlight.withReviewAdmissionLock;
  const lockLocal = () => withRepositoryLocalReviewLock(exec, cwd, retireCurrent, input.reads);
  const laneLock = laneContinuationOperationId({ ...state, headSha: attempt.headSha });
  if (admission === undefined) {
    const local = () => ownerLock === undefined ? lockLocal() : ownerLock(lockLocal);
    return atAcceptedHead ? withRepositoryReviewOperationLock(exec, cwd, laneLock, 10_000, local, input.reads) : local();
  }
  const indexLock = new HostedRequestOwnerIndex(input.publisher).lockId(state.repositoryId, retirementHostedRequest(admission));
  return withRepositoryReviewOperationLock(exec, cwd, indexLock, 10_000,
    () => withRepositoryReviewOperationLock(exec, cwd, laneLock, 10_000,
      () => ownerLock === undefined ? retireCurrent() : ownerLock(retireCurrent), input.reads), input.reads);
}

/** persist retirement under the caller's admission locks, retaining the physical lane until cleanup */
export async function recordPendingReviewRetirement(outcomeWriter: ReviewOutcomePort, lane: Lane,
  localState?: LocalReviewState): Promise<ReviewOutcome> {
  const saved = await publishEndedLaneOutcome({ outcomeWriter }, {
    lane: lane.state, attempt: staleAttempt(lane.attempt), endedAt: new Date().toISOString(),
    ...(localState === undefined ? {} : { local: { state: localState } }),
  });
  if (saved === undefined) throw new Error("Missing durable review retirement outcome.");
  return saved.value;
}

function staleAttempt(attempt: LaneAttempt): LaneAttempt {
  return { ...attempt, outcome: "stale-target", terminalProducer: false };
}

async function retireIfPending(input: Context, lane: Lane, atAcceptedHead: boolean): Promise<boolean> {
  const { state, attempt } = lane;
  const { ports: { inFlight } } = input;
  if (!atAcceptedHead && await input.readHead() === attempt.headSha) return false;
  const latest = await inFlight.readOperation(state.operationId);
  const pending = latest.state?.kind === "lane-progress"
    ? latest.state.attempts.find(other => other.attemptId === attempt.attemptId
      || (attempt.hosted !== undefined && other.hosted?.admission.admissionId === attempt.hosted.admission.admissionId))
    : undefined;
  if (pending?.outcome !== "pending") return pending?.outcome === "stale-target" || pending?.outcome === "ambiguous-delivery";
  const localState = pending.local === undefined ? null : (await inFlight.readOperation(pending.local.operationId)).state;
  if (pending.local !== undefined && localState?.kind !== "local-review") {
    throw new Error("Restore the pending local review's admitted operation, then retry closure.");
  }
  if (localState?.kind === "local-review" && await readLocalCancellation(input.ports.decisions, localState)) return false;
  await recordLaneAttempt(inFlight, {
    ...staleAttempt(pending), lane: state.lane, repositoryId: state.repositoryId, lineage: state.lineage,
    advancePendingAttempt: true, consumedPass: false,
    ...(localState?.kind === "local-review" ? { localOutcome: { state: localState } } : {}),
    now: new Date().toISOString(), expectedOwnerVersion: latest.version,
  });
  return true;
}
