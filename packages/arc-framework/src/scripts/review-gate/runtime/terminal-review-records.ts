/** read and compare exact review execution and outcome coordinates */
import type { GitCommonStateSnapshotEntry, RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import type { TerminalReviewCleanup } from "../../../lib/store/terminal-review-cleanup.js";
import { recordReferences, sameOwner, type OwnerIdentity } from "../../../lib/store/identity.js";
import { hostedReviewOutcomeKey, reviewOutcomeKey } from "../../../lib/store/kinds/review/outcome/key.js";
import { parseReviewOutcome } from "../../../lib/store/kinds/review/outcome/parser.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { composeReviewInFlightState, ReviewInFlightRecordSchema } from "../core/in-flight-state-schema.js";
import type { LaneProgressState, ReviewOperationState } from "../core/operation-state-schema.js";
import { laneSubjectLineageId } from "../core/lane-admission.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import { nativeReviewInFlightRecordName } from "../hosts/local/in-flight-state-store.js";

export const terminalFlightLocation = { root: "review-gate", namespace: "in-flight" } as const;
export type TerminalReviewOwner = OwnerIdentity & { type: "work-item"; uid: string };
type Input = Parameters<TerminalReviewCleanup>[0];
export type TerminalReviewContext = Input & { publisher: RepositoryGitCommonStatePublisher; commonDir: string; repositoryId: string };
type Entry = Extract<GitCommonStateSnapshotEntry, { kind: "file" }>;
export type RetainedReview<T extends ReviewOperationState = ReviewOperationState> = Entry & { owner: TerminalReviewOwner; state: T };
export type OutcomeIndex = Map<string, ReviewOutcome>;
export type RetainedLane = RetainedReview<LaneProgressState>;
export type LaneAttempt = LaneProgressState["attempts"][number];
export type OwnerRecords = { owner: TerminalReviewOwner; records: RetainedReview[]; malformed: boolean };
export type OwnerSweep = OwnerRecords & { exact: boolean; outcomes: OutcomeIndex; absentHistory?: ReadonlySet<string> };

/** require a UID before using a review owner as deletion authority */
export function exactOwner(owner: OwnerIdentity | undefined): owner is TerminalReviewOwner {
  return owner?.type === "work-item" && owner.uid !== undefined;
}

/** parse a physical entry with the native execution envelope, filename, and owner checks */
export function readRetainedReview(entry: GitCommonStateSnapshotEntry): RetainedReview | undefined {
  if (entry.kind !== "file") return undefined;
  try {
    const { operationId, state } = ReviewInFlightRecordSchema.parse(JSON.parse(entry.content));
    const owner = state.workItem;
    if (!exactOwner(owner) || operationId !== state.operationId
      || entry.name !== nativeReviewInFlightRecordName(owner.uid, operationId)) return undefined;
    return { ...entry, owner, state: composeReviewInFlightState(state) };
  } catch {
    return undefined;
  }
}

/** narrow a retained execution record without discarding its physical identity */
export function hasKind<K extends ReviewOperationState["kind"]>(record: RetainedReview, kind: K):
  record is RetainedReview<Extract<ReviewOperationState, { kind: K }>> {
  return record.state.kind === kind;
}

/** compare the observed bytes under the namespace lock before deleting an execution record */
export function removeRetainedReview(ctx: TerminalReviewContext, entry: Entry): Promise<boolean> {
  return ctx.publisher.update(terminalFlightLocation, entry.name, current => current === entry.content
    ? { kind: "delete", result: true } : { kind: "keep", result: current === null });
}

/** serialize a terminal operation with admission without resolving the Git common directory again */
export function withTerminalReviewLock<T>(ctx: TerminalReviewContext, lock: string, action: () => Promise<T>): Promise<T> {
  return withRepositoryReviewOperationLock(ctx.exec, ctx.cwd, lock, 10_000, action, ctx.commonDir);
}

/** compare the durable outcome against the exact physical lane attempt */
export function matchingLaneEnding(lane: LaneProgressState, attempt: LaneAttempt, outcome: ReviewOutcome | undefined): outcome is ReviewOutcome {
  if (outcome === undefined || outcome.lane !== lane.lane || outcome.target.repositoryId !== lane.repositoryId
    || outcome.target.headSha !== attempt.headSha || outcome.logicalPass !== attempt.logicalPass
    || outcome.retryGeneration !== attempt.retryGeneration || outcome.source.sourceId !== attempt.sourceId
    || laneSubjectLineageId(lane.lineage) !== laneSubjectLineageId(outcome.lineage)) return false;
  if (attempt.hosted !== undefined) return outcome.hosted?.admission.admissionId === attempt.hosted.admission.admissionId;
  if (outcome.attemptId !== attempt.attemptId) return false;
  return attempt.local === undefined ? outcome.frontline !== undefined
    : outcome.local?.requestId === attempt.local.requestId && outcome.local.operationId === attempt.local.operationId;
}

/** select the identity an ended lane attempt keeps across hosted acknowledgment */
export function attemptOutcomeId(value: { attemptId: string; hosted?: { admission: { admissionId: string } } }): string {
  return value.hosted?.admission.admissionId ?? value.attemptId;
}

/** recover known exact outcomes from a lineage origin's retained history */
export async function readLineageReviewEndings(ctx: TerminalReviewContext, candidate: OwnerSweep): Promise<ReadonlySet<string>> {
  const keys = new Set(candidate.records.flatMap(({ state }) => {
    if (state.kind === "review-suspension") return [];
    if (state.kind !== "lane-progress") return [state.operationId];
    return state.attempts.map(attempt => attempt.hosted === undefined
      ? attempt.attemptId : hostedReviewOutcomeKey(attempt.hosted.admission.admissionId));
  }));
  const absent = new Set<string>();
  for (const key of keys) {
    const reference = recordReferences["review/outcome"](candidate.owner, key);
    const history = await ctx.store.history({ reference }).catch(() => undefined);
    if (history?.status !== "ok") continue;
    if (history.result.length === 0) absent.add(key);
    const entry = history.result.find(item => item.version !== null && sameOwner(item.reference.owner, candidate.owner));
    const outcome = entry?.content == null ? null : parseReviewOutcome(entry.content);
    if (outcome !== null && outcome.target.repositoryId === ctx.repositoryId && reviewOutcomeKey(outcome) === key) {
      candidate.outcomes.set(attemptOutcomeId(outcome), outcome);
    }
  }
  return absent;
}

/** prove that a standalone retained execution has the durable ending its format identifies */
export function standaloneReviewEnded(state: ReviewOperationState, outcomes: OutcomeIndex): boolean {
  if (state.kind === "frontline-run") {
    const saved = outcomes.get(state.operationId);
    return saved?.frontline?.admission.operationId === state.operationId && saved.target.targetId === state.targetId
      && saved.logicalPass === state.logicalPass && saved.retryGeneration === state.retryGeneration;
  }
  return state.kind === "review-suspension" && [...outcomes.values()].some(saved =>
    saved.local?.requestId === state.requestId && saved.target.targetId === state.targetId);
}
