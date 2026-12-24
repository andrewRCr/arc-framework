/** the effective limits a time-limit table gives a class on each platform, and the factor the runtime applies */

import { effectiveTimeLimit, type TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText, FACTOR_PLATFORM, type FactorPlatform } from "./arithmetic.js";

/** a class's effective limit in milliseconds on each platform */
export type PlatformLimits = Readonly<Record<FactorPlatform, number>>;

/** each platform's factor */
export type PlatformFactors = Readonly<Record<FactorPlatform, number>>;

/** the platforms the fit decides, in the order it lists and decides them */
export const FIT_PLATFORMS: readonly FactorPlatform[] = Object.values(FACTOR_PLATFORM);

/** a class's effective limit on each platform, as the runtime gives it */
export function limitsOf(table: TimeLimitTable, name: string): PlatformLimits {
  return { linux: effectiveTimeLimit(table, name, "linux"), win32: effectiveTimeLimit(table, name, "win32"),
    darwin: effectiveTimeLimit(table, name, "darwin") };
}

/** the factor the runtime applies on a platform: the table's, else Linux's, else 1 */
export function factorOf({ factors }: TimeLimitTable, platform: FactorPlatform): number {
  // the same fallback `effectiveTimeLimit` takes, so a kept factor is the one every current limit was taken under
  return factors[platform] ?? factors["linux"] ?? 1;
}

/** a table's class names by Linux value, then name, the same whatever the table's order */
export function classNamesByValue({ classes }: TimeLimitTable): string[] {
  return Object.entries(classes).sort(([leftName, left], [rightName, right]) => left - right
    || compareText(leftName, rightName)).map(([name]) => name);
}

/** whether a limit is a whole millisecond above zero, which a timer reads as a limit rather than as none */
export function wholeLimit(limitMs: number): boolean {
  return Number.isSafeInteger(limitMs) && limitMs > 0;
}
