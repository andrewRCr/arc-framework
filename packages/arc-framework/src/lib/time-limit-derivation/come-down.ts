/** list individual lowerings against the classes and factors a derivation leaves */

import type { KnownFailureEntry } from "../portability-known-failures.js";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText, coversSample, FACTOR_PLATFORM, type FactorPlatform, type TimeLimitFitSettings } from "./arithmetic.js";
import type { LimitDeclaration, OrderedLimitPair } from "./classes.js";
import { fitFactors, type PlatformFactor } from "./factors.js";
import { hiddenCases } from "./hidden-cases.js";
import { classNamesByValue, factorOf, FIT_PLATFORMS, limitsOf, type PlatformLimits } from "./limits.js";
import type { DeclarationReference } from "./references.js";
import type { DerivationReading } from "./reading.js";
import { protectedBreaches, type ProtectedBreach, type ReviewedLimits } from "./reviewed-limits.js";
import type { RowMapping } from "./row-mapping.js";
import { caseKey, slowestPasses, type CaseKey, type SlowestPasses } from "./slowest.js";
import type { TestSourceIndex } from "./source-index.js";
import type { HeldCase, HoldReason } from "./stops.js";

/** a mapped declaration with any extra Windows allowance its source kept */
export interface ComeDownDeclaration extends LimitDeclaration {
  readonly held?: boolean;
  readonly projects?: readonly string[];
  readonly reference?: DeclarationReference;
  readonly windowsMultiplier?: number;
}

/** the applied classes and factors and the passing samples that size their lowerings */
export interface ComeDownInput {
  readonly table: TimeLimitTable;
  readonly settings: TimeLimitFitSettings;
  readonly reading: DerivationReading;
  readonly held: readonly HeldCase[];
  readonly mapping: RowMapping;
  readonly knownFailures: readonly KnownFailureEntry[];
  readonly index: TestSourceIndex;
  readonly declarations: readonly ComeDownDeclaration[];
  readonly pairs: readonly OrderedLimitPair[];
}

type CaseBlocker = { readonly case: CaseKey; readonly reason: "known-failure" | "hook-timeout" | "timeout"
  | "unclassified-failure" | "unmapped-case" | "no-passing-sample" | "sample-does-not-fit" };

type FactorBlocker = CaseBlocker
  | { readonly reason: "known-failure"; readonly registration: string }
  | { readonly reason: ProtectedBreach["kind"]; readonly breach: ProtectedBreach };

type ClassChoice = {
  readonly id: string;
  readonly reference?: DeclarationReference;
  readonly from: string;
  readonly to: string;
};

type ClassItem = ClassChoice & (
  | { readonly kind: "declaration" }
  | { readonly kind: "default"; readonly projects: readonly string[] }
);

type FactorItem = { readonly platform: FactorPlatform; readonly from: number } & (
  | { readonly kind: "factor"; readonly to: number; readonly note: string }
  | { readonly kind: "factor-withheld"; readonly reason: "fixed-linux-factor" | "no-measured-ratio" | "invalid-fit" }
  | ({ readonly kind: "factor-withheld"; readonly fitted: number } & (FactorBlocker | { readonly reason: "fit-not-lower" }))
);

/** one proposal or an explanation of why a platform factor is withheld */
export type ComeDownItem = ClassItem | FactorItem;

interface Evidence {
  readonly input: ComeDownInput;
  readonly passes: ReadonlyMap<string, SlowestPasses>;
  readonly holds: ReadonlyMap<string, readonly HoldReason[]>;
  readonly ran: Readonly<Record<FactorPlatform, ReadonlyMap<string, CaseKey>>>;
  readonly owners: ReadonlyMap<string, ComeDownDeclaration>;
  readonly protected: Pick<ReviewedLimits, "declarations" | "pairs">;
  readonly windowsMultipliers: ReadonlyMap<string, number>;
  readonly checked: ReadonlySet<string>;
  readonly hidden: ReturnType<typeof hiddenCases>;
}

