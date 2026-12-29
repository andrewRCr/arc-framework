/** end pending hosted admissions and clear exact, durably ended request reservations */
import { sameOwner } from "../../../lib/store/identity.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { hostedReviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { laneSubjectLineageId } from "../core/lane-admission.js";
import { HostedRequestOwnerIndex, type HostedRequestOwnerEntry } from "../hosts/local/hosted-request-owner-index.js";
import { laneContinuationOperationId, laneProgressOperationId } from "../lane-progress.js";
import { recordPendingReviewRetirement, retirementHostedRequest } from "./review-closure-pending.js";
import { attemptOutcomeId, hasKind, matchingLaneEnding, readRetainedReview, terminalFlightLocation, withTerminalReviewLock,
  type LaneAttempt, type OwnerSweep, type RetainedLane, type TerminalReviewContext } from "./terminal-review-records.js";

/** finish only the terminal owner's pending hosted admissions before classifying its reservations */
export async function retireOwnHostedReviews(ctx: TerminalReviewContext, candidate: OwnerSweep, index: HostedRequestOwnerIndex): Promise<void> {
  if (!candidate.exact) return;
  for (const lane of candidate.records.filter(record => hasKind(record, "lane-progress"))) {
    for (const attempt of lane.state.attempts) {
      const admission = attempt.hosted?.admission;
      if (admission === undefined || matchingLaneEnding(lane.state, attempt, candidate.outcomes.get(attemptOutcomeId(attempt)))) continue;
      const requestLock = index.lockId(ctx.repositoryId, retirementHostedRequest(admission));
      const laneLock = laneContinuationOperationId({ ...lane.state, headSha: attempt.headSha });
      const saved = await withTerminalReviewLock(ctx, requestLock, () => withTerminalReviewLock(ctx, laneLock,
        () => withTerminalReviewLock(ctx, `review-admission/${candidate.owner.uid}`,
          () => retireStillPending(ctx, lane, attempt)))).catch(() => undefined);
      if (saved !== undefined) candidate.outcomes.set(attemptOutcomeId(saved), saved);
    }
  }
}

async function retireStillPending(ctx: TerminalReviewContext, lane: RetainedLane, attempt: LaneAttempt): Promise<ReviewOutcome | undefined> {
  const admission = attempt.hosted?.admission;
  if (admission === undefined) return;
  const writer = createReviewOutcomePort(ctx.store, lane.owner);
  const saved = await writer.read(hostedReviewOutcomeKey(admission.admissionId));
  if (saved !== null) return matchingLaneEnding(lane.state, attempt, saved.value) ? saved.value : undefined;
  const content = await ctx.publisher.read(terminalFlightLocation, lane.name);
  if (content === null) return;
  const current = readRetainedReview({ name: lane.name, kind: "file", content });
  if (current === undefined || !hasKind(current, "lane-progress") || current.state.repositoryId !== ctx.repositoryId
    || !sameOwner(current.owner, lane.owner) || current.state.operationId !== lane.state.operationId) return;
  const pending = current.state.attempts.find(value => value.hosted?.admission.admissionId === admission.admissionId);
  if (pending === undefined) return;
  return recordPendingReviewRetirement(writer, { state: current.state, attempt: pending });
}

/** remove an observed reservation only when its original request terms and ending are both proved */
export async function clearEndedHostedEntry(ctx: TerminalReviewContext, index: HostedRequestOwnerIndex,
  entry: HostedRequestOwnerEntry, candidate: OwnerSweep): Promise<boolean> {
  const outcome = [...candidate.outcomes.values()].find(value => provesEntry(index, entry, value));
  if (outcome?.hosted === undefined) return false;
  const lock = index.lockId(ctx.repositoryId, retirementHostedRequest(outcome.hosted.admission));
  return withTerminalReviewLock(ctx, lock, () => index.removeObserved(entry));
}

function provesEntry(index: HostedRequestOwnerIndex, { record }: HostedRequestOwnerEntry, value: ReviewOutcome): boolean {
  const admission = value.hosted?.admission;
  if (admission === undefined || value.lane !== "standard" || value.target.repositoryId !== record.repositoryId
    || value.logicalPass !== record.logicalPass || laneSubjectLineageId(value.lineage) !== laneSubjectLineageId(record.lineage)) return false;
  const operationId = laneProgressOperationId({ lane: value.lane, lineage: value.lineage,
    repositoryId: admission.repositoryId, headSha: admission.target.headSha });
  return operationId === record.operationId && index.matchesAdmission(record,
    retirementHostedRequest(admission), reviewOutcomeLaunchRequestId(value));
}
