/** find the class calls that the declaration index does not reach */

import ts from "typescript";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { compareText } from "./arithmetic.js";
import { spotId, type DeclarationSite } from "./declarations.js";
import type { FirstDerivationSite } from "./first-derivation.js";
import { LimitResolver, type UnresolvedLimitReason } from "./limit-sources.js";
import { limitsOf } from "./limits.js";
import type { MappedDeclaration } from "./row-mapping.js";
import { TEST_DIRECTORY } from "./source-index.js";
import { isModulePath, SourceModules, spotOf, unwrap, type SourceModule, type SourceSpot } from "./source-modules.js";
import type { TestSourcePort } from "./test-sources.js";
import { VITEST_CONFIG } from "./vitest-projects.js";

/** a class call with no rows, with its current limits and the call to edit */
export type UnmappedClassCall = FirstDerivationSite & Pick<MappedDeclaration, "call" | "nested" | "calls"> &
  { readonly kind: "helper" };

/** a class call the scan could not turn into a site */
export interface ClassCallListing {
  readonly id: string;
  readonly reason: UnresolvedLimitReason;
  readonly at: SourceSpot;
}

/** the sources, table and class sites the index already covers */
export interface ClassCallScanInput {
  readonly port: TestSourcePort;
  readonly table: TimeLimitTable;
  readonly covered: Pick<ReadonlyMap<string, DeclarationSite>, "has">;
}

/** the extra sites and the calls left as written, in source order */
export interface ClassCallScan {
  readonly sites: readonly UnmappedClassCall[];
  readonly listed: readonly ClassCallListing[];
}

function nestedCall(module: SourceModule, resolver: LimitResolver, call: ts.CallExpression):
  ts.CallExpression | undefined {
  let argument: ts.Expression = call;
  while (ts.isExpression(argument.parent) && unwrap(argument.parent) === call) argument = argument.parent;
  const outer = argument.parent;
  return ts.isCallExpression(outer) && outer.arguments[0] === argument && resolver.functionOf(module, outer) === "nested"
    ? outer : undefined;
}

function scannedCall(input: ClassCallScanInput, resolver: LimitResolver, module: SourceModule, call: ts.CallExpression):
  UnmappedClassCall | ClassCallListing | undefined {
  if (resolver.functionOf(module, call) !== "class") return undefined;
  const at = spotOf(module, call.getStart(module.source));
  const id = spotId(at);
  if (input.covered.has(id)) return undefined;
  const source = resolver.resolve(module, nestedCall(module, resolver, call) ?? call);
  if (source.kind === "unresolved") return { id, reason: source.reason, at };
  if (source.kind === "nested") {
    const { inner, outer, effectiveMs } = source;
    return { id, className: inner.className, kind: "helper", cases: [], calls: [], today: effectiveMs, call: inner,
      nested: { outer, effectiveMs } };
  }
  if (source.kind !== "class") return undefined;
  return { id, className: source.call.className, kind: "helper", cases: [], calls: [],
    today: limitsOf(input.table, source.call.className), call: source.call };
}

/** find the remaining class calls under the tests and in the Vitest config */
export function scanClassCalls(input: ClassCallScanInput): ClassCallScan {
  const modules = new SourceModules(input.port, path => path.startsWith(`${TEST_DIRECTORY}/`) || path === VITEST_CONFIG);
  const resolver = new LimitResolver(modules, input.table);
  const sites: UnmappedClassCall[] = [];
  const listed: ClassCallListing[] = [];
  const paths = [...input.port.list(TEST_DIRECTORY).filter(isModulePath), VITEST_CONFIG].sort(compareText);
  for (const path of paths) {
    const module = modules.module(path);
    if (module === undefined) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const found = scannedCall(input, resolver, module, node);
        if (found !== undefined && "call" in found) sites.push(found);
        else if (found !== undefined) listed.push(found);
      }
      ts.forEachChild(node, visit);
    };
    visit(module.source);
  }
  return { sites, listed };
}
