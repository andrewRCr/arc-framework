/** what the time-limit raise reads, and the plan it returns: what it writes and what it lists */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import type { FactorPlatform } from "./arithmetic.js";
import type { CeilingEvidence } from "./ceiling-cases.js";
import type { ClassFitInput, DecidingSample, FitClass, OrderedLimitPair } from "./classes.js";
import type { PlatformFactors } from "./limits.js";
import type { CaseKey } from "./slowest.js";

/** the class fit's input with the table as it stands, and the ordered pairs */
export interface RaiseInput extends Omit<ClassFitInput, "table"> {
  /** the table as it stands, whose classes and factors the plan only raises */
  readonly table: TimeLimitTable;
  /** pairs whose outer limit must stay above the inner on the pair's platforms */
  readonly pairs: readonly OrderedLimitPair[];
}

/** an ordered pair's effective limits on one platform */
export interface PairLimits {
  readonly outer: string;
  readonly inner: string;
  readonly platform: FactorPlatform;
  readonly outerMs: number;
  readonly innerMs: number;
}

/** why a factor or class raise is withheld: a limit it would write past the ceiling or not whole, or a pair it would break */
export type Breach =
  | { readonly check: "ceiling"; readonly className: string; readonly platform: FactorPlatform; readonly limitMs: number;
    readonly ceilingMs: number }
  | { readonly check: "whole"; readonly className: string; readonly platform: FactorPlatform; readonly limitMs: number }
  | ({ readonly check: "pair" } & PairLimits);

/** an item the plan lists for a session, with the numbers that decided it */
export type Listed =
  /** a table class whose effective limit on a platform is already above the ceiling */
  | { readonly kind: "class-over-ceiling"; readonly className: string; readonly platform: FactorPlatform;
    readonly limitMs: number; readonly ceilingMs: number }
  /** a pair whose outer limit is already at or below its inner one on a platform, which blocks nothing */
  | ({ readonly kind: "pair-out-of-order" } & PairLimits)
  /** a fitted factor that is not finite and above zero, with the current one kept */
  | { readonly kind: "factor-rejected"; readonly platform: FactorPlatform; readonly computed: number; readonly kept: number }
  /** a factor raise a breach withholds, with the current one kept */
  | { readonly kind: "factor-withheld"; readonly platform: FactorPlatform; readonly fitted: number; readonly kept: number;
    readonly breaches: readonly Breach[] }
  /** a class raise a breach withholds, with the current class kept */
  | { readonly kind: "raise-withheld"; readonly id: string; readonly from: string; readonly to: FitClass;
    readonly breaches: readonly Breach[] }
  /** a case of a project default whose own samples need a class above the default's, for an explicit class at its call */
  | { readonly kind: "default-case"; readonly id: string; readonly case: CaseKey; readonly className: string;
    readonly outcome: "fits" | "too-slow"; readonly needs: FitClass; readonly decidedBy: DecidingSample;
    readonly ceiling?: CeilingEvidence }
  /** a case whose samples need more than the highest class the ceiling allows at its declaration */
  | (CeilingEvidence & { readonly kind: "too-slow"; readonly id: string; readonly className: string;
    readonly highest: FitClass; readonly case: CaseKey; readonly raised: boolean })
  /** a declaration whose effective limit on a platform stays below its floor under the set to be written */
  | { readonly kind: "below-floor"; readonly id: string; readonly platform: FactorPlatform; readonly floorMs: number;
    readonly currentMs: number; readonly writtenMs: number };

/** a declaration's class the plan raises */
export interface ClassRaise {
  readonly id: string;
  /** the class it names now */
  readonly from: string;
  readonly to: FitClass;
}

/** the one consistent set of raises the derivation may write, and every other change it lists */
export interface RaisePlan {
  /** each platform's factor to write, the current one wherever no raise is written */
  readonly factors: PlatformFactors;
  /** the classes above the table's top class that a written raise takes, by Linux value */
  readonly added: readonly FitClass[];
  /** in declaration ID order */
  readonly raises: readonly ClassRaise[];
  /** grouped in the order `Listed` declares its kinds, the two factor kinds together by platform */
  readonly listed: readonly Listed[];
}
