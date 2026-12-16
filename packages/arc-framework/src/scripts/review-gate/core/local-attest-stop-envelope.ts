/** The three ways attest stops a complete local result whose disclosure it cannot record. */

import { z } from "zod";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";
import { ReviewIdentifierSchema } from "./gate-contract-v2-schema.js";
import { reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { NativeReviewOperationRefSchema } from "./review-operation-reference.js";

const StopPayloadShape = {
  operationId: ReviewIdentifierSchema,
  operationRef: NativeReviewOperationRefSchema.optional(),
  persistedVersion: z.number().int().nonnegative(),
  /** Why the result was not recorded. */
  condition: z.string().min(1),
  /** What the caller can do next, each a complete sentence. */
  continuations: z.array(z.string().min(1)).min(1),
  /** The disclosure as returned, rendered as a recorded one would be. */
  disclosureLine: z.string().min(1),
};

export const LocalAttestStopEnvelopeSchemas = [
  reviewCommandEnvelopeVariant("review-local-attest", "disclosure-missing", "complete-disclosure",
    z.strictObject(StopPayloadShape)),
  reviewCommandEnvelopeVariant("review-local-attest", "author-run", "rerun-review", z.strictObject(StopPayloadShape)),
  reviewCommandEnvelopeVariant("review-local-attest", "separation-failure", "accept-or-rerun", z.strictObject({
    ...StopPayloadShape,
    /** The digest an acceptance of exactly this result, on this prepared review, carries. */
    resultDigest: CanonicalDigestSchema,
  })),
] as const;
