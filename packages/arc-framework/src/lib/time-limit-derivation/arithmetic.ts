/** the time-limit fit's settings, platform names, text order and arithmetic: nearest rank, factors, ladder, cover */

import type { DerivationPlatform } from "./artifacts.js";

/** a platform as `process.platform` names it, which keys the time-limit table's factors */
export type FactorPlatform = "linux" | "win32" | "darwin";

/** each reader platform's factor key, Linux first, the order the fit lists and decides platforms in */
export const FACTOR_PLATFORM = { Linux: "linux", Windows: "win32", macOS: "darwin" } as const satisfies
  Readonly<Record<DerivationPlatform, FactorPlatform>>;

/** the fit's named settings */
export interface TimeLimitFitSettings {
  /** a case whose slowest Linux pass is at or below this many milliseconds counts no ratio */
  readonly linuxFloorMs: number;
  /** the share in (0, 1] whose nearest rank among a platform's ratios is its factor */
  readonly percentile: number;
  /** the multiplier above 1 a limit must reach over a sample to cover it */
  readonly margin: number;
  /** the multiplier above 1 between one class on the ladder and the next */
  readonly classRatio: number;
  /** the most milliseconds an effective limit may reach on any platform */
  readonly ceilingMs: number;
}

/** order two strings by code unit, the same on every machine and locale */
export function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

// a product such as 0.55 × 100 carries floating-point noise above the whole number it names, as
// `effectiveTimeLimit` allows for, so the product is taken to six decimals before it is rounded up
function wholeAtOrAbove(value: number): number {
  return Math.ceil(Number(value.toFixed(6)));
}

const multiplier = "a finite multiplier above 1";
// a class ratio of 1 or less would never climb past the top class, and an infinite ceiling would never stop the ladder
const settingRanges: readonly (readonly [keyof TimeLimitFitSettings, string, (value: number) => boolean])[] = [
  ["linuxFloorMs", "a finite number of milliseconds, 0 or more", value => Number.isFinite(value) && value >= 0],
  ["percentile", "a share above 0 and at most 1", value => value > 0 && value <= 1],
  ["margin", multiplier, value => Number.isFinite(value) && value > 1],
  ["classRatio", multiplier, value => Number.isFinite(value) && value > 1],
  ["ceilingMs", "a finite number of milliseconds above 0", value => Number.isFinite(value) && value > 0],
];

/** refuse settings the fit cannot apply, naming the setting and the range it takes */
export function checkFitSettings(settings: TimeLimitFitSettings): void {
  for (const [name, range, valid] of settingRanges) {
    const value = settings[name];
    if (!valid(value)) throw new Error(`Invalid time-limit fit setting ${name}: ${value}. Set it to ${range} and retry.`);
  }
}

/** return the 1-based nearest rank, ⌈percentile × count⌉, of a percentile among `count` ascending values */
export function nearestRank(count: number, percentile: number): number {
  return wholeAtOrAbove(percentile * count);
}

/** return a ratio rounded up to two decimal places, as a factor is stored */
export function storedFactor(ratio: number): number {
  return wholeAtOrAbove(ratio * 100) / 100;
}

/** return the Linux value of the class `steps` above the bottom one, ⌈bottom × ratio^steps⌉ */
export function ladderValue(bottomMs: number, classRatio: number, steps: number): number {
  return wholeAtOrAbove(bottomMs * classRatio ** steps);
}

/** whether an effective limit is at least a sample's duration times the margin, both in unrounded milliseconds */
export function coversSample(limitMs: number, durationMs: number, margin: number): boolean {
  // the same six decimals keep a product such as 100 × 1.1 equal to the 110 ms it names
  return limitMs >= Number((durationMs * margin).toFixed(6));
}