function scaledLimits(table: TimeLimitTable, className: string, multiplier?: number): PlatformLimits {
  const limits = limitsOf(table, className);
  return multiplier === undefined ? limits : { ...limits, win32: limits.win32 * multiplier };
}

function breaches(evidence: Evidence, table: TimeLimitTable, id?: string, to?: string): ProtectedBreach[] {
  return protectedBreaches(table, evidence.protected, site =>
    scaledLimits(table, site.id === id && to !== undefined ? to : site.className, evidence.windowsMultipliers.get(site.id)));
}

function classFits(evidence: Evidence, site: ComeDownDeclaration, to: string): boolean {
  const { input: { table, settings }, passes } = evidence;
  const limits = scaledLimits(table, to, site.windowsMultiplier);
  return site.cases.every(key => FIT_PLATFORMS.every(platform => {
    const sample = passes.get(caseKey(key))?.[platform]?.sample;
    return sample === undefined || coversSample(limits[platform], sample.durationMs, settings.margin);
  }));
}

function classProposal(evidence: Evidence, site: ComeDownDeclaration,
  classes: readonly string[]): ClassItem | undefined {
  const { input: { table }, passes, holds, hidden } = evidence;
  const { kind, id, className: from, cases, projects } = site;
  if (kind !== "case" && kind !== "suite" && kind !== "default") return undefined;
  if (site.held || cases.length === 0 || cases.some(key => {
    const name = caseKey(key);
    return holds.has(name) || Object.keys(passes.get(name) ?? {}).length === 0
      || FIT_PLATFORMS.some(platform => hidden[platform].cases.has(name));
  })) return undefined;
  for (const to of classes) {
    if ((table.classes[to] ?? 0) >= (table.classes[from] ?? 0)) break;
    if (classFits(evidence, site, to) && breaches(evidence, table, id, to).length === 0) {
      const target = { id, from, to, ...site.reference === undefined ? {} : { reference: site.reference } };
      return kind === "default" ? { ...target, kind, projects: projects ?? [] } : { ...target, kind: "declaration" };
    }
  }
  return undefined;
}

function ranCases({ rows, timeLimits }: DerivationReading): Evidence["ran"] {
  const ran = { linux: new Map<string, CaseKey>(), win32: new Map<string, CaseKey>(), darwin: new Map<string, CaseKey>() };
  const add = ({ file, fullName, platform }: CaseKey & { platform: keyof typeof FACTOR_PLATFORM }): void => {
    const key = { file, fullName };
    ran[FACTOR_PLATFORM[platform]].set(caseKey(key), key);
  };
  for (const row of rows) if (row.status === "failed" || row.status === "passed") add(row);
  for (const group of timeLimits) if (group.stops.some(stop => stop.kind === "test")) add(group);
  return ran;
}

function stopReason(reasons: readonly HoldReason[] | undefined):
  Extract<CaseBlocker["reason"], "hook-timeout" | "timeout" | "unclassified-failure"> | undefined {
  if (reasons === undefined) return undefined;
  if (reasons.some(reason => reason.cause === "file-hook" || ("timer" in reason && reason.timer === "hook"))) {
    return "hook-timeout";
  }
  return reasons.some(reason => reason.cause !== "unclassified") ? "timeout" : "unclassified-failure";
}

function factorBlocker({ input: { settings }, passes, holds, ran, owners, checked }: Evidence,
  table: TimeLimitTable, platform: FactorPlatform): CaseBlocker | undefined {
  for (const [key, test] of [...ran[platform]].sort(([left], [right]) => compareText(left, right))) {
    if (checked.has(key)) continue;
    const hold = stopReason(holds.get(key));
    if (hold !== undefined) return { reason: hold, case: test };
    const owner = owners.get(key);
    if (owner === undefined) return { reason: "unmapped-case", case: test };
    const sample = passes.get(key)?.[platform]?.sample;
    if (sample === undefined) return { reason: "no-passing-sample", case: test };
    if (!coversSample(scaledLimits(table, owner.className, owner.windowsMultiplier)[platform], sample.durationMs, settings.margin)) {
      return { reason: "sample-does-not-fit", case: test };
    }
  }
  return undefined;
}

