/** Kernel registration for public review request schemas owned by their own command modules. */
import { ReviewAdversarialRecordRequestSchema } from "./core/adversarial-record-schema.js";
import { ReviewLaunchRequestSchema } from "./core/review-launch-command-schema.js";
import { ReviewStopRequestSchema } from "./core/review-stop-command-schema.js";

import { ReviewLaneReadRequestSchema } from "./lane-read-schema.js";
import type { KernelRegistry } from "../../lib/kernel/index.js";
import { HostedAwaitEnvelopeSchema } from "./hosted/await.js";
import { HostedRequestInputSchema } from "./runtime/hosted-request-input.js";
import { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";
import { ReduceRequestSchema } from "./runtime/reduce-command.js";
import { ReviewRespondCommandRequestSchema } from "./runtime/response-separation.js";
import { ReviewReportRequestSchema } from "./core/review-report-command-schema.js";
import { ReviewReadinessRequestSchema } from "./readiness.js";
import { HostedSettleCommandRequestSchema } from "./hosted/settle.js";
import { HostedDismissEnvelopeSchema } from "./hosted/dismiss.js";
import { LocalPrepareRequestSchema } from "./runtime/local-prepare.js";
import { LocalAttestRequestSchema } from "./runtime/local-attest-command.js";
import { LocalCancelRequestSchema } from "./runtime/local-cancel-command.js";
import { LocalResumeRequestSchema } from "./runtime/local-resume-command.js";
import { DeliveryReviewTerminusAcceptanceInputSchema } from "./policy/delivery-review-terminus.js";

export const REVIEW_ADVERSARIAL_RECORD_REQUEST_SCHEMA_ID = "review-adversarial-record-request";
export const REVIEW_LAUNCH_REQUEST_SCHEMA_ID = "review-launch-request";
export const REVIEW_STOP_REQUEST_SCHEMA_ID = "review-stop-request";
export const REVIEW_RESOLVE_REQUEST_SCHEMA_ID = "review-resolve-request";
export const REVIEW_HOSTED_AWAIT_REQUEST_SCHEMA_ID = "review-hosted-await-request";
export const REVIEW_REDUCE_REQUEST_SCHEMA_ID = "review-reduce-request";
export const REVIEW_RESPOND_REQUEST_SCHEMA_ID = "review-respond-request";
export const REVIEW_REPORT_REQUEST_SCHEMA_ID = "review-report-request";
export const REVIEW_HOSTED_REQUEST_REQUEST_SCHEMA_ID = "review-hosted-request-request";
export const REVIEW_LANE_READ_REQUEST_SCHEMA_ID = "review-lane-read-request";
export const REVIEW_READINESS_REQUEST_SCHEMA_ID = "review-readiness-request";
export const REVIEW_HOSTED_SETTLE_REQUEST_SCHEMA_ID = "review-hosted-settle-request";
export const REVIEW_HOSTED_DISMISS_REQUEST_SCHEMA_ID = "review-hosted-dismiss-request";
export const REVIEW_LOCAL_PREPARE_REQUEST_SCHEMA_ID = "review-local-prepare-request";
export const REVIEW_LOCAL_ATTEST_REQUEST_SCHEMA_ID = "review-local-attest-request";
export const REVIEW_LOCAL_CANCEL_REQUEST_SCHEMA_ID = "review-local-cancel-request";
export const REVIEW_LOCAL_RESUME_REQUEST_SCHEMA_ID = "review-local-resume-request";
export const REVIEW_TERMINUS_ACCEPT_REQUEST_SCHEMA_ID = "review-terminus-accept-request";

/**
 * Register the strict-current request contracts whose schemas live beside their commands.
 *
 * These roots are declared where the command validates them, so registration binds the existing
 * export rather than restating its shape — a second declaration would be free to drift from the
 * one the command actually parses.
 *
 * @param registry - Review-domain registry under composition.
 * @returns The same registry, for chained composition.
 */
export function registerReviewRequestCommandSchemas(registry: KernelRegistry): KernelRegistry {
  for (const [id, schema] of [
    [REVIEW_ADVERSARIAL_RECORD_REQUEST_SCHEMA_ID, ReviewAdversarialRecordRequestSchema],
    [REVIEW_LAUNCH_REQUEST_SCHEMA_ID, ReviewLaunchRequestSchema],
    [REVIEW_STOP_REQUEST_SCHEMA_ID, ReviewStopRequestSchema],
    [REVIEW_RESOLVE_REQUEST_SCHEMA_ID, StandardReviewPolicyCommandRequestSchema],
    [REVIEW_HOSTED_AWAIT_REQUEST_SCHEMA_ID, HostedAwaitEnvelopeSchema],
    [REVIEW_REDUCE_REQUEST_SCHEMA_ID, ReduceRequestSchema],
    [REVIEW_RESPOND_REQUEST_SCHEMA_ID, ReviewRespondCommandRequestSchema],
    [REVIEW_HOSTED_REQUEST_REQUEST_SCHEMA_ID, HostedRequestInputSchema],
    [REVIEW_READINESS_REQUEST_SCHEMA_ID, ReviewReadinessRequestSchema],
    [REVIEW_REPORT_REQUEST_SCHEMA_ID, ReviewReportRequestSchema],
    [REVIEW_LANE_READ_REQUEST_SCHEMA_ID, ReviewLaneReadRequestSchema],
    [REVIEW_HOSTED_SETTLE_REQUEST_SCHEMA_ID, HostedSettleCommandRequestSchema],
    [REVIEW_HOSTED_DISMISS_REQUEST_SCHEMA_ID, HostedDismissEnvelopeSchema],
    [REVIEW_LOCAL_PREPARE_REQUEST_SCHEMA_ID, LocalPrepareRequestSchema],
    [REVIEW_LOCAL_ATTEST_REQUEST_SCHEMA_ID, LocalAttestRequestSchema],
    [REVIEW_LOCAL_CANCEL_REQUEST_SCHEMA_ID, LocalCancelRequestSchema],
    [REVIEW_LOCAL_RESUME_REQUEST_SCHEMA_ID, LocalResumeRequestSchema],
    [REVIEW_TERMINUS_ACCEPT_REQUEST_SCHEMA_ID, DeliveryReviewTerminusAcceptanceInputSchema],
  ] as const) {
    registry.register(schema, { id, version: 1, migrationPosture: "strict-current", authored: "request" });
  }
  return registry;
}
