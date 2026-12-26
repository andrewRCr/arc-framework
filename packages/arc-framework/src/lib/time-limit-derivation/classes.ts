/** choose the class each declaration's slowest passing samples need on every platform, adding classes above the top */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { checkFitSettings, compareText, coversSample, ladderValue, type FactorPlatform,
  type TimeLimitFitSettings } from "./arithmetic.js";
import { FIT_PLATFORMS as platforms, limitsOf, type PlatformLimits } from "./limits.js";
import type { CaseSamples } from "./samples.js";
import { caseKey, keepSlowest, slowestPasses, type CaseKey, type SlowestPass, type SlowestPasses } from "./slowest.js";

/** where a limit is declared: a case's or suite's own call, a project default, a helper or a hook */
export type DeclarationKind = "case" | "suite" | "default" | "helper" | "hook";

/** a declaration that names a class, with the cases mapped to it */
export interface LimitDeclaration {
  readonly id: string;
  readonly kind: DeclarationKind;
  /** the class it names now */
  readonly className: string;
  readonly cases: readonly CaseKey[];
  /** by platform, the effective limit in milliseconds no lowering may take it below */
  readonly floors?: Readonly<Partial<Record<FactorPlatform, number>>>;
}

/** a classed declaration ID or a fixed limit's binding ID and source value in milliseconds */
export type PairSide = string | { readonly fixed: string; readonly ms: number };

/** two limits a test needs in order, the outer's effective value above the inner's */
export interface OrderedLimitPair {
  readonly outer: PairSide;
  readonly inner: PairSide;
  /** the platforms that must keep the order, every fit platform when omitted */
  readonly platforms?: readonly FactorPlatform[];
}

/** what the class fit reads */
export interface ClassFitInput {
  readonly cases: readonly CaseSamples[];
  /** the classes to choose among and the factors their effective limits are taken under */
  readonly table: TimeLimitTable;
  readonly settings: TimeLimitFitSettings;
  readonly declarations: readonly LimitDeclaration[];
  /** name a class added above the table's top class from its Linux value */
  readonly nameClass: (linuxMs: number) => string;
}

/** a class a declaration can take, and whether the fit adds it above the table's top class */
export interface FitClass {
  readonly name: string;
  readonly linuxMs: number;
  readonly added: boolean;
}

/** the slowest passing sample on the platform that decided a declaration's class, with that class's limit there */
export interface DecidingSample extends SlowestPass {
  readonly platform: FactorPlatform;
  readonly limitMs: number;
}

/** the class a declaration's samples need, or the highest the ceiling allows when no class within it covers them */
export type ClassNeed = { readonly id: string } & (
  | { readonly outcome: "unsampled" }
  | { readonly outcome: "fits"; readonly class: FitClass; readonly decidedBy: DecidingSample }
  | { readonly outcome: "too-slow"; readonly highest: FitClass; readonly decidedBy: DecidingSample }
);

// a ladder class has no name until a declaration takes it
interface Candidate {
  readonly name?: string;
  readonly linuxMs: number;
  readonly limits: PlatformLimits;
}

interface Sampled {
  readonly platform: FactorPlatform;
  readonly slowest: SlowestPass;
}

/** the classes within the ceiling on every platform: the table's ascending by value, then the ladder's above its top */
interface Choices {
  readonly candidates: readonly Candidate[];
  /** the last class whose effective limit on every platform stays within the ceiling */
  readonly highest: Candidate | undefined;
  readonly ceilingMs: number;
  readonly named: (candidate: Candidate) => FitClass;
}

interface Need {
  readonly entry: Sampled;
  readonly candidate: Candidate;
}

/** refuse a table with no class, or with a class or factor that is not finite and above zero */
export function checkTable({ classes, factors }: TimeLimitTable): void {
  // a class or factor of 0 or less, or not finite, would keep the ladder from ever passing the ceiling
  const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
  const remedy = "and retry.";
  if (Object.keys(classes).length === 0) throw new Error(`The time-limit table holds no class. Add its classes ${remedy}`);
  for (const [name, value] of Object.entries(classes)) {
    if (!positive(value)) {
      throw new Error(`Time-limit class ${name} is ${value} ms. Set it to a finite number of milliseconds above 0 ${remedy}`);
    }
  }
  for (const [platform, factor] of Object.entries(factors)) {
    if (!positive(factor)) throw new Error(`Time-limit factor ${platform} is ${factor}. Set it to a finite multiplier above 0 ${remedy}`);
  }
}

