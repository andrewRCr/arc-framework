/** plan the one consistent set of raises the derivation may write, listing every change it withholds */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { checkFitSettings, compareText, type FactorPlatform } from "./arithmetic.js";
import { casesPastCeiling, ceilingSamples, type CeilingSamples } from "./ceiling-cases.js";
import { checkTable, fitClasses, type ClassNeed, type FitClass,
  type LimitDeclaration } from "./classes.js";
import { fitFactors, type PlatformFactor } from "./factors.js";
import { classNamesByValue, factorOf, FIT_PLATFORMS as platforms, limitsOf, wholeLimit,
  type PlatformFactors, type PlatformLimits } from "./limits.js";
import { brokenPairs, orderPairs, pairSideId, type ClassOf, type PlatformPair } from "./pairs.js";
import type { Breach, ClassRaise, Listed, RaiseInput, RaisePlan } from "./plan.js";
import { checkRaisePlan } from "./raise-check.js";
import type { CaseKey } from "./slowest.js";

type Withheld = Extract<Listed, { readonly kind: "raise-withheld" }>;

interface Context {
  readonly input: RaiseInput;
  /** each declaration's class as it stands */
  readonly current: ClassOf;
  /** each pair on each platform where it is in order as the table stands, the only ones a raise must keep in order */
  readonly ordered: readonly PlatformPair[];
  /** each pair on each platform where it is already out of order, which blocks nothing */
  readonly outOfOrder: readonly Listed[];
}

interface FactorChoice {
  readonly factor: number;
  readonly listed?: Listed;
}

// a limit past the ceiling, or not a whole millisecond above zero, which a timer reads as no limit
function limitBreaches(className: string, platform: FactorPlatform, limitMs: number, ceilingMs: number): Breach[] {
  return [
    ...limitMs > ceilingMs ? [{ check: "ceiling", className, platform, limitMs, ceilingMs } as const] : [],
    ...wholeLimit(limitMs) ? [] : [{ check: "whole", className, platform, limitMs } as const],
  ];
}

// the limits a table writes for its classes on a platform that it may not write
function classBreaches(table: TimeLimitTable, platform: FactorPlatform, ceilingMs: number): Breach[] {
  return classNamesByValue(table).flatMap(className =>
    limitBreaches(className, platform, limitsOf(table, className)[platform], ceilingMs));
}

// a table class over the ceiling as the table stands is listed, and blocks every factor raise on its platform
function overCeiling({ input: { table, settings } }: Context): Listed[] {
  return platforms.flatMap(platform => classBreaches(table, platform, settings.ceilingMs)
    .flatMap(breach => breach.check === "ceiling" ? [{ kind: "class-over-ceiling", className: breach.className, platform,
      limitMs: breach.limitMs, ceilingMs: breach.ceilingMs } as const] : []));
}

// the pairs a table and set of classes put out of order, each on its platform
function pairBreaches(table: TimeLimitTable, classOf: ClassOf, ordered: readonly PlatformPair[]): Breach[] {
  return brokenPairs(table, classOf, ordered).map(limits => ({ check: "pair", ...limits }));
}

function chooseFactor({ input: { table, settings }, current, ordered }: Context, platform: FactorPlatform,
  fit: PlatformFactor): FactorChoice {
  const kept = factorOf(table, platform);
  if (fit.status === "rejected") {
    return { factor: kept, listed: { kind: "factor-rejected", platform, computed: fit.computed, kept } };
  }
  if (fit.factor <= kept) return { factor: kept };
  const raised = { classes: table.classes, factors: { ...table.factors, [platform]: fit.factor } };
  const breaches = [...classBreaches(raised, platform, settings.ceilingMs),
    ...pairBreaches(raised, current, ordered.filter(entry => entry.platform === platform))];
  if (breaches.length === 0) return { factor: fit.factor };
  return { factor: kept, listed: { kind: "factor-withheld", platform, fitted: fit.factor, kept, breaches } };
}

