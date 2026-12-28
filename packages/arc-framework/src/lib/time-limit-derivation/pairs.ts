/** the effective limits of ordered pairs, and which pairs a table and set of classes keep in order */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText, type FactorPlatform } from "./arithmetic.js";
import type { OrderedLimitPair, PairSide } from "./classes.js";
import { FIT_PLATFORMS as platforms, limitsOf } from "./limits.js";
import type { PairLimits } from "./plan.js";

/** an ordered pair on one platform */
export interface PlatformPair {
  readonly pair: OrderedLimitPair;
  readonly platform: FactorPlatform;
}

/** the class each declaration names, by ID */
export type ClassOf = (id: string) => string;

/** the pairs split by whether each is in order on each platform, by outer and inner ID, then platform */
export interface PairOrder {
  readonly ordered: readonly PlatformPair[];
  readonly outOfOrder: readonly PairLimits[];
}

/** the declaration or fixed binding ID used to list a pair side */
export function pairSideId(side: PairSide): string {
  return typeof side === "string" ? side : side.fixed;
}

/** read a pair's effective limits, including any extra scaling of its classed sides */
export function pairLimitsAt({ pair: { outer, inner }, platform }: PlatformPair,
  classLimit: (id: string, platform: FactorPlatform) => number): PairLimits {
  const effectiveMs = (side: PairSide): number => typeof side === "string" ? classLimit(side, platform) : side.ms;
  return { outer: pairSideId(outer), inner: pairSideId(inner), platform,
    outerMs: effectiveMs(outer), innerMs: effectiveMs(inner) };
}

/** a pair's outer and inner effective limits on its platform */
export function pairLimits(table: TimeLimitTable, classOf: ClassOf, entry: PlatformPair): PairLimits {
  return pairLimitsAt(entry, (id, platform) => limitsOf(table, classOf(id))[platform]);
}

/** split each pair on each platform by whether its outer limit is above its inner one */
export function orderPairs(table: TimeLimitTable, classOf: ClassOf, pairs: readonly OrderedLimitPair[]): PairOrder {
  const sorted = [...pairs].sort((left, right) => compareText(pairSideId(left.outer), pairSideId(right.outer))
    || compareText(pairSideId(left.inner), pairSideId(right.inner)));
  const ordered: PlatformPair[] = [];
  const outOfOrder: PairLimits[] = [];
  for (const entry of sorted.flatMap(pair => (pair.platforms ?? platforms).map(platform => ({ pair, platform })))) {
    const limits = pairLimits(table, classOf, entry);
    if (limits.outerMs > limits.innerMs) ordered.push(entry);
    else outOfOrder.push(limits);
  }
  return { ordered, outOfOrder };
}

/** the limits of each pair a table and set of classes put out of order, among the given pairs */
export function brokenPairs(table: TimeLimitTable, classOf: ClassOf, pairs: readonly PlatformPair[]): PairLimits[] {
  return pairs.map(entry => pairLimits(table, classOf, entry)).filter(({ outerMs, innerMs }) => outerMs <= innerMs);
}
