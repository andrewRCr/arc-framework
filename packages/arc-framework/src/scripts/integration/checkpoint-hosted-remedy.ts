/** the command that carries a published singleton's reserved or owed hosted review on to its verdict */
import { HostedProviderIdSchema, HostedRequestEnvelopeSchema } from "../review-gate/hosted/request.js";
import type { HostedReservationDischarge } from "../review-gate/policy/hosted-reservation-support.js";
import type { ReviewClosure } from "../review-gate/review-closure-schema.js";
import { composeOwedHostedReadRequest } from "../review-gate/runtime/owed-hosted-read-request.js";
import { spineRemedy, type SpineRemedy } from "./spine-refusal.js";

const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"] as const;
const HOSTED_AWAIT_ARGV = ["arc", "review", "hosted", "await", "-"] as const;

type ChangeRequestTarget = { repository: string; pullRequest: number; headSha: string };

/**
 * the hosted command the owed reservation runs next: the await of a pending request by its handle, or the request of
 * the reserved source where none is pending. any other next step (a response, a local read, a decision) is not a
 * hosted command, so none is named
 */
export function singletonHostedReviewRemedy(discharge: HostedReservationDischarge, target: ChangeRequestTarget):
SpineRemedy | undefined {
  if (discharge.discharged) return undefined;
  if (discharge.awaitAction !== undefined) {
    return spineRemedy("The reserved hosted review is requested and has no verdict yet.", "Await its verdict",
      HOSTED_AWAIT_ARGV, discharge.awaitAction);
  }
  if (discharge.responsePlan !== undefined || discharge.localResumeAction !== undefined
    || discharge.applicabilityAuthority !== undefined || discharge.coverageSelectionAction !== undefined
    || discharge.requestCoverage === "incremental" || !HostedProviderIdSchema.safeParse(discharge.nextSource).success) {
    return undefined;
  }
  const request = HostedRequestEnvelopeSchema.safeParse({ schemaVersion: 1, target, provider: discharge.nextSource,
    coverage: "complete", ...(discharge.invocation === undefined ? {} : { invocation: discharge.invocation }) });
  return request.success
    ? spineRemedy("The reserved hosted review has not been requested.", "Request it", HOSTED_REQUEST_ARGV, request.data)
    : undefined;
}

/**
 * the request an open closure names when its first blocker is the code read owed on the pull request, at the head that
 * read's launch bound; any other blocker, or a read owed at an earlier head, names none
 */
export function owedHostedReadRemedy(closure: ReviewClosure | undefined,
  changeRequest: { repository: string; changeRequest: number }, headSha: string): SpineRemedy | undefined {
  const blocker = closure?.blockers[0];
  const owed = closure?.owedOnPullRequest;
  if (blocker?.kind !== "code-read-owed" || owed === undefined || !("launchId" in owed) || blocker.launchId !== owed.launchId) {
    return undefined;
  }
  const request = composeOwedHostedReadRequest(owed,
    { target: { repository: changeRequest.repository, pullRequest: changeRequest.changeRequest, headSha } });
  return request === undefined ? undefined : spineRemedy("Review closure remains open.",
    "Request the read owed on the pull request, as a follow-up of the launch that owes it", HOSTED_REQUEST_ARGV, request);
}
