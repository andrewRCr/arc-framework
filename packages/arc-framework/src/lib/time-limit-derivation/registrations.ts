/** find a module's Vitest registrations and wrapper calls, with the suite each sits in */

import ts from "typescript";
import { propertyKey, unwrap, type SourceModule, type SourceModules } from "./source-modules.js";

/** what a registration registers, or a call to a helper on the wrapper list */
export type RegistrationKind = "case" | "suite" | "hook" | "wrapper";

/** a wrapper-list entry: a helper that registers cases under one limit, and the binding that holds it */
export interface WrapperEntry {
  readonly wrapper: string;
  readonly module: string;
  readonly declaration: string;
  readonly declarationModule: string;
}

/** the Vitest function a registration calls, through any alias, and the modifiers chained on it in source order */
export interface RegistrationChain {
  readonly name: string;
  readonly modifiers: readonly string[];
}

/** a registration call found in a module, and where it sits */
export interface FoundRegistration {
  readonly call: ts.CallExpression;
  readonly kind: RegistrationKind;
  readonly chain: RegistrationChain;
  /** the suite registration whose inline factory holds it */
  readonly suite?: ts.CallExpression;
  /** whether a function other than a suite's inline factory holds it, so its callers decide its suite */
  readonly inFunction: boolean;
  readonly wrapper?: WrapperEntry;
}

/** a module's registrations, and every call and variable declaration in it */
export interface ModuleCalls {
  readonly registrations: readonly FoundRegistration[];
  readonly calls: readonly ts.CallExpression[];
  readonly declarations: readonly ts.VariableDeclaration[];
}

const kinds = new Map<string, RegistrationKind>([
  ...["it", "test"].map(name => [name, "case"] as const),
  ...["describe", "suite"].map(name => [name, "suite"] as const),
  ...["beforeEach", "afterEach", "aroundEach", "onTestFinished", "onTestFailed", "beforeAll", "afterAll", "aroundAll"]
    .map(name => [name, "hook"] as const),
]);
// a call through one of these returns a registration function rather than registering
const builders = new Set(["each", "for", "runIf", "skipIf", "extend", "scoped"]);

interface Context {
  readonly suite?: ts.CallExpression;
  readonly inFunction: boolean;
}

interface Collected {
  readonly registrations: FoundRegistration[];
  readonly calls: ts.CallExpression[];
  readonly declarations: ts.VariableDeclaration[];
}

function isBuilderCall(node: ts.Expression): boolean {
  if (!ts.isCallExpression(node)) return false;
  const callee = unwrap(node.expression);
  return ts.isPropertyAccessExpression(callee) && builders.has(callee.name.text);
}

// a call that is the callee of a longer chain, as `it.each([...])` is in `it.each([...])("name", body)`
function inCalleeChain(call: ts.CallExpression): boolean {
  const parent = call.parent;
  return (ts.isCallExpression(parent) && parent.expression === call)
    || (ts.isPropertyAccessExpression(parent) && parent.expression === call)
    || (ts.isTaggedTemplateExpression(parent) && parent.tag === call);
}

function suiteFactory(call: ts.CallExpression): ts.Node | undefined {
  return call.arguments.slice(1, 3).find(argument => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument));
}

function declaredName(node: ts.Node): string | undefined {
  if (ts.isFunctionDeclaration(node)) return node.name?.text;
  return ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) ? node.name.text : undefined;
}

/** the expression a registration gives as its own limit, or the options or arguments that hide one */
export type LimitArgument =
  | { readonly form: "positional" | "option"; readonly expression: ts.Expression }
  | { readonly form: "positional" | "option"; readonly hidden: ts.Node };

// the `timeout` an inline options object sets, unless a spread or an accessor after it may set another
function optionLimit(options: ts.ObjectLiteralExpression): LimitArgument | undefined {
  let found: LimitArgument | undefined;
  for (const property of options.properties) {
    if (ts.isSpreadAssignment(property)) found = { form: "option", hidden: property };
    else if (propertyKey(property.name) !== "timeout") continue;
    else if (ts.isPropertyAssignment(property)) found = { form: "option", expression: property.initializer };
    else if (ts.isShorthandPropertyAssignment(property)) found = { form: "option", expression: property.name };
    else found = { form: "option", hidden: property };
  }
  return found;
}

/**
 * a registration's own limit as the runner parses its arguments: a hook's second, or a case's or suite's numeric third
 * or the `timeout` of the options object it takes second
 */
export function limitArgument({ kind, call }: FoundRegistration): LimitArgument | undefined {
  const { arguments: args } = call;
  const spread = args.find(ts.isSpreadElement);
  if (kind === "wrapper") return undefined;
  if (spread !== undefined) return { form: "positional", hidden: spread };
  const [, second, third] = args;
  if (kind === "hook") return second === undefined ? undefined : { form: "positional", expression: second };
  if (second !== undefined && ts.isObjectLiteralExpression(second)) return optionLimit(second);
  if (second === undefined || third === undefined) return undefined;
  // a body third leaves the second as options the index cannot see
  if (ts.isArrowFunction(third) || ts.isFunctionExpression(third)) return { form: "option", hidden: second };
  return { form: "positional", expression: third };
}

