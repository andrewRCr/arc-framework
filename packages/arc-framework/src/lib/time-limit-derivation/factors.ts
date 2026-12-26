/** fit each platform's factor from per-case ratios of slowest passing durations */

import { checkFitSettings, compareText, nearestRank, storedFactor, type FactorPlatform,
  type TimeLimitFitSettings } from "./arithmetic.js";
import type { CaseSamples } from "./samples.js";
import { slowestPasses, type SlowestPasses } from "./slowest.js";

/** one case's slowest passing duration on a platform over its slowest on Linux */
export interface CaseRatio {
  readonly file: string;
  readonly fullName: string;
  readonly ratio: number;
  readonly platformMs: number;
  readonly linuxMs: number;
}

interface FactorBasis {
  readonly platform: FactorPlatform;
  /** how many cases' ratios counted */
  readonly counted: number;
  /** the ratio at the nearest rank, absent when none counted */
  readonly chosen?: CaseRatio;
}

/** a platform's stored factor, or the computed value that is not one because it is not finite and above zero */
export type PlatformFactor = FactorBasis & (
  | { readonly status: "fitted"; readonly factor: number }
  | { readonly status: "rejected"; readonly computed: number }
);

/** each platform's factor fit */
export type FactorFits = Readonly<Record<FactorPlatform, PlatformFactor>>;

const linuxFactor = 1;

// ratios are per case, before cases group by declaration, so one fast and one slow case never average out
function caseRatios(passes: ReadonlyMap<string, SlowestPasses>, platform: FactorPlatform, floorMs: number): CaseRatio[] {
  return [...passes.values()].flatMap(({ linux, [platform]: other }) => {
    if (linux === undefined || other === undefined || linux.sample.durationMs <= floorMs) return [];
    const { file, fullName, sample: { durationMs: linuxMs } } = linux;
    const platformMs = other.sample.durationMs;
    return [{ file, fullName, ratio: platformMs / linuxMs, platformMs, linuxMs }];
  }).sort((left, right) => left.ratio - right.ratio || compareText(left.file, right.file)
    || compareText(left.fullName, right.fullName));
}

function platformFactor(platform: FactorPlatform, ratios: readonly CaseRatio[], percentile: number): PlatformFactor {
  const chosen = ratios[nearestRank(ratios.length, percentile) - 1];
  if (chosen === undefined) return { platform, counted: 0, status: "fitted", factor: linuxFactor };
  const computed = storedFactor(chosen.platformMs, chosen.linuxMs);
  const basis = { platform, counted: ratios.length, chosen };
  // a passing row can take 0 ms, and a factor of 0 would make every limit on its platform 0, which timers read as none
  return Number.isFinite(computed) && computed > 0 ? { ...basis, status: "fitted", factor: computed }
    : { ...basis, status: "rejected", computed };
}

/** fit Windows' and macOS's factors from the cases' ratios, with Linux's 1 for Linux and for a platform with none */
export function fitFactors(cases: readonly CaseSamples[], settings: TimeLimitFitSettings): FactorFits {
  checkFitSettings(settings);
  const passes = slowestPasses(cases);
  const fit = (platform: FactorPlatform): PlatformFactor =>
    platformFactor(platform, caseRatios(passes, platform, settings.linuxFloorMs), settings.percentile);
  return { linux: { platform: "linux", counted: 0, status: "fitted", factor: linuxFactor }, win32: fit("win32"),
    darwin: fit("darwin") };
}
