/** Keep absent status judgments absent while carrying only explicitly selected fields. */

import type { HostedReviewCoverage } from "./hosted/request.js";
import type { ReviewPolicyCommandRequest } from "./policy/review-policy-driver.js";

export interface ReviewStatusPolicyJudgment {
  readonly ceilingOverride?: ReviewPolicyCommandRequest["ceilingOverride"];
  readonly additionalPassAuthorization?: ReviewPolicyCommandRequest["additionalPassAuthorization"];
  readonly coverage?: HostedReviewCoverage;
  readonly sourceId?: string;
  readonly localCodeReaderUnavailable?: true;
}

/**
 * Compose optional review status selections without manufacturing an empty judgment.
 *
 * @param input - Caller-selected status judgments.
 * @returns The selected fields, or undefined when none was supplied.
 */
export function optionalReviewStatusJudgment(
  input: ReviewStatusPolicyJudgment,
): ReviewStatusPolicyJudgment | undefined {
  const { ceilingOverride, additionalPassAuthorization, coverage, sourceId, localCodeReaderUnavailable } = input;
  if (ceilingOverride === undefined && additionalPassAuthorization === undefined
    && coverage === undefined && sourceId === undefined && localCodeReaderUnavailable === undefined) return undefined;
  return {
    ...(ceilingOverride === undefined ? {} : { ceilingOverride }),
    ...(additionalPassAuthorization === undefined ? {} : { additionalPassAuthorization }),
    ...(coverage === undefined ? {} : { coverage }),
    ...(sourceId === undefined ? {} : { sourceId }),
    ...(localCodeReaderUnavailable === undefined ? {} : { localCodeReaderUnavailable }),
  };
}

/** a settled review's detail, which says who did it when the caller named another source */
export function settledReviewDetail(detail: string, settledBy: string | undefined, namedSource: string | undefined): string {
  return namedSource === undefined || settledBy === undefined || settledBy === namedSource ? detail
    : `${detail} \`${settledBy}\` did this review, and naming \`${namedSource}\` does not reopen it.`;
}

/** a settled stack's detail, which says who settled each pull request's review when that was not the named source */
export function settledStackDetail(detail: string, reviews: readonly { readonly pullRequest: number; readonly settledBy?: string }[],
  namedSource: string | undefined): string {
  const others = new Map<string, string[]>();
  for (const { pullRequest, settledBy } of reviews) {
    if (settledBy !== undefined && settledBy !== namedSource) others.set(settledBy, [...others.get(settledBy) ?? [], `#${pullRequest}`]);
  }
  if (namedSource === undefined || others.size === 0) return detail;
  const settled = [...others].map(([source, pullRequests]) => `\`${source}\` settled the review of ${pullRequests.join(", ")}`);
  return `${detail} ${settled.join("; ")}. Naming \`${namedSource}\` does not reopen a settled review.`;
}
