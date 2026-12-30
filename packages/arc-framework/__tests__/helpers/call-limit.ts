import { timeLimit } from "./time-limit.js";

/**
 * The time limit test helpers give one child-process call, such as an `arc` run.
 *
 * A case that makes such calls allows itself this limit once per call plus once for its own setup, so on a slow runner
 * only a call that is itself too slow fails the case, and a hung call still fails at its own limit. Nested test runs
 * take {@link NESTED_CALL_LIMIT} instead, and a case that makes them counts in that limit.
 */
export const CALL_LIMIT = timeLimit("derived43790ms");

/** the time limit for one nested test run: a test controller, a test-cost measurement, or a CI preparation step */
export const NESTED_CALL_LIMIT = timeLimit("derived98527ms");

/** the time limit for the CI producer's build of a fixture package, a nested run longer than the others */
export const CI_PRODUCER_CALL_LIMIT = timeLimit("derived147790ms");
