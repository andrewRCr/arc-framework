/** Registry binding for public review command envelopes. */

import { ReviewAdversarialRecordEnvelopeSchema } from "./adversarial-record-schema.js";
import { LocalCancelEnvelopeSchema } from "./local-cancel-envelope.js";
import { ReviewLaneReadEnvelopeSchema } from "../lane-read-schema.js";
import { ReviewReportEnvelopeSchema } from "./review-report-command-schema.js";
import type { KernelRegistry } from "../../../lib/kernel/index.js";
import { ReviewReadinessEnvelopeSchema } from "../readiness.js";
import { REVIEW_RESOLVE_RESULT_SCHEMA_ID, ReviewResolveCommandEnvelopeSchema } from "../review-resolve-envelope.js";
import { ReviewStopEnvelopeSchema } from "./review-stop-command-schema.js";
import { PrePublicationReviewEnvelopeSchema } from "../policy/pre-publication-procedure.js";
import { HostedRequestResultSchema } from "../hosted/request.js";
import { HostedAwaitCommandResultSchema } from "../hosted/await.js";
import { HostedSettleResultSchema } from "../hosted/settle.js";
import { HostedDismissResultSchema } from "../hosted/dismiss.js";
import { ReviewRespondCommandEnvelopeSchema } from "../review-respond-envelope.js";
import {
  ReviewChunkingResolveEnvelopeSchema,
  LocalPrepareEnvelopeSchema, LocalAttestEnvelopeSchema,
  ReduceEnvelopeSchema, LocalResumeEnvelopeSchema, ReviewCommandErrorEnvelopeSchema,
} from "./review-command-envelope.js";

/** Register every command envelope as a strict-current protocol contract. */
export function registerReviewCommandEnvelopeSchemas(registry: KernelRegistry): KernelRegistry {
  for (const [id, schema] of [
    ["review-readiness-envelope", ReviewReadinessEnvelopeSchema],
    ["review-lane-read-envelope", ReviewLaneReadEnvelopeSchema],
    ["review-adversarial-record-envelope", ReviewAdversarialRecordEnvelopeSchema],
    [REVIEW_RESOLVE_RESULT_SCHEMA_ID, ReviewResolveCommandEnvelopeSchema],
    ["review-stop-envelope", ReviewStopEnvelopeSchema],
    ["review-chunking-resolve-envelope", ReviewChunkingResolveEnvelopeSchema],
    ["review-local-prepare-envelope", LocalPrepareEnvelopeSchema],
    ["review-local-attest-envelope", LocalAttestEnvelopeSchema],
    ["review-local-cancel-envelope", LocalCancelEnvelopeSchema],
    ["review-respond-envelope", ReviewRespondCommandEnvelopeSchema],
    ["review-report-envelope", ReviewReportEnvelopeSchema],
    ["review-reduce-envelope", ReduceEnvelopeSchema],
    ["review-local-resume-envelope", LocalResumeEnvelopeSchema],
    ["review-hosted-request-envelope", HostedRequestResultSchema],
    ["review-hosted-await-envelope", HostedAwaitCommandResultSchema],
    ["review-hosted-settle-envelope", HostedSettleResultSchema],
    ["review-hosted-dismiss-envelope", HostedDismissResultSchema],
    ["review-pre-publication-envelope", PrePublicationReviewEnvelopeSchema],
    ["review-command-error-envelope", ReviewCommandErrorEnvelopeSchema],
  ] as const) {
    registry.register(schema, { id, version: 1, migrationPosture: "strict-current" });
  }
  return registry;
}
