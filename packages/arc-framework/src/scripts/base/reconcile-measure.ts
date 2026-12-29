/**
 * the overlapping reconcile, as the result of a base merge carries it.
 *
 * a reconcile counts as overlapping where the plan that called for it observed overlapping movement between the base
 * and the head, joined to the endpoints the merge actually used. a reconcile the host's currentness rule called for
 * over disjoint movement, or one that collapsed an ambiguous merge base, counts zero and names its rule, so it stays
 * apart. a reconcile that was not handed its plan reports the count unavailable rather than recompute the overlap.
 *
 * @module
 */
import { z } from "zod";
import { BaseMovementSchema } from "../../lib/git/base-drift-types.js";
import { landingMeasureIdentity } from "../../lib/landing-measure.js";
import { CanonicalDigestSchema } from "../../lib/kernel/schema/vocabulary.js";

const MEASURE = "overlapping-reconcile";
const EVENT = "base merged into the head";
const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

/** the overlap the plan observed and the rule it reconciled by, as the merge that planned it hands them on */
export const ReconcilePlanSchema = z.strictObject({
  rule: z.enum(["ambiguous-merge-base", "base-currentness-required", "overlapping"]),
  movement: BaseMovementSchema,
});
export type ReconcilePlan = z.infer<typeof ReconcilePlanSchema>;

const ReconcileEndpointsSchema = z.strictObject({
  base: ObjectIdSchema, head: ObjectIdSchema, mergedHead: ObjectIdSchema.nullable(),
});
type ReconcileEndpoints = z.infer<typeof ReconcileEndpointsSchema>;
const ReconcileProducerSchema = z.enum(["arc base merge", "arc errand merge", "arc integrate checkpoint"]);
type ReconcileProducer = z.infer<typeof ReconcileProducerSchema>;

const frame = {
  measure: z.literal(MEASURE), producer: ReconcileProducerSchema, event: z.literal(EVENT), units: z.literal("reconciles"),
  identity: CanonicalDigestSchema, endpoints: ReconcileEndpointsSchema,
};
export const OverlappingReconcileSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...frame, status: z.literal("observed"), value: z.union([z.literal(0), z.literal(1)]),
    plan: ReconcilePlanSchema.nullable() }),
  z.strictObject({ ...frame, status: z.literal("unavailable"), reason: z.string().trim().min(1) }),
]);
export type OverlappingReconcile = z.infer<typeof OverlappingReconcileSchema>;

function common(producer: ReconcileProducer, endpoints: ReconcileEndpoints) {
  return { measure: MEASURE, producer, event: EVENT, units: "reconciles", endpoints,
    identity: landingMeasureIdentity(MEASURE, endpoints) } as const;
}

/**
 * the count a merged reconcile carries
 *
 * @param producer - the command that performed the reconcile
 * @param endpoints - the base and head the merge joined, and the head it made
 * @param plan - the overlap and rule the planning merge observed, or nothing where the reconcile was not handed them
 * @param unavailable - why the plan is absent, stated where it is
 */
export function performedReconcile(producer: ReconcileProducer, endpoints: ReconcileEndpoints, plan: ReconcilePlan | undefined,
  unavailable = "The reconcile was not handed the plan that called for it."): OverlappingReconcile {
  if (plan === undefined) return { ...common(producer, endpoints), status: "unavailable", reason: unavailable };
  return { ...common(producer, endpoints), status: "observed", value: plan.movement === "overlapping" ? 1 : 0, plan };
}

/** the count where the head already held the base, so nothing was merged */
export function skippedReconcile(producer: ReconcileProducer, base: string, head: string): OverlappingReconcile {
  return { ...common(producer, { base, head, mergedHead: null }), status: "observed", value: 0, plan: null };
}
