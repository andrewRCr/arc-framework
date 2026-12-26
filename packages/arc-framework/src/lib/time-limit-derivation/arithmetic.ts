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
// `effectiveTimeLimit` allows for, so the product is taken to six decimals before it is rounded up. With settings
// of at most four decimals and whole-millisecond durations, every product taken this way has at most four decimals
// of its own, so six never drop a real fraction
function wholeAtOrAbove(value: number): number {
  return Math.ceil(Number(value.toFixed(6)));
}

// a class ratio below 1.01 climbs too slowly for the ladder to reach the ceiling, and an infinite ceiling never stops it
const settingRanges: Readonly<Record<keyof TimeLimitFitSettings, readonly [string, (value: number) => boolean]>> = {
  linuxFloorMs: ["a finite number of milliseconds, 0 or more", value => Number.isFinite(value) && value >= 0],
  percentile: ["a share above 0 and at most 1", value => value > 0 && value <= 1],
  margin: ["a finite multiplier above 1", value => Number.isFinite(value) && value > 1],
  classRatio: ["a finite multiplier of at least 1.01", value => Number.isFinite(value) && value >= 1.01],
  ceilingMs: ["a finite number of milliseconds above 0", value => Number.isFinite(value) && value > 0],
};

const settingDecimals = 4;

/** refuse a value for one of the fit's settings that the fit cannot apply, naming the range it takes */
export function checkFitSetting(name: keyof TimeLimitFitSettings, value: number): void {
  const [range, inRange] = settingRanges[name];
  if (inRange(value) && Number(value.toFixed(settingDecimals)) === value) return;
  throw new Error(`Invalid time-limit fit setting ${name}: ${value}. Set it to ${range}, given to at most four decimal places, and retry.`);
}

/** refuse settings the fit cannot apply, naming the setting and the range it takes */
export function checkFitSettings(settings: TimeLimitFitSettings): void {
  for (const name of Object.keys(settingRanges) as (keyof TimeLimitFitSettings)[]) checkFitSetting(name, settings[name]);
}

/** return the 1-based nearest rank, ⌈percentile × count⌉, of a percentile among `count` ascending values */
export function nearestRank(count: number, percentile: number): number {
  return wholeAtOrAbove(percentile * count);
}

/** return the ratio of two whole-millisecond durations rounded up to two decimal places, as a factor is stored */
export function storedFactor(platformMs: number, linuxMs: number): number {
  // one division of whole numbers is exact when its quotient is whole and above it otherwise, so it needs no six decimals
  return Math.ceil((platformMs * 100) / linuxMs) / 100;
}

const ratioScale = 10n ** BigInt(settingDecimals);

/** return the Linux value of the class `steps` above the bottom one, ⌈bottom × ratio^steps⌉ */
export function ladderValue(bottomMs: number, classRatio: number, steps: number): number {
  // a sub-millisecond bottom, which no derived table holds, takes the floating-point product
  if (!Number.isSafeInteger(bottomMs)) return wholeAtOrAbove(bottomMs * classRatio ** steps);
  // a ratio given to four decimals is a whole number of ten-thousandths, so the power is exact in integers, where six
  // decimals of a floating-point product can drop a real fraction
  const scale = ratioScale ** BigInt(steps);
  const product = BigInt(bottomMs) * BigInt(Math.round(classRatio * Number(ratioScale))) ** BigInt(steps);
  return Number((product + scale - 1n) / scale);
}

/** whether an effective limit is at least a sample's duration times the margin, both in unrounded milliseconds */
export function coversSample(limitMs: number, durationMs: number, margin: number): boolean {
  // the same six decimals keep a product such as 100 × 1.1 equal to the 110 ms it names
  return limitMs >= Number((durationMs * margin).toFixed(6));
}
