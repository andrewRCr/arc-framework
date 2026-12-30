/** Public request and result contracts for unstored lane reads. */
import { z } from "zod";
import { LaneSubjectLineageSchema } from "./core/lane-admission.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import { ReviewFindingIdentitySchema } from "./core/finding-records.js";
import { DispositionTitleSchema } from "./core/disposition-records.js";
import { NextPassFactsSchema } from "./policy/next-pass-facts-schema.js";
import { SpineRemedySchema } from "../integration/spine-refusal.js";
import { LaterReviewSourceSchema } from "./policy/review-source-eligibility.js";

export const ReviewLaneReadRequestSchema = z.strictObject({
  schemaVersion: z.literal(1), memberHeadObjectId: GitObjectIdSchema.optional(), localCodeReaderUnavailable: z.literal(true).optional(),
});
export type ReviewLaneReadRequest = z.infer<typeof ReviewLaneReadRequestSchema>;
/** one finding a lineage's approved response rejected */
export const ReviewLaneRejectionSchema = z.strictObject({
  lane: z.literal("standard"), producerId: z.string().min(1), findingId: ReviewFindingIdentitySchema,
  locus: z.string().min(1), title: DispositionTitleSchema.optional(), reason: z.string().min(1),
  sourceVerification: z.enum(["verified", "not-supported"]),
});
export type ReviewLaneRejection = z.infer<typeof ReviewLaneRejectionSchema>;
const LastLookSchema = z.strictObject({ producerId: z.string().min(1),
  coverage: z.enum(["complete", "incremental"]), outcome: z.string().min(1) });
/**
 * The looks the lane admits next. A lane with no standard sources is disabled and admits none; an enabled lane names
 * its proven incremental look, if any, whether a complete pass needs an override, whether the last look's response
 * must be performed first, and any source refusal that admits no look at all.
 */
const NextLooksSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("disabled") }),
  z.strictObject({ state: z.literal("enabled"), incremental: z.enum(["fix-check", "delta-check"]).nullable(),
    laterRead: LaterReviewSourceSchema.optional(),
    completePass: z.enum(["admitted", "ceiling-decision"]), responseDue: z.boolean(),
    refusal: z.strictObject({ code: z.string().min(1), message: z.string().min(1) }).nullable() }),
]);
const Header = { schemaVersion: z.literal(1), mode: z.literal("review-lane-read"), diagnostics: z.array(z.string()) };
export const ReviewLaneReadEnvelopeSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...Header, state: z.literal("ready"), nextAction: z.literal("none"), payload: z.strictObject({
    lineage: LaneSubjectLineageSchema, rejections: z.array(ReviewLaneRejectionSchema), facts: NextPassFactsSchema,
    lastLook: LastLookSchema.nullable(), nextLooks: NextLooksSchema,
  }) }),
  z.strictObject({ ...Header, state: z.literal("refused"), nextAction: z.literal("stop"), payload: z.strictObject({
    code: z.string().min(1), detail: z.string().min(1), remedy: SpineRemedySchema,
  }) }),
]);
export type ReviewLaneReadEnvelope = z.infer<typeof ReviewLaneReadEnvelopeSchema>;
