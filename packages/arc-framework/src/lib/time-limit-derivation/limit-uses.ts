/** each limit binding in a package's modules and every use of it, followed through imports, re-exports and aliases */

import ts from "typescript";
import { isSyntaxValueReference } from "../syntax-bindings.js";
import { compareText } from "./arithmetic.js";
import { AssertionReads } from "./assertion-reads.js";
import { isBranching, type BindingRef, type LimitResolver, type LimitSource } from "./limit-sources.js";
import { spotOf, type SourceModule, type SourceModules, type SourceSpot } from "./source-modules.js";

/** what a use of a limit binding limits: a case, a suite or a hook as its own limit, or anything else */
export type LimitUseKind = "case" | "suite" | "hook" | "other";

/** one use of a limit binding */
export interface LimitUse extends SourceSpot {
  readonly kind: LimitUseKind;
  /** the registration whose own limit it is, for a case's, suite's or hook's */
  readonly registration?: string;
  /** the ID of the binding named at the use: this one, or one bound through it */
  readonly via: string;
}

/** a binding whose value is a limit, with every use of it and of each binding whose value is bound through it */
export interface LimitBinding {
  readonly binding: BindingRef;
  readonly source: LimitSource;
  readonly uses: readonly LimitUse[];
  /** whether a use limits something other than a case or a suite */
  readonly mixed: boolean;
}

/** the registration whose own limit an argument expression is, by that expression */
export type LimitArguments = ReadonlyMap<ts.Node, { readonly kind: "case" | "suite" | "hook"; readonly id: string }>;

interface Entry {
  readonly binding: BindingRef;
  readonly source: LimitSource;
  readonly uses: LimitUse[];
}

// a malformed class call still makes a limit, so its binding's uses stay known
const limitReasons = new Set(["class-argument", "unknown-class", "nested-argument", "nested-factor"]);

function isLimit(source: LimitSource): boolean {
  return source.kind !== "unresolved" || limitReasons.has(source.reason);
}

/** a module and the variable declarations in it */
export interface DeclaringModule {
  readonly module: SourceModule;
  readonly declarations: readonly ts.VariableDeclaration[];
}

function identifiers(node: ts.Node, names: ReadonlySet<string>, found: ts.Identifier[]): ts.Identifier[] {
  if (ts.isIdentifier(node) && names.has(node.text)) found.push(node);
  // a callback returning a value would end `forEachChild`'s walk early
  ts.forEachChild(node, child => { identifiers(child, names, found); });
  return found;
}

function bySpot(left: SourceSpot, right: SourceSpot): number {
  return compareText(left.file, right.file) || left.line - right.line || left.column - right.column;
}

/** index the limit bindings of a package's modules and every use of each */
export class LimitUses {
  private readonly entries = new Map<ts.VariableDeclaration, Entry>();

  constructor(private readonly modules: SourceModules, private readonly resolver: LimitResolver,
    private readonly limitArguments: LimitArguments) {}

  /** every limit binding of the modules with its uses, in file and position order */
  index(modules: readonly DeclaringModule[]): LimitBinding[] {
    this.collectBindings(modules);
    const byId = new Map([...this.entries.values()].map(entry => [entry.binding.id, entry]));
    for (const { module } of modules) this.collectUses(module, byId);
    return [...this.entries.values()].map(({ binding, source, uses }) => ({
      binding, source, uses: uses.sort((left, right) => bySpot(left, right) || compareText(left.via, right.via)),
      mixed: uses.some(({ kind }) => kind === "hook" || kind === "other"),
    })).sort((left, right) => bySpot(left.binding, right.binding));
  }

  // a binding is a limit binding when its value is a limit, or is bound through one, so a use of it reaches that one
  private collectBindings(modules: readonly DeclaringModule[]): void {
    const resolved = modules.flatMap(({ module, declarations }) => declarations.flatMap(declaration => {
      const source = ts.isIdentifier(declaration.name) && declaration.initializer !== undefined
        ? this.resolver.binding(module, declaration) : undefined;
      return source === undefined ? [] : [{ declaration, source }];
    }));
    const ids = new Map(resolved.map(entry => [entry.source.through[0]?.id, entry]));
    const included = new Map<string, boolean>();
    const include = (id: string | undefined): boolean => {
      const entry = ids.get(id);
      if (id === undefined || entry === undefined) return false;
      if (!included.has(id)) {
        included.set(id, false);
        included.set(id, isLimit(entry.source) || entry.source.through.slice(1).some(({ id: inner }) => include(inner)));
      }
      return included.get(id) ?? false;
    };
    for (const { declaration, source } of resolved) {
      const [binding] = source.through;
      if (binding !== undefined && include(binding.id)) this.entries.set(declaration, { binding, source, uses: [] });
    }
  }

  private collectUses(module: SourceModule, byId: ReadonlyMap<string, Entry>): void {
    const names = this.candidateNames(module);
    const assertions = new AssertionReads(this.modules, module);
    for (const identifier of names.size === 0 ? [] : identifiers(module.source, names, [])) {
      if (!isSyntaxValueReference(identifier) || ts.isExportSpecifier(identifier.parent)) continue;
      const declared = this.modules.declared(module, identifier);
      const origin = declared.kind === "declaration" && ts.isVariableDeclaration(declared.node)
        ? this.entries.get(declared.node) : undefined;
      const use = origin === undefined ? undefined : this.useAt(module, identifier, assertions);
      if (origin === undefined || use === undefined) continue;
      for (const { id } of origin.source.through) byId.get(id)?.uses.push({ ...use, via: origin.binding.id });
    }
  }

  // the names under which a module can refer to a limit binding: its own, and those it imports
  private candidateNames(module: SourceModule): Set<string> {
    const names = new Set([...this.entries.values()].filter(({ binding }) => binding.file === module.path)
      .map(({ binding }) => binding.name));
    for (const statement of module.source.statements) {
      const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined;
      for (const element of bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements : []) {
        const declared = this.modules.declared(module, element.name);
        if (declared.kind === "declaration" && ts.isVariableDeclaration(declared.node)
          && this.entries.has(declared.node)) names.add(element.name.text);
      }
    }
    return names;
  }

  // what a reference limits, once it passes through wrappers, branches and `nestedRunLimit`; none when it binds another
  private useAt(module: SourceModule, identifier: ts.Identifier,
    assertions: AssertionReads): Omit<LimitUse, "via"> | undefined {
    let current: ts.Node = identifier;
    for (let parent = current.parent; this.carries(module, parent, current); parent = current.parent) current = parent;
    const spot = spotOf(module, identifier.getStart());
    const registration = this.limitArguments.get(current);
    if (registration !== undefined) return { ...spot, kind: registration.kind, registration: registration.id };
    const { parent } = current;
    if (ts.isVariableDeclaration(parent) && parent.initializer === current && this.entries.has(parent)) return undefined;
    if (assertions.expected(identifier)) return undefined;
    return { ...spot, kind: "other" };
  }

  private carries(module: SourceModule, parent: ts.Node, child: ts.Node): boolean {
    if (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent)
      || ts.isNonNullExpression(parent) || ts.isTypeAssertionExpression(parent)) return true;
    if (isBranching(parent)) return !ts.isConditionalExpression(parent) || parent.condition !== child;
    return ts.isCallExpression(parent) && parent.arguments[0] === child
      && this.resolver.functionOf(module, parent) === "nested";
  }
}
