/**
 * the overlapping base merges between two fix rounds, as the result of each command that records a look carries it.
 *
 * every look after an owner's first is a round's look, so each launch, local preparation and hosted request is the
 * event, whether or not its request carried a fix round. the count is the commits on the base's first-parent line from
 * the previous look's base tip to this look's, each one landing into the base, whose changed paths meet the change's
 * own paths. consecutive looks give ranges that do not overlap, so each landing counts once across the rounds, and the
 * identity is the two launches. a first look has no range, so it states the count as not applicable; a launch or range
 * the local history cannot answer reports it unavailable and why.
 *
 * @module
 */
import { z } from "zod";
import { landingMeasureIdentity } from "../../../lib/landing-measure.js";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";

const MEASURE = "overlapping-base-merges-between-fix-rounds";
const EVENT = "review look recorded";
const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

export const FixRoundLaunchProducerSchema = z.enum(["arc review launch", "arc review local prepare", "arc review hosted request"]);
export type FixRoundLaunchProducer = z.infer<typeof FixRoundLaunchProducerSchema>;

const frame = {
  measure: z.literal(MEASURE), producer: FixRoundLaunchProducerSchema, event: z.literal(EVENT), units: z.literal("merges"),
  identity: CanonicalDigestSchema,
  launches: z.strictObject({ previous: z.uuid().nullable(), current: z.uuid().nullable() }),
};
export const BaseMergesBetweenFixRoundsSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...frame, status: z.literal("observed"), value: z.number().int().nonnegative(),
    range: z.strictObject({ from: ObjectIdSchema, to: ObjectIdSchema }), merges: z.array(ObjectIdSchema) }),
  z.strictObject({ ...frame, status: z.literal("unavailable"), reason: z.string().trim().min(1) }),
  z.strictObject({ ...frame, status: z.literal("not-applicable"), reason: z.string().trim().min(1) }),
]);
export type BaseMergesBetweenFixRounds = z.infer<typeof BaseMergesBetweenFixRoundsSchema>;

type Launches = { previous: string | null; current: string | null };

function common(producer: FixRoundLaunchProducer, launches: Launches) {
  return { measure: MEASURE, producer, event: EVENT, units: "merges", launches,
    identity: landingMeasureIdentity(MEASURE, launches) } as const;
}

/**
 * the count over the range between two looks' base tips
 *
 * @param producer - the command whose result carries it
 * @param launches - the previous look's launch and this one
 * @param range - the two base tips, and the landings in between whose paths meet the change's
 */
export function observedFixRoundMerges(producer: FixRoundLaunchProducer, launches: Launches,
  range: { from: string; to: string; merges: readonly string[] }): BaseMergesBetweenFixRounds {
  return { ...common(producer, launches), status: "observed", value: range.merges.length,
    range: { from: range.from, to: range.to }, merges: [...range.merges] };
}

/** the count where a launch or the history between the two looks cannot answer it */
export function unavailableFixRoundMerges(producer: FixRoundLaunchProducer, launches: Launches,
  reason: string): BaseMergesBetweenFixRounds {
  return { ...common(producer, launches), status: "unavailable", reason };
}

/** the count at an owner's first look, which no earlier look bounds */
export function firstLookFixRoundMerges(producer: FixRoundLaunchProducer, current: string): BaseMergesBetweenFixRounds {
  return { ...common(producer, { previous: null, current }), status: "not-applicable",
    reason: "This is the owner's first look, so no earlier look bounds a range of base merges." };
}