/**
 * the position the runner records as the location of the cases a call registers: the callee's name, its last
 * property's for a member, else the opening parenthesis of the argument list, as V8 places a call in its stack frame
 */
export function runnerPosition(call: ts.CallExpression): number {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.getStart();
  if (ts.isPropertyAccessExpression(callee)) return callee.name.getStart();
  return call.arguments.pos - 1;
}

/** the registrations of a package's modules, with Vitest's functions and their aliases resolved by declaration */
export class RegistrationFinder {
  private readonly aliases = new Map<ts.Node, RegistrationChain | undefined>();

  constructor(private readonly modules: SourceModules, private readonly wrappers: readonly WrapperEntry[]) {}

  /** every registration, call and variable declaration in a module, in source order */
  find(module: SourceModule): ModuleCalls {
    const found: Collected = { registrations: [], calls: [], declarations: [] };
    this.walk(module, module.source, { inFunction: false }, found);
    return found;
  }

  /** the registration chain an expression names, when its root is a Vitest function or an alias of one */
  chainOf(module: SourceModule, expression: ts.Expression): RegistrationChain | undefined {
    const modifiers: string[] = [];
    let node = unwrap(expression);
    for (;;) {
      if (ts.isPropertyAccessExpression(node)) modifiers.unshift(node.name.text);
      else if (!ts.isCallExpression(node) && !ts.isTaggedTemplateExpression(node)) break;
      node = unwrap(ts.isTaggedTemplateExpression(node) ? node.tag : node.expression);
    }
    const base = ts.isIdentifier(node) ? this.rootChain(module, node) : undefined;
    return base === undefined ? undefined : { name: base.name, modifiers: [...base.modifiers, ...modifiers] };
  }

  private walk(module: SourceModule, node: ts.Node, context: Context, found: Collected): void {
    let factory: ts.Node | undefined;
    if (ts.isVariableDeclaration(node)) found.declarations.push(node);
    if (ts.isCallExpression(node)) {
      found.calls.push(node);
      const registration = this.classify(module, node, context);
      if (registration !== undefined) found.registrations.push(registration);
      if (registration?.kind === "suite") factory = suiteFactory(node);
    }
    ts.forEachChild(node, child => {
      const next = child === factory && ts.isCallExpression(node) ? { suite: node, inFunction: false }
        : ts.isFunctionLike(child) ? { ...context, inFunction: true } : context;
      this.walk(module, child, next, found);
    });
  }

  private classify(module: SourceModule, call: ts.CallExpression, context: Context): FoundRegistration | undefined {
    if (inCalleeChain(call) || isBuilderCall(call)) return undefined;
    const chain = this.chainOf(module, call.expression);
    const kind = chain === undefined ? undefined : kinds.get(chain.name);
    if (chain !== undefined && kind !== undefined) return { call, kind, chain, ...context };
    const wrapper = this.wrapperOf(module, call);
    return wrapper === undefined ? undefined
      : { call, kind: "wrapper", chain: { name: wrapper.wrapper, modifiers: [] }, wrapper, ...context };
  }

  private rootChain(module: SourceModule, identifier: ts.Identifier): RegistrationChain | undefined {
    const declared = this.modules.declared(module, identifier);
    if (declared.kind === "package") {
      return declared.specifier === "vitest" && kinds.has(declared.name) ? { name: declared.name, modifiers: [] } : undefined;
    }
    if (declared.kind !== "declaration" || !ts.isVariableDeclaration(declared.node)) return undefined;
    const { node } = declared;
    if (this.aliases.has(node)) return this.aliases.get(node);
    this.aliases.set(node, undefined);
    const value = node.initializer === undefined ? undefined : unwrap(node.initializer);
    // an alias is a constant bound to a registration function or a modifier on one, never to a registration's result
    const alias = value !== undefined && (node.parent.flags & ts.NodeFlags.Const) !== 0
      && (!ts.isCallExpression(value) || isBuilderCall(value)) ? this.chainOf(declared.module, value) : undefined;
    this.aliases.set(node, alias);
    return alias;
  }

  private wrapperOf(module: SourceModule, call: ts.CallExpression): WrapperEntry | undefined {
    const callee = unwrap(call.expression);
    if (!ts.isIdentifier(callee) || !this.wrappers.some(({ wrapper }) => wrapper === callee.text)) return undefined;
    const declared = this.modules.declared(module, callee);
    if (declared.kind !== "declaration") return undefined;
    const name = declaredName(declared.node);
    return this.wrappers.find(entry => entry.module === declared.module.path && entry.wrapper === name);
  }
}
