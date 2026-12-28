/** plan the first replacement of the interim time-limit table */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText, coversSample, ladderValue, type FactorPlatform, type TimeLimitFitSettings } from "./arithmetic.js";
import { casesPastCeiling, ceilingSamples, type CeilingSamples } from "./ceiling-cases.js";
import { checkTable, sampledPlatforms, type DecidingSample, type FitClass, type LimitDeclaration, type OrderedLimitPair, type PairSide } from "./classes.js";
import { fitFactors } from "./factors.js";
import { FIT_PLATFORMS as platforms, limitsOf, type PlatformFactors, type PlatformLimits } from "./limits.js";
import type { ClassRaise, Listed, PairLimits } from "./plan.js";
import type { CaseSamples } from "./samples.js";
import { slowestPasses, type SlowestPasses } from "./slowest.js";

/** a class call's current effective limits and the rules that apply at that site */
export type FirstDerivationSite = Omit<LimitDeclaration, "kind"> & { readonly today: PlatformLimits } & (
  | { readonly kind: Exclude<LimitDeclaration["kind"], "default"> }
  | { readonly kind: "default"; readonly projects: readonly string[]; readonly option: "testTimeout" | "hookTimeout" }
);

/** the interim table, measurements and source constraints for the first replacement */
export interface FirstDerivationInput {
  readonly table: TimeLimitTable;
  readonly settings: TimeLimitFitSettings;
  readonly cases: readonly CaseSamples[];
  readonly sites: readonly FirstDerivationSite[];
  readonly pairs: readonly OrderedLimitPair[];
  readonly hookBound: Readonly<Partial<PlatformLimits>>;
  /** source planning outcomes for checking the exact table that can be written */
  readonly sourceEdits?: {
    readonly unwritten: ReadonlySet<string>;
    readonly placedDefaultClasses: readonly string[];
  };
}

/** a site's hard requirement exceeds the highest effective limit the ladder offers on a platform */
export interface SiteOverCeiling {
  readonly kind: "site-over-ceiling";
  readonly id: string;
  readonly rule: "today" | "floor" | "hook";
  readonly platform: FactorPlatform;
  readonly requiredMs: number;
  readonly highestMs: number | null;
  readonly ceilingMs: number;
}

/** an ordered pair that cannot take a high enough outer rung */
export interface PairOverCeiling {
  readonly kind: "pair-over-ceiling";
  readonly outer: string;
  readonly inner: string;
  readonly platform: FactorPlatform;
  readonly innerMs: number | null;
  readonly highestMs: number | null;
  readonly ceilingMs: number;
}

type PairOutOfOrder = Extract<Listed, { kind: "pair-out-of-order" }>;
type UnwrittenOverCeiling = Omit<Extract<Listed, { kind: "class-over-ceiling" }>, "kind"> &
  { readonly kind: "unwritten-over-ceiling"; readonly id: string };

/** the evidence listed by the first derivation */
export type FirstDerivationListing = Listed
  | ({ readonly kind: "pair-cycle" } & PairLimits)
  | { readonly kind: "source-unwritten"; readonly id: string; readonly className: string; readonly proposed: FitClass | null };

/** a constraint that stops the first derivation */
export type FirstDerivationCause = SiteOverCeiling | PairOverCeiling | UnwrittenOverCeiling
  | Extract<Listed, { kind: "pair-out-of-order" | "below-floor" | "class-over-ceiling" }>;

/** the consistent replacement, or the causes that would prevent it */
export type FirstDerivationResult = { readonly status: "stopped"; readonly causes: readonly FirstDerivationCause[]; readonly listed: readonly FirstDerivationListing[] } | {
  readonly status: "ready";
  readonly factors: PlatformFactors;
  readonly classes: Readonly<Record<string, number>>;
  readonly writes: readonly ClassRaise[];
  readonly hookClass: string | null;
  readonly unwritten: readonly { readonly id: string; readonly className: string }[];
  readonly listed: readonly FirstDerivationListing[];
};

interface Rung {
  readonly to: FitClass;
  readonly limits: PlatformLimits;
}

