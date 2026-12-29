/** what ARC can find that explains why the host holds a merge */

import { z } from "zod";
import { HostBlockingReviewSchema } from "./host-review.js";
import { RequiredCheckSchema } from "./required-check.js";

/** evidence that explains why the host may hold a merge */
export const HostHoldFindingSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("check-unfinished"), check: RequiredCheckSchema.nullable() }),
  z.strictObject({ kind: z.literal("check-failed"), check: RequiredCheckSchema }),
  z.strictObject({ kind: z.literal("review-required") }),
  z.strictObject({ kind: z.literal("changes-requested"), blockingReviews: z.array(HostBlockingReviewSchema) }),
  z.strictObject({ kind: z.literal("threads-open"), urls: z.array(z.string().nullable()), count: z.number().int().positive() }),
]);

/** evidence that explains why the host may hold a merge */
export type HostHoldFinding = z.infer<typeof HostHoldFindingSchema>;
