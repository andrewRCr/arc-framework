/** recognize limit reads that supply the expected value of a Vitest assertion */

import ts from "typescript";
import { isSyntaxValueReference } from "../syntax-bindings.js";
import { unwrap, type SourceModule, type SourceModules } from "./source-modules.js";

const expectedArgument = new Map([["toBe", 0], ["toEqual", 0], ["toHaveProperty", 1]]);
const assertionModifiers = new Set(["not", "resolves", "rejects"]);

function expectCall(expression: ts.Expression): ts.Identifier | undefined {
  let receiver = unwrap(expression);
  while (ts.isPropertyAccessExpression(receiver) && assertionModifiers.has(receiver.name.text)) {
    receiver = unwrap(receiver.expression);
  }
  if (!ts.isCallExpression(receiver)) return undefined;
  const callee = unwrap(receiver.expression);
  if (ts.isIdentifier(callee)) return callee;
  return ts.isPropertyAccessExpression(callee) && callee.name.text === "poll"
    && ts.isIdentifier(callee.expression) ? callee.expression : undefined;
}

function isExpectedArgument(modules: SourceModules, module: SourceModule, node: ts.Node): boolean {
  if (!ts.isCallExpression(node.parent)) return false;
  const call = node.parent;
  const matcher = unwrap(call.expression);
  if (!ts.isPropertyAccessExpression(matcher)) return false;
  const position = expectedArgument.get(matcher.name.text);
  if (position === undefined || call.arguments[position] !== node
    || call.arguments.slice(0, position).some(ts.isSpreadElement)) return false;
  const expect = expectCall(matcher.expression);
  if (expect === undefined) return false;
  const declared = modules.declared(module, expect);
  return declared.kind === "package" && declared.specifier === "vitest" && declared.name === "expect";
}

function valueContainer(node: ts.Node): ts.Node | undefined {
  const { parent } = node;
  if (ts.isExpression(parent) && unwrap(parent) === node) return parent;
  const property = (ts.isPropertyAssignment(parent) && parent.initializer === node)
    || (ts.isShorthandPropertyAssignment(parent) && parent.name === node);
  return property && ts.isObjectLiteralExpression(parent.parent) ? parent.parent : undefined;
}

function localInitializer(node: ts.Node): ts.VariableDeclaration | undefined {
  const declaration = node.parent;
  if (!ts.isVariableDeclaration(declaration) || declaration.initializer !== node || !ts.isIdentifier(declaration.name)) {
    return undefined;
  }
  const list = declaration.parent;
  if (!ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.Using) !== 0) return undefined;
  const statement = list.parent;
  const exported = ts.isVariableStatement(statement)
    && ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
  return exported ? undefined : declaration;
}

function localReferences({ source, lookup }: SourceModule): Map<ts.VariableDeclaration, ts.Identifier[]> {
  const references = new Map<ts.VariableDeclaration, ts.Identifier[]>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && isSyntaxValueReference(node)) {
      const declaration = lookup(node);
      if (declaration !== undefined && ts.isVariableDeclaration(declaration)) {
        const known = references.get(declaration);
        if (known === undefined) references.set(declaration, [node]);
        else known.push(node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return references;
}

/** follow a module's assertion-only values through object literals and local bindings */
export class AssertionReads {
  private references?: ReadonlyMap<ts.VariableDeclaration, readonly ts.Identifier[]>;
  private readonly expectedLocals = new Map<ts.VariableDeclaration, boolean>();

  constructor(private readonly modules: SourceModules, private readonly module: SourceModule) {}

  /** whether every path from this value reference ends at an expected matcher argument */
  expected(identifier: ts.Identifier): boolean {
    let node: ts.Node = identifier;
    for (let container = valueContainer(node); container !== undefined; container = valueContainer(node)) node = container;
    if (isExpectedArgument(this.modules, this.module, node)) return true;
    const local = localInitializer(node);
    return local !== undefined && this.expectedLocal(local);
  }

  private expectedLocal(local: ts.VariableDeclaration): boolean {
    const known = this.expectedLocals.get(local);
    if (known !== undefined) return known;
    this.references ??= localReferences(this.module);
    const reads = this.references.get(local) ?? [];
    // a cycle gives no proof that every read ends in an assertion
    this.expectedLocals.set(local, false);
    const expected = reads.length > 0 && reads.every(read => this.expected(read));
    this.expectedLocals.set(local, expected);
    return expected;
  }
}
