/** find cases the checkout's listed file or suite failures can keep from running on a platform */

import type { KnownFailureEntry } from "../portability-known-failures.js";
import { compareText, FACTOR_PLATFORM, type FactorPlatform } from "./arithmetic.js";
import type { DerivationReading } from "./reading.js";
import type { RowMapping } from "./row-mapping.js";
import { caseKey, type CaseKey } from "./slowest.js";
import type { Registration, TestSourceIndex } from "./source-index.js";

interface HiddenCaseInput {
  readonly reading: DerivationReading;
  readonly knownFailures: readonly KnownFailureEntry[];
  readonly index: TestSourceIndex;
  readonly mapping: RowMapping;
}

interface ScopedCase {
  readonly test: CaseKey;
  readonly suites?: readonly string[];
}

interface ScopedRegistration {
  readonly id: string;
  readonly file: string;
  readonly suites?: readonly string[];
}

interface HiddenPlatform {
  readonly cases: ReadonlyMap<string, CaseKey>;
  readonly registrations: readonly string[];
}

const failurePlatform = { windows: "win32", macos: "darwin" } as const;

function literalSuites({ suite }: Registration, registrations: ReadonlyMap<string, Registration>): string[] | undefined {
  const titles: string[] = [];
  while (suite !== undefined) {
    const ancestor = registrations.get(suite);
    if (ancestor?.title === undefined || ancestor.many) return undefined;
    titles.unshift(ancestor.title);
    suite = ancestor.suite;
  }
  return titles.map((_, index) => titles.slice(0, index + 1).join(" "));
}

function observedCases({ rows, timeLimits }: DerivationReading, files: ReadonlySet<string>): Map<string, Map<string, ScopedCase>> {
  const byFile = new Map<string, Map<string, ScopedCase>>();
  const add = (file: string, fullName: string): void => {
    if (!files.has(file)) return;
    const test = { file, fullName };
    const own = byFile.get(file) ?? new Map<string, ScopedCase>();
    own.set(caseKey(test), { test });
    byFile.set(file, own);
  };
  for (const { file, fullName } of rows) add(file, fullName);
  for (const { file, fullName, stops } of timeLimits) {
    for (const stop of stops) {
      if (stop.kind === "test") add(file, fullName);
      else for (const blocked of stop.blocked) add(file, blocked);
    }
  }
  return byFile;
}

function locatedRegistrations({ mapping, reading, index }: HiddenCaseInput, files: ReadonlySet<string>): ReadonlySet<string> {
  const located = new Set(mapping.declarations.flatMap(site => site.calls.map(({ registration }) => registration)));
  for (const { file, runId, location } of reading.rows) {
    if (runId !== mapping.locatingRun.id || !files.has(file) || location === undefined) continue;
    const found = index.locate(file, location);
    if (found.found === "registration") located.add(found.registration.id);
  }
  return located;
}

function sourceCase(registration: Registration, suites: readonly string[] | undefined): ScopedCase | undefined {
  if (suites === undefined || registration.title === undefined || registration.many) return undefined;
  const prefix = suites.at(-1);
  const fullName = prefix === undefined ? registration.title : `${prefix} ${registration.title}`;
  return { test: { file: registration.file, fullName }, suites };
}

function withSourceScopes(input: HiddenCaseInput, files: ReadonlySet<string>):
  { cases: ReturnType<typeof observedCases>; unknown: readonly ScopedRegistration[] } {
  const cases = observedCases(input.reading, files);
  const { registrations } = input.index;
  const byId = new Map(registrations.map(registration => [registration.id, registration]));
  const located = locatedRegistrations(input, files);
  const unknown: ScopedRegistration[] = [];
  for (const registration of registrations) {
    const { kind, file, id } = registration;
    if (!files.has(file) || (kind !== "case" && kind !== "wrapper")) continue;
    const suites = kind === "wrapper" ? undefined : literalSuites(registration, byId);
    const scoped = sourceCase(registration, suites);
    const seen = located.has(id);
    const own = cases.get(file) ?? new Map<string, ScopedCase>();
    if (scoped !== undefined && (!seen || own.has(caseKey(scoped.test)))) {
      own.set(caseKey(scoped.test), scoped);
      cases.set(file, own);
    }
    // without rows, a parameterized or computed registration can still hide cases under a listed failure
    if (scoped === undefined && !seen) unknown.push({ id, file, ...suites === undefined ? {} : { suites } });
  }
  return { cases, unknown };
}

function nightPasses({ runs, cases }: DerivationReading): Record<FactorPlatform, Set<string>> {
  const nightIds = new Set(runs.filter(({ kind }) => kind === "night").map(({ id }) => id));
  const passing = { linux: new Set<string>(), win32: new Set<string>(), darwin: new Set<string>() };
  for (const group of cases) {
    if (group.samples.some(({ runId }) => nightIds.has(runId))) passing[FACTOR_PLATFORM[group.platform]].add(caseKey(group));
  }
  return passing;
}

interface Collected {
  readonly cases: Map<string, CaseKey>;
  readonly registrations: Set<string>;
}

function addScope(hidden: Collected, entry: KnownFailureEntry, { cases, unknown }: ReturnType<typeof withSourceScopes>,
  night: ReadonlySet<string>): void {
  for (const [id, { test, suites }] of cases.get(entry.file) ?? []) {
    const encloses = suites?.includes(entry.name) ?? test.fullName.startsWith(`${entry.name} `);
    if ((entry.kind === "file" || encloses) && !night.has(id)) hidden.cases.set(id, test);
  }
  for (const { file, suites, id } of unknown) {
    if (file === entry.file && (entry.kind === "file" || suites?.includes(entry.name) !== false)) {
      hidden.registrations.add(id);
    }
  }
}

function sorted({ cases, registrations }: Collected): HiddenPlatform {
  return {
    cases: new Map([...cases].sort(([left], [right]) => compareText(left, right))),
    registrations: [...registrations].sort(compareText),
  };
}

/** index cases and unresolved registrations hidden by listed failures, in stable order by platform */
export function hiddenCases(input: HiddenCaseInput): Readonly<Record<FactorPlatform, HiddenPlatform>> {
  const collect = (): Collected => ({ cases: new Map(), registrations: new Set() });
  const hidden = { linux: collect(), win32: collect(), darwin: collect() };
  const scopes = input.knownFailures.filter(({ kind }) => kind !== "test");
  if (scopes.length > 0) {
    const source = withSourceScopes(input, new Set(scopes.map(({ file }) => file)));
    const passing = nightPasses(input.reading);
    for (const entry of scopes) {
      const platform = failurePlatform[entry.platform];
      addScope(hidden[platform], entry, source, passing[platform]);
    }
  }
  return { linux: sorted(hidden.linux), win32: sorted(hidden.win32), darwin: sorted(hidden.darwin) };
}
