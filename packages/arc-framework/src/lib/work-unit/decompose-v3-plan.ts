/** Canonical and observed path states used by graduation. */

import { z } from "zod";

import { isCanonicalDigest, type CanonicalDigest } from "../kernel/canonical/canonical-json.js";

const DigestSchema = z.custom<CanonicalDigest>(isCanonicalDigest, "must be a canonical digest");

/** Canonical regular-file or absence state retained by a validated plan. */
const V3AbsentPathStateSchema = z.strictObject({ kind: z.literal("absent") });
const V3FilePathStateSchema = z.strictObject({
  kind: z.literal("file"),
  mode: z.enum(["100644", "100755"]),
  contentDigest: DigestSchema,
});
export const V3PathStateSchema = z.discriminatedUnion("kind", [
  V3AbsentPathStateSchema,
  V3FilePathStateSchema,
]);

/** Canonical or raw observed path state admitted while building a plan. */
export const V3PlanObservedPathStateSchema = z.discriminatedUnion("kind", [
  V3AbsentPathStateSchema,
  V3FilePathStateSchema,
  z.strictObject({
    kind: z.literal("object"),
    objectKind: z.string(),
    mode: z.string(),
    contentDigest: DigestSchema,
  }),
]);

export type V3PlanCanonicalPathState = z.infer<typeof V3PathStateSchema>;
export type V3PlanObservedPathState = z.infer<typeof V3PlanObservedPathStateSchema>;
