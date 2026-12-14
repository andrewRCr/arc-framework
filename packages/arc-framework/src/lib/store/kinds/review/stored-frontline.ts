/** Persisted frontline shapes and the facts needed to read them. */
import { z } from "zod";
import { SlugSchema } from "../../../kernel/schema/slug.js";
import { CanonicalDigestSchema } from "../../../kernel/schema/vocabulary.js";

export const StoredFrontlineDispositionBindingSchema = z.strictObject({
  operationId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u),
  sourceBindingId: CanonicalDigestSchema,
  outcomeDigest: CanonicalDigestSchema,
});

export const STORED_FRONTLINE_SOURCE_ELIGIBILITY = {
  sourceId: "coderabbit-cli",
  lanes: ["frontline"],
  scopes: ["whole-target"],
  requiresPullRequest: false,
} as const;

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

/** Executable and portable admissions share the same stored producer coordinates. */
export const StoredFrontlineAdmissionSchema = StoredFrontlineOutcomeAdmissionSchema.extend({
  routing: z.looseObject({}),
  frontlineReview: z.looseObject({
    source: z.looseObject({ sourceId: z.string().min(1) }).nullable(),
  }),
});

/** Response coordinates with shared target and member schemas supplied by the reader. */
export const StoredFrontlineResponseBindingSchema = z.strictObject({
  candidate: z.strictObject({
    workUnit: SlugSchema,
    candidateId: CanonicalDigestSchema,
    target: z.looseObject({ kind: z.string() }),
  }),
  deliveryMember: z.looseObject({ workUnitId: z.string() }),
}).superRefine((binding, context) => {
  if (binding.candidate.workUnit !== binding.deliveryMember.workUnitId) {
    context.addIssue({
      code: "custom",
      path: ["deliveryMember", "workUnitId"],
      message: "must match the bound Candidate design unit",
    });
  }
  if (binding.candidate.target.kind !== "change-set") {
    context.addIssue({
      code: "custom",
      path: ["candidate", "target", "kind"],
      message: "must identify the root Candidate change set",
    });
  }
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
