/** Idempotent execution of one persisted integration settlement plan. */

import { z } from "zod";

import type { HostedSettleEnvelope, HostedSettleResult } from "../review-gate/hosted/settle.js";
import {
  ReviewResponseSettlementActionSchema,
  type ReviewResponseSettlementAction,
  type ReviewResponseSettlementRequest,
} from "../review-gate/core/response-plan-schema.js";
import { SupersededResponseError } from "../review-gate/runtime/respond-command.js";
import {
  CanonicalSettlementPlanSchema,
  HostedSettlementActionSchema,
  type CanonicalSettlementPlan,
} from "./settlement-plan.js";

const ExecutableSettlementPlanSchema = CanonicalSettlementPlanSchema.safeExtend({
  actions: z.array(z.discriminatedUnion("channel", [HostedSettlementActionSchema, ReviewResponseSettlementActionSchema])),
});

export const SettlementInvalidationReasonSchema = z.enum([
  "missing",
  "stale",
  "ambiguous",
  "actor-mismatched",
  "fix-not-performed",
]);
export type SettlementInvalidationReason = z.infer<typeof SettlementInvalidationReasonSchema>;

export type SettlementExecutionResult =
  | { state: "settled"; completedActions: number }
  | {
      state: "invalidated";
      reason: SettlementInvalidationReason;
      dispositionId: string;
      completedActions: number;
    };

/**
 * One approved response replayed at settlement time.
 *
 * The settled target travels beside the request because settlement runs after the approved response:
 * the originating review target may be stale by then, and the head the response settled at is what
 * must still be current. The hosted channel pins the same head through its own envelope.
 */
export interface ReviewResponseSettlementReplay {
  request: ReviewResponseSettlementRequest;
  fixTarget: ReviewResponseSettlementAction["fixTarget"];
}

export interface SettlementExecutionDependencies {
  settleHosted(request: HostedSettleEnvelope): Promise<HostedSettleResult>;
  settleReviewResponse(input: ReviewResponseSettlementReplay): Promise<{ state: string }>;
}

/**
 * Both channels classify their own refusals, so neither is read back from an error message here.
 * A state this does not name is `ambiguous` rather than settled — an unrecognized outcome is not
 * evidence that the approved response landed.
 */
function reviewResponseInvalidation(state: string): SettlementInvalidationReason | null {
  if (state === "settled" || state === "already-settled") return null;
  if (state === "missing-record") return "missing";
  if (state === "stale-target") return "stale";
  if (state === "actor-mismatch") return "actor-mismatched";
  if (state === "fix-not-performed") return "fix-not-performed";
  return "ambiguous";
}

function hostedInvalidation(result: HostedSettleResult): SettlementInvalidationReason | null {
  if (result.state === "settled" || result.state === "already-settled") return null;
  if (result.state === "missing-thread" || result.state === "missing-comment") return "missing";
  if (result.state === "stale-target") return "stale";
  if (result.state === "actor-mismatch") return "actor-mismatched";
  if (result.state === "fix-not-performed") return "fix-not-performed";
  return "ambiguous";
}

/** settle one approved response; outside a delivery, a decision corrected since is stale rather than a failure to retry */
async function settleResponse(
  { request, fixTarget }: ReviewResponseSettlementAction, dependencies: SettlementExecutionDependencies, outsideDelivery: boolean,
): Promise<SettlementInvalidationReason | null> {
  try {
    return reviewResponseInvalidation((await dependencies.settleReviewResponse({ request, fixTarget })).state);
  } catch (error) {
    if (outsideDelivery && error instanceof SupersededResponseError) return "stale";
    throw error;
  }
}

/** Execute canonical actions in order, stopping before any action after the first invalidation. */
export async function executeSettlementPlan(
  input: CanonicalSettlementPlan,
  dependencies: SettlementExecutionDependencies,
  { outsideDelivery }: { outsideDelivery: boolean } = { outsideDelivery: false },
): Promise<SettlementExecutionResult> {
  const plan = ExecutableSettlementPlanSchema.parse(input);
  let completedActions = 0;
  for (const action of plan.actions) {
    const reason = action.channel === "hosted" ? hostedInvalidation(await dependencies.settleHosted(action.request))
      : await settleResponse(action, dependencies, outsideDelivery);
    if (reason !== null) {
      return { state: "invalidated", reason, dispositionId: action.dispositionId, completedActions };
    }
    completedActions += 1;
  }
  return { state: "settled", completedActions };
}
