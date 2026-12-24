/** the class function every declared test time limit goes through, and the branded limit type helpers accept */
import { readFileSync } from "node:fs";
import { effectiveTimeLimit, type TimeLimitLift } from "../../src/lib/test-cost/time-limit.js";

type TimeLimitTableFile = typeof import("./time-limits.json");

// read rather than imported: Vite's config loader warns on a JSON import without import attributes, which this
// package's module setting does not accept
const table = JSON.parse(readFileSync(new URL("./time-limits.json", import.meta.url), "utf8")) as TimeLimitTableFile;

/** a time-limit class the checked-in table defines */
export type TimeLimitClass = keyof TimeLimitTableFile["classes"];

declare const timeLimitBrand: unique symbol;

/** a limit in whole milliseconds that came from a named class or, for a limit a test checks, the unscaled constructor */
export type TimeLimit = number & { readonly [timeLimitBrand]: true };

/** the lift the class function and `nestedRunLimit` apply, which only a lifted-limit run's own commit sets */
export const TIME_LIMIT_LIFT: TimeLimitLift | undefined = { cap: 3_600_000 };

/** return the class's value times the running platform's factor, rounded up to a whole millisecond */
export function timeLimit(name: TimeLimitClass): TimeLimit {
  return effectiveTimeLimit(table, name, process.platform, TIME_LIMIT_LIFT) as TimeLimit;
}

/** brand a limit that is itself the behavior a test checks, unscaled and never lifted */
export function unscaledTimeLimit(milliseconds: number): TimeLimit {
  return milliseconds as TimeLimit;
}
