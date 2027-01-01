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
export function settledReviewDetail(detail: string, settledBy: string | undefined, namedSource: string | undefined,
  inStack = false): string {
  if (namedSource === undefined || settledBy === undefined || settledBy === namedSource) return detail;
  const note = `${detail} \`${settledBy}\` did this review, and naming \`${namedSource}\` does not reopen it.`;
  // a stack refuses an extra review by a source listed ahead of the one that did it, so none is suggested there
  return inStack ? note : `${note} For an extra review, add \`--additional-pass\`.`;
}

/** a settled stack's detail, which lists the pull requests that the named source did not review */
export function settledStackDetail(detail: string, reviews: readonly { readonly pullRequest: number; readonly settledBy?: string }[],
  namedSource: string | undefined): string {
  const others = reviews.filter(({ settledBy }) => settledBy !== undefined && settledBy !== namedSource);
  return namedSource === undefined || others.length === 0 ? detail
    : `${detail} \`${namedSource}\` did not review ${others.map(({ pullRequest }) => `#${pullRequest}`).join(", ")}, `
      + "and naming it does not reopen a settled review.";
}
