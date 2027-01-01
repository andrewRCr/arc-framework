/** Shared host-check observation for approval and merge. */
import { setTimeout as delay } from "node:timers/promises";
import type { ConfigSettings } from "../../../../lib/config/schema.js";
import { resolveAwaitTiming } from "../../await-timing.js";
import { noteUnreportedHead, observeRequiredChecks, type RequiredChecksObservationInput, type RequiredChecksObservationResult } from "../../checks-await.js";
import type { HostedProcessRunner } from "../../hosted/gh-process.js";
import { createGhRequiredChecksPort } from "./checks-await.js";
import { readHostReview, type HostReviewStatus } from "../../host-review.js";
import { createGhHostReviewPort } from "./host-review.js";

type CheckTimingSettings = Pick<ConfigSettings,
  "review.checks_await_timeout_seconds" | "review.checks_await_initial_poll_interval_seconds">;

/** Preserve legacy member policy and reread an ordinary PR's missing report after one configured interval. */
export async function observeGhVehicleChecks(input: {
  target: RequiredChecksObservationInput;
  runner: HostedProcessRunner;
  readSettings: () => Promise<CheckTimingSettings>;
  delivery: boolean;
}): Promise<RequiredChecksObservationResult> {
  const { target, runner, readSettings, delivery } = input;
  const port = createGhRequiredChecksPort(runner, delivery ? undefined : target.headSha);
  if (delivery) return observeRequiredChecks(target, { port, signal: AbortSignal.timeout(60_000) });
  const timing = resolveAwaitTiming({
    wait: "required-check await",
    keys: { timeoutSeconds: "review.checks_await_timeout_seconds", initialPollIntervalSeconds: "review.checks_await_initial_poll_interval_seconds" },
    settings: await readSettings(),
    overrides: { labels: { timeout: "--timeout-ms", pollInterval: "--poll-interval-ms" } },
  });
  return observeRequiredChecks(target, {
    port, signal: AbortSignal.timeout(timing.timeoutMs),
    waitForFirstReport: () => delay(timing.pollIntervalMs),
  });
}

/**
 * read an ordinary PR's checks again, some time after a reading that gave a missing report its interval to arrive, so a
 * head with none by now has none to wait for
 */
export async function rereadHeadChecks(target: RequiredChecksObservationInput, runner: HostedProcessRunner): Promise<RequiredChecksObservationResult> {
  return noteUnreportedHead(await observeRequiredChecks(target,
    { port: createGhRequiredChecksPort(runner, target.headSha), signal: AbortSignal.timeout(60_000) }));
}

/**
 * one observation of a published head's required checks and the host's own review, read together under the checks'
 * wait policy; status and the checkpoint both read through here, and each call reads afresh
 */
export async function observePublishedHead(input: Parameters<typeof observeGhVehicleChecks>[0]):
Promise<{ checks: RequiredChecksObservationResult; hostReview: HostReviewStatus }> {
  const { target, runner } = input;
  const [checks, hostReview] = await Promise.all([observeGhVehicleChecks(input),
    readHostReview(createGhHostReviewPort(runner), target.repository, target.pullRequest, new AbortController().signal)]);
  return { checks, hostReview };
}