function hiddenBlocker({ cases, registrations }: Evidence["hidden"][FactorPlatform]): FactorBlocker | undefined {
  const [test] = cases.values();
  if (test !== undefined) return { reason: "known-failure", case: test };
  const [registration] = registrations;
  return registration === undefined ? undefined : { reason: "known-failure", registration };
}

function factorProposal(evidence: Evidence, platform: FactorPlatform, fit: PlatformFactor): FactorItem {
  const { table } = evidence.input;
  const from = factorOf(table, platform);
  const withheld = { kind: "factor-withheld", platform, from } as const;
  if (platform === "linux") return { ...withheld, reason: "fixed-linux-factor" };
  if (fit.counted === 0) return { ...withheld, reason: "no-measured-ratio" };
  if (fit.status === "rejected") return { ...withheld, reason: "invalid-fit" };
  const to = fit.factor;
  if (to >= from) return { ...withheld, fitted: to, reason: "fit-not-lower" };
  const lowered = { ...table, factors: { ...table.factors, [platform]: to } };
  const hidden = hiddenBlocker(evidence.hidden[platform]);
  if (hidden !== undefined) return { ...withheld, fitted: to, ...hidden };
  const blocker = factorBlocker(evidence, lowered, platform);
  if (blocker !== undefined) return { ...withheld, fitted: to, ...blocker };
  const [breach] = breaches(evidence, lowered);
  if (breach !== undefined) {
    const site = evidence.protected.declarations.find(({ id }) => breach.kind === "below-floor" && id === breach.id);
    const details = breach.kind === "below-floor" && site !== undefined
      ? { ...breach, currentMs: scaledLimits(table, site.className, evidence.windowsMultipliers.get(site.id))[breach.platform] }
      : breach;
    return { ...withheld, fitted: to, reason: breach.kind, breach: details };
  }
  return { kind: "factor", platform, from, to,
    note: "Shortens every classed limit on this platform that no sample measures, including helper limits." };
}

/** compute the come-down category without applying any of its proposals */
export function comeDownItems(input: ComeDownInput): readonly ComeDownItem[] {
  const checked = new Set(input.mapping.listings.flatMap(({ reason, file, fullName }) =>
    reason === "checked" && fullName !== undefined ? [caseKey({ file, fullName })] : []));
  const pairIds = new Set(input.pairs.flatMap(({ outer, inner }) => [outer, inner]));
  const protectedLimits = input.declarations.filter(({ id, floors }) => pairIds.has(id) || Object.keys(floors ?? {}).length > 0);
  const evidence = {
    input, passes: slowestPasses(input.reading.cases), holds: new Map(input.held.map(test => [caseKey(test), test.reasons])),
    ran: ranCases(input.reading), checked, hidden: hiddenCases(input),
    protected: { declarations: protectedLimits, pairs: input.pairs },
    windowsMultipliers: new Map(input.declarations.flatMap(({ id, windowsMultiplier }) =>
      windowsMultiplier === undefined ? [] : [[id, windowsMultiplier] as const])),
    owners: new Map(input.declarations.flatMap(site => site.cases.map(test => [caseKey(test), site] as const))),
  };
  const classes = classNamesByValue(input.table);
  const fits = fitFactors(input.reading.cases, input.settings);
  return [
    ...input.declarations.flatMap(site => classProposal(evidence, site, classes) ?? []),
    ...FIT_PLATFORMS.map(platform => factorProposal(evidence, platform, fits[platform])),
  ];
}