function fittedFactors({ cases, settings }: FirstDerivationInput): { factors: PlatformFactors; listed: Listed[] } {
  const fits = fitFactors(cases, settings);
  const listed: Listed[] = [];
  const choose = (platform: FactorPlatform): number => {
    const fit = fits[platform];
    if (fit.status === "fitted") return Math.max(1, fit.factor);
    listed.push({ kind: "factor-rejected", platform, computed: fit.computed, kept: 1 });
    return 1;
  };
  return { factors: { linux: choose("linux"), win32: choose("win32"), darwin: choose("darwin") }, listed };
}

function interimClassMs({ classes }: TimeLimitTable, { id, className }: FirstDerivationSite): number {
  const value = classes[className];
  if (value === undefined || !Object.hasOwn(classes, className)) {
    throw new Error(`Time-limit site ${id} names unknown class ${className}. Restore the class and retry.`);
  }
  return value;
}

function ladderFor({ table, sites, settings: { classRatio, ceilingMs } }: FirstDerivationInput,
  factors: PlatformFactors): Rung[] {
  checkTable(table);
  const bottomMs = sites.reduce((bottom, site) => Math.min(bottom, interimClassMs(table, site)), Infinity);
  const ladder: Rung[] = [];
  for (let step = 0; ; step += 1) {
    const linuxMs = ladderValue(bottomMs, classRatio, step);
    if (linuxMs > ceilingMs || !Number.isFinite(linuxMs)) return ladder;
    if (linuxMs === ladder.at(-1)?.to.linuxMs) continue;
    const name = `derived${linuxMs}ms`;
    const limits = limitsOf({ classes: { [name]: linuxMs }, factors }, name);
    if (platforms.some(platform => limits[platform] > ceilingMs)) return ladder;
    ladder.push({ to: { name, linuxMs, added: true }, limits });
  }
}

function requiring(ladder: readonly Rung[], bounds: Readonly<Partial<PlatformLimits>>): number {
  const rank = ladder.findIndex(({ limits }) => platforms.every(platform => limits[platform] >= (bounds[platform] ?? 0)));
  return rank < 0 ? ladder.length : rank;
}

function ceilingCauses(id: string, rule: SiteOverCeiling["rule"], bounds: Readonly<Partial<PlatformLimits>>,
  highest: Rung | undefined, ceilingMs: number): SiteOverCeiling[] {
  return platforms.flatMap(platform => {
    const requiredMs = bounds[platform];
    const highestMs = highest?.limits[platform] ?? null;
    return requiredMs === undefined || (highestMs !== null && requiredMs <= highestMs) ? []
      : [{ kind: "site-over-ceiling", id, rule, platform, requiredMs, highestMs, ceilingMs }];
  });
}

interface Sizing {
  readonly ceilingSamples: CeilingSamples;
  readonly ladder: readonly Rung[];
  readonly passes: ReadonlyMap<string, SlowestPasses>;
  readonly margin: number;
}

interface SampleNeed {
  readonly rank: number;
  readonly outcome: "fits" | "too-slow";
  readonly to: FitClass;
  readonly decidedBy: DecidingSample;
}

function sampleNeed(site: LimitDeclaration, { ladder, passes, margin }: Sizing): SampleNeed | undefined {
  let chosen: SampleNeed | undefined;
  for (const { platform, slowest } of sampledPlatforms(site, passes)) {
    const fit = ladder.findIndex(({ limits }) => coversSample(limits[platform], slowest.sample.durationMs, margin));
    const rank = fit < 0 ? ladder.length - 1 : fit;
    const rung = ladder[rank];
    if (rung === undefined) continue;
    const limitMs = rung.limits[platform];
    const outcome = fit < 0 ? "too-slow" : "fits";
    const need = { rank, outcome, to: rung.to, decidedBy: { platform, ...slowest, limitMs } } as const;
    if (chosen === undefined || (chosen.outcome === "fits" && (outcome === "too-slow" || rank > chosen.rank))) {
      chosen = need;
    }
  }
  return chosen;
}

function isHookDefault(site: FirstDerivationSite): boolean {
  return site.kind === "default" && site.option === "hookTimeout";
}

interface Decision {
  readonly site: FirstDerivationSite;
  readonly choice: { rank: number };
  readonly interim: PlatformLimits;
  readonly sample: SampleNeed | undefined;
}

