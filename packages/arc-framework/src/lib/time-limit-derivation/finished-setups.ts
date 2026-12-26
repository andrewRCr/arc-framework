/** the lifted limits at which passing cases show their suite setups finished */

import { compareText, type FactorPlatform } from "./arithmetic.js";
import { FIT_PLATFORMS as platforms, type PlatformLimits } from "./limits.js";
import type { DeclarationCall } from "./row-mapping.js";
import { caseKey, type CaseKey } from "./slowest.js";
import type { Registration } from "./source-index.js";

/** a finished setup with no unique limit site on the platform where it finished */
export interface FinishedSetupListing {
  readonly kind: "finished-setup-unresolved";
  readonly id: string;
  readonly platform: FactorPlatform;
}

/** the source, case passes and effective limits of the lifted run's suite setups */
export interface FinishedSetupInput {
  readonly registrations: readonly Registration[];
  readonly caseCalls: readonly DeclarationCall[];
  readonly passing: Readonly<Partial<Record<FactorPlatform, readonly CaseKey[]>>>;
  /** by hook registration ID, the limits of the one site it reaches, including an inherited hook default */
  readonly hookLimits: ReadonlyMap<string, Readonly<Partial<PlatformLimits>>>;
  readonly multiplier: number;
  readonly liftCapMs: number;
}

/** each platform's largest lifted limit of a finished setup and the setups whose limits could not be read */
export interface FinishedSetupBound {
  readonly bound: Readonly<Partial<PlatformLimits>>;
  readonly listed: readonly FinishedSetupListing[];
}

interface PassingScopes {
  readonly files: ReadonlySet<string>;
  readonly suites: ReadonlySet<string>;
}

function scopesOf(passing: readonly CaseKey[], calls: ReadonlyMap<string, string>,
  registrations: ReadonlyMap<string, Registration>): PassingScopes {
  const files = new Set<string>();
  const suites = new Set<string>();
  for (const key of passing) {
    files.add(key.file);
    const id = calls.get(caseKey(key));
    let suite = id === undefined ? undefined : registrations.get(id)?.suite;
    while (suite !== undefined && !suites.has(suite)) {
      suites.add(suite);
      suite = registrations.get(suite)?.suite;
    }
  }
  return { files, suites };
}

/** bound the hook default from the capped lifted limits of suite setups with a passing case in their scope */
export function finishedSetupBound(input: FinishedSetupInput): FinishedSetupBound {
  const { registrations, caseCalls, passing, hookLimits, multiplier, liftCapMs } = input;
  const byId = new Map(registrations.map(registration => [registration.id, registration]));
  const calls = new Map(caseCalls.flatMap(({ registration, cases }) =>
    cases.map(key => [caseKey(key), registration] as const)));
  const setups = registrations.filter(({ kind, name }) => kind === "hook" && (name === "beforeAll" || name === "aroundAll"))
    .sort((left, right) => compareText(left.file, right.file)
      || left.location.line - right.location.line || left.location.column - right.location.column);
  const bound: Partial<Record<FactorPlatform, number>> = {};
  const listed: FinishedSetupListing[] = [];
  for (const platform of platforms) {
    const scopes = scopesOf(passing[platform] ?? [], calls, byId);
    for (const { id, file, suite } of setups) {
      if (!(suite === undefined ? scopes.files.has(file) : scopes.suites.has(suite))) continue;
      const today = hookLimits.get(id)?.[platform];
      if (today === undefined) listed.push({ kind: "finished-setup-unresolved", id, platform });
      else bound[platform] = Math.max(bound[platform] ?? 0, Math.min(today * multiplier, liftCapMs));
    }
  }
  return { bound, listed };
}
