/** resolve reviewed limits against the source and check the limits the prior table protects */

import type { TimeLimitTable } from "../test-cost/time-limit.js";
import type { FactorPlatform } from "./arithmetic.js";
import type { LimitDeclaration, OrderedLimitPair } from "./classes.js";
import { FIT_PLATFORMS, limitsOf } from "./limits.js";
import { brokenPairs, type ClassOf } from "./pairs.js";
import type { Listed } from "./plan.js";
import { resolveReference, type DeclarationReference, type Resolved } from "./references.js";
import type { RowMapping } from "./row-mapping.js";
import type { TestSourceIndex } from "./source-index.js";
import type { DerivationTableFile } from "./table-file.js";

/** a reviewed input whose reference has no unique editable declaration */
export type UnresolvedInput = {
  readonly kind: "unresolved-reference";
  readonly input: "floor" | "helper" | "move" | "pair outer" | "pair inner";
  readonly reference: DeclarationReference;
} & Exclude<Resolved, { found: "one" }>;

/** the declarations with their floors and the ordered pairs the fit must keep */
export interface ReviewedLimits {
  readonly declarations: readonly LimitDeclaration[];
  readonly pairs: readonly OrderedLimitPair[];
  readonly unresolved: readonly UnresolvedInput[];
}

/** tie the reviewed inputs to the declarations the index and mapping establish */
export function resolveReview(table: DerivationTableFile, index: TestSourceIndex, mapping: RowMapping): ReviewedLimits {
  const unresolved: UnresolvedInput[] = [];
  const resolve = (input: UnresolvedInput["input"], reference: DeclarationReference): string | undefined => {
    const result = resolveReference(reference, index, mapping);
    if (result.found === "one") return result.id;
    unresolved.push({ kind: "unresolved-reference", input, reference, ...result });
    return undefined;
  };
  const floors = new Map<string, Partial<Record<FactorPlatform, number>>>();
  for (const { reference, platform, effectiveMs } of table.floors) {
    const id = resolve("floor", reference);
    if (id === undefined) continue;
    const limits = floors.get(id) ?? {};
    limits[platform] = Math.max(limits[platform] ?? 0, effectiveMs);
    floors.set(id, limits);
  }
  const pairs = table.reviewedInputs.flatMap((input): OrderedLimitPair[] => {
    if (input.kind !== "pair") {
      resolve(input.kind, input.reference);
      return [];
    }
    const outer = resolve("pair outer", input.outer);
    const inner = resolve("pair inner", input.inner);
    return outer === undefined || inner === undefined ? [] : [{ outer, inner, platforms: input.platforms }];
  });
  const declarations = mapping.declarations.map(declaration => ({ ...declaration, floors: floors.get(declaration.id) ?? {} }));
  return { declarations, pairs, unresolved };
}

/** the protected floors or pairs a table and set of declarations break */
export function protectedBreaches(table: TimeLimitTable, { declarations, pairs }: ReviewedLimits): Listed[] {
  const current = new Map(declarations.map(({ id, className }) => [id, className]));
  const classOf: ClassOf = id => {
    const name = current.get(id);
    if (name === undefined) throw new Error(`No time-limit declaration ${id}. Repair the reference and retry.`);
    return name;
  };
  return [
    ...declarations.flatMap(({ id, className, floors = {} }) =>
      Object.entries(floors).flatMap(([key, floorMs]): Listed[] => {
        const platform = key as FactorPlatform;
        const currentMs = limitsOf(table, className)[platform];
        return currentMs >= floorMs ? [] : [{ kind: "below-floor", id, platform, floorMs, currentMs, writtenMs: currentMs }];
      })),
    ...brokenPairs(table, classOf, pairs.flatMap(pair => (pair.platforms ?? FIT_PLATFORMS).map(platform => ({ pair, platform }))))
      .map((limits): Listed => ({ kind: "pair-out-of-order", ...limits })),
  ];
}
