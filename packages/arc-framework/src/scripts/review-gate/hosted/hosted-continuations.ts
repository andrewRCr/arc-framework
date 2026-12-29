/** the commands a hosted read's results name next, with their input */
import type { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation }
  from "../core/review-continuation.js";
import { respondContinuation } from "../core/review-local-continuations.js";
import { HostedRequestResultSchema } from "./request.js";
import { HostedAwaitCommandResultSchema } from "./await.js";
import { HostedSettleResultSchema } from "./settle.js";
import { composeHostedRequest, type HostedRequestJudgment } from "../runtime/hosted-request-input.js";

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

function requestAgain(admission: Admission, judgment?: HostedRequestJudgment): ReviewContinuation {
  const { vehicle, target, sourceId: provider } = admission;
  return reviewContinuation({ invariant: "The host refused to complete the read, so a fresh read is owed.",
    correction: "Request the read again", argv: HOSTED_REQUEST_ARGV,
    ...composeHostedRequest({ target, provider, vehicle: vehicle?.kind === "delivery-member" ? vehicle : undefined,
      errandReview: vehicle?.kind === "errand" ? vehicle.standardReview : undefined }, judgment) });
}

function nameAfterAwait(_request: unknown, result: AwaitResult): ReviewContinuation | undefined {
  switch (result.state) {
    case "completion-not-observed": return awaitContinuation(result.action, "The host has not reported the read's completion.");
    case "pending": return awaitContinuation(result.action, result.nextAction === "await"
      ? "The hosted read has not finished." : "The hosted read is past its attention point; inspect the host before waiting on.");
    case "clean":
      return requestAgain(result.handle.admission);
    case "findings": return result.responseSourceRef === undefined ? undefined
      : respondContinuation({ kind: "hosted", attemptRef: result.responseSourceRef }, HOSTED_FOUND);
    case "stale-target": case "rate-limited": case "transient-unavailable": case "terminal-failure": case "malformed-output":
    case "source-unavailable": return undefined;
  }
}

/** name a retry or response with the reader judgment the caller needs to give */
export async function withLocalReaderJudgment(raw: unknown, handle: { vehicle?: { kind: string } },
  readsLocally: () => Promise<boolean>, readLaunch?: (admission: Admission) => Promise<HostedRequestJudgment>): Promise<unknown> {
  const result = HostedAwaitCommandResultSchema.safeParse(raw);
  if (!result.success || handle.vehicle?.kind === "delivery-member") return raw;
  const { data } = result;
  if (data.state === "clean" && data.nextAction === "review-again" && readLaunch !== undefined) {
    const admission = data.handle.admission;
    return { ...raw as object, continuation: requestAgain(admission, await readLaunch(admission)) };
  }
  if (data.state !== "findings" || data.responseSourceRef === undefined || !await readsLocally()) return raw;
  return { ...raw as object, continuation: respondContinuation({ kind: "hosted", attemptRef: data.responseSourceRef }, HOSTED_FOUND,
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