function decideFactors(context: Context): { readonly factors: PlatformFactors; readonly listed: readonly Listed[] } {
  const fits = fitFactors(context.input.cases, context.input.settings);
  const choices = { linux: chooseFactor(context, "linux", fits.linux), win32: chooseFactor(context, "win32", fits.win32),
    darwin: chooseFactor(context, "darwin", fits.darwin) };
  return {
    factors: { linux: choices.linux.factor, win32: choices.win32.factor, darwin: choices.darwin.factor },
    listed: Object.values(choices).flatMap(({ listed }) => listed ?? []),
  };
}

// refuse a declaration or pair the plan cannot resolve, beside the settings and table the fit refuses
function declarationsOf({ table, settings, declarations, pairs }: RaiseInput): Map<string, LimitDeclaration> {
  checkFitSettings(settings);
  // before any raise, which could otherwise replace a factor the table cannot hold
  checkTable(table);
  const declared = new Map<string, LimitDeclaration>();
  for (const declaration of declarations) {
    const { id, className } = declaration;
    if (declared.has(id)) throw new Error(`Time-limit declaration ID ${id} is given twice. Give each its own ID and retry.`);
    if (!Object.hasOwn(table.classes, className)) {
      throw new Error(`Time-limit declaration ${id} names class ${className}, which the table does not hold. Name a class `
        + "the table holds and retry.");
    }
    declared.set(id, declaration);
  }
  for (const { outer, inner } of pairs) {
    const missing = [outer, inner].find(side => typeof side === "string" && !declared.has(side));
    if (typeof missing === "string") {
      throw new Error(`Time-limit pair ${pairSideId(outer)} over ${pairSideId(inner)} names no declaration ${missing}. `
        + "Pair only declarations the fit is given and retry.");
    }
  }
  return declared;
}

function context(input: RaiseInput): Context {
  const declared = declarationsOf(input);
  const current = (id: string): string => {
    const found = declared.get(id);
    if (found === undefined) throw new Error(`No time-limit declaration ${id}.`);
    return found.className;
  };
  const { ordered, outOfOrder } = orderPairs(input.table, current, input.pairs);
  return { input, current, ordered, outOfOrder: outOfOrder.map(limits => ({ kind: "pair-out-of-order", ...limits })) };
}

// what the class fit sizes: a case's or suite's declaration whole, and each case of a project default on its own
interface Sized {
  readonly declaration: LimitDeclaration;
  readonly case?: CaseKey;
}

// a case or suite declaration no class within the ceiling covers
type TooSlow = Omit<Extract<Listed, { kind: "too-slow" }>, "kind" | "raised">;

interface Ceiling {
  readonly limits: (highest: FitClass) => PlatformLimits;
  readonly evidence: CeilingSamples;
}

interface ClassDecisions {
  readonly proposed: readonly ClassRaise[];
  readonly tooSlow: readonly TooSlow[];
  readonly listed: readonly Listed[];
}

// each entry under an ID no two share, since a default's cases are sized apart from every declaration
function sizing(declarations: readonly LimitDeclaration[]): Map<string, Sized> {
  const sized = new Map<string, Sized>();
  for (const declaration of declarations) {
    // a helper's or hook's class is a reviewed input, never sized
    if (declaration.kind === "case" || declaration.kind === "suite") sized.set(JSON.stringify([declaration.id]), { declaration });
    if (declaration.kind !== "default") continue;
    for (const key of declaration.cases) {
      sized.set(JSON.stringify([declaration.id, key.file, key.fullName]), { declaration, case: key });
    }
  }
  return sized;
}

