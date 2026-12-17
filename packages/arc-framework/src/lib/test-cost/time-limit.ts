/** the effective time limit a test declaration receives from its named class on a platform */

/** the classes' Linux values and each platform's factor, as the checked-in time-limit table holds them */
export interface TimeLimitTable {
  readonly classes: Readonly<Record<string, number>>;
  readonly factors: Readonly<Record<string, number>>;
}

/** the lifted-limit run's settings: every limit becomes ten times its value, at most `cap` milliseconds */
export interface TimeLimitLift {
  readonly cap: number;
}

/** how many times its value a limit becomes under a lift */
export const TIME_LIMIT_LIFT_MULTIPLIER = 10;

/** return a class's effective limit in whole milliseconds on a platform, named as `process.platform` names it */
export function effectiveTimeLimit(table: TimeLimitTable, name: string, platform: string, lift?: TimeLimitLift): number {
  const value = table.classes[name];
  if (value === undefined) throw new Error(`Unknown time-limit class: ${name}`);
  const factor = table.factors[platform] ?? table.factors["linux"] ?? 1;
  // a product such as 100 × 1.1 carries floating-point noise above the whole millisecond it names
  const effective = Math.ceil(Number((value * factor).toFixed(6)));
  return lift === undefined ? effective : Math.min(effective * TIME_LIMIT_LIFT_MULTIPLIER, lift.cap);
}
