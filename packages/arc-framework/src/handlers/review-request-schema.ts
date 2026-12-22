/** Public request schema discovery for the review command family. */
import { z } from "zod";
import { lookupKernelSchema } from "../lib/kernel/schema/generate.js";
import {
  REVIEW_ADVERSARIAL_RECORD_REQUEST_SCHEMA_ID,
  REVIEW_LAUNCH_REQUEST_SCHEMA_ID,
  REVIEW_STOP_REQUEST_SCHEMA_ID,
  REVIEW_HOSTED_AWAIT_REQUEST_SCHEMA_ID,
  REVIEW_HOSTED_DISMISS_REQUEST_SCHEMA_ID,
  REVIEW_HOSTED_REQUEST_REQUEST_SCHEMA_ID,
  REVIEW_HOSTED_SETTLE_REQUEST_SCHEMA_ID,
  REVIEW_LOCAL_ATTEST_REQUEST_SCHEMA_ID,
  REVIEW_LOCAL_CANCEL_REQUEST_SCHEMA_ID,
  REVIEW_LOCAL_PREPARE_REQUEST_SCHEMA_ID,
  REVIEW_LOCAL_RESUME_REQUEST_SCHEMA_ID,
  REVIEW_READINESS_REQUEST_SCHEMA_ID,
  REVIEW_LANE_READ_REQUEST_SCHEMA_ID,
  REVIEW_REDUCE_REQUEST_SCHEMA_ID,
  REVIEW_RESOLVE_REQUEST_SCHEMA_ID,
  REVIEW_REPORT_REQUEST_SCHEMA_ID,
  REVIEW_RESPOND_REQUEST_SCHEMA_ID,
  REVIEW_TERMINUS_ACCEPT_REQUEST_SCHEMA_ID,
} from "../scripts/review-gate/request-command-schemas.js";
import { REVIEW_CHUNKING_RESOLVE_REQUEST_SCHEMA_ID } from "../scripts/review-gate/core/review-chunking-command-schema.js";
import { REVIEW_RESOLVE_RESULT_SCHEMA_ID } from "../scripts/review-gate/review-resolve-envelope.js";
import { createProductionSchemaRegistry } from "../production-schema-registry.js";

/** Validate that exactly one request source or schema discovery was selected. */
export function reviewDiscoverableCommandInputSchema() {
  return z.strictObject({
    input: z.string().trim().min(1).optional(),
    schema: z.literal(true).optional(),
  }).refine((input) => (input.input === undefined) !== (input.schema === undefined), {
    message: "Provide exactly one JSON request source or --schema.",
  });
}

export type ReviewPublicRequestSchemaId =
  | typeof REVIEW_ADVERSARIAL_RECORD_REQUEST_SCHEMA_ID
  | typeof REVIEW_LAUNCH_REQUEST_SCHEMA_ID
  | typeof REVIEW_STOP_REQUEST_SCHEMA_ID
  | typeof REVIEW_CHUNKING_RESOLVE_REQUEST_SCHEMA_ID
  | typeof REVIEW_RESOLVE_REQUEST_SCHEMA_ID
  | typeof REVIEW_HOSTED_AWAIT_REQUEST_SCHEMA_ID
  | typeof REVIEW_REDUCE_REQUEST_SCHEMA_ID
  | typeof REVIEW_RESPOND_REQUEST_SCHEMA_ID
  | typeof REVIEW_REPORT_REQUEST_SCHEMA_ID
  | typeof REVIEW_HOSTED_REQUEST_REQUEST_SCHEMA_ID
  | typeof REVIEW_READINESS_REQUEST_SCHEMA_ID
  | typeof REVIEW_LANE_READ_REQUEST_SCHEMA_ID
  | typeof REVIEW_HOSTED_SETTLE_REQUEST_SCHEMA_ID
  | typeof REVIEW_HOSTED_DISMISS_REQUEST_SCHEMA_ID
  | typeof REVIEW_LOCAL_PREPARE_REQUEST_SCHEMA_ID
  | typeof REVIEW_LOCAL_ATTEST_REQUEST_SCHEMA_ID
  | typeof REVIEW_LOCAL_CANCEL_REQUEST_SCHEMA_ID
  | typeof REVIEW_LOCAL_RESUME_REQUEST_SCHEMA_ID
  | typeof REVIEW_TERMINUS_ACCEPT_REQUEST_SCHEMA_ID;

/** emit one public request schema, with resolve's result schema beside its own */
export function handleReviewRequestSchema(
  schemaId: ReviewPublicRequestSchemaId,
  source?: string,
  overrides: { write(text: string): void; setExitCode(code: number): void } = {
    write: (text) => process.stdout.write(text),
    setExitCode: (code) => { process.exitCode = code; },
  },
): void {
  try {
    reviewDiscoverableCommandInputSchema().parse({ input: source, schema: true });
    const registry = createProductionSchemaRegistry();
    const result = lookupKernelSchema(registry, schemaId);
    if (result.status === "unknown") throw new Error(`Review request schema unavailable: ${schemaId}`);
    const schema = result.schema;
    const output = schemaId === REVIEW_RESOLVE_REQUEST_SCHEMA_ID
      ? lookupKernelSchema(registry, REVIEW_RESOLVE_RESULT_SCHEMA_ID) : undefined;
    if (output?.status === "unknown") throw new Error(`Review result schema unavailable: ${REVIEW_RESOLVE_RESULT_SCHEMA_ID}`);
    overrides.write(`${JSON.stringify({ rootId: schema.$id, schemas: { [schemaId]: schema }, resultSchema: output?.schema })}\n`);
  } catch (error) {
    overrides.write(`${JSON.stringify({
      rootId: `urn:arc:schema:${schemaId}`,
      schemas: {},
      error: error instanceof Error ? error.message : String(error),
    })}\n`);
    overrides.setExitCode(1);
  }
}