// a raise only ever moves a declaration to a class whose Linux value is above its own, and a default never rises
function decide({ declaration, case: key }: Sized, need: ClassNeed, linuxMs: number, ceiling: Ceiling): ClassDecisions {
  const { id, className } = declaration;
  if (need.outcome === "unsampled") return { proposed: [], tooSlow: [], listed: [] };
  // a declaration too slow for the ceiling takes the highest class it allows, the one raise that does not cover
  const needs = need.outcome === "fits" ? need.class : need.highest;
  const { decidedBy } = need;
  if (key !== undefined) {
    // a default's case too slow for the ceiling is reported even where the default already has the highest class
    if (need.outcome === "fits" && needs.linuxMs <= linuxMs) return { proposed: [], tooSlow: [], listed: [] };
    return { proposed: [], tooSlow: [], listed: [{ kind: "default-case", id, case: key, className, outcome: need.outcome,
      needs, decidedBy, ...need.outcome === "fits" ? {} : { ceiling: ceiling.evidence(key, ceiling.limits(needs)) } }] };
  }
  const tooSlow = need.outcome === "too-slow"
    ? casesPastCeiling(declaration.cases, ceiling.limits(needs), ceiling.evidence).map(item => ({
      ...item, id, className, highest: needs,
    })) : [];
  return { proposed: needs.linuxMs > linuxMs ? [{ id, from: className, to: needs }] : [], tooSlow, listed: [] };
}

function decideClasses({ input }: Context, written: TimeLimitTable): ClassDecisions {
  const sized = sizing(input.declarations);
  const ceiling: Ceiling = {
    limits: ({ name, linuxMs }) => limitsOf({ classes: { [name]: linuxMs }, factors: written.factors }, name),
    evidence: ceilingSamples(input.cases, input.settings.margin),
  };
  const entries = [...sized].map(([id, { declaration, case: key }]) =>
    ({ ...declaration, id, cases: key === undefined ? declaration.cases : [key] }));
  const decisions = fitClasses({ ...input, table: written, declarations: entries }).flatMap(need => {
    const entry = sized.get(need.id);
    return entry === undefined ? [] : [decide(entry, need, input.table.classes[entry.declaration.className] ?? 0, ceiling)];
  });
  return { proposed: decisions.flatMap(({ proposed }) => proposed), tooSlow: decisions.flatMap(({ tooSlow }) => tooSlow),
    listed: decisions.flatMap(({ listed }) => listed) };
}

// an added class is written only when a written raise takes it
function addedClasses(raises: readonly ClassRaise[]): FitClass[] {
  const added = new Map<string, FitClass>();
  for (const { to } of raises) if (to.added) added.set(to.name, to);
  return [...added.values()].sort((left, right) => left.linuxMs - right.linuxMs || compareText(left.name, right.name));
}

// the written table with every class the raises add, so each raise's limits come from the one table
function withAdded(written: TimeLimitTable, raises: readonly ClassRaise[]): TimeLimitTable {
  const added = Object.fromEntries(addedClasses(raises).map(({ name, linuxMs }) => [name, linuxMs]));
  return { classes: { ...written.classes, ...added }, factors: written.factors };
}

interface Kept {
  readonly kept: readonly ClassRaise[];
  readonly listed: readonly Withheld[];
}

