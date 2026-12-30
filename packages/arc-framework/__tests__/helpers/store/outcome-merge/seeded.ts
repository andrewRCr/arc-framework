/** one seeded source of numbers, and what is drawn from it */

/** a source of numbers from zero up to one */
export type Random = () => number;

/** make the numbers that one seed stands for
 * @param seed - a whole number
 * @returns a source that gives the same numbers in every run
 */
export function seededRandom(seed: number): Random {
  let state = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
}

/** draw a whole number from zero up to, and without, `end` */
export function below(random: Random, end: number): number { return Math.floor(random() * end); }

/** draw one of several values, undefined when there are none */
export function oneOf<T>(random: Random, values: readonly T[]): T | undefined { return values[below(random, values.length)]; }

/** draw an index by weight */
export function weighted(random: Random, weights: readonly number[]): number {
  let left = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const index = weights.findIndex(weight => (left -= weight) < 0);
  return index < 0 ? weights.length - 1 : index;
}
