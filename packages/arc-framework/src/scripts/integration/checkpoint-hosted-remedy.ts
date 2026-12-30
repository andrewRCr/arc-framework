/** the command that carries a published singleton's reserved or owed hosted review on to its verdict */
import { HostedProviderIdSchema } from "../review-gate/hosted/request.js";
import type { HostedReservationDischarge } from "../review-gate/policy/hosted-reservation-support.js";
import type { ReviewClosure } from "../review-gate/review-closure-schema.js";
import { composeOwedHostedReadRequest } from "../review-gate/runtime/owed-hosted-read-request.js";
import { reviewContinuation, type ReviewContinuation } from "../review-gate/core/review-continuation.js";
import { composeHostedRequest, type HostedRequestJudgment } from "../review-gate/runtime/hosted-request-input.js";
import { spineRemedy } from "./spine-refusal.js";

const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"] as const;
const HOSTED_AWAIT_ARGV = ["arc", "review", "hosted", "await", "-"] as const;

type ChangeRequestTarget = { repository: string; pullRequest: number; headSha: string };

/**
 * the hosted command the owed reservation runs next: the await of a pending request by its handle, or the request of
 * the reserved source where none is pending. any other next step (a response, a local read, a decision) is not a
 * hosted command, so none is named
 */
export function singletonHostedReviewRemedy(discharge: HostedReservationDischarge, target: ChangeRequestTarget,
  judgment?: HostedRequestJudgment): ReviewContinuation | undefined {
  if (discharge.discharged) return undefined;
  if (discharge.awaitAction !== undefined) {
    return spineRemedy("The reserved hosted review is requested and has no verdict yet.", "Await its verdict",
      HOSTED_AWAIT_ARGV, discharge.awaitAction);
  }
  const provider = HostedProviderIdSchema.safeParse(discharge.nextSource);
  if (discharge.responsePlan !== undefined || discharge.localResumeAction !== undefined
    || discharge.applicabilityAuthority !== undefined || discharge.coverageSelectionAction !== undefined
    || discharge.requestCoverage === "incremental" || !provider.success) return undefined;
  return reviewContinuation({ invariant: "The reserved hosted review has not been requested.",
    correction: "Request it", argv: HOSTED_REQUEST_ARGV,
    ...composeHostedRequest({ target, provider: provider.data, invocation: discharge.invocation }, judgment) });
}

/** the project's review sources, with the branch whose status asks for the approval where the review limit is used up */
export interface OwedHostedReadFacts { sources: readonly string[]; approvalAt?: { headRef: string } }

/**
 * the request an open closure names when its first blocker is the code read owed on the pull request, at the head that
 * read's launch bound; any other blocker, or a read owed at an earlier head, names none. A pull-request read is a
 * complete one, so past the review limit the step is the status that asks for the Owner's approval with its terms.
 */
export function owedHostedReadRemedy(closure: ReviewClosure | undefined,
  changeRequest: { repository: string; changeRequest: number }, headSha: string, facts?: OwedHostedReadFacts):
ReviewContinuation | undefined {
  const blocker = closure?.blockers[0];
  const owed = closure?.owedOnPullRequest;
  if (blocker?.kind !== "code-read-owed" || owed === undefined || !("launchId" in owed) || blocker.launchId !== owed.launchId) {
    return undefined;
  }
  if (facts?.approvalAt !== undefined) {
    return spineRemedy("The review owed on the pull request is another complete review, past the review limit.",
      "Read status, which asks for the Owner's approval and then prints the request", ["arc", "review", "status", "--target",
        JSON.stringify({ repository: changeRequest.repository, headRef: facts.approvalAt.headRef, headSha })]);
  }
  const request = composeOwedHostedReadRequest(owed,
    { target: { repository: changeRequest.repository, pullRequest: changeRequest.changeRequest, headSha } }, { sources: facts?.sources });
  return request === undefined ? undefined : reviewContinuation({ invariant: "Review closure remains open.",
    correction: "Request the read owed on the pull request, as a follow-up of the launch that owes it",
    argv: HOSTED_REQUEST_ARGV, ...request });
}