function classDecisions({ sites, table, hookBound }: FirstDerivationInput, sizing: Sizing, factors: PlatformFactors): Decision[] {
  const { ladder } = sizing;
  const hook = { rank: requiring(ladder, hookBound) };
  return sites.map(site => {
    const sample = site.kind === "case" || site.kind === "suite" ? sampleNeed(site, sizing) : undefined;
    const rank = Math.max(requiring(ladder, site.today), requiring(ladder, site.floors ?? {}), sample?.rank ?? 0);
    const nominal = limitsOf(table, site.className);
    const next = limitsOf({ classes: table.classes, factors }, site.className);
    // a withheld nested call still applies its Windows multiplier after the class function rounds
    const interim = { ...next, win32: next.win32 * (site.today.win32 / nominal.win32) };
    if (!isHookDefault(site)) return { site, choice: { rank }, interim, sample };
    hook.rank = Math.max(hook.rank, rank);
    return { site, choice: hook, interim, sample };
  });
}

function sampleListings({ site, choice, sample, interim }: Decision, sizing: Sizing, kept: boolean): Listed[] {
  const { id, className } = site;
  const highest = sizing.ladder.at(-1);
  if (sample?.outcome === "too-slow" && highest !== undefined) {
    return casesPastCeiling(site.cases, highest.limits, sizing.ceilingSamples).map(item => ({
      ...item, kind: "too-slow", id, className, raised: !kept && sizing.ladder[choice.rank] !== undefined, highest: highest.to,
    }));
  }
  if (site.kind !== "default" || site.option !== "testTimeout") return [];
  return site.cases.flatMap(key => {
    const declaration = { ...site, cases: [key] };
    const need = sampleNeed(declaration, sizing);
    if (need === undefined) return [];
    const covered = kept ? sampledPlatforms(declaration, sizing.passes).every(({ platform, slowest }) =>
      coversSample(interim[platform], slowest.sample.durationMs, sizing.margin)) : need.rank <= choice.rank;
    if (need.outcome === "fits" && covered) return [];
    return [{ kind: "default-case", id, className, case: key, outcome: need.outcome,
      needs: need.to, decidedBy: need.decidedBy,
      ...need.outcome === "too-slow" && highest !== undefined
        ? { ceiling: sizing.ceilingSamples(key, highest.limits) } : {} }];
  });
}

function siteCauses({ sites, hookBound, settings: { ceilingMs } }: FirstDerivationInput,
  highest: Rung | undefined): SiteOverCeiling[] {
  return sites.flatMap(site => [
    ...ceilingCauses(site.id, "today", site.today, highest, ceilingMs),
    ...ceilingCauses(site.id, "floor", site.floors ?? {}, highest, ceilingMs),
    ...isHookDefault(site) ? ceilingCauses(site.id, "hook", hookBound, highest, ceilingMs) : [],
  ]);
}

type Side = Decision | Exclude<PairSide, string>;

interface Pair {
  readonly outer: Side;
  readonly inner: Side;
  readonly platforms: readonly FactorPlatform[];
}

function pairsOf(pairs: readonly OrderedLimitPair[], decisions: readonly Decision[]): Pair[] {
  const byId = new Map(decisions.map(decision => [decision.site.id, decision]));
  const resolve = (side: PairSide): Side => {
    if (typeof side !== "string") return side;
    const decision = byId.get(side);
    if (decision === undefined) throw new Error(`Time-limit pair names unknown site ${side}. Repair the pair and retry.`);
    return decision;
  };
  return pairs.map(({ outer, inner, platforms: selected }) =>
    ({ outer: resolve(outer), inner: resolve(inner), platforms: selected ?? platforms }));
}

function sideId(side: Side): string {
  return "site" in side ? side.site.id : side.fixed;
}

type LimitOf = (side: Side, platform: FactorPlatform) => number | undefined;

function pairValues({ outer, inner, platforms: selected }: Pair, limit: LimitOf): PairLimits[] {
  return selected.flatMap(platform => {
    const outerMs = limit(outer, platform);
    const innerMs = limit(inner, platform);
    return outerMs === undefined || innerMs === undefined ? []
      : [{ outer: sideId(outer), inner: sideId(inner), platform, outerMs, innerMs }];
  });
}

function outOfOrder(pair: Pair, limit: LimitOf): PairOutOfOrder[] {
  return pairValues(pair, limit).filter(({ outerMs, innerMs }) => outerMs <= innerMs)
    .map(values => ({ kind: "pair-out-of-order", ...values }));
}

