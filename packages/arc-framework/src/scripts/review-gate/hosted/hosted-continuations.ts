/** the commands a hosted read's results name next, with their input */
import type { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation }
  from "../core/review-continuation.js";
import { respondContinuation } from "../core/review-local-continuations.js";
import { HostedRequestResultSchema } from "./request.js";
import { HostedAwaitCommandResultSchema } from "./await.js";
import { HostedSettleResultSchema } from "./settle.js";

export const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"] as const;
export const HOSTED_AWAIT_ARGV = ["arc", "review", "hosted", "await", "-"] as const;
const HOSTED_SETTLE_ARGV = ["arc", "review", "hosted", "settle", "-"] as const;

/**
 * a safely unavailable source hands the lane back to the policy, and only the caller holds the policy request it
 * resolved, so neither result names a command; the site command is re-entered from its own continuation
 */
const NO_SOURCE_COMMAND = ["rate-limited", "transient-unavailable"];

function awaitContinuation(action: unknown, invariant: string): ReviewContinuation {
  return reviewContinuation({ invariant, correction: "Await the hosted read again", argv: HOSTED_AWAIT_ARGV, stdin: action });
}

const HOSTED_FOUND = "The hosted read found findings.";

type RequestResult = z.infer<typeof HostedRequestResultSchema>;
function nameAfterRequest(_request: unknown, result: RequestResult): ReviewContinuation | undefined {
  if (result.state !== "requested") return undefined;
  return reviewContinuation({ invariant: "The hosted read is requested on the pull request.", correction: "Await its result",
    argv: HOSTED_AWAIT_ARGV, stdin: result.action });
}

type AwaitResult = z.infer<typeof HostedAwaitCommandResultSchema>;
type Admission = AwaitResult["handle"]["admission"];

/** the request that asks the same source again at the admitted head and coverage */
function requestAgain(admission: Admission) {
  const { vehicle } = admission;
  return {
    schemaVersion: 1, target: admission.target, provider: admission.sourceId, coverage: admission.requestedCoverage,
    ...(admission.correctionScope === undefined ? {} : { correctionScope: admission.correctionScope }),
    ...(vehicle === undefined ? {} : {
      vehicle: vehicle.kind === "errand" ? { kind: "errand", standardReview: vehicle.standardReview } : vehicle }),
  };
}

function nameAfterAwait(_request: unknown, result: AwaitResult): ReviewContinuation | undefined {
  switch (result.state) {
    case "completion-not-observed": return awaitContinuation(result.action, "The host has not reported the read's completion.");
    case "pending": return awaitContinuation(result.action, result.nextAction === "await"
      ? "The hosted read has not finished." : "The hosted read is past its attention point; inspect the host before waiting on.");
    case "clean":
      return reviewContinuation({ invariant: "The host refused to complete the read, so a fresh read is owed.",
        correction: "Request the read again", argv: HOSTED_REQUEST_ARGV, stdin: requestAgain(result.handle.admission) });
    case "findings": return result.responseSourceRef === undefined ? undefined
      : respondContinuation({ kind: "hosted", attemptRef: result.responseSourceRef }, HOSTED_FOUND);
    case "stale-target": case "rate-limited": case "transient-unavailable": case "terminal-failure": case "malformed-output":
    case "source-unavailable": return undefined;
  }
}

/**
 * have the response to a hosted read's findings carry whether the local reader can run, where the project configures one.
 *
 * the hosted read alone does not show that the local reader is gone, and the reader each fix gets is shown in the ask,
 * so the caller, who alone knows, says so when it proposes the response.
 */
export async function withLocalReaderJudgment(raw: unknown, handle: { vehicle?: { kind: string } }, readsLocally: () => Promise<boolean>):
Promise<unknown> {
  const result = HostedAwaitCommandResultSchema.safeParse(raw);
  if (!result.success || result.data.state !== "findings" || result.data.responseSourceRef === undefined
    || handle.vehicle?.kind === "delivery-member" || !await readsLocally()) return raw;
  return { ...raw as object, continuation: respondContinuation({ kind: "hosted", attemptRef: result.data.responseSourceRef }, HOSTED_FOUND,
    { judgesLocalReader: true }) };
}

type SettleResult = z.infer<typeof HostedSettleResultSchema>;
function nameAfterSettle(request: unknown, result: SettleResult): ReviewContinuation | undefined {
  if (result.state !== "fix-not-performed") return undefined;
  return reviewContinuation({ invariant: result.interactionText, correction: "After the fix's verified response, settle again",
    argv: HOSTED_SETTLE_ARGV, stdin: request });
}

export const HostedRequestCommandResultSchema = continuedResultSchema(HostedRequestResultSchema, { kept: NO_SOURCE_COMMAND });
export const HostedAwaitPrintedResultSchema = continuedResultSchema(HostedAwaitCommandResultSchema, { kept: NO_SOURCE_COMMAND });
export const HostedSettleCommandResultSchema = continuedResultSchema(HostedSettleResultSchema);

export const continueAfterHostedRequest = continueResult(HostedRequestResultSchema, nameAfterRequest);
export const continueAfterHostedAwait = continueResult(HostedAwaitCommandResultSchema, nameAfterAwait);
export const continueAfterHostedSettle = continueResult(HostedSettleResultSchema, nameAfterSettle);
