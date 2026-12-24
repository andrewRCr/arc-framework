/** parse a package's modules and follow a name at its use to its declaration, through imports and re-exports */

import { posix } from "node:path";
import ts from "typescript";
import { syntaxBindingLookup } from "../syntax-bindings.js";
import type { TestSourcePort } from "./test-sources.js";

/** a parsed module and the lookup of the nearest declaration of a name at its use */
export interface SourceModule {
  readonly path: string;
  readonly source: ts.SourceFile;
  readonly lookup: (identifier: ts.Identifier) => ts.Node | undefined;
}

/** why a name names no declaration the index can read: none in scope, a module it cannot find or does not read, no
 * such export, or a namespace or default import */
export type MissingReason = "unbound" | "module" | "outside" | "export" | "namespace";

/** where a name is declared: a declaration in a package module, an import from a package, or nothing found */
export type Declared =
  | { readonly kind: "declaration"; readonly module: SourceModule; readonly node: ts.Node }
  | { readonly kind: "package"; readonly specifier: string; readonly name: string }
  | { readonly kind: "missing"; readonly reason: MissingReason };

/** a place in a package-relative file, by the 1-based line and column the runner's task locations use */
export interface SourceSpot {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

const scriptKinds: Readonly<Record<string, ts.ScriptKind>> = {
  ".ts": ts.ScriptKind.TS, ".mts": ts.ScriptKind.TS, ".cts": ts.ScriptKind.TS,
  ".js": ts.ScriptKind.JS, ".mjs": ts.ScriptKind.JS, ".cjs": ts.ScriptKind.JS,
};

/** whether a path names a module the index parses */
export function isModulePath(path: string): boolean {
  return Object.hasOwn(scriptKinds, posix.extname(path));
}

/** a position in a module as the runner's task locations give it */
export function spotOf({ path, source }: SourceModule, position: number): SourceSpot {
  const { line, character } = source.getLineAndCharacterOfPosition(position);
  return { file: path, line: line + 1, column: character + 1 };
}

/** the expression inside parentheses and type assertions */
export function unwrap(node: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)
    || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node)) return unwrap(node.expression);
  return node;
}

/** a property's name, unless it is computed */
export function propertyKey(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? name.text : undefined;
}

function exported(statement: ts.Statement): boolean {
  return ts.canHaveModifiers(statement)
    && (ts.getModifiers(statement) ?? []).some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
}

const missing = (reason: MissingReason): Declared => ({ kind: "missing", reason });

/** the package's modules, each parsed once, and the declarations their names resolve to */
export class SourceModules {
  private readonly parsed = new Map<string, SourceModule | undefined>();
  private readonly exports = new Map<string, Declared>();

  /** @param within - whether the index reads a package-relative path, so a module outside it is never parsed */
  constructor(private readonly port: TestSourcePort, private readonly within: (path: string) => boolean) {}

  /** the parsed module at a package-relative path, or undefined when there is no such module or it lies outside */
  module(path: string): SourceModule | undefined {
    if (this.parsed.has(path)) return this.parsed.get(path);
    const text = isModulePath(path) && this.within(path) ? this.port.read(path) : undefined;
    const source = text === undefined ? undefined
      : ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, scriptKinds[posix.extname(path)]);
    const module = source === undefined ? undefined : { path, source, lookup: syntaxBindingLookup(source) };
    this.parsed.set(path, module);
    return module;
  }

  /** the module a relative specifier loads from a module, its TypeScript source standing for a `.js` name */
  resolve(from: string, specifier: string): string | undefined {
    const base = posix.normalize(posix.join(posix.dirname(from), specifier));
    const source = base.replace(/\.js$/u, ".ts").replace(/\.mjs$/u, ".mts").replace(/\.cjs$/u, ".cts");
    return [source, base, `${base}.ts`, `${base}/index.ts`].find(path => this.module(path) !== undefined);
  }

  /** the declaration a name at its use in a module names */
  declared(module: SourceModule, identifier: ts.Identifier): Declared {
    const node = module.lookup(identifier);
    if (node === undefined) return missing("unbound");
    if (ts.isImportSpecifier(node)) {
      return this.imported(module, node.parent.parent.parent.moduleSpecifier, (node.propertyName ?? node.name).text);
    }
    if (ts.isNamespaceImport(node) || ts.isImportClause(node) || ts.isImportEqualsDeclaration(node)) {
      return missing("namespace");
    }
    return { kind: "declaration", module, node };
  }

  /** a module's top-level variable declaration of a name, exported or not */
  topLevel(path: string, name: string): { module: SourceModule; node: ts.VariableDeclaration } | undefined {
    const module = this.module(path);
    for (const statement of module?.source.statements ?? []) {
      if (!ts.isVariableStatement(statement)) continue;
      const node = statement.declarationList.declarations.find(({ name: bound }) => ts.isIdentifier(bound)
        && bound.text === name);
      if (module !== undefined && node !== undefined) return { module, node };
    }
    return undefined;
  }

  private imported(module: SourceModule, specifier: ts.Expression, name: string): Declared {
    if (!ts.isStringLiteral(specifier)) return missing("module");
    if (!specifier.text.startsWith(".")) return { kind: "package", specifier: specifier.text, name };
    if (!this.within(posix.normalize(posix.join(posix.dirname(module.path), specifier.text)))) return missing("outside");
    const target = this.resolve(module.path, specifier.text);
    return target === undefined ? missing("module") : this.exported(target, name);
  }

  /** a module's export of a name: a declaration it exports, a local name it exports, or another module's it re-exports */
  exported(path: string, name: string): Declared {
    const key = JSON.stringify([path, name]);
    const known = this.exports.get(key);
    if (known !== undefined) return known;
    // a re-export cycle ends at the name it started from, which it never declares
    this.exports.set(key, missing("export"));
    const module = this.module(path);
    const found = module === undefined ? missing("module") : this.exportIn(module, name);
    this.exports.set(key, found);
    return found;
  }

  private exportIn(module: SourceModule, name: string): Declared {
    const stars: Declared[] = [];
    for (const statement of module.source.statements) {
      const found = this.statementExport(module, statement, name);
      if (found !== undefined) return found;
      if (ts.isExportDeclaration(statement) && statement.exportClause === undefined && !statement.isTypeOnly
        && statement.moduleSpecifier !== undefined) {
        stars.push(this.imported(module, statement.moduleSpecifier, name));
      }
    }
    const starred = stars.filter(({ kind }) => kind === "declaration");
    return starred.length === 1 && starred[0] !== undefined ? starred[0] : missing("export");
  }

  private statementExport(module: SourceModule, statement: ts.Statement, name: string): Declared | undefined {
    if (ts.isVariableStatement(statement) && exported(statement)) {
      const node = statement.declarationList.declarations.find(({ name: bound }) => ts.isIdentifier(bound)
        && bound.text === name);
      return node === undefined ? undefined : { kind: "declaration", module, node };
    }
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && exported(statement)) {
      return statement.name?.text === name ? { kind: "declaration", module, node: statement } : undefined;
    }
    if (!ts.isExportDeclaration(statement) || statement.isTypeOnly || statement.exportClause === undefined
      || !ts.isNamedExports(statement.exportClause)) return undefined;
    const element = statement.exportClause.elements.find(({ name: exportedName }) => exportedName.text === name);
    if (element === undefined || element.isTypeOnly) return undefined;
    const local = element.propertyName ?? element.name;
    if (!ts.isIdentifier(local)) return missing("export");
    return statement.moduleSpecifier === undefined ? this.declared(module, local)
      : this.imported(module, statement.moduleSpecifier, local.text);
  }
}
