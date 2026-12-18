/** inspect and retire exact pending admissions belonging to launched reads */
import { reviewAttemptLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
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
type Context = Pick<ReviewCompositionContext, "publisher" | "workItem"> & {
  cwd: string; exec: GitExec; ports: StoredReviewFamilyPorts; readHead(): Promise<string>;
};

/** join clone-local admissions to the immutable launch request identities */
export async function readPendingCodeLooks(input: Context, repositoryId: string,
  looks: readonly Look[], head: string): Promise<ReviewClosure> {
  const closure: ReviewClosure = { blockers: [], retired: [] };
  if (looks.length === 0) return closure;
  const { inFlight } = input.ports;
  const snapshot = await inFlight.readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error(snapshot.reason);
  const admissions = new Map(snapshot.records.flatMap(({ state }) => state.kind === "lane-progress"
    && state.lane === "standard" && state.repositoryId === repositoryId && state.lineage.kind !== "delivery-member"
    ? state.attempts.map(attempt => [reviewAttemptLaunchRequestId(attempt), { state, attempt }] as const) : []));
  for (const look of looks) await readPendingLook(input, closure, look, head, admissions.get(look.requestId));
  return closure;
}

async function readPendingLook(input: Context, closure: ReviewClosure, look: Look, head: string, lane?: Lane): Promise<void> {
  const outcome = lane?.attempt.outcome;
  if (outcome === "stale-target") {
    if (look.headSha !== head) closure.retired.push({ launchId: look.launchId, headSha: look.headSha });
    return;
  }
  if (outcome !== undefined && outcome !== "pending" && outcome !== "ambiguous-delivery") return;
  const retired = look.headSha !== head && (lane === undefined || outcome === "ambiguous-delivery" || await retire(input, lane));
  if (retired) closure.retired.push({ launchId: look.launchId, headSha: look.headSha });
  else closure.blockers.push({ launchId: look.launchId, headSha: look.headSha, requestId: look.requestId,
    kind: "code-read-pending", remedy: pendingRemedy(look.kind, lane?.attempt) });
}

function pendingRemedy(kind: Look["kind"], attempt?: LaneAttempt): string {
  if (attempt?.local !== undefined) return "Finish the pending local look with arc review local attest or arc review local cancel.";
  if (attempt?.hosted?.handle !== undefined) return "Finish the pending hosted look with arc review hosted await.";
  return kind === "local" ? "Resume the exact launch with arc review local prepare."
    : "Resume the exact launch with arc review hosted request.";
}

function hostedRequest(admission: HostedAdmission): HostedRequestEnvelope {
  const { target, sourceId, requestedCoverage, correctionScope, vehicle } = admission;
  return { schemaVersion: 1, target, provider: sourceId, coverage: requestedCoverage,
    ...(correctionScope === undefined ? {} : { correctionScope }),
    ...(vehicle?.kind === "errand" ? { vehicle: { kind: "errand", standardReview: vehicle.standardReview } } : {}) };
}

async function retire(input: Context, lane: Lane): Promise<boolean> {
  const { state, attempt } = lane;
  const { inFlight } = input.ports;
  const { exec, cwd } = input;
  const admission = attempt.hosted?.admission;
  const retireCurrent = () => retireIfPending(input, lane);
  const ownerLock = inFlight.withReviewAdmissionLock;
  if (admission === undefined) return ownerLock === undefined
    ? withRepositoryLocalReviewLock(exec, cwd, retireCurrent)
    : ownerLock(() => withRepositoryLocalReviewLock(exec, cwd, retireCurrent));
  const indexLock = new HostedRequestOwnerIndex(input.publisher).lockId(state.repositoryId, hostedRequest(admission));
  const laneLock = laneContinuationOperationId({ ...state, headSha: attempt.headSha });
  return withRepositoryReviewOperationLock(exec, cwd, indexLock, 10_000,
    () => withRepositoryReviewOperationLock(exec, cwd, laneLock, 10_000,
      () => ownerLock === undefined ? retireCurrent() : ownerLock(retireCurrent)));
}

async function retireIfPending(input: Context, lane: Lane): Promise<boolean> {
  const { state, attempt } = lane;
  const { ports: { inFlight } } = input;
  if (await input.readHead() === attempt.headSha) return false;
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
  await recordLaneAttempt(inFlight, {
    ...pending, lane: state.lane, repositoryId: state.repositoryId, lineage: state.lineage,
    outcome: "stale-target", advancePendingAttempt: true, consumedPass: false,
    ...(localState?.kind === "local-review" ? { localOutcome: { state: localState } } : {}),
    now: new Date().toISOString(), expectedOwnerVersion: latest.version,
  });
  return true;
}