// hook defaults share a choice, so a path between two of them is a cycle even if their site IDs differ
function cyclic({ outer, inner }: Pair, pairs: readonly Pair[]): boolean {
  if (!("choice" in outer) || !("choice" in inner)) return false;
  const seen = new Set<Decision["choice"]>();
  const pending = [inner.choice];
  for (const choice of pending) {
    if (choice === outer.choice) return true;
    if (seen.has(choice)) continue;
    seen.add(choice);
    for (const edge of pairs) {
      if ("choice" in edge.outer && edge.outer.choice === choice && "choice" in edge.inner) pending.push(edge.inner.choice);
    }
  }
  return false;
}

function pairRank({ inner, platforms: selected }: Pair, ladder: readonly Rung[], unwritten: ReadonlySet<string>): number {
  if ("choice" in inner && !unwritten.has(inner.site.id)) return Math.min(ladder.length, inner.choice.rank + 1);
  const rank = ladder.findIndex(({ limits }) =>
    selected.every(platform => limits[platform] > ("interim" in inner ? inner.interim[platform] : inner.ms)));
  return rank < 0 ? ladder.length : rank;
}

function finalLimit(ladder: readonly Rung[], unwritten: ReadonlySet<string>): LimitOf {
  return (side, platform) => {
    if ("ms" in side) return side.ms;
    if (unwritten.has(side.site.id)) return side.interim[platform];
    return ladder[side.choice.rank]?.limits[platform];
  };
}

type ClassedOuter = Pair & { readonly outer: Decision };

function moveOuters(active: readonly ClassedOuter[], ladder: readonly Rung[], unwritten: ReadonlySet<string>): void {
  // each pass only moves targets up, and the first unavailable rung bounds even an over-ceiling chain
  let moved: boolean;
  do {
    moved = false;
    for (const pair of active) {
      const rank = pairRank(pair, ladder, unwritten);
      if (rank <= pair.outer.choice.rank) continue;
      pair.outer.choice.rank = rank;
      moved = true;
    }
  } while (moved);
}

function settlePairs(pairs: readonly Pair[], decisions: readonly Decision[], ladder: readonly Rung[], ceilingMs: number): {
  unwritten: ReadonlySet<string>; listed: FirstDerivationListing[]; causes: FirstDerivationCause[];
} {
  const unwritten = new Set<string>();
  const listed: FirstDerivationListing[] = [];
  const limit = finalLimit(ladder, unwritten);
  const initial = new Map(decisions.map(({ choice }) => [choice, choice.rank]));
  const cycles = pairs.filter(pair => cyclic(pair, pairs));
  for (const pair of cycles) {
    const values = pairValues(pair, (side, platform) =>
      "interim" in side ? ladder[side.choice.rank]?.limits[platform] ?? side.interim[platform] : side.ms);
    listed.push(...values.map(entry => ({ kind: "pair-cycle" as const, ...entry })));
    unwritten.add(sideId(pair.outer));
    unwritten.add(sideId(pair.inner));
  }

  const refuseFixedOuters = (): boolean => {
    const before = unwritten.size;
    for (const pair of pairs) {
      if (!("ms" in pair.outer) || !("choice" in pair.inner) || unwritten.has(pair.inner.site.id)) continue;
      const violations = outOfOrder(pair, limit);
      if (violations.length === 0) continue;
      listed.push(...violations);
      unwritten.add(pair.inner.site.id);
    }
    return unwritten.size > before;
  };

  refuseFixedOuters();
  let active: ClassedOuter[];
  do {
    for (const [choice, rank] of initial) choice.rank = rank;
    active = pairs.filter((pair): pair is ClassedOuter => "choice" in pair.outer && !unwritten.has(pair.outer.site.id));
    moveOuters(active, ladder, unwritten);
  } while (refuseFixedOuters());

  const highest = ladder.at(-1);
  const causes = active.flatMap((pair): PairOverCeiling[] => pairRank(pair, ladder, unwritten) < ladder.length ? []
    : pair.platforms.map(platform => ({ kind: "pair-over-ceiling", outer: sideId(pair.outer), inner: sideId(pair.inner),
      platform, innerMs: limit(pair.inner, platform) ?? null, highestMs: highest?.limits[platform] ?? null, ceilingMs })));
  return { unwritten, listed, causes };
}

