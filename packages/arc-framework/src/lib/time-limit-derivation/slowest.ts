/** the slowest passing sample of each case on each platform, chosen the same whatever the order of the input */

import { FACTOR_PLATFORM, type FactorPlatform } from "./arithmetic.js";
import type { CaseSamples, DurationSample } from "./samples.js";

/** a case by its package-relative file and full name */
export interface CaseKey {
  readonly file: string;
  readonly fullName: string;
}

/** a case's slowest passing sample on one platform */
export interface SlowestPass extends CaseKey {
  readonly sample: DurationSample;
}

/** a case's or declaration's slowest passing sample on each platform where it passed */
export type SlowestPasses = Partial<Record<FactorPlatform, SlowestPass>>;

/** the key one case's passes are indexed by */
export function caseKey({ file, fullName }: CaseKey): string {
  return JSON.stringify([file, fullName]);
}

function tieKey({ file, fullName, sample }: SlowestPass): string {
  const { runId, artifactName, location, limitMs } = sample;
  return JSON.stringify([runId, artifactName, file, fullName, location?.line, location?.column, limitMs]);
}

/** keep a candidate pass on a platform when it is slower than the kept one, equal durations taken in a fixed order */
export function keepSlowest(slowest: SlowestPasses, platform: FactorPlatform, candidate: SlowestPass | undefined): void {
  if (candidate === undefined) return;
  const current = slowest[platform];
  const kept = current !== undefined && (candidate.sample.durationMs < current.sample.durationMs
    || (candidate.sample.durationMs === current.sample.durationMs && tieKey(candidate) >= tieKey(current)));
  if (!kept) slowest[platform] = candidate;
}

/** index each case's slowest pass on each platform by its case key */
export function slowestPasses(cases: readonly CaseSamples[]): Map<string, SlowestPasses> {
  const index = new Map<string, SlowestPasses>();
  for (const { platform, file, fullName, samples } of cases) {
    const key = caseKey({ file, fullName });
    const entry = index.get(key) ?? {};
    for (const sample of samples) keepSlowest(entry, FACTOR_PLATFORM[platform], { file, fullName, sample });
    index.set(key, entry);
  }
  return index;
}
