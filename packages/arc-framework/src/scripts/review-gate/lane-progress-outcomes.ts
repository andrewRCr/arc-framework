/** Publish immutable ended-attempt facts before pruning their pending lane execution. */
import type { LocalReviewState, LaneProgressState } from "./core/operation-state-schema.js";
import type { ReviewReceiptV2 } from "./core/gate-contract-v2-schema.js";
import type { ReviewLaneTransitionStore, StoredReviewFact } from "./core/ports.js";
import { mapReviewAttempt } from "../../lib/store/kinds/review/mapping-outcomes.js";
import type { ReviewOutcome } from "../../lib/store/kinds/review/outcome/schema.js";

/** Full local admission and optional terminal receipt retained until outcome publication. */
export interface LocalLaneOutcomeSource { state: LocalReviewState; receipt?: ReviewReceiptV2 }

/** Write an ended attempt through the invocation's selected result writer before execution cleanup. */
export async function publishEndedLaneOutcome(store: Pick<ReviewLaneTransitionStore, "outcomeWriter">, input: {
  attempt: LaneProgressState["attempts"][number]; lane: LaneProgressState;
  endedAt: string; local?: LocalLaneOutcomeSource;
}): Promise<StoredReviewFact<ReviewOutcome> | undefined> {
  if (store.outcomeWriter === undefined || input.attempt.outcome === "pending") return;
  const local = input.local;
  const value = mapReviewAttempt(input.attempt, input.lane, input.endedAt, {
    operations: new Map(local === undefined ? [] : [[local.state.operationId, local.state]]),
    receipts: local?.receipt === undefined ? [] : [local.receipt],
  });
  return store.outcomeWriter.create({ ...value,
    ...(input.attempt.admittedBy === undefined ? {} : { admittedBy: input.attempt.admittedBy }) });
}