function retainedBreaches(retained: readonly Decision[], interim: TimeLimitTable, ceilingMs: number): FirstDerivationCause[] {
  const checked = new Set<string>();
  const causes: FirstDerivationCause[] = [];
  for (const { site: { id, className, floors, today }, interim: effective } of retained) {
    const base = limitsOf(interim, className);
    for (const platform of platforms) {
      const floorMs = floors?.[platform];
      const writtenMs = effective[platform];
      if (!checked.has(className) && base[platform] > ceilingMs) {
        causes.push({ kind: "class-over-ceiling", className, platform, limitMs: base[platform], ceilingMs });
      }
      if (writtenMs > ceilingMs && writtenMs !== base[platform]) {
        causes.push({ kind: "unwritten-over-ceiling", id, className, platform, limitMs: writtenMs, ceilingMs });
      }
      if (floorMs !== undefined && writtenMs < floorMs) {
        causes.push({ kind: "below-floor", id, platform, floorMs, currentMs: today[platform], writtenMs });
      }
    }
    checked.add(className);
  }
  return causes;
}

function tableClasses(ladder: readonly Rung[], writes: readonly ClassRaise[], retained: readonly Decision[],
  { table, sourceEdits }: FirstDerivationInput): Record<string, number> {
  const placed = (sourceEdits?.placedDefaultClasses ?? []).map(name => {
    const rung = ladder.find(({ to }) => to.name === name);
    if (rung === undefined) throw new Error(`A source edit names ${name}, which is outside the first derivation's ladder.`);
    return rung.to;
  });
  const highest = [...writes.map(({ to }) => to), ...placed].reduce((max, { linuxMs }) => Math.max(max, linuxMs), 0);
  const prefix = ladder.filter(({ to }) => to.linuxMs <= highest).map(({ to }) => [to.name, to.linuxMs] as const);
  const interim = retained.map(({ site }) => [site.className, interimClassMs(table, site)] as const);
  return Object.fromEntries([...prefix, ...interim]);
}

/** choose the fresh ladder and smallest classes that meet the first derivation's constraints */
export function planFirstDerivation(input: FirstDerivationInput): FirstDerivationResult {
  const { factors, listed } = fittedFactors(input);
  const { ceilingMs, margin } = input.settings;
  const ladder = ladderFor(input, factors);
  const sites = [...input.sites].sort((left, right) => compareText(left.id, right.id));
  const sizing = { ladder, passes: slowestPasses(input.cases), margin,
    ceilingSamples: ceilingSamples(input.cases, margin) };
  const decisions = classDecisions({ ...input, sites }, sizing, factors);
  const pairs = pairsOf(input.pairs, decisions);
  const ordered = settlePairs(pairs, decisions, ladder, ceilingMs);
  const refused = input.sourceEdits?.unwritten ?? new Set<string>();
  // source refusals change what will be checked, since any other accepted edit already has its chosen class
  const unwrittenIds = new Set([...ordered.unwritten, ...refused]);
  const retained = decisions.filter(({ site }) => unwrittenIds.has(site.id));
  const limit = finalLimit(ladder, unwrittenIds);
  const causes = [
    ...siteCauses({ ...input, sites }, ladder.at(-1)),
    ...ordered.causes,
    ...retainedBreaches(retained, { classes: input.table.classes, factors }, ceilingMs),
    ...pairs.flatMap(pair => outOfOrder(pair, limit)),
  ];
  const listings: FirstDerivationListing[] = [
    ...listed, ...ordered.listed,
    ...decisions.flatMap(decision => sampleListings(decision, sizing, unwrittenIds.has(decision.site.id))),
    ...retained.filter(({ site }) => refused.has(site.id)).map(({ site, choice }) =>
      ({ kind: "source-unwritten" as const, id: site.id, className: site.className, proposed: ladder[choice.rank]?.to ?? null })),
  ];
  if (causes.length > 0) return { status: "stopped", causes, listed: listings };
  const writes = decisions.flatMap(({ site: { id, className: from }, choice }) => {
    const rung = ladder[choice.rank];
    return rung === undefined || unwrittenIds.has(id) ? [] : [{ id, from, to: rung.to }];
  });
  const unwritten = retained.map(({ site: { id, className } }) => ({ id, className }));
  const hook = decisions.find(({ site }) => isHookDefault(site) && !unwrittenIds.has(site.id));
  const hookClass = hook === undefined ? null : ladder[hook.choice.rank]?.to.name ?? null;
  return { status: "ready", factors, classes: tableClasses(ladder, writes, retained, input),
    writes, hookClass, unwritten, listed: listings };
}
