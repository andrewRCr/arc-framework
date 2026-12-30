/** Registry binding for public review command envelopes. */

import { z } from "zod";
import { ReviewAdversarialRecordEnvelopeSchema } from "./adversarial-record-schema.js";
import { ReviewLaneReadEnvelopeSchema } from "../lane-read-schema.js";
import { ReviewReportEnvelopeSchema } from "./review-report-command-schema.js";
import type { KernelRegistry } from "../../../lib/kernel/index.js";
import { ReviewReadinessEnvelopeSchema } from "../readiness.js";
import { REVIEW_RESOLVE_RESULT_SCHEMA_ID } from "../review-resolve-envelope.js";
import { ReviewResolvePrintedEnvelopeSchema } from "../review-resolve-continuations.js";
import { ReviewStopCommandEnvelopeSchema } from "./review-stop-continuation.js";
import { PrePublicationReviewEnvelopeSchema } from "../policy/pre-publication-procedure.js";
import { SingletonPrePublicationResultSchema } from "../policy/singleton-pre-publication-result.js";
import { HostedAwaitPrintedResultSchema, HostedRequestCommandResultSchema, HostedSettleCommandResultSchema }
  from "../hosted/hosted-continuations.js";
import { HostedDismissResultSchema } from "../hosted/dismiss.js";
import { ReviewRespondPrintedEnvelopeSchema } from "../review-respond-continuations.js";
import { ReviewChunkingResolveEnvelopeSchema, ReviewCommandErrorEnvelopeSchema } from "./review-command-envelope.js";
import {
  LocalAttestCommandEnvelopeSchema, LocalCancelCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema,
  LocalResumeCommandEnvelopeSchema, ReduceCommandEnvelopeSchema,
} from "./review-local-continuations.js";

/** register every command envelope, as its command prints it, as a strict-current protocol contract */
export function registerReviewCommandEnvelopeSchemas(registry: KernelRegistry): KernelRegistry {
  for (const [id, schema] of [
    ["review-readiness-envelope", ReviewReadinessEnvelopeSchema],
    ["review-lane-read-envelope", ReviewLaneReadEnvelopeSchema],
    ["review-adversarial-record-envelope", ReviewAdversarialRecordEnvelopeSchema],
    [REVIEW_RESOLVE_RESULT_SCHEMA_ID, ReviewResolvePrintedEnvelopeSchema],
    ["review-stop-envelope", ReviewStopCommandEnvelopeSchema],
    ["review-chunking-resolve-envelope", ReviewChunkingResolveEnvelopeSchema],
    ["review-local-prepare-envelope", LocalPrepareCommandEnvelopeSchema],
    ["review-local-attest-envelope", LocalAttestCommandEnvelopeSchema],
    ["review-local-cancel-envelope", LocalCancelCommandEnvelopeSchema],
    ["review-respond-envelope", ReviewRespondPrintedEnvelopeSchema],
    ["review-report-envelope", ReviewReportEnvelopeSchema],
    ["review-reduce-envelope", ReduceCommandEnvelopeSchema],
    ["review-local-resume-envelope", LocalResumeCommandEnvelopeSchema],
    ["review-hosted-request-envelope", HostedRequestCommandResultSchema],
    ["review-hosted-await-envelope", HostedAwaitPrintedResultSchema],
    ["review-hosted-settle-envelope", HostedSettleCommandResultSchema],
    ["review-hosted-dismiss-envelope", HostedDismissResultSchema],
    ["review-pre-publication-envelope", z.union([PrePublicationReviewEnvelopeSchema, SingletonPrePublicationResultSchema])],
    ["review-command-error-envelope", ReviewCommandErrorEnvelopeSchema],
  ] as const) {
    registry.register(schema, { id, version: 1, migrationPosture: "strict-current" });
  }
  return registry;
}
