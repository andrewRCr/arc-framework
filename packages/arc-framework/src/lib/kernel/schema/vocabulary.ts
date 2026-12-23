/**
 * schema-backed work-unit vocabulary shared across CLI subsystems
 */

import { z } from "zod";

import { CANONICAL_DIGEST_HEX_PATTERN, CANONICAL_DIGEST_PREFIX } from "../canonical/canonical-json.js";

/** runtime authority for canonical SHA-256 digests */
export const CanonicalDigestSchema = z.templateLiteral([
  CANONICAL_DIGEST_PREFIX,
  z.string().regex(CANONICAL_DIGEST_HEX_PATTERN),
], { error: "Expected sha256: followed by 64 lowercase hex characters" });

/** runtime authority for code-repository remote evidence quality */
export const RemoteEvidenceSchema = z.enum([
  "exact",
  "pending-fetch",
  "unreachable",
  "not-applicable",
]);

/** quality of code-repository remote evidence */
export type RemoteEvidence = z.infer<typeof RemoteEvidenceSchema>;

/** runtime authority for bounded remote-read failure classes */
export const RemoteFailureReasonSchema = z.enum(["timeout", "network", "auth", "error"]);

/** public failure class for a bounded remote read */
export type RemoteFailureReason = z.infer<typeof RemoteFailureReasonSchema>;

/**
 * compose a strict domain object with the shared remote-evidence pairing
 *
 * @param shape - domain-owned fields to retain on every evidence arm
 * @returns a schema that enforces evidence-dependent failure-reason presence
 */
export function withRemoteEvidence<T extends z.ZodRawShape>(shape: T) {
  const withoutFailureReason = (remoteEvidence: "exact" | "pending-fetch" | "not-applicable") => z.strictObject({
    ...shape,
    remoteEvidence: z.literal(remoteEvidence),
    failureReason: z.never().exactOptional(),
  });

  return z.discriminatedUnion("remoteEvidence", [
    withoutFailureReason("exact"),
    withoutFailureReason("pending-fetch"),
    z.strictObject({
      ...shape,
      remoteEvidence: z.literal("unreachable"),
      failureReason: RemoteFailureReasonSchema,
    }),
    withoutFailureReason("not-applicable"),
  ]);
}

/** runtime authority for codified work-unit lifecycle states */
export const WorkUnitStateSchema = z.enum(["Planning", "Active", "Integrating", "Shipped"]);

/** a codified work-unit lifecycle state */
export type WorkUnitState = z.infer<typeof WorkUnitStateSchema>;

/** lifecycle progression used only after ancestry cannot order candidates */
export const WORK_UNIT_STATE_ORDER: Readonly<Record<WorkUnitState, number>> = {
  Planning: 0,
  Active: 1,
  Integrating: 2,
  Shipped: 3,
};

/**
 * narrow a raw State field while preserving the established unknown fallback
 *
 * @param value - raw State field value, or `null` when absent
 * @returns the codified state or `"unknown"`
 */
export function validateState(value: string | null): WorkUnitState | "unknown" {
  const result = WorkUnitStateSchema.safeParse(value);
  return result.success ? result.data : "unknown";
}

/** runtime authority for resolved work-unit weight display values */
export const WorkClassSchema = z.enum(["Light", "Heavy", "Novel"]);

/** a resolved work-unit weight */
export type WorkClass = z.infer<typeof WorkClassSchema>;

/**
 * normalize a raw Class field to its display value or pre-classification sentinel
 *
 * @param value - raw Class field value, or `null` when absent
 * @returns the normalized class or `"[TBD]"`
 */
export function validateClass(value: string | null): WorkClass | "[TBD]" {
  const normalized = value?.trim().toLowerCase();
  return WorkClassSchema.options.find((candidate) => candidate.toLowerCase() === normalized) ?? "[TBD]";
}

/** runtime authority for codified work-unit priority levels */
export const PrioritySchema = z.enum(["P1", "P2", "P3"]);

/** a codified work-unit priority level */
export type Priority = z.infer<typeof PrioritySchema>;

/**
 * narrow a raw Priority field while preserving the established P3 default
 *
 * @param value - raw Priority field value, or `null` when absent
 * @returns the codified priority, defaulting to `"P3"`
 */
export function validatePriority(value: string | null): Priority {
  const result = PrioritySchema.safeParse(value);
  return result.success ? result.data : "P3";
}