function keepPairsInOrder({ current, ordered }: Context, table: TimeLimitTable, proposed: readonly ClassRaise[]): Kept {
  const byInner = new Map<string, PlatformPair[]>();
  for (const entry of ordered) {
    const { inner } = entry.pair;
    if (typeof inner === "string") byInner.set(inner, [...byInner.get(inner) ?? [], entry]);
  }
  const classesOf = (raises: readonly ClassRaise[]): ReadonlyMap<string, string> =>
    new Map(raises.map(({ id, to }) => [id, to.name]));
  // the pairs a raise breaks where it is the inner, beside the other raises in effect
  const breaches = ({ id: inner, to }: ClassRaise, raised: ReadonlyMap<string, string>): Breach[] =>
    pairBreaches(table, id => (id === inner ? to.name : raised.get(id)) ?? current(id), byInner.get(inner) ?? []);
  const round = (raises: readonly ClassRaise[]): readonly ClassRaise[] => {
    const raised = classesOf(raises);
    return raises.filter(raise => breaches(raise, raised).length === 0);
  };
  // withholding a raise lowers its limit back to the current one, which can break a pair where it is the outer, so
  // rounds repeat; each keeps a subset of the last, and they end at the first round that withholds nothing
  let kept = proposed;
  let next = round(kept);
  while (next.length < kept.length) {
    kept = next;
    next = round(kept);
  }
  // each withheld raise names the pairs it breaks beside the raises kept, whatever round withheld it
  const raised = classesOf(kept);
  const listed = proposed.filter(raise => !kept.includes(raise)).map((raise): Withheld => ({ kind: "raise-withheld",
    ...raise, breaches: breaches(raise, raised) }));
  return { kept, listed };
}

// a raise whose class would write a limit past the ceiling or not whole on some platform is withheld
function keepWholeLimits({ input: { settings } }: Context, table: TimeLimitTable, proposed: readonly ClassRaise[]): Kept {
  const checked = proposed.map(raise => ({ raise, breaches: platforms.flatMap(platform =>
    limitBreaches(raise.to.name, platform, limitsOf(table, raise.to.name)[platform], settings.ceilingMs)) }));
  return {
    kept: checked.flatMap(({ raise, breaches }) => breaches.length === 0 ? [raise] : []),
    listed: checked.flatMap(({ raise, breaches }): Withheld[] => breaches.length === 0 ? []
      : [{ kind: "raise-withheld", ...raise, breaches }]),
  };
}

// raising cannot take a limit below a floor, so a declaration below one after the raises was already below it
function belowFloors({ input }: Context, table: TimeLimitTable, raises: readonly ClassRaise[]): Listed[] {
  const raised = new Map(raises.map(({ id, to }) => [id, to.name]));
  const declarations = [...input.declarations].sort((left, right) => compareText(left.id, right.id));
  return declarations.flatMap(({ id, className, floors = {} }) => platforms.flatMap(platform => {
    const floorMs = floors[platform];
    if (floorMs === undefined) return [];
    const writtenMs = limitsOf(table, raised.get(id) ?? className)[platform];
    const currentMs = limitsOf(input.table, className)[platform];
    return writtenMs < floorMs ? [{ kind: "below-floor", id, platform, floorMs, currentMs, writtenMs } as const] : [];
  }));
}

/** decide the factors and classes to raise from the samples, and list what cannot be written */
export function planRaises(input: RaiseInput): RaisePlan {
  const shared = context(input);
  const factorDecisions = decideFactors(shared);
  const { factors } = factorDecisions;
  // every class is decided under the factors to be written
  const written = { classes: input.table.classes, factors: { ...input.table.factors, ...factors } };
  const classDecisions = decideClasses(shared, written);
  const proposed = [...classDecisions.proposed].sort((left, right) => compareText(left.id, right.id));
  const table = withAdded(written, proposed);
  const whole = keepWholeLimits(shared, table, proposed);
  const ordered = keepPairsInOrder(shared, table, whole.kept);
  const raises = ordered.kept;
  const withheld = [...whole.listed, ...ordered.listed].sort((left, right) => compareText(left.id, right.id));
  const tooSlow = classDecisions.tooSlow.map((entry): Listed => ({ kind: "too-slow", ...entry,
    raised: raises.some(({ id }) => id === entry.id) }));
  const plan = { factors, added: addedClasses(raises), raises, listed: [...overCeiling(shared), ...shared.outOfOrder,
    ...factorDecisions.listed, ...withheld, ...classDecisions.listed, ...tooSlow, ...belowFloors(shared, table, raises)] };
  // a plan that fails its check is a defect in the plan, not in the input, so it is refused, never listed
  checkRaisePlan(input, plan);
  return plan;
}
