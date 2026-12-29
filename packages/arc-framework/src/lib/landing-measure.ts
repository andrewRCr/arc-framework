/**
 * the frame every landing count takes in the result of the command that observes it.
 *
 * a count names its producer, the event it is taken at, its units and an identity that is the same each time the same
 * event is read, so a landing report that copies counts from several results, a replay or a resumed run among them,
 * keeps one per identity. a command that cannot observe a count says so and why, and never guesses one.
 *
 * @module
 */
import { z } from "zod";
import { canonicalDigest, type CanonicalDigest } from "./kernel/index.js";
import { CanonicalDigestSchema } from "./kernel/schema/vocabulary.js";

/** the members every count carries, whether observed or unavailable */
export function landingMeasureFrame<M extends string, P extends string, E extends string, U extends string>(frame: {
  measure: M; producer: P; event: E; units: U;
}) {
  return {
    measure: z.literal(frame.measure),
    producer: z.literal(frame.producer),
    event: z.literal(frame.event),
    units: z.literal(frame.units),
    identity: CanonicalDigestSchema,
  };
}

/**
 * the identity of one observed event: the same coordinates always give the same identity
 *
 * @param measure - the count's name, which keeps two counts over the same coordinates apart
 * @param coordinates - what the event was taken over, without anything that varies between two reads of it
 */
export function landingMeasureIdentity(measure: string, coordinates: Record<string, unknown>): CanonicalDigest {
  return canonicalDigest({ domain: `arc.landing-measure/${measure}/v1`, ...coordinates });
}
