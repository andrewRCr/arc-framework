/** resolve a limit expression to the site that sets its class, following names through bindings and imports */

import ts from "typescript";
import type { TimeLimitTable } from "../test-cost/time-limit.js";
import { limitsOf, type PlatformLimits } from "./limits.js";
import { spotOf, unwrap, type MissingReason, type SourceModule, type SourceModules,
  type SourceSpot } from "./source-modules.js";

/** the module that declares the class function and the unscaled constructor */
export const CLASS_FUNCTION_MODULE = "__tests__/helpers/time-limit.ts";
/** the module that declares `nestedRunLimit` and its Windows allowance */
export const NESTED_RUN_LIMIT_MODULE = "__tests__/helpers/call-limit.ts";

/** a limit function the source index recognizes by its declaration */
export type LimitFunction = "class" | "checked" | "nested";

const functions: ReadonlyMap<string, LimitFunction> = new Map([
  [`${CLASS_FUNCTION_MODULE}#timeLimit`, "class"],
  [`${CLASS_FUNCTION_MODULE}#unscaledTimeLimit`, "checked"],
  [`${NESTED_RUN_LIMIT_MODULE}#nestedRunLimit`, "nested"],
]);

/** a named binding: its file, its name and where it is declared */
export interface BindingRef extends SourceSpot {
  readonly name: string;
  /** its file and name, with its position for a binding not at module level */
  readonly id: string;
}

/** a call to the class function and the class it names */
export interface ClassCall extends SourceSpot {
  readonly className: string;
}

/** one editable site a limit resolves to */
export type LimitSite =
  | { readonly kind: "class"; readonly call: ClassCall }
  /** a class call `nestedRunLimit` scales, with today's effective limit on each platform, its Windows allowance included */
  | { readonly kind: "nested"; readonly inner: ClassCall; readonly outer: SourceSpot; readonly effectiveMs: PlatformLimits }
  /** a limit a test checks, fixed at its value */
  | { readonly kind: "checked"; readonly call: SourceSpot; readonly valueMs?: number };

/** why a limit resolves to no site */
export type UnresolvedLimitReason = MissingReason | "literal" | "expression" | "call" | "class-argument"
  | "unknown-class" | "nested-argument" | "nested-factor" | "parameter" | "mutable" | "destructured" | "member"
  | "package" | "cycle" | "absent" | "unsettled" | "options";

/** where a limit's class is set, with the bindings followed to reach it, the one named at the use first */
export type LimitSource = { readonly through: readonly BindingRef[] } & (
  | LimitSite
  /** a choice among sites, never evaluated, at the conditional that makes it */
  | { readonly kind: "candidates"; readonly at: SourceSpot; readonly candidates: readonly LimitSite[] }
  | { readonly kind: "unresolved"; readonly reason: UnresolvedLimitReason; readonly at: SourceSpot });

const branching = new Set([ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken]);

/** whether a node is a conditional or a fallback whose operands a limit takes one of */
export function isBranching(node: ts.Node): node is ts.ConditionalExpression | ts.BinaryExpression {
  return ts.isConditionalExpression(node) || (ts.isBinaryExpression(node) && branching.has(node.operatorToken.kind));
}

function branches(node: ts.ConditionalExpression | ts.BinaryExpression): ts.Expression[] {
  return ts.isConditionalExpression(node) ? [node.whenTrue, node.whenFalse] : [node.left, node.right];
}

function numeric(node: ts.Expression | undefined): number | undefined {
  return node !== undefined && ts.isNumericLiteral(node) ? Number(node.text.replaceAll("_", "")) : undefined;
}

// a resolved source's site alone, without the bindings followed to it
function siteOf(source: LimitSource): LimitSite[] {
  if (source.kind === "class") return [{ kind: "class", call: source.call }];
  if (source.kind === "checked") {
    return [{ kind: "checked", call: source.call, ...source.valueMs === undefined ? {} : { valueMs: source.valueMs } }];
  }
  return source.kind === "nested"
    ? [{ kind: "nested", inner: source.inner, outer: source.outer, effectiveMs: source.effectiveMs }] : [];
}

/** the binding a variable declaration makes, named at module level by its file and name alone */
function bindingRef(module: SourceModule, declaration: ts.VariableDeclaration): BindingRef {
  const spot = spotOf(module, declaration.name.getStart());
  const name = declaration.name.getText(module.source);
  const topLevel = ts.isVariableStatement(declaration.parent.parent) && ts.isSourceFile(declaration.parent.parent.parent);
  return { ...spot, name, id: topLevel ? `${spot.file}#${name}` : `${spot.file}#${name}@${spot.line}:${spot.column}` };
}

/** the limits a package's sources declare, each resolved once */
export class LimitResolver {
  private readonly bound = new Map<ts.VariableDeclaration, LimitSource | undefined>();
  private nestedFactor: number | undefined | null = null;

  constructor(private readonly modules: SourceModules, private readonly table: TimeLimitTable) {}

  /** the limit function a call's callee names, by the declaration it resolves to */
  functionOf(module: SourceModule, call: ts.CallExpression): LimitFunction | undefined {
    const callee = unwrap(call.expression);
    if (!ts.isIdentifier(callee)) return undefined;
    const declared = this.modules.declared(module, callee);
    if (declared.kind !== "declaration" || !ts.isFunctionDeclaration(declared.node)) return undefined;
    return functions.get(`${declared.module.path}#${declared.node.name?.text ?? ""}`);
  }

