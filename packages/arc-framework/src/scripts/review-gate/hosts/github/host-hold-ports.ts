/** the GitHub ports that one reading of a merge needs */

import { setTimeout as delay } from "node:timers/promises";

import type { HostHoldPorts } from "../../host-hold.js";
import type { HostedProcessRunner } from "../../hosted/gh-process.js";
import { createGhBranchRulesPort } from "./branch-rules.js";
import { createGhRequiredChecksPort } from "./checks-await.js";
import { createGhHostMergeVerdictPort } from "./host-merge-verdict.js";
import { createGhHostReviewPort } from "./host-review.js";
import { createGhOpenThreadsPort } from "./open-threads.js";

/** build the ports for one pull request's published head, whose own runs count where the branch names no check */
export function createGhHostHoldPorts(runner: HostedProcessRunner, publishedHead: string): HostHoldPorts {
  return {
    checks: createGhRequiredChecksPort(runner, publishedHead),
    review: createGhHostReviewPort(runner),
    rules: createGhBranchRulesPort(runner),
    threads: createGhOpenThreadsPort(runner),
    verdict: createGhHostMergeVerdictPort(runner),
    wait: (milliseconds, signal) => delay(milliseconds, undefined, { signal }),
  };
}
