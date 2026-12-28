/** report the passing samples that exceed the highest class with the fitted margin */

import { compareText, coversSample, FACTOR_PLATFORM, type FactorPlatform } from "./arithmetic.js";
import { FIT_PLATFORMS, type PlatformLimits } from "./limits.js";
import { canonicalJson } from "./output-lists.js";
import type { CaseSamples, DurationSample } from "./samples.js";
import { caseKey, type CaseKey } from "./slowest.js";

/** the platforms and runs on which a case would outlast the highest effective limit */
export interface CeilingEvidence {
  readonly margin: number;
  readonly platforms: readonly {
    readonly platform: FactorPlatform;
    readonly limitMs: number;
    readonly samples: readonly DurationSample[];
  }[];
}

/** look up the evidence at the highest class, once the fit has chosen it */
export type CeilingSamples = (key: CaseKey, limits: PlatformLimits) => CeilingEvidence;

function orderSamples(samples: readonly DurationSample[]): DurationSample[] {
  return samples.map(sample => ({ sample, text: canonicalJson(sample) }))
    .sort((left, right) => compareText(left.sample.runId, right.sample.runId) || compareText(left.text, right.text))
    .map(({ sample }) => sample);
}

function indexSamples(cases: readonly CaseSamples[]): ReadonlyMap<string, readonly CaseSamples[]> {
  const byCase = new Map<string, CaseSamples[]>();
  for (const entry of cases) {
    const key = caseKey(entry);
    const found = byCase.get(key);
    if (found === undefined) byCase.set(key, [entry]);
    else found.push(entry);
  }
  return byCase;
}

/** look up evidence by case and platform when a case is over the ceiling */
export function ceilingSamples(cases: readonly CaseSamples[], margin: number): CeilingSamples {
  let indexed: ReturnType<typeof indexSamples> | undefined;
  return (key, limits) => {
    const groups = (indexed ??= indexSamples(cases)).get(caseKey(key)) ?? [];
    const platforms = FIT_PLATFORMS.flatMap(platform => {
      const limitMs = limits[platform];
      const samples = groups.flatMap(group => FACTOR_PLATFORM[group.platform] === platform
        ? group.samples.filter(sample => !coversSample(limitMs, sample.durationMs, margin)) : []);
      return samples.length === 0 ? [] : [{ platform, limitMs, samples: orderSamples(samples) }];
    });
    return { margin, platforms };
  };
}

/** list each case that misses the top with the margin, in file and case order */
export function casesPastCeiling(keys: readonly CaseKey[], limits: PlatformLimits, evidence: CeilingSamples):
  readonly (CeilingEvidence & { readonly case: CaseKey })[] {
  const ordered = new Map(keys.map(key => [caseKey(key), key]));
  return [...ordered].sort(([left], [right]) => compareText(left, right)).flatMap(([, key]) => {
    const sample = evidence(key, limits);
    return sample.platforms.length === 0 ? [] : [{ case: key, ...sample }];
  });
}
