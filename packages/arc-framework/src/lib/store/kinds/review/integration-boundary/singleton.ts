/** publication state for an exact design-unit generation and head */
import { z } from "zod";
import { SingletonReviewBindingSchema } from "../launch/binding.js";
import { CanonicalDigestSchema } from "../../../../kernel/schema/vocabulary.js";
import {
  ActionFields, ContinuePublicationActionSchema, StandardReviewReservationV1Schema,
} from "../../../../../scripts/review-gate/policy/integration-boundary-locus-shared.js";

const common = {
  ...SingletonReviewBindingSchema.omit({ uid: true }).shape,
  ownerUid: SingletonReviewBindingSchema.shape.uid,
  schemaVersion: z.literal(3),
  mode: z.literal("integration-boundary"),
};
const readiness = { readinessBinding: CanonicalDigestSchema, reservation: StandardReviewReservationV1Schema.nullable() };
export const ContinueSingletonReviewActionSchema = z.strictObject({ kind: z.literal("continue-review"), ...ActionFields });

export const SingletonPublicationBoundarySchema = z.discriminatedUnion("locus", [
  z.strictObject({ ...common, locus: z.literal("review-pending"), readinessBinding: z.null(),
    reservation: z.null(), nextAction: ContinueSingletonReviewActionSchema }),
  z.strictObject({ ...common, ...readiness, locus: z.literal("publication-ready"),
    nextAction: z.strictObject({ kind: z.literal("publish"), ...ActionFields }) }),
  z.strictObject({ ...common, ...readiness, locus: z.literal("publication-claimed"),
    nextAction: ContinuePublicationActionSchema }),
]).superRefine((value, ctx) => {
  const target = value.reservation?.target;
  if (target !== undefined && (target.kind !== "pinned-head" || target.headSha !== value.headSha)) {
    ctx.addIssue({ code: "custom", path: ["reservation", "target"], message: "must name the boundary's exact head" });
  }
});
export type SingletonPublicationBoundary = z.infer<typeof SingletonPublicationBoundarySchema>;