function tableClasses(table: TimeLimitTable): Candidate[] {
  return Object.entries(table.classes).sort(([leftName, left], [rightName, right]) =>
    left - right || compareText(leftName, rightName)).map(([name, linuxMs]) => ({ name, linuxMs, limits: limitsOf(table, name) }));
}

// a ladder class's limits come from the runtime's own function, through a table holding only that class
function ladderClasses({ factors }: TimeLimitTable, { classRatio, ceilingMs }: TimeLimitFitSettings,
  bottomMs: number, topMs: number): Candidate[] {
  const added: Candidate[] = [];
  let belowMs = topMs;
  for (let steps = 1; ; steps += 1) {
    const linuxMs = ladderValue(bottomMs, classRatio, steps);
    if (linuxMs <= belowMs) continue;
    const limits = limitsOf({ classes: { ladder: linuxMs }, factors }, "ladder");
    if (!platforms.every(platform => limits[platform] <= ceilingMs)) return added;
    added.push({ linuxMs, limits });
    belowMs = linuxMs;
  }
}

function choices({ table, settings, nameClass }: ClassFitInput): Choices {
  const listed = tableClasses(table);
  const bottom = listed[0]?.linuxMs ?? 0;
  const top = listed.at(-1)?.linuxMs ?? 0;
  const names = new Map<number, string>();
  const { ceilingMs } = settings;
  // a table class above the ceiling on any platform is never taken, so the candidates stop at the highest within it
  const candidates = [...listed, ...ladderClasses(table, settings, bottom, top)].filter(({ limits }) =>
    platforms.every(platform => limits[platform] <= ceilingMs));
  return {
    candidates,
    highest: candidates.at(-1),
    ceilingMs,
    named: ({ name, linuxMs }) => {
      if (name !== undefined) return { name, linuxMs, added: false };
      const known = names.get(linuxMs);
      if (known !== undefined) return { name: known, linuxMs, added: true };
      const added = nameClass(linuxMs);
      if (Object.hasOwn(table.classes, added) || [...names.values()].includes(added)) {
        throw new Error(`The name ${added} for the added ${linuxMs} ms class is taken. Name each added class apart from `
          + "every other class and retry.");
      }
      names.set(linuxMs, added);
      return { name: added, linuxMs, added: true };
    },
  };
}

/** the slowest pass on each platform across the cases at a declaration */
export function sampledPlatforms(declaration: LimitDeclaration, index: ReadonlyMap<string, SlowestPasses>): Sampled[] {
  const slowest: SlowestPasses = {};
  for (const key of declaration.cases) {
    const entry = index.get(caseKey(key));
    for (const platform of platforms) keepSlowest(slowest, platform, entry?.[platform]);
  }
  return platforms.flatMap(platform => {
    const found = slowest[platform];
    return found === undefined ? [] : [{ platform, slowest: found }];
  });
}

function decidedBy({ platform, slowest }: Sampled, candidate: Candidate): DecidingSample {
  return { platform, ...slowest, limitMs: candidate.limits[platform] };
}

function tooSlow(id: string, entry: Sampled, { highest, ceilingMs, named }: Choices): ClassNeed {
  if (highest === undefined) {
    throw new Error(`No time-limit class stays within the ${ceilingMs} ms ceiling on every platform. Raise the ceiling `
      + "setting above the bottom class's effective limits, or check the factors, and retry.");
  }
  return { id, outcome: "too-slow", highest: named(highest), decidedBy: decidedBy(entry, highest) };
}

function decide({ id }: LimitDeclaration, sampled: readonly Sampled[], choices: Choices, margin: number): ClassNeed {
  let decided: Need | undefined;
  for (const entry of sampled) {
    const candidate = choices.candidates.find(({ limits }) =>
      coversSample(limits[entry.platform], entry.slowest.sample.durationMs, margin));
    if (candidate === undefined) return tooSlow(id, entry, choices);
    // the platform needing the highest class decides, the first in platform order among equals
    if (decided === undefined || candidate.linuxMs > decided.candidate.linuxMs) decided = { entry, candidate };
  }
  if (decided === undefined) return { id, outcome: "unsampled" };
  return { id, outcome: "fits", class: choices.named(decided.candidate), decidedBy: decidedBy(decided.entry, decided.candidate) };
}

/** decide each declaration's class from its cases' slowest passes, in declaration ID order */
export function fitClasses(input: ClassFitInput): ClassNeed[] {
  const { cases, settings, declarations } = input;
  checkFitSettings(settings);
  checkTable(input.table);
  const fitted = choices(input);
  const index = slowestPasses(cases);
  return declarations.map(declaration => decide(declaration, sampledPlatforms(declaration, index), fitted,
    settings.margin)).sort((left, right) => compareText(left.id, right.id));
}
