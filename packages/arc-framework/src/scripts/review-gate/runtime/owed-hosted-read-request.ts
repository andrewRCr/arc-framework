/** the hosted request that runs the code read a singleton's closure owes on its pull request */
import { HostedProviderIdSchema, type HostedRequestEnvelope } from "../hosted/request.js";
import { launchOwedReadAt, type ReviewClosure } from "../review-closure-schema.js";
import { composeHostedRequest, HostedRequestCommandInputSchema, type HostedRequestJudgment } from "./hosted-request-input.js";

export type OwedPullRequestRead = ReviewClosure["owedOnPullRequest"];
type OwedReadRequestBasis = Pick<HostedRequestEnvelope, "target"> & Partial<Omit<HostedRequestEnvelope, "target">>;

/**
 * the request for the read the closure owes on the pull request, recorded as a follow-up of the launch that owes it.
 * the members the caller's own request carries are kept. nothing is composed where the head moved from the owing
 * launch's, since the follow-up would then need its criteria marked again, or where the source is not one it lists
 *
 * @param read - the closure's read owed on the pull request
 * @param request - the request's target at the current head, with any members the caller composed
 * @param judgment - the session's reader judgment and configured sources
 * @returns the request, or undefined where the caller's own fallback holds
 */
export function composeOwedHostedReadRequest(read: OwedPullRequestRead, request: OwedReadRequestBasis,
  judgment: HostedRequestJudgment = {}): ReturnType<typeof composeHostedRequest> | undefined {
  const owed = launchOwedReadAt(read, request.target.headSha);
  if (owed === undefined) return undefined;
  const provider = HostedProviderIdSchema.safeParse(request.provider ?? owed.sources[0]);
  if (!provider.success || !owed.sources.includes(provider.data) || (request.coverage ?? "complete") !== "complete") {
    return undefined;
  }
  const composed = composeHostedRequest({ ...request, provider: provider.data },
    { ...judgment, launch: true, wholeTarget: true });
  return HostedRequestCommandInputSchema.safeParse(composed.stdin).success ? composed : undefined;
}
