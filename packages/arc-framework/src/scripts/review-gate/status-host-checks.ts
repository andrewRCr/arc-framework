/** host checks and branch rules for review status */

import { readConfigSettings } from "../../lib/config/status-reader.js";
import type { ChangeRequestCandidate, ChangeRequestTargetRef } from "./change-request.js";
import { aggregateChecks } from "./checks-await.js";
import type { ReviewSubjectResolution } from "./core/review-subject.js";
import { readHostReview } from "./host-review.js";
import { hostedGhRunner } from "./hosted/gh-process.js";
import { createGhBranchRulesPort } from "./hosts/github/branch-rules.js";
import { createGhRequiredChecksPort } from "./hosts/github/checks-await.js";
import { createGhHostReviewPort } from "./hosts/github/host-review.js";
import { observePublishedHead } from "./hosts/github/published-check-observation.js";
import { checkReadingHoldsStatus } from "./status-check-gate.js";
import type { ReviewStatusObservation } from "./status.js";

type StatusHostChecks = Pick<ReviewStatusObservation,
  "actualHeadSha" | "requiredChecks" | "requiredChecksDetail" | "hostReview" | "requiredStatusCheck">;

async function readRequiredStatusCheck(repository: string, baseRef: string):
Promise<NonNullable<StatusHostChecks["requiredStatusCheck"]>> {
  try {
    const rules = await createGhBranchRulesPort(hostedGhRunner).read(repository, baseRef, AbortSignal.timeout(60_000));
    return rules.requiredStatusCheck;
  } catch {
    return "unknown";
  }
}

/** observe host checks for the selected request and ask for branch rules when those checks could hold status */
export async function readStatusHostChecks(
  cwd: string,
  target: ChangeRequestTargetRef,
  candidate: Pick<ChangeRequestCandidate, "number" | "baseRefName">,
  subject: ReviewSubjectResolution,
  knownMember: boolean,
  delivery: boolean,
): Promise<StatusHostChecks> {
  const { number: pullRequest, baseRefName } = candidate;
  if (knownMember || (subject.status === "resolved" && subject.member !== null)) {
    const port = createGhRequiredChecksPort(hostedGhRunner);
    const signal = new AbortController().signal;
    const actualHeadSha = await port.readHead(target.repository, pullRequest, signal);
    const requiredChecks = aggregateChecks(await port.readRequiredChecks(target.repository, pullRequest, signal));
    const hostReview = await readHostReview(createGhHostReviewPort(hostedGhRunner), target.repository, pullRequest, signal);
    return { actualHeadSha, requiredChecks, hostReview };
  }
  const { checks, hostReview } = await observePublishedHead({
    target: { repository: target.repository, pullRequest, headSha: target.headSha },
    runner: hostedGhRunner, readSettings: async () => (await readConfigSettings(cwd)).settings,
    delivery: false,
  });
  const observation: StatusHostChecks = {
    hostReview,
    actualHeadSha: checks.state === "stale-target" ? checks.actualHeadSha : target.headSha,
    requiredChecks: checks.state === "stale-target" || checks.state === "target-mismatch" ? "unavailable" : checks.state,
    ...("detail" in checks && checks.detail !== undefined ? { requiredChecksDetail: checks.detail } : {}),
  };
  if (delivery || observation.actualHeadSha !== target.headSha || !checkReadingHoldsStatus(observation.requiredChecks)) return observation;
  return { ...observation, requiredStatusCheck: await readRequiredStatusCheck(target.repository, baseRefName) };
}
