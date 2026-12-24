/** read a test file's suite-level hook registrations and nested-run limits from its own source */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const suiteHookNames = new Set(["beforeAll", "afterAll", "aroundAll"]);
const nestedLimitNames = new Set(["nestedRunLimit", "NESTED_CALL_LIMIT"]);

/** a Vitest project's hook limit class and setup files */
export interface ProjectHooks {
  readonly hookClass: string;
  readonly setupFiles: readonly string[];
}

const integrationSetupFiles = ["__tests__/helpers/store/projection/index-schema-guard.ts", "__tests__/helpers/removal-sweep.ts"];

/** each project's `hookTimeout` class and `setupFiles`, as vitest.config.ts sets them */
export const PROJECT_HOOKS: Readonly<Record<string, ProjectHooks>> = {
  "unit": { hookClass: "interim10s", setupFiles: ["__tests__/helpers/unit-setup.ts"] },
  "unit-mocks": { hookClass: "interim10s", setupFiles: ["__tests__/helpers/unit-setup.ts"] },
  "integration": { hookClass: "interim10s", setupFiles: integrationSetupFiles },
  "integration-timing": { hookClass: "interim10s", setupFiles: [] },
  "integration-bursts": { hookClass: "interim10s", setupFiles: [] },
  "e2e": { hookClass: "interim60s", setupFiles: ["__tests__/helpers/removal-sweep.ts"] },
};

/** a suite-level hook registered in a file's own source, with the class its last argument names */
export interface SuiteHookSource {
  readonly kind: string;
  /** the package-relative file whose source registers it */
  readonly file: string;
  readonly line: number;
  /** the class a `timeLimit` call in the registration's last argument names, absent when only a callback is passed */
  readonly limitClass?: string;
  /** the text of a last argument that names no class, which the plan cannot budget */
  readonly unreadLimit?: string;
  /** whether the last argument goes through `nestedRunLimit` or `NESTED_CALL_LIMIT` */
  readonly nested: boolean;
}

/** what a file's own source says about its suite hooks and nested-run limits */
export interface FileSource {
  readonly hooks: readonly SuiteHookSource[];
  readonly usesNestedRunLimit: boolean;
}

function mentionsNested(node: ts.Node): boolean {
  if (ts.isIdentifier(node) && nestedLimitNames.has(node.text)) return true;
  return ts.forEachChild(node, child => mentionsNested(child) || undefined) ?? false;
}

function namedClass(node: ts.Node): string | undefined {
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "timeLimit") {
    const [name] = node.arguments;
    if (name !== undefined && ts.isStringLiteralLike(name)) return name.text;
  }
  return ts.forEachChild(node, namedClass);
}

function hookSource(call: ts.CallExpression, kind: string, file: string, source: ts.SourceFile): SuiteHookSource {
  const line = source.getLineAndCharacterOfPosition(call.getStart(source)).line + 1;
  const last = call.arguments.length < 2 ? undefined : call.arguments.at(-1);
  if (last === undefined) return { kind, file, line, nested: false };
  const limitClass = namedClass(last);
  const nested = mentionsNested(last);
  return limitClass === undefined ? { kind, file, line, unreadLimit: last.getText(source), nested }
    : { kind, file, line, limitClass, nested };
}

/**
 * read every `beforeAll`, `afterAll` or `aroundAll` call in a file's own source, and whether the file uses a nested-run
 * limit; a hook a helper function in another module registers is not in this source
 * @param file - package-relative path
 */
export function readFileSource(packageRoot: string, file: string): FileSource {
  const source = ts.createSourceFile(file, readFileSync(join(packageRoot, file), "utf8"), ts.ScriptTarget.Latest, true,
    ts.ScriptKind.TS);
  const hooks: SuiteHookSource[] = [];
  let usesNestedRunLimit = false;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && nestedLimitNames.has(node.text)) usesNestedRunLimit = true;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && suiteHookNames.has(node.expression.text)) {
      hooks.push(hookSource(node, node.expression.text, file, source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { hooks, usesNestedRunLimit };
}