  /** where a limit expression's class is set */
  resolve(module: SourceModule, expression: ts.Expression): LimitSource {
    const node = unwrap(expression);
    const at = spotOf(module, node.getStart());
    const unresolved = (reason: UnresolvedLimitReason): LimitSource => ({ kind: "unresolved", reason, at, through: [] });
    if (ts.isIdentifier(node)) return this.named(module, node, at);
    if (isBranching(node)) return this.candidates(module, node, at);
    if (ts.isCallExpression(node)) return this.called(module, node, at);
    if (ts.isNumericLiteral(node)) return unresolved("literal");
    return unresolved(ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) ? "member" : "expression");
  }

  /** the limit a variable declaration binds, or undefined while it is being resolved */
  binding(module: SourceModule, declaration: ts.VariableDeclaration): LimitSource | undefined {
    if (this.bound.has(declaration)) return this.bound.get(declaration);
    this.bound.set(declaration, undefined);
    const at = spotOf(module, declaration.name.getStart());
    const reason = !ts.isIdentifier(declaration.name) ? "destructured"
      : (declaration.parent.flags & ts.NodeFlags.Const) === 0 ? "mutable"
        : declaration.initializer === undefined ? "absent" : undefined;
    const inner: LimitSource = reason !== undefined || declaration.initializer === undefined
      ? { kind: "unresolved", reason: reason ?? "absent", at, through: [] }
      : this.resolve(module, declaration.initializer);
    const source = { ...inner, through: [bindingRef(module, declaration), ...inner.through] };
    this.bound.set(declaration, source);
    return source;
  }

  private named(module: SourceModule, identifier: ts.Identifier, at: SourceSpot): LimitSource {
    const declared = this.modules.declared(module, identifier);
    const unresolved = (reason: UnresolvedLimitReason): LimitSource => ({ kind: "unresolved", reason, at, through: [] });
    if (declared.kind === "missing") return unresolved(declared.reason);
    if (declared.kind === "package") return unresolved("package");
    if (ts.isParameter(declared.node) || ts.isBindingElement(declared.node)) {
      return unresolved(ts.isParameter(declared.node) ? "parameter" : "destructured");
    }
    if (!ts.isVariableDeclaration(declared.node)) return unresolved("expression");
    return this.binding(declared.module, declared.node) ?? unresolved("cycle");
  }

  private candidates(module: SourceModule, node: ts.ConditionalExpression | ts.BinaryExpression,
    at: SourceSpot): LimitSource {
    // every branch is followed, so a binding behind any of them stays reachable from the uses of this limit
    const sources = branches(node).map(branch => this.resolve(module, branch));
    const through = sources.flatMap(source => source.through);
    const unresolved = sources.find(source => source.kind === "unresolved");
    if (unresolved !== undefined) return { ...unresolved, through };
    const candidates = sources.flatMap(source => source.kind === "candidates" ? source.candidates : siteOf(source));
    return { kind: "candidates", at, candidates, through };
  }

  private called(module: SourceModule, call: ts.CallExpression, at: SourceSpot): LimitSource {
    const unresolved = (reason: UnresolvedLimitReason): LimitSource => ({ kind: "unresolved", reason, at, through: [] });
    const fn = this.functionOf(module, call);
    const [argument, ...rest] = call.arguments;
    if (fn === undefined) return unresolved("call");
    if (fn === "checked") {
      const valueMs = numeric(argument === undefined ? undefined : unwrap(argument));
      return { kind: "checked", call: at, ...valueMs === undefined ? {} : { valueMs }, through: [] };
    }
    if (fn === "class") return this.classCall(argument, rest.length, at);
    if (argument === undefined || rest.length > 0) return unresolved("nested-argument");
    const inner = this.resolve(module, argument);
    if (inner.kind !== "class") return inner.kind === "unresolved" ? inner : { ...unresolved("nested-argument"),
      through: inner.through };
    const factor = this.windowsNestedFactor();
    if (factor === undefined) return { ...unresolved("nested-factor"), through: inner.through };
    const base = limitsOf(this.table, inner.call.className);
    return { kind: "nested", inner: inner.call, outer: at, effectiveMs: { ...base, win32: base.win32 * factor },
      through: inner.through };
  }

  private classCall(argument: ts.Expression | undefined, extra: number, at: SourceSpot): LimitSource {
    const literal = argument === undefined ? undefined : unwrap(argument);
    if (literal === undefined || extra > 0 || !ts.isStringLiteralLike(literal)) {
      return { kind: "unresolved", reason: "class-argument", at, through: [] };
    }
    if (!Object.hasOwn(this.table.classes, literal.text)) {
      return { kind: "unresolved", reason: "unknown-class", at, through: [] };
    }
    return { kind: "class", call: { ...at, className: literal.text }, through: [] };
  }

  // the allowance `nestedRunLimit` multiplies its Windows limit by, read from the constant it declares
  private windowsNestedFactor(): number | undefined {
    if (this.nestedFactor === null) {
      const found = this.modules.topLevel(NESTED_RUN_LIMIT_MODULE, "WINDOWS_NESTED_RUN_FACTOR");
      const value = numeric(found?.node.initializer);
      this.nestedFactor = value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : undefined;
    }
    return this.nestedFactor;
  }
}
