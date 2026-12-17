/** the class function every declared test time limit goes through, and the branded limit type helpers accept */
import { effectiveTimeLimit } from "../../src/lib/test-cost/time-limit.js";
import table from "./time-limits.json";

/** a time-limit class the checked-in table defines */
export type TimeLimitClass = keyof typeof table.classes;

declare const timeLimitBrand: unique symbol;

/** a limit in whole milliseconds that came from a named class or, for a limit a test checks, the unscaled constructor */
export type TimeLimit = number & { readonly [timeLimitBrand]: true };

/** return the class's value times the running platform's factor, rounded up to a whole millisecond */
export function timeLimit(name: TimeLimitClass): TimeLimit {
  return effectiveTimeLimit(table, name, process.platform) as TimeLimit;
}

/** brand a limit that is itself the behavior a test checks, unscaled and never lifted */
export function unscaledTimeLimit(milliseconds: number): TimeLimit {
  return milliseconds as TimeLimit;
}
