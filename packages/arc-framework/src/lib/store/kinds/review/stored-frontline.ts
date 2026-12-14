/** Stored frontline outcome data and the identities used to refer to it. */
import { z } from "zod";
import { CanonicalDigestSchema } from "../../../kernel/schema/vocabulary.js";

const StoredFrontlineOutcomeAdmissionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  operationId: CanonicalDigestSchema,
  lineage: z.json(),
  target: z.json(),
  routing: z.json(),
  frontlineReview: z.object({ source: z.json() }).catchall(z.json()),
  logicalPass: z.int().positive(),
  retryGeneration: z.int().nonnegative(),
  maxPasses: z.int().positive(),
  policyVersion: CanonicalDigestSchema,
  requestedCoverage: z.literal("complete"),
});

export const StoredFrontlineOutcomeBindingSchema = z.strictObject({
  admission: StoredFrontlineOutcomeAdmissionSchema,
  outcomeDigest: CanonicalDigestSchema,
  sourceBindingId: CanonicalDigestSchema,
  executableIdentity: z.strictObject({
    digest: CanonicalDigestSchema,
    qualifiedVersion: z.string(),
  }).nullable(),
  reason: z.object({
    class: z.string(),
    detail: z.string().trim().min(1).max(400).optional(),
  }).catchall(z.json()).nullable(),
  responseBinding: z.record(z.string(), z.json()).optional(),
});
