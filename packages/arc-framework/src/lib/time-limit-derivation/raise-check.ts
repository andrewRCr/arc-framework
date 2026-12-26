/** check a raise plan against its input, refusing one that breaks what every write must keep */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { checkFitSettings, coversSample, type FactorPlatform } from "./arithmetic.js";
import { classNamesByValue, factorOf, FIT_PLATFORMS as platforms, limitsOf, wholeLimit } from "./limits.js";
import { orderPairs, pairLimits, type ClassOf } from "./pairs.js";
import type { ClassRaise, RaiseInput, RaisePlan } from "./plan.js";
import { caseKey, slowestPasses } from "./slowest.js";

const remedy = "This is a defect in the fit, not in its input. Keep the table as it stands and report the fit's input "
  + "with this message.";

function refuse(problem: string): never {
  throw new Error(`The time-limit raise plan ${problem}. ${remedy}`);
}

function checkLimit(subject: string, platform: FactorPlatform, limitMs: number, ceilingMs: number): void {
  if (limitMs > ceilingMs) refuse(`gives ${subject} ${limitMs} ms on ${platform}, past the ${ceilingMs} ms ceiling`);
  if (!wholeLimit(limitMs)) refuse(`gives ${subject} ${limitMs} ms on ${platform}, which is not a whole millisecond above 0`);
}

// every limit the plan writes: each raise's class and each added class everywhere, and every class where a factor changes
function checkWrites({ table, settings: { ceilingMs } }: RaiseInput, plan: RaisePlan, written: TimeLimitTable): void {
  for (const { id, to } of plan.raises) {
    const limits = limitsOf(written, to.name);
    for (const platform of platforms) checkLimit(id, platform, limits[platform], ceilingMs);
  }
  const changed = platforms.filter(platform => plan.factors[platform] !== factorOf(table, platform));
  for (const name of classNamesByValue(written)) {
    const limits = limitsOf(written, name);
    const added = plan.added.some(added => added.name === name);
    for (const platform of added ? platforms : changed) checkLimit(`class ${name}`, platform, limits[platform], ceilingMs);
  }
}

// a declaration too slow for the ceiling takes the highest class it allows, the one raise that does not cover
function listedTooSlow({ listed }: RaisePlan, { id, to }: ClassRaise): boolean {
  return listed.some(item => item.kind === "too-slow" && item.id === id && item.raised && item.highest.name === to.name);
}

function checkCovering({ cases, settings: { margin }, declarations }: RaiseInput, plan: RaisePlan,
  written: TimeLimitTable): void {
  const index = slowestPasses(cases);
  for (const raise of plan.raises) {
    const declaration = declarations.find(({ id }) => id === raise.id) ?? refuse(`raises ${raise.id}, no declaration given`);
    if (listedTooSlow(plan, raise)) continue;
    const limits = limitsOf(written, raise.to.name);
    const passes = declaration.cases.flatMap(key => platforms.flatMap(platform => {
      const pass = index.get(caseKey(key))?.[platform];
      return pass === undefined ? [] : [{ platform, durationMs: pass.sample.durationMs }];
    }));
    for (const { platform, durationMs } of passes) {
      if (coversSample(limits[platform], durationMs, margin)) continue;
      refuse(`gives ${raise.id} ${limits[platform]} ms on ${platform}, short of its ${durationMs} ms pass with the ${margin} margin`);
    }
  }
}

// a pair already out of order is listed, so only the pairs in order as the table stands must stay so
function checkPairs({ table, pairs }: RaiseInput, written: TimeLimitTable, current: ClassOf, classOf: ClassOf): void {
  for (const entry of orderPairs(table, current, pairs).ordered) {
    const { outer, inner, platform, outerMs, innerMs } = pairLimits(written, classOf, entry);
    if (outerMs <= innerMs) refuse(`puts ${inner} at ${innerMs} ms on ${platform}, not below ${outer}'s ${outerMs} ms`);
  }
}

// a declaration already below its floor is listed, so only the floors met as the table stands must stay met
function checkFloors({ table, declarations }: RaiseInput, written: TimeLimitTable, classOf: ClassOf): void {
  for (const { id, className, floors = {} } of declarations) {
    const before = limitsOf(table, className);
    const after = limitsOf(written, classOf(id));
    for (const platform of platforms) {
      const floorMs = floors[platform];
      if (floorMs === undefined || before[platform] < floorMs || after[platform] >= floorMs) continue;
      refuse(`puts ${id} at ${after[platform]} ms on ${platform}, below its ${floorMs} ms floor`);
    }
  }
}

/**
 * refuse settings the fit refuses, and a plan whose raises fall short of their samples or break the ceiling, a whole
 * millisecond, a pair or a floor
 */
export function checkRaisePlan(input: RaiseInput, plan: RaisePlan): void {
  checkFitSettings(input.settings);
  const { table, declarations } = input;
  const added = Object.fromEntries(plan.added.map(({ name, linuxMs }) => [name, linuxMs]));
  const written = { classes: { ...table.classes, ...added }, factors: { ...table.factors, ...plan.factors } };
  const declared = new Map(declarations.map(({ id, className }) => [id, className]));
  const raised = new Map(plan.raises.map(({ id, to }) => [id, to.name]));
  const current: ClassOf = id => declared.get(id) ?? refuse(`checks ${id}, no declaration given`);
  checkWrites(input, plan, written);
  checkCovering(input, plan, written);
  checkPairs(input, written, current, id => raised.get(id) ?? current(id));
  checkFloors(input, written, id => raised.get(id) ?? current(id));
}
